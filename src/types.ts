export type AccountCategory = 'savings' | 'fund' | 'cashflow' | 'debt';

export type AllocationEntryType = 'income' | 'expense' | 'transfer' | 'save';

export type NecessityLevel = 'required' | 'improve' | 'optional';

export type ProductType = '活期' | '定期' | '指数基金' | '其他';

export type LiquidityType = '随时可取' | '1个月内' | '1年以上';

export type HoldingStatus = 'active' | 'cleared';

export type MemberRole = '丈夫' | '妻子' | '其他';

export type PermissionLevel = 'owner' | 'member';

export type LifecycleStage = '生存焦虑期' | '资产积累期' | '财富增长期' | '财富传承期';

export interface AllocationEntry {
  accountName: string;
  amount: number;
  type: AllocationEntryType;
  necessity?: NecessityLevel;
  category?: string;
}

export interface Account {
  name: string;
  balance: number | null;
  category: AccountCategory;
  owner: '联合' | '润' | '宁' | string;
  targetBalance?: number | null;
  hasHolding?: boolean;
  familyId?: string;
}

export interface AllocationRecord {
  id: string;
  month: string; // YYYY-MM
  incomeRun: number;
  incomeNing: number;
  owner: '润' | '宁' | '联合' | string;
  allocations: AllocationEntry[];
  note?: string;
  createdAt: string;
  familyId?: string;
}

export interface Product {
  productId: string;
  name: string;
  type: ProductType;
  expectedRate: number | null;
  liquidity: LiquidityType;
  familyId?: string;
}

export interface Holding {
  holdingId: string;
  accountName: string;
  productId: string;
  currentAmount: number;
  costAmount: number;
  gainAmount?: number;      // 持仓收益，直接从App抄入（正负均可）；未填时降级用 currentAmount - costAmount
  lastSyncedAt: string;
  syncMonth: string;
  owner: '联合' | '润' | '宁' | string;
  note?: string;
  status: HoldingStatus;
  familyId?: string;
}

export interface AccountSnapshot {
  snapshotId: string;
  accountName: string;
  totalAmount: number;
  gainAmount: number;
  syncMonth: string;
  snapshotDate: string;
  familyId?: string;
}

// ── V1.2 账号管理新增对象 ─────────────────────────────────────────────

export interface User {
  userId: string;
  username: string;
  passwordHash: string;
  avatar?: string | null; // base64 data URL，可选
  createdAt: string;
  lastLoginAt: string | null;
}

export interface Family {
  familyId: string;
  familyName: string;
  lifecycleStage: LifecycleStage | null;
  monthlyIncomeTarget: number | null;
  monthlySavingTarget: number | null;
  ownerUserId: string;
  createdAt: string;
}

export interface HouseholdMember {
  memberId: string;
  familyId: string;
  userId: string;
  name: string;
  role: MemberRole;
  incomeShareRatio: number | null;
  permissionLevel: PermissionLevel;
  joinedAt: string;
}

export interface LedgerData {
  users: User[];
  families: Family[];
  members: HouseholdMember[];
  records: AllocationRecord[];
  assets: Account[];
  products: Product[];
  holdings: Holding[];
  snapshots: AccountSnapshot[];
}

// 当前登录上下文（前端使用，由 /api/auth/me 返回）
export interface AuthContext {
  user: Pick<User, 'userId' | 'username' | 'avatar' | 'createdAt' | 'lastLoginAt'>;
  family: Family;
  member: HouseholdMember;
}
