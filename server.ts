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
    // 更新 last_login_at
    user.lastLoginAt = new Date().toISOString();
    await saveLedger(ledger);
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
    const ledger = await getLedger();
    const user = ledger.users.find(u => u.userId === req.user!.userId);
    if (!user) {
      res.status(404).json({ error: "用户不存在" });
      return;
    }
    user.avatar = avatar;
    await saveLedger(ledger);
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
    const ledger = await getLedger();
    const user = ledger.users.find(u => u.userId === req.user!.userId);
    if (!user) {
      res.status(404).json({ error: "用户不存在" });
      return;
    }
    const ok = await bcrypt.compare(oldPassword, user.passwordHash);
    if (!ok) {
      res.status(401).json({ error: "旧密码错误" });
      return;
    }
    user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
    await saveLedger(ledger);
    res.json({ success: true });
  });

  // ── 家庭 API ─────────────────────────────────────────────────────

  app.get("/api/family", requireAuth, async (req: AuthedRequest, res) => {
    res.json(req.family);
  });

  app.patch("/api/family", requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const ledger = await getLedger();
    const fam = ledger.families.find(f => f.familyId === req.family!.familyId);
    if (!fam) {
      res.status(404).json({ error: "家庭不存在" });
      return;
    }
    const { familyName, lifecycleStage, monthlyIncomeTarget, monthlySavingTarget } = req.body ?? {};
    if (typeof familyName === "string" && familyName.trim()) fam.familyName = familyName.trim();
    if (lifecycleStage !== undefined) fam.lifecycleStage = lifecycleStage;
    if (monthlyIncomeTarget !== undefined) fam.monthlyIncomeTarget = monthlyIncomeTarget;
    if (monthlySavingTarget !== undefined) fam.monthlySavingTarget = monthlySavingTarget;
    await saveLedger(ledger);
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
    const ledger = await getLedger();
    const member = ledger.members.find(m => m.memberId === memberId && m.familyId === req.family!.familyId);
    if (!member) {
      res.status(404).json({ error: "成员不存在" });
      return;
    }
    const { name, role, incomeShareRatio } = req.body ?? {};
    let cascadedCount = 0;
    if (typeof name === "string" && name.trim() && name.trim() !== member.name) {
      const newName = name.trim();
      // 唯一性校验
      const dup = ledger.members.find(m => m.familyId === member.familyId && m.memberId !== member.memberId && m.name === newName);
      if (dup) {
        res.status(400).json({ error: `已存在同名成员"${newName}"` });
        return;
      }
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
      updateOwner(ledger.assets as Account[]);
      updateOwner(ledger.records as AllocationRecord[]);
      updateOwner(ledger.holdings as Holding[]);
      member.name = newName;
    }
    if (role !== undefined) member.role = role;
    if (incomeShareRatio !== undefined) member.incomeShareRatio = incomeShareRatio;
    await saveLedger(ledger);
    res.json({ member, cascadedCount });
  });

  app.delete("/api/family/members/:memberId", requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const { memberId } = req.params;
    if (memberId === req.member!.memberId) {
      res.status(400).json({ error: "不能移除自己。请先转让家主，再退出家庭" });
      return;
    }
    const ledger = await getLedger();
    const member = ledger.members.find(m => m.memberId === memberId && m.familyId === req.family!.familyId);
    if (!member) {
      res.status(404).json({ error: "成员不存在" });
      return;
    }
    ledger.members = ledger.members.filter(m => m.memberId !== memberId);
    await saveLedger(ledger);
    res.json({ success: true });
  });

  app.post("/api/family/transfer-ownership", requireAuth, requireOwner, async (req: AuthedRequest, res) => {
    const { memberId } = req.body ?? {};
    if (!memberId) {
      res.status(400).json({ error: "缺少 memberId" });
      return;
    }
    const ledger = await getLedger();
    const target = ledger.members.find(m => m.memberId === memberId && m.familyId === req.family!.familyId);
    if (!target) {
      res.status(404).json({ error: "目标成员不存在" });
      return;
    }
    if (target.memberId === req.member!.memberId) {
      res.status(400).json({ error: "目标已是家主" });
      return;
    }
    const current = ledger.members.find(m => m.memberId === req.member!.memberId);
    if (current) current.permissionLevel = "member";
    target.permissionLevel = "owner";
    const fam = ledger.families.find(f => f.familyId === req.family!.familyId);
    if (fam) fam.ownerUserId = target.userId;
    await saveLedger(ledger);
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

  app.post("/api/ledger/record", requireAuth, async (req: AuthedRequest, res) => {
    const data = await getLedger();
    const fid = req.family!.familyId;
    const record: AllocationRecord = { ...req.body, familyId: fid, id: req.body.month };
    const idx = data.records.findIndex(r => r.month === record.month && r.familyId === fid);
    if (idx >= 0) data.records[idx] = record;
    else data.records.push(record);
    await saveLedger(data);
    res.json({ success: true });
  });

  app.post("/api/ledger/assets", requireAuth, async (req: AuthedRequest, res) => {
    const updates: { name: string; balance: number | null }[] = req.body;
    const data = await getLedger();
    const fid = req.family!.familyId;
    for (const upd of updates) {
      const asset = data.assets.find(a => a.name === upd.name && a.familyId === fid);
      if (asset) asset.balance = upd.balance;
    }
    await saveLedger(data);
    res.json({ success: true });
  });

  app.post("/api/ledger/assets/holding-toggle", requireAuth, async (req: AuthedRequest, res) => {
    const { name, hasHolding } = req.body;
    const data = await getLedger();
    const fid = req.family!.familyId;
    const asset = data.assets.find(a => a.name === name && a.familyId === fid);
    if (asset) asset.hasHolding = hasHolding;
    await saveLedger(data);
    res.json({ success: true });
  });

  app.post("/api/ledger/products", requireAuth, async (req: AuthedRequest, res) => {
    const fid = req.family!.familyId;
    const product: Product = { ...req.body, familyId: fid };
    const data = await getLedger();
    const idx = data.products.findIndex(p => p.productId === product.productId && p.familyId === fid);
    if (idx >= 0) data.products[idx] = product;
    else data.products.push(product);
    await saveLedger(data);
    res.json({ success: true, product });
  });

  app.post("/api/ledger/holdings", requireAuth, async (req: AuthedRequest, res) => {
    const fid = req.family!.familyId;
    const holding: Holding = { ...req.body, familyId: fid };
    const data = await getLedger();
    const idx = data.holdings.findIndex(h => h.holdingId === holding.holdingId && h.familyId === fid);
    if (idx >= 0) data.holdings[idx] = holding;
    else data.holdings.push(holding);
    await saveLedger(data);
    res.json({ success: true });
  });

  app.post("/api/ledger/holdings/clear", requireAuth, async (req: AuthedRequest, res) => {
    const { holdingId } = req.body;
    const data = await getLedger();
    const fid = req.family!.familyId;
    const holding = data.holdings.find(h => h.holdingId === holdingId && h.familyId === fid);
    if (holding) holding.status = "cleared";
    await saveLedger(data);
    res.json({ success: true });
  });

  app.post("/api/ledger/sync", requireAuth, async (req: AuthedRequest, res) => {
    const updates: { holdingId: string; currentAmount: number; gainAmount?: number; syncMonth?: string }[] = req.body.updates;
    const data = await getLedger();
    const fid = req.family!.familyId;
    const now = new Date().toISOString().split("T")[0];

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

    await saveLedger(data);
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
