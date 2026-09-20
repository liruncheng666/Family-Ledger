import express, { Request, Response, NextFunction, RequestHandler } from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import fs from "fs/promises";
import cookieParser from "cookie-parser";
import bcrypt from "bcrypt";
import { randomUUID } from "crypto";
import type {
  LedgerData, User, Family, HouseholdMember,
  Account, AllocationRecord, Product, Holding, AccountSnapshot,
} from "./src/types";

const LEDGER_FILE = path.join(process.cwd(), "ledger_data.json");
const SESSIONS_FILE = path.join(process.cwd(), "sessions.json");
const SESSION_COOKIE = "ledger_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 天
const BCRYPT_COST = 10;

// ── 数据访问层 ──────────────────────────────────────────────────────

const EMPTY_LEDGER: LedgerData = {
  users: [], families: [], members: [],
  records: [], assets: [], products: [], holdings: [], snapshots: [],
};

async function getLedger(): Promise<LedgerData> {
  try {
    const data = await fs.readFile(LEDGER_FILE, "utf-8");
    const parsed = JSON.parse(data);
    return {
      users: parsed.users ?? [],
      families: parsed.families ?? [],
      members: parsed.members ?? [],
      records: parsed.records ?? [],
      assets: parsed.assets ?? [],
      products: parsed.products ?? [],
      holdings: parsed.holdings ?? [],
      snapshots: parsed.snapshots ?? [],
    };
  } catch {
    return { ...EMPTY_LEDGER };
  }
}

async function saveLedger(data: LedgerData) {
  await fs.writeFile(LEDGER_FILE, JSON.stringify(data, null, 2));
}

// ── 写串行化（P0-2） ────────────────────────────────────────────────
// 问题：getLedger→改→saveLedger 是「读整个文件→内存改→写回」的无锁流程。
// 两个账号并发写时，后写的会用自己的旧快照覆盖前写的全部改动（lost update）。
// 解决：用一条 Promise 链把所有「读-改-写」串成队列，任一时刻只有一个 mutator 在跑。
let ledgerWriteQueue: Promise<unknown> = Promise.resolve();

/**
 * 串行化的「读-改-写」。mutator 拿到最新 ledger，就地修改（或返回新对象），
 * 返回值可作为响应数据带出。整个过程在队列中独占执行，杜绝并发覆盖。
 */
function mutateLedger<R>(mutator: (data: LedgerData) => R | Promise<R>): Promise<R> {
  const run = ledgerWriteQueue.then(async () => {
    const data = await getLedger();
    const result = await mutator(data);
    await saveLedger(data);
    return result;
  });
  // 无论成功失败都让队列继续，避免一次异常卡死后续所有写
  ledgerWriteQueue = run.then(() => undefined, () => undefined);
  return run;
}

// ── Session 存储（实现细节，非业务对象） ──────────────────────────

interface SessionRecord {
  sessionId: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

async function readSessions(): Promise<SessionRecord[]> {
  try {
    const raw = await fs.readFile(SESSIONS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function writeSessions(sessions: SessionRecord[]) {
  await fs.writeFile(SESSIONS_FILE, JSON.stringify(sessions, null, 2));
}

async function createSession(userId: string): Promise<SessionRecord> {
  const sessions = await readSessions();
  const now = Date.now();
  const session: SessionRecord = {
    sessionId: randomUUID(),
    userId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
  };
  // 清理过期 + 加入新 session
  const valid = sessions.filter(s => new Date(s.expiresAt).getTime() > now);
  valid.push(session);
  await writeSessions(valid);
  return session;
}

async function findSession(sessionId: string | undefined): Promise<SessionRecord | null> {
  if (!sessionId) return null;
  const sessions = await readSessions();
  const s = sessions.find(s => s.sessionId === sessionId);
  if (!s) return null;
  if (new Date(s.expiresAt).getTime() <= Date.now()) return null;
  return s;
}

async function deleteSession(sessionId: string) {
  const sessions = await readSessions();
  await writeSessions(sessions.filter(s => s.sessionId !== sessionId));
}

// ── 鉴权 middleware ────────────────────────────────────────────────

interface AuthedRequest extends Request {
  user?: User;
  family?: Family;
  member?: HouseholdMember;
}

function setSessionCookie(res: Response, sessionId: string) {
  res.cookie(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: SESSION_TTL_MS,
    // production 下应开启 secure: true（HTTPS）
  });
}

function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE);
}

const requireAuth: RequestHandler = async (req: AuthedRequest, res, next) => {
  try {
    const sid = req.cookies?.[SESSION_COOKIE];
    const session = await findSession(sid);
    if (!session) {
      res.status(401).json({ error: "未登录或登录已过期" });
      return;
    }
    const ledger = await getLedger();
    const user = ledger.users.find(u => u.userId === session.userId);
    if (!user) {
      res.status(401).json({ error: "用户不存在" });
      return;
    }
    // MVP：单家庭，每个 user 在 members 表里有一条记录
    const member = ledger.members.find(m => m.userId === user.userId);
    if (!member) {
      res.status(403).json({ error: "用户未加入任何家庭" });
      return;
    }
    const family = ledger.families.find(f => f.familyId === member.familyId);
    if (!family) {
      res.status(500).json({ error: "家庭数据缺失" });
      return;
    }
    req.user = user;
    req.family = family;
    req.member = member;
    next();
  } catch (e) {
    console.error("鉴权失败", e);
    res.status(500).json({ error: "鉴权失败" });
  }
};

const requireOwner: RequestHandler = (req: AuthedRequest, res, next) => {
  if (req.member?.permissionLevel !== "owner") {
    res.status(403).json({ error: "仅家主可执行此操作" });
    return;
  }
  next();
};

// ── Server 启动 ────────────────────────────────────────────────────

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());
  app.use(cookieParser());

  // ── 鉴权 API ─────────────────────────────────────────────────────

  // 登录
  app.post("/api/auth/login", async (req, res) => {
    const { username, password } = req.body ?? {};
    if (!username || !password) {
      res.status(400).json({ error: "用户名和密码不能为空" });
      return;
    }
    const ledger = await getLedger();
    const user = ledger.users.find(u => u.username === username);
    // 防枚举：用户名不存在与密码错误返回相同提示
    if (!user) {
      res.status(401).json({ error: "用户名或密码错误" });
      return;
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      res.status(401).json({ error: "用户名或密码错误" });
      return;
    }
    // 更新 last_login_at（串行化写）
    await mutateLedger(d => {
      const u = d.users.find(u => u.userId === user.userId);
      if (u) u.lastLoginAt = new Date().toISOString();
    });
    // 创建 session
    const session = await createSession(user.userId);
    setSessionCookie(res, session.sessionId);
    res.json({ success: true });
  });

  // 退出
  app.post("/api/auth/logout", async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE];
    if (sid) await deleteSession(sid);
    clearSessionCookie(res);
    res.json({ success: true });
  });

  // 当前上下文
  app.get("/api/auth/me", requireAuth, async (req: AuthedRequest, res) => {
    const u = req.user!;
    res.json({
      user: {
        userId: u.userId,
        username: u.username,
        avatar: u.avatar ?? null,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
      },
      family: req.family,
      member: req.member,
    });
  });

  // 更新头像（base64 data URL，限制 1MB）
  app.post("/api/auth/avatar", requireAuth, async (req: AuthedRequest, res) => {
    const { avatar } = req.body ?? {};
    if (avatar !== null && typeof avatar !== "string") {
      res.status(400).json({ error: "头像格式错误" });
      return;
    }
    if (typeof avatar === "string" && avatar.length > 1024 * 1024 * 2) {
      res.status(400).json({ error: "头像图片过大（限制 1MB）" });
      return;
    }
    const found = await mutateLedger(d => {
      const user = d.users.find(u => u.userId === req.user!.userId);
      if (!user) return false;
      user.avatar = avatar;
      return true;
    });
    if (!found) {
      res.status(404).json({ error: "用户不存在" });
      return;
    }
    res.json({ success: true, avatar: avatar ?? null });
  });

  // 修改密码
  app.post("/api/auth/password", requireAuth, async (req: AuthedRequest, res) => {
    const { oldPassword, newPassword } = req.body ?? {};
    if (!oldPassword || !newPassword) {
      res.status(400).json({ error: "旧密码和新密码不能为空" });
      return;
    }
    if (newPassword.length < 4) {
      res.status(400).json({ error: "新密码至少 4 位" });
      return;
    }
    const outcome = await mutateLedger(async d => {
      const user = d.users.find(u => u.userId === req.user!.userId);
      if (!user) return "notfound" as const;
      const ok = await bcrypt.compare(oldPassword, user.passwordHash);
      if (!ok) return "wrongpwd" as const;
      user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
      return "ok" as const;
    });
    if (outcome === "notfound") { res.status(404).json({ error: "用户不存在" }); return; }
    if (outcome === "wrongpwd") { res.status(401).json({ error: "旧密码错误" }); return; }
    res.json({ success: true });
  });

  // ── 家庭 API ─────────────────────────────────────────────────────

  app.get("/api/family", requireAuth, async (req: AuthedRequest, res) => {
    res.json(req.family);
  });

  // 需求4：家庭信息（含月收入/储蓄配额）放开给所有成员编辑，去掉 requireOwner
  app.patch("/api/family", requireAuth, async (req: AuthedRequest, res) => {
    const { familyName, lifecycleStage, monthlyIncomeTarget, monthlySavingTarget } = req.body ?? {};
    const fam = await mutateLedger(d => {
      const fam = d.families.find(f => f.familyId === req.family!.familyId);
      if (!fam) return null;
      if (typeof familyName === "string" && familyName.trim()) fam.familyName = familyName.trim();
      if (lifecycleStage !== undefined) fam.lifecycleStage = lifecycleStage;
      if (monthlyIncomeTarget !== undefined) fam.monthlyIncomeTarget = monthlyIncomeTarget;
      if (monthlySavingTarget !== undefined) fam.monthlySavingTarget = monthlySavingTarget;
      return fam;
    });
    if (!fam) {
      res.status(404).json({ error: "家庭不存在" });
      return;
    }
    res.json(fam);
  });

  app.get("/api/family/members", requireAuth, async (req: AuthedRequest, res) => {
    const ledger = await getLedger();
    const members = ledger.members.filter(m => m.familyId === req.family!.familyId);
    // 拼上 username + avatar 给前端展示
    const enriched = members.map(m => {
      const u = ledger.users.find(u => u.userId === m.userId);
      return { ...m, username: u?.username ?? "", avatar: u?.avatar ?? null };
    });
    res.json(enriched);
  });

  app.patch("/api/family/members/:memberId", requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const { memberId } = req.params;
    const { name, role, incomeShareRatio } = req.body ?? {};
    const result = await mutateLedger(d => {
      const member = d.members.find(m => m.memberId === memberId && m.familyId === req.family!.familyId);
      if (!member) return { error: "notfound" as const };
      let cascadedCount = 0;
      if (typeof name === "string" && name.trim() && name.trim() !== member.name) {
        const newName = name.trim();
        // 唯一性校验
        const dup = d.members.find(m => m.familyId === member.familyId && m.memberId !== member.memberId && m.name === newName);
        if (dup) return { error: "dup" as const, newName };
        const oldName = member.name;
        // 级联更新该家庭下所有 owner === oldName 的记录
        const updateOwner = <T extends { owner?: string; familyId?: string }>(list: T[]) => {
          for (const item of list) {
            if (item.familyId === member.familyId && item.owner === oldName) {
              item.owner = newName;
              cascadedCount++;
            }
          }
        };
        updateOwner(d.assets as Account[]);
        updateOwner(d.records as AllocationRecord[]);
        updateOwner(d.holdings as Holding[]);
        member.name = newName;
      }
      if (role !== undefined) member.role = role;
      if (incomeShareRatio !== undefined) member.incomeShareRatio = incomeShareRatio;
      return { member: { ...member }, cascadedCount };
    });
    if ("error" in result) {
      if (result.error === "notfound") { res.status(404).json({ error: "成员不存在" }); return; }
      res.status(400).json({ error: `已存在同名成员"${result.newName}"` });
      return;
    }
    res.json(result);
  });

  app.delete("/api/family/members/:memberId", requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const { memberId } = req.params;
    if (memberId === req.member!.memberId) {
      res.status(400).json({ error: "不能移除自己。请先转让家主，再退出家庭" });
      return;
    }
    const found = await mutateLedger(d => {
      const member = d.members.find(m => m.memberId === memberId && m.familyId === req.family!.familyId);
      if (!member) return false;
      d.members = d.members.filter(m => m.memberId !== memberId);
      return true;
    });
    if (!found) {
      res.status(404).json({ error: "成员不存在" });
      return;
    }
    res.json({ success: true });
  });

  app.post("/api/family/transfer-ownership", requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const { memberId } = req.body ?? {};
    if (!memberId) {
      res.status(400).json({ error: "缺少 memberId" });
      return;
    }
    const outcome = await mutateLedger(d => {
      const target = d.members.find(m => m.memberId === memberId && m.familyId === req.family!.familyId);
      if (!target) return "notfound" as const;
      if (target.memberId === req.member!.memberId) return "self" as const;
      const current = d.members.find(m => m.memberId === req.member!.memberId);
      if (current) current.permissionLevel = "member";
      target.permissionLevel = "owner";
      const fam = d.families.find(f => f.familyId === req.family!.familyId);
      if (fam) fam.ownerUserId = target.userId;
      return "ok" as const;
    });
    if (outcome === "notfound") { res.status(404).json({ error: "目标成员不存在" }); return; }
    if (outcome === "self") { res.status(400).json({ error: "目标已是家主" }); return; }
    res.json({ success: true });
  });

  // ── Ledger API（V1.0/V1.1 已有，本期接入鉴权 + family_id 过滤） ──────

  app.get("/api/ledger", requireAuth, async (req: AuthedRequest, res) => {
    const data = await getLedger();
    const fid = req.family!.familyId;
    const filterByFamily = <T extends { familyId?: string }>(arr: T[]) =>
      arr.filter(x => x.familyId === fid);
    res.json({
      // 不暴露 users/sessions
      family: req.family,
      member: req.member,
      members: data.members.filter(m => m.familyId === fid),
      records: filterByFamily(data.records),
      assets: filterByFamily(data.assets),
      products: filterByFamily(data.products),
      holdings: filterByFamily(data.holdings),
      snapshots: filterByFamily(data.snapshots),
    });
  });

  // 个人历史记录：只返回当前登录成员创建的月度记录，供个人查询、编辑和删除使用。
  app.get("/api/ledger/records/mine", requireAuth, async (req: AuthedRequest, res) => {
    const ledger = await getLedger();
    const fid = req.family!.familyId;
    res.json({
      records: ledger.records.filter(r => r.familyId === fid && r.owner === req.member!.name),
    });
  });

  function buildPersonalRecord(body: Partial<AllocationRecord>, memberName: string, familyId: string): AllocationRecord | { error: string } {
    const month = typeof body.month === "string" ? body.month : "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      return { error: "请选择有效的记账月份" };
    }
    const incomeRun = Number(body.incomeRun ?? 0);
    const incomeNing = Number(body.incomeNing ?? 0);
    const allocations = Array.isArray(body.allocations)
      ? body.allocations.filter(a => typeof a?.accountName === "string" && Number.isFinite(Number(a.amount)) && Number(a.amount) > 0)
        .map(a => ({ ...a, amount: Number(a.amount) }))
      : [];
    if (!Number.isFinite(incomeRun) || !Number.isFinite(incomeNing) || incomeRun < 0 || incomeNing < 0) {
      return { error: "收入金额必须是大于或等于 0 的数字" };
    }
    if (incomeRun === 0 && incomeNing === 0 && allocations.length === 0) {
      return { error: "请至少填写一项收入或账户分配后再保存" };
    }
    return {
      ...body,
      id: `${month}__${memberName}`,
      month,
      // 归属由登录身份决定，绝不接受客户端传入的其他成员名称。
      owner: memberName,
      familyId,
      incomeRun,
      incomeNing,
      allocations,
      createdAt: typeof body.createdAt === "string" ? body.createdAt : new Date().toISOString(),
    } as AllocationRecord;
  }

  app.post("/api/ledger/record", requireAuth, async (req: AuthedRequest, res) => {
    const fid = req.family!.familyId;
    const result = buildPersonalRecord(req.body, req.member!.name, fid);
    if ("error" in result) { res.status(400).json(result); return; }
    const record = result;
    const created = await mutateLedger(d => {
      const exists = d.records.some(r => r.id === record.id && r.familyId === fid);
      if (exists) return false;
      d.records.push(record);
      return true;
    });
    if (!created) { res.status(409).json({ error: "该月份已有个人记录，请从历史记录中打开后编辑" }); return; }
    res.status(201).json({ success: true, id: record.id });
  });

  app.put("/api/ledger/record/:recordId", requireAuth, async (req: AuthedRequest, res) => {
    const fid = req.family!.familyId;
    const result = buildPersonalRecord(req.body, req.member!.name, fid);
    if ("error" in result) { res.status(400).json(result); return; }
    const record = result;
    const outcome = await mutateLedger(d => {
      const index = d.records.findIndex(r => r.id === req.params.recordId && r.familyId === fid && r.owner === req.member!.name);
      if (index < 0) return "notfound" as const;
      const conflict = d.records.some((r, i) => i !== index && r.id === record.id && r.familyId === fid);
      if (conflict) return "conflict" as const;
      d.records[index] = record;
      return "ok" as const;
    });
    if (outcome === "notfound") { res.status(404).json({ error: "未找到可编辑的个人记录" }); return; }
    if (outcome === "conflict") { res.status(409).json({ error: "该月份已有个人记录，请先删除或编辑该记录" }); return; }
    res.json({ success: true, id: record.id });
  });

  app.delete("/api/ledger/record/:recordId", requireAuth, async (req: AuthedRequest, res) => {
    const fid = req.family!.familyId;
    const removed = await mutateLedger(d => {
      const before = d.records.length;
      d.records = d.records.filter(r => !(r.id === req.params.recordId && r.familyId === fid && r.owner === req.member!.name));
      return d.records.length !== before;
    });
    if (!removed) { res.status(404).json({ error: "未找到可删除的个人记录" }); return; }
    res.json({ success: true });
  });

  app.post("/api/ledger/assets", requireAuth, async (req: AuthedRequest, res) => {
    const updates: { name: string; balance: number | null }[] = req.body;
    const fid = req.family!.familyId;
    await mutateLedger(d => {
      for (const upd of updates) {
        const asset = d.assets.find(a => a.name === upd.name && a.familyId === fid);
        if (asset) asset.balance = upd.balance;
      }
    });
    res.json({ success: true });
  });

  app.post("/api/ledger/assets/holding-toggle", requireAuth, async (req: AuthedRequest, res) => {
    const { name, hasHolding } = req.body;
    const fid = req.family!.familyId;
    await mutateLedger(d => {
      const asset = d.assets.find(a => a.name === name && a.familyId === fid);
      if (asset) asset.hasHolding = hasHolding;
    });
    res.json({ success: true });
  });

  app.post("/api/ledger/products", requireAuth, async (req: AuthedRequest, res) => {
    const fid = req.family!.familyId;
    const product: Product = { ...req.body, familyId: fid };
    await mutateLedger(d => {
      const idx = d.products.findIndex(p => p.productId === product.productId && p.familyId === fid);
      if (idx >= 0) d.products[idx] = product;
      else d.products.push(product);
    });
    res.json({ success: true, product });
  });

  app.post("/api/ledger/holdings", requireAuth, async (req: AuthedRequest, res) => {
    const fid = req.family!.familyId;
    const holding: Holding = { ...req.body, familyId: fid };
    await mutateLedger(d => {
      const idx = d.holdings.findIndex(h => h.holdingId === holding.holdingId && h.familyId === fid);
      if (idx >= 0) d.holdings[idx] = holding;
      else d.holdings.push(holding);
    });
    res.json({ success: true });
  });

  app.post("/api/ledger/holdings/clear", requireAuth, async (req: AuthedRequest, res) => {
    const { holdingId } = req.body;
    const fid = req.family!.familyId;
    await mutateLedger(d => {
      const holding = d.holdings.find(h => h.holdingId === holdingId && h.familyId === fid);
      if (holding) holding.status = "cleared";
    });
    res.json({ success: true });
  });

  app.post("/api/ledger/sync", requireAuth, async (req: AuthedRequest, res) => {
    const updates: { holdingId: string; currentAmount: number; gainAmount?: number; syncMonth?: string }[] = req.body.updates;
    const fid = req.family!.familyId;
    const now = new Date().toISOString().split("T")[0];

    await mutateLedger(data => {
      for (const upd of updates) {
        const holding = data.holdings.find(h => h.holdingId === upd.holdingId && h.familyId === fid);
        if (holding) {
          holding.currentAmount = upd.currentAmount;
          // gainAmount 直接存入（用户从 App 抄入的持仓收益）
          if (upd.gainAmount !== undefined) {
            (holding as any).gainAmount = upd.gainAmount;
          }
          holding.lastSyncedAt = now;
          holding.syncMonth = upd.syncMonth ?? now.slice(0, 7);
        }
      }

      const accountNames = [...new Set(
        data.holdings.filter(h => h.status === "active" && h.familyId === fid).map(h => h.accountName)
      )];
      for (const accountName of accountNames) {
        const accHoldings = data.holdings.filter(h => h.accountName === accountName && h.status === "active" && h.familyId === fid);
        const total = accHoldings.reduce((s, h) => s + h.currentAmount, 0);
        const syncMonth = updates[0]?.syncMonth ?? now.slice(0, 7);
        // 快照 gainAmount：优先用持仓级 gainAmount 之和，降级用 total - cost
        const hasGainAmount = accHoldings.some(h => (h as any).gainAmount !== undefined);
        const snapshotGain = hasGainAmount
          ? accHoldings.reduce((s, h) => s + ((h as any).gainAmount ?? (h.currentAmount - h.costAmount)), 0)
          : accHoldings.reduce((s, h) => s + (h.currentAmount - h.costAmount), 0);
        data.snapshots = data.snapshots.filter(s => !(s.accountName === accountName && s.syncMonth === syncMonth && s.familyId === fid));
        const snap: AccountSnapshot = {
          snapshotId: `${accountName}-${syncMonth}-${randomUUID()}`,
          accountName,
          totalAmount: total,
          gainAmount: snapshotGain,
          syncMonth,
          snapshotDate: now,
          familyId: fid,
        };
        data.snapshots.push(snap);
      }
    });
    res.json({ success: true });
  });

  // ── Vite / 静态文件 ──────────────────────────────────────────────

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
