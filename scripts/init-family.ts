/**
 * 一键初始化脚本：scripts/init-family.ts
 *
 * 功能：
 *   1. 检测 ledger_data.json 是否已初始化（families 非空 → 退出）
 *   2. 交互式 CLI 创建 2 个 User（润/宁）+ 1 个 Family + 2 条 HouseholdMember
 *   3. 把所有现有 records / assets / products / holdings / snapshots 回填 family_id
 *   4. 写回 ledger_data.json
 *
 * 运行方式：npm run init:family
 */

import fs from 'fs/promises';
import path from 'path';
import readline from 'readline/promises';
import { stdin as input, stdout as output } from 'process';
import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import type { LedgerData, User, Family, HouseholdMember } from '../src/types';

const LEDGER_FILE = path.join(process.cwd(), 'ledger_data.json');
const BCRYPT_COST = 10;

interface RawLedger {
  users?: User[];
  families?: Family[];
  members?: HouseholdMember[];
  records?: any[];
  assets?: any[];
  products?: any[];
  holdings?: any[];
  snapshots?: any[];
}

async function readLedger(): Promise<RawLedger> {
  try {
    const raw = await fs.readFile(LEDGER_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function writeLedger(data: LedgerData) {
  await fs.writeFile(LEDGER_FILE, JSON.stringify(data, null, 2), 'utf-8');
}

async function ask(rl: readline.Interface, prompt: string, defaultValue?: string): Promise<string> {
  const hint = defaultValue ? ` [${defaultValue}]` : '';
  const ans = (await rl.question(`${prompt}${hint}: `)).trim();
  return ans || defaultValue || '';
}

async function askPassword(rl: readline.Interface, prompt: string): Promise<string> {
  // Node 标准 readline 无法静默输入，简单实现：直接读取（本地脚本，安全风险可控）
  while (true) {
    const pwd = (await rl.question(`${prompt}: `)).trim();
    if (pwd.length < 4) {
      console.log('  ⚠️  密码至少 4 位，请重新输入');
      continue;
    }
    const confirm = (await rl.question(`${prompt}（再输一次确认）: `)).trim();
    if (pwd !== confirm) {
      console.log('  ⚠️  两次输入不一致，请重新输入');
      continue;
    }
    return pwd;
  }
}

async function main() {
  console.log('\n═══════════════════════════════════════════════');
  console.log('   家庭账本 V1.2 · 一键初始化脚本');
  console.log('═══════════════════════════════════════════════\n');

  const ledger = await readLedger();

  if (ledger.families && ledger.families.length > 0) {
    console.log('✅ 已检测到家庭数据，本脚本不再重复初始化。');
    console.log(`   现有家庭数：${ledger.families.length}`);
    console.log(`   如需重置，请手动备份并清理 ledger_data.json 中的 users/families/members 数组后再运行。\n`);
    process.exit(0);
  }

  const rl = readline.createInterface({ input, output });

  console.log('请填写家庭与账号信息（直接回车使用默认值）：\n');

  const familyName = await ask(rl, '家庭名称', '润宁家庭');

  console.log('\n--- 家主账号（润） ---');
  const ownerUsername = await ask(rl, '家主用户名', 'runrun');
  const ownerName = await ask(rl, '家主在账本中的称呼', '润');
  const ownerRoleInput = await ask(rl, '家主角色（丈夫/妻子/其他）', '丈夫');
  const ownerPassword = await askPassword(rl, '家主登录密码');

  console.log('\n--- 配偶账号（宁） ---');
  const spouseUsername = await ask(rl, '配偶用户名', 'panda');
  const spouseName = await ask(rl, '配偶在账本中的称呼', '宁');
  const spouseRoleInput = await ask(rl, '配偶角色（丈夫/妻子/其他）', '妻子');
  const spousePassword = await askPassword(rl, '配偶登录密码');

  rl.close();

  // 生成 ID
  const ownerUserId = randomUUID();
  const spouseUserId = randomUUID();
  const familyId = randomUUID();
  const ownerMemberId = randomUUID();
  const spouseMemberId = randomUUID();
  const now = new Date().toISOString();

  // 哈希密码
  console.log('\n正在生成 bcrypt 哈希...');
  const ownerHash = await bcrypt.hash(ownerPassword, BCRYPT_COST);
  const spouseHash = await bcrypt.hash(spousePassword, BCRYPT_COST);

  // 构造对象
  const users: User[] = [
    { userId: ownerUserId, username: ownerUsername, passwordHash: ownerHash, createdAt: now, lastLoginAt: null },
    { userId: spouseUserId, username: spouseUsername, passwordHash: spouseHash, createdAt: now, lastLoginAt: null },
  ];

  const families: Family[] = [{
    familyId,
    familyName,
    lifecycleStage: '资产积累期',
    monthlyIncomeTarget: null,
    monthlySavingTarget: null,
    ownerUserId,
    createdAt: now,
  }];

  const normalizeRole = (raw: string): '丈夫' | '妻子' | '其他' => {
    if (raw === '丈夫' || raw === '妻子' || raw === '其他') return raw;
    return '其他';
  };

  const members: HouseholdMember[] = [
    {
      memberId: ownerMemberId, familyId, userId: ownerUserId,
      name: ownerName, role: normalizeRole(ownerRoleInput),
      incomeShareRatio: null, permissionLevel: 'owner', joinedAt: now,
    },
    {
      memberId: spouseMemberId, familyId, userId: spouseUserId,
      name: spouseName, role: normalizeRole(spouseRoleInput),
      incomeShareRatio: null, permissionLevel: 'member', joinedAt: now,
    },
  ];

  // 回填现有数据 family_id
  const stamp = <T extends object>(arr: T[] | undefined): T[] =>
    (arr ?? []).map(item => ({ ...item, familyId }));

  const next: LedgerData = {
    users,
    families,
    members,
    records: stamp(ledger.records),
    assets: stamp(ledger.assets),
    products: stamp(ledger.products),
    holdings: stamp(ledger.holdings),
    snapshots: stamp(ledger.snapshots),
  };

  await writeLedger(next);

  console.log('\n═══════════════════════════════════════════════');
  console.log('   ✅ 初始化完成');
  console.log('═══════════════════════════════════════════════');
  console.log(`   家庭：${familyName} (${familyId})`);
  console.log(`   家主：${ownerName} / 用户名 ${ownerUsername}`);
  console.log(`   配偶：${spouseName} / 用户名 ${spouseUsername}`);
  console.log(`   已回填 family_id 到：`);
  console.log(`     · ${next.records.length} 条月度记录`);
  console.log(`     · ${next.assets.length} 个账户`);
  console.log(`     · ${next.products.length} 个理财产品`);
  console.log(`     · ${next.holdings.length} 条持仓`);
  console.log(`     · ${next.snapshots.length} 条快照`);
  console.log('\n请用家主用户名/密码登录：http://localhost:3000\n');
}

main().catch(err => {
  console.error('\n❌ 初始化失败：', err);
  process.exit(1);
});
