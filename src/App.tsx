import React, { useState, useEffect, useMemo } from 'react';
import {
  LineChart, Line, ResponsiveContainer, Tooltip
} from 'recharts';
import {
  TrendingUp, History, PlusCircle, Check, X, ArrowUpRight, ChevronRight,
  TrendingDown, Wallet, PiggyBank, BarChart2, Lightbulb, LogOut, UserCircle, Crown
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format, parseISO } from 'date-fns';
import { zhCN } from 'date-fns/locale';
import { cn, formatCurrency } from './lib/utils';
import { LedgerData, Account, Product, Holding, AuthContext } from './types';
import { useAuth, logout, authFetch } from './lib/auth';
import { Avatar } from './lib/avatar';
import LoginPage from './pages/LoginPage';
import AccountCenter from './pages/AccountCenter';

type ActiveKpi = 'assets' | 'operations' | 'savings' | 'investment';
type ViewKey = string; // '联合' 或 任一 HouseholdMember.name

const StatCard = ({ title, value, subtext, trend, active, onClick, gainColor }: any) => (
  <div
    onClick={onClick}
    className={cn(
      "ledger-card flex flex-col gap-4 transition-all",
      onClick ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_8px_32px_rgba(0,0,0,0.08)]" : "ledger-card-hover",
      active ? "ring-2 ring-ledger-fg/20 shadow-[0_8px_32px_rgba(0,0,0,0.08)]" : ""
    )}
  >
    <span className="text-[11px] tracking-[0.08em] text-ledger-muted font-medium">{title}</span>
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-4">
        <span className={cn("font-mono font-medium text-2xl tracking-tight", gainColor ? "text-[#C0392B]" : "text-ledger-fg")}>{value}</span>
        {trend !== undefined && (
          <span className={cn(
            "text-[10px] font-mono px-2 py-0.5 rounded-lg flex items-center gap-1 shrink-0",
            trend >= 0 ? "text-emerald-700 bg-emerald-50" : "text-rose-700 bg-rose-50"
          )}>
            {trend >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
            {Math.abs(trend)}%
          </span>
        )}
      </div>
      <p className="text-[11px] text-ledger-muted leading-relaxed mt-1">{subtext}</p>
    </div>
    {active && <div className="h-0.5 bg-ledger-fg rounded-full mt-1" />}
  </div>
);

const Illustration = ({ type }: { type: 'mountain' | 'leaf' | 'abstract' }) => (
  <div className="absolute opacity-[0.03] pointer-events-none">
    {type === 'mountain' && (
      <svg width="300" height="150" viewBox="0 0 100 50">
        <path d="M0 45 L20 15 L35 30 L55 5 L75 25 L90 10 L100 45 Z" fill="none" stroke="currentColor" strokeWidth="0.2" />
      </svg>
    )}
    {type === 'leaf' && (
      <svg width="240" height="240" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" strokeWidth="0.1" strokeDasharray="4 2" />
        <path d="M50 85 C65 65 65 35 50 15 C35 35 35 65 50 85" fill="none" stroke="currentColor" strokeWidth="0.3" />
      </svg>
    )}
    {type === 'abstract' && (
      <svg width="220" height="220" viewBox="0 0 100 100">
        <path d="M10 10 L90 10 L90 90 L10 90 Z" fill="none" stroke="currentColor" strokeWidth="0.1" />
        <path d="M20 20 L80 20 L80 80 L20 80 Z" fill="none" stroke="currentColor" strokeWidth="0.2" />
        <circle cx="50" cy="50" r="5" fill="currentColor" opacity="0.5" />
      </svg>
    )}
  </div>
);

const Modal = ({ isOpen, onClose, title, children }: any) => (
  <AnimatePresence>
    {isOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={onClose} className="absolute inset-0 bg-slate-900/10 backdrop-blur-sm" />
        <motion.div initial={{ opacity: 0, scale: 0.98, y: 20 }} animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 20 }}
          className="relative w-full max-w-2xl bg-white rounded-2xl p-8 shadow-[0_16px_48px_-8px_rgba(0,0,0,0.12)] border border-ledger-border">
          <div className="flex justify-between items-center mb-8">
            <h2 className="font-serif italic text-xl text-ledger-fg">{title}</h2>
            <button onClick={onClose} className="p-2.5 bg-ledger-bg hover:bg-slate-100 transition-colors rounded-full text-ledger-muted">
              <X size={18} strokeWidth={2} />
            </button>
          </div>
          <div className="max-h-[70vh] overflow-y-auto px-1 custom-scrollbar">{children}</div>
        </motion.div>
      </div>
    )}
  </AnimatePresence>
);

export default function App() {
  const { state, refresh, setState } = useAuth();
  const [view, setView] = useState<'main' | 'account'>('main');

  if (state.status === 'loading') {
    return (
      <div className="min-h-screen bg-ledger-bg flex items-center justify-center">
        <p className="text-ledger-muted text-sm tracking-widest">加载中…</p>
      </div>
    );
  }

  if (state.status === 'unauthenticated') {
    return <LoginPage onLoggedIn={() => refresh()} />;
  }

  if (view === 'account') {
    return (
      <AccountCenter
        context={state.context}
        onBack={() => setView('main')}
        onContextChange={(next) => setState({ status: 'authenticated', context: next })}
        onLoggedOut={() => { setView('main'); refresh(); }}
      />
    );
  }

  return <Ledger context={state.context} onOpenAccount={() => setView('account')} onLoggedOut={() => refresh()} />;
}

function Ledger({ context, onOpenAccount, onLoggedOut }: { context: AuthContext; onOpenAccount: () => void; onLoggedOut: () => void }) {
  const [data, setData] = useState<LedgerData>({ users: [], families: [], members: [], records: [], assets: [], products: [], holdings: [], snapshots: [] });
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<ViewKey>('联合');
  const [activeKpi, setActiveKpi] = useState<ActiveKpi>('assets');
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [entryTab, setEntryTab] = useState<'income' | 'assets' | 'investment'>('income');

  const [newEntry, setNewEntry] = useState({
    month: format(new Date(), 'yyyy-MM'),
    incomeRun: 0,
    incomeNing: 0,
    owner: '联合' as ViewKey,
    allocations: [] as { accountName: string; amount: number }[],
    investmentIncome: 0,
    investmentIncomeNote: '',
  });

  const fetchData = async () => {
    try {
      const res = await authFetch('/api/ledger');
      if (res.status === 401) { onLoggedOut(); return; }
      const json = await res.json();
      // 防御性默认值，兼容旧数据格式
      const normalized: LedgerData = {
        users: json.users ?? [],
        families: json.families ?? [],
        members: json.members ?? [],
        records: json.records ?? [],
        assets: json.assets ?? [],
        products: json.products ?? [],
        holdings: json.holdings ?? [],
        snapshots: json.snapshots ?? [],
      };
      setData(normalized);
      if (normalized.assets.length > 0) {
        setNewEntry(prev => ({
          ...prev,
          allocations: normalized.assets.map((a: Account) => ({ accountName: a.name, amount: 0 }))
        }));
      }
    } catch (e) {
      console.error("Fetch failed", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  // 从 members 推导：家主成员名 → incomeRun（家主收入），配偶 → incomeNing
  // 这样网页里所有"润 · ..."、"宁 · ..."的文案都改为动态读取，无硬编码
  const ownerName = useMemo(() => {
    const m = data.members.find(m => m.permissionLevel === 'owner');
    return m?.name ?? '';
  }, [data.members]);

  const spouseName = useMemo(() => {
    const m = data.members.find(m => m.permissionLevel !== 'owner');
    return m?.name ?? '';
  }, [data.members]);

  const filteredAssets = useMemo(() => {
    if (activeView === '联合') return data.assets;
    return data.assets.filter(a => a.owner === activeView);
  }, [data.assets, activeView]);

  const filteredRecords = useMemo(() => {
    if (activeView === '联合') return data.records;
    return data.records.filter(r => r.owner === activeView || r.owner === '联合');
  }, [data.records, activeView]);

  const totalAssets = useMemo(() =>
    filteredAssets.filter(a => a.category === 'savings' || a.category === 'fund')
      .reduce((sum, a) => sum + (a.balance ?? 0), 0),
  [filteredAssets]);

  const latestRecord = useMemo(() =>
    [...filteredRecords].sort((a, b) => b.month.localeCompare(a.month))[0],
  [filteredRecords]);

  // 视角切换：联合 / 家主 / 配偶（具体名字从 members 动态读取，但 owner 字段仍用现有字符串"润"/"宁"等）
  // 收入来源：家主 = incomeRun（数据来自 record.incomeRun，与"家主"语义绑定）
  // 宁视角收入 = 宁工资 + 润转入（transfer 是宁的收入）
  // 家庭视角 transfer 内部抵消，不计入
  const monthlyIncome = useMemo(() => {
    if (!latestRecord) return 0;
    if (activeView === '联合') return latestRecord.incomeRun + latestRecord.incomeNing;
    if (activeView === ownerName) return latestRecord.incomeRun;
    // 配偶：工资 + 转入
    const transferIn = latestRecord.allocations.filter(a => a.type === 'transfer').reduce((s, a) => s + a.amount, 0);
    return latestRecord.incomeNing + transferIn;
  }, [latestRecord, activeView, ownerName]);

  // 按视角过滤支出：润只算润名下cashflow账户的支出，宁同理，联合全部
  // transfer 在子账视角下：润的 transfer 算润的支出（钱已转出），宁不产生 transfer
  const viewExpenseAccountNames = useMemo(() => {
    if (activeView === '联合') return null; // null = 不过滤
    return new Set(data.assets.filter(a => a.owner === activeView && a.category === 'cashflow').map(a => a.name));
  }, [activeView, data.assets]);

  const monthlyExpense = useMemo(() => {
    if (!latestRecord) return 0;
    const expenseSum = latestRecord.allocations
      .filter(a => a.type === 'expense' && (viewExpenseAccountNames === null || viewExpenseAccountNames.has(a.accountName)))
      .reduce((sum, a) => sum + a.amount, 0);
    // 子账视角：transfer 算该视角的支出（内部转账已流出）
    const transferSum = activeView === '联合' ? 0
      : latestRecord.allocations.filter(a => a.type === 'transfer').reduce((sum, a) => sum + a.amount, 0);
    return expenseSum + transferSum;
  }, [latestRecord, viewExpenseAccountNames, activeView]);

  const monthlyBalance = useMemo(() => monthlyIncome - monthlyExpense, [monthlyIncome, monthlyExpense]);
  const balanceRate = useMemo(() => monthlyIncome === 0 ? 0 : Math.round((monthlyBalance / monthlyIncome) * 100), [monthlyBalance, monthlyIncome]);

  // KPI-3: 本月储蓄（按视角过滤，子账只算自己工资产生的储蓄，不含转账）
  const monthlySavings = useMemo(() => {
    if (!latestRecord) return 0;
    if (activeView === '联合') {
      return latestRecord.allocations
        .filter(a => a.type === 'save')
        .reduce((sum, a) => sum + a.amount, 0);
    }
    // 子账视角：只算流向该视角名下账户的 save 类分配
    const ownerAccountNames = new Set(
      data.assets.filter(a => a.owner === activeView && (a.category === 'savings' || a.category === 'fund')).map(a => a.name)
    );
    return latestRecord.allocations
      .filter(a => a.type === 'save' && ownerAccountNames.has(a.accountName))
      .reduce((sum, a) => sum + a.amount, 0);
  }, [latestRecord, activeView, data.assets]);

  const monthlySavingsGrowth = useMemo(() => {
    const sorted = [...filteredRecords].sort((a, b) => b.month.localeCompare(a.month));
    if (sorted.length < 2) return undefined;
    const calcSavings = (r: typeof sorted[0]) => {
      if (activeView === '联合') return r.allocations.filter(a => a.type === 'save').reduce((s, a) => s + a.amount, 0);
      const names = new Set(data.assets.filter(a => a.owner === activeView && (a.category === 'savings' || a.category === 'fund')).map(a => a.name));
      return r.allocations.filter(a => a.type === 'save' && names.has(a.accountName)).reduce((s, a) => s + a.amount, 0);
    };
    const cur = calcSavings(sorted[0]);
    const prev = calcSavings(sorted[1]);
    if (prev === 0) return undefined;
    return Number(((cur - prev) / prev * 100).toFixed(1));
  }, [filteredRecords, activeView, data.assets]);

  const savingsRate = useMemo(() => monthlyIncome === 0 ? 0 : Math.round((monthlySavings / monthlyIncome) * 100), [monthlySavings, monthlyIncome]);

  // 趋势图
  const savingsAccountNames = useMemo(() =>
    new Set(data.assets.filter(a => a.category === 'savings' || a.category === 'fund').map(a => a.name)),
  [data.assets]);

  // 资产存量趋势（KPI-1）
  const cumulativeChartData = useMemo(() => {
    if (filteredRecords.length === 0) return [];
    const records = [...filteredRecords].sort((a, b) => a.month.localeCompare(b.month));
    const currentTotal = filteredAssets
      .filter(a => (a.category === 'savings' || a.category === 'fund') && a.balance !== null)
      .reduce((sum, a) => sum + (a.balance ?? 0), 0);
    const monthlyMap = new Map<string, number>();
    for (const r of records) {
      const saved = r.allocations.filter(a => savingsAccountNames.has(a.accountName)).reduce((s, a) => s + a.amount, 0);
      monthlyMap.set(r.month, saved);
    }
    const sortedMonths = [...monthlyMap.keys()].sort();
    const balanceMap = new Map<string, number>();
    let running = currentTotal;
    for (let i = sortedMonths.length - 1; i >= 0; i--) {
      balanceMap.set(sortedMonths[i], running);
      if (i > 0) running -= (monthlyMap.get(sortedMonths[i]) ?? 0);
    }
    return sortedMonths.map(month => ({
      month: format(parseISO(month + '-01'), 'M月', { locale: zhCN }),
      value: balanceMap.get(month) ?? null,
    }));
  }, [filteredRecords, filteredAssets, savingsAccountNames]);

  // 月结余趋势（KPI-2）
  const balanceChartData = useMemo(() => {
    return [...filteredRecords].sort((a, b) => a.month.localeCompare(b.month)).map(r => {
      const transferAmount = r.allocations.filter(a => a.type === 'transfer').reduce((s, a) => s + a.amount, 0);
      const inc = activeView === '联合' ? r.incomeRun + r.incomeNing
        : activeView === ownerName ? r.incomeRun
        : r.incomeNing + transferAmount; // 配偶：工资 + 转入
      const ownerExpenseNames = activeView === '联合' ? null
        : new Set(data.assets.filter(a => a.owner === activeView && a.category === 'cashflow').map(a => a.name));
      const expenseSum = r.allocations.filter(a => a.type === 'expense' && (ownerExpenseNames === null || ownerExpenseNames.has(a.accountName))).reduce((s, a) => s + a.amount, 0);
      const transferOut = activeView === ownerName ? transferAmount : 0; // 家主：转账算支出
      return { month: format(parseISO(r.month + '-01'), 'M月', { locale: zhCN }), value: inc - expenseSum - transferOut };
    });
  }, [filteredRecords, activeView, data.assets, ownerName]);

  // 月储蓄趋势（KPI-3）
  const savingsChartData = useMemo(() => {
    const ownerSavingsNames = activeView === '联合' ? null
      : new Set(data.assets.filter(a => a.owner === activeView && (a.category === 'savings' || a.category === 'fund')).map(a => a.name));
    return [...filteredRecords].sort((a, b) => a.month.localeCompare(b.month)).map(r => ({
      month: format(parseISO(r.month + '-01'), 'M月', { locale: zhCN }),
      value: r.allocations.filter(a => a.type === 'save' && (ownerSavingsNames === null || ownerSavingsNames.has(a.accountName))).reduce((s, a) => s + a.amount, 0),
    }));
  }, [filteredRecords, activeView, data.assets]);

  const monthlyGrowth = useMemo(() => {
    const d = cumulativeChartData.filter(x => x.value !== null);
    if (d.length < 2) return 0;
    const cur = d[d.length - 1].value!;
    const prev = d[d.length - 2].value!;
    if (prev === 0) return 0;
    return Number(((cur - prev) / prev * 100).toFixed(1));
  }, [cumulativeChartData]);

  // 年度累计储蓄
  const yearlySavings = useMemo(() => {
    return filteredRecords.reduce((sum, r) => {
      if (activeView === '联合') return sum + r.allocations.filter(a => a.type === 'save').reduce((s, a) => s + a.amount, 0);
      const names = new Set(data.assets.filter(a => a.owner === activeView && (a.category === 'savings' || a.category === 'fund')).map(a => a.name));
      return sum + r.allocations.filter(a => a.type === 'save' && names.has(a.accountName)).reduce((s, a) => s + a.amount, 0);
    }, 0);
  }, [filteredRecords, activeView, data.assets]);

  const avgMonthlySavings = useMemo(() =>
    filteredRecords.length === 0 ? 0 : Math.round(yearlySavings / filteredRecords.length),
  [yearlySavings, filteredRecords]);

  // ── 理财模块计算（T-15/T-19）──────────────────────────────────────
  // 问题5：按视角过滤持仓（holding.owner 或账户 owner）
  const activeHoldings = useMemo(() => {
    const all = data.holdings.filter(h => h.status === 'active');
    if (activeView === '联合') return all;
    return all.filter(h => {
      const owner = h.owner ?? data.assets.find(a => a.name === h.accountName)?.owner;
      return owner === activeView;
    });
  }, [data.holdings, data.assets, activeView]);

  // 账面总收益
  const totalInvestmentGain = useMemo(() =>
    activeHoldings.reduce((s, h) => s + (h.currentAmount - h.costAmount), 0),
  [activeHoldings]);

  // 总本金
  const totalInvestmentCost = useMemo(() =>
    activeHoldings.reduce((s, h) => s + h.costAmount, 0),
  [activeHoldings]);

  // 综合预期年化（加权平均）
  const weightedExpectedRate = useMemo(() => {
    const totalAmt = activeHoldings.reduce((s, h) => s + h.currentAmount, 0);
    if (totalAmt === 0) return null;
    let weighted = 0;
    let hasAny = false;
    for (const h of activeHoldings) {
      const product = data.products.find(p => p.productId === h.productId);
      if (product?.expectedRate != null) {
        weighted += (h.currentAmount / totalAmt) * product.expectedRate;
        hasAny = true;
      }
    }
    return hasAny ? Number(weighted.toFixed(2)) : null;
  }, [activeHoldings, data.products]);

  // 数据截至时间（最新的 lastSyncedAt）
  const latestSyncDate = useMemo(() => {
    if (activeHoldings.length === 0) return null;
    return activeHoldings.reduce((latest, h) =>
      h.lastSyncedAt > latest ? h.lastSyncedAt : latest,
      activeHoldings[0].lastSyncedAt
    );
  }, [activeHoldings]);

  // 是否数据过期（超过6个月）
  const isInvestmentStale = useMemo(() => {
    if (!latestSyncDate) return false;
    const diffDays = (Date.now() - new Date(latestSyncDate).getTime()) / (1000 * 60 * 60 * 24);
    return diffDays > 180;
  }, [latestSyncDate]);

  // 账户级加权预期年化（用于收益率分布图）
  const accountRates = useMemo(() => {
    const holdingAccounts = data.assets.filter(a => a.hasHolding);
    return holdingAccounts.map(acc => {
      const accHoldings = activeHoldings.filter(h => h.accountName === acc.name);
      const totalAmt = accHoldings.reduce((s, h) => s + h.currentAmount, 0);
      const gain = accHoldings.reduce((s, h) => s + (h.currentAmount - h.costAmount), 0);
      const cost = accHoldings.reduce((s, h) => s + h.costAmount, 0);
      let rate: number | null = null;
      if (totalAmt > 0) {
        let w = 0;
        let hasRate = false;
        for (const h of accHoldings) {
          const product = data.products.find(p => p.productId === h.productId);
          if (product?.expectedRate != null) { w += (h.currentAmount / totalAmt) * product.expectedRate; hasRate = true; }
        }
        if (hasRate) rate = Number(w.toFixed(2));
      }
      return { name: acc.name, gain, cost, totalAmt, rate };
    }).filter(a => a.totalAmt > 0 || a.cost > 0);
  }, [data.assets, activeHoldings, data.products]);

  // 同步提醒：超过90天未同步的账户
  const staleSyncAccounts = useMemo(() => {
    return data.assets.filter(a => a.hasHolding).map(acc => {
      const accHoldings = data.holdings.filter(h => h.accountName === acc.name && h.status === 'active');
      if (accHoldings.length === 0) return null;
      const latest = accHoldings.reduce((l, h) => h.lastSyncedAt > l ? h.lastSyncedAt : l, accHoldings[0].lastSyncedAt);
      const days = Math.floor((Date.now() - new Date(latest).getTime()) / (1000 * 60 * 60 * 24));
      return { name: acc.name, days, lastSync: latest };
    }).filter(Boolean).sort((a, b) => b!.days - a!.days) as { name: string; days: number; lastSync: string }[];
  }, [data.assets, data.holdings]);

  const daysSinceLastSync = staleSyncAccounts.length > 0 ? staleSyncAccounts[0].days : 0;

  // 问题4：理财收益趋势图（按 syncMonth 聚合 snapshots 的 gainAmount）
  const investmentChartData = useMemo(() => {
    if (data.snapshots.length === 0) return [];
    const monthMap = new Map<string, number>();
    for (const snap of data.snapshots) {
      const month = snap.syncMonth ?? snap.snapshotDate?.slice(0, 7);
      if (!month) continue;
      // 同月多账户累加
      monthMap.set(month, (monthMap.get(month) ?? 0) + (snap.gainAmount ?? (snap.totalAmount - 0)));
    }
    return [...monthMap.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, gain]) => ({
      month: format(parseISO(month + '-01'), 'M月', { locale: zhCN }),
      value: gain,
    }));
  }, [data.snapshots]);

  // activeChartData 扩展支持 investment
  const activeChartData = activeKpi === 'assets' ? cumulativeChartData
    : activeKpi === 'operations' ? balanceChartData
    : activeKpi === 'savings' ? savingsChartData
    : investmentChartData;
  const activeChartLabel = activeKpi === 'assets' ? '储蓄资产' : activeKpi === 'operations' ? '月结余' : activeKpi === 'savings' ? '月储蓄' : '理财收益';
  const activeChartValue = activeKpi === 'assets' ? totalAssets : activeKpi === 'operations' ? monthlyBalance : activeKpi === 'savings' ? monthlySavings : totalInvestmentGain;

  // ── 理财管理 Modal 状态 ──────────────────────────────────────────
  const [expandedAccount, setExpandedAccount] = useState<string | null>(null);
  const [showHoldingForm, setShowHoldingForm] = useState<{ accountName: string; holding?: Holding } | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [syncAmounts, setSyncAmounts] = useState<Record<string, number>>({});

  const [holdingForm, setHoldingForm] = useState({
    productId: '',
    currentAmount: 0,
    costAmount: 0,
    note: '',
    owner: '' as ViewKey | '',
    syncMonth: format(new Date(), 'yyyy-MM'),
    // 产品可编辑字段（编辑持仓时同步更新产品）
    productName: '',
    productType: '活期' as Product['type'],
    productExpectedRate: '' as string | number,
    productLiquidity: '随时可取' as Product['liquidity'],
  });

  const [productForm, setProductForm] = useState({
    name: '',
    type: '活期' as Product['type'],
    expectedRate: '' as string | number,
    liquidity: '随时可取' as Product['liquidity'],
  });

  useEffect(() => {
    const amounts: Record<string, number> = {};
    activeHoldings.forEach(h => { amounts[h.holdingId] = h.currentAmount; });
    setSyncAmounts(amounts);
  }, [activeHoldings]);

  const handleToggleHolding = async (accountName: string, hasHolding: boolean) => {
    await authFetch('/api/ledger/assets/holding-toggle', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: accountName, hasHolding }),
    });
    await fetchData();
  };

  const handleSaveProduct = async (): Promise<string> => {
    const productId = `prod-${Date.now()}`;
    const product: Product = {
      productId,
      name: productForm.name,
      type: productForm.type,
      expectedRate: productForm.expectedRate === '' ? null : Number(productForm.expectedRate),
      liquidity: productForm.liquidity,
    };
    await authFetch('/api/ledger/products', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(product),
    });
    await fetchData();
    setShowProductForm(false);
    setProductForm({ name: '', type: '活期', expectedRate: '', liquidity: '随时可取' });
    return productId;
  };

  const handleSaveHolding = async () => {
    if (!showHoldingForm) return;
    const accOwner = data.assets.find(a => a.name === showHoldingForm.accountName)?.owner ?? '联合';
    const holding: Holding = {
      holdingId: showHoldingForm.holding?.holdingId ?? `hold-${Date.now()}`,
      accountName: showHoldingForm.accountName,
      productId: holdingForm.productId,
      currentAmount: Number(holdingForm.currentAmount),
      costAmount: Number(holdingForm.costAmount),
      lastSyncedAt: holdingForm.syncMonth + '-01',
      syncMonth: holdingForm.syncMonth,
      owner: (holdingForm.owner || accOwner) as ViewKey,
      note: holdingForm.note,
      status: 'active',
    };
    await authFetch('/api/ledger/holdings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(holding),
    });
    // 同步更新产品信息（问题1：产品可编辑）
    if (holdingForm.productId && holdingForm.productName) {
      const updatedProduct: Product = {
        productId: holdingForm.productId,
        name: holdingForm.productName,
        type: holdingForm.productType,
        expectedRate: holdingForm.productExpectedRate === '' ? null : Number(holdingForm.productExpectedRate),
        liquidity: holdingForm.productLiquidity,
      };
      await authFetch('/api/ledger/products', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedProduct),
      });
    }
    await fetchData();
    setShowHoldingForm(null);
    setHoldingForm({ productId: '', currentAmount: 0, costAmount: 0, note: '', owner: '', syncMonth: format(new Date(), 'yyyy-MM'), productName: '', productType: '活期', productExpectedRate: '', productLiquidity: '随时可取' });
  };

  const handleClearHolding = async (holdingId: string) => {
    await authFetch('/api/ledger/holdings/clear', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ holdingId }),
    });
    await fetchData();
  };

  const [syncMonth, setSyncMonth] = useState(format(new Date(), 'yyyy-MM'));

  const handleQuickSync = async () => {
    const updates = Object.entries(syncAmounts).map(([holdingId, currentAmount]) => ({
      holdingId, currentAmount, syncMonth,
    }));
    await authFetch('/api/ledger/sync', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ updates }),
    });
    await fetchData();
  };


  const systemSuggestions = useMemo(() => {
    const tips: string[] = [];
    if (savingsRate < 30) tips.push(`本月储蓄率 ${savingsRate}%，低于建议的 30%，可考虑减少非必要支出。`);
    if (savingsRate >= 50) tips.push(`本月储蓄率 ${savingsRate}%，表现优秀，继续保持！`);
    const nearGoal = data.assets.find(a => a.targetBalance && a.balance !== null && a.balance / a.targetBalance >= 0.9 && a.balance < a.targetBalance);
    if (nearGoal) tips.push(`${nearGoal.name} 已达目标的 ${Math.round((nearGoal.balance! / nearGoal.targetBalance!) * 100)}%，即将完成！`);
    const overGoal = data.assets.find(a => a.targetBalance && a.balance !== null && a.balance >= a.targetBalance);
    if (overGoal) tips.push(`${overGoal.name} 已超额完成目标，可考虑调整目标或转移至其他账户。`);
    return tips.slice(0, 3);
  }, [data.assets, savingsRate]);

  // 提交月度记录
  const handleSubmitEntry = async () => {
    try {
      const allocations = newEntry.allocations.filter(a => a.amount > 0).map(a => ({
        accountName: a.accountName,
        amount: Number(a.amount),
        type: 'expense',
      }));
      // 理财收益到账：追加一条 type=income, category=理财收益 的分配
      if (newEntry.investmentIncome > 0) {
        allocations.push({
          accountName: newEntry.investmentIncomeNote || '理财收益到账',
          amount: Number(newEntry.investmentIncome),
          type: 'income',
          category: '理财收益',
        } as any);
      }
      await authFetch('/api/ledger/record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: newEntry.month,
          month: newEntry.month,
          incomeRun: Number(newEntry.incomeRun),
          incomeNing: Number(newEntry.incomeNing),
          owner: newEntry.owner,
          allocations,
          createdAt: new Date().toISOString(),
        }),
      });
      await fetchData();
      setShowEntryModal(false);
      setNewEntry(p => ({ ...p, investmentIncome: 0, investmentIncomeNote: '' }));
    } catch (e) { console.error(e); }
  };

  // 提交余额更新
  const handleUpdateAssets = async (updates: { name: string; balance: number | null }[]) => {
    try {
      await authFetch('/api/ledger/assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      await fetchData();
      setShowEntryModal(false);
    } catch (e) { console.error(e); }
  };

  const [assetUpdates, setAssetUpdates] = useState<{ name: string; balance: number | null }[]>([]);
  useEffect(() => {
    setAssetUpdates(data.assets.map(a => ({ name: a.name, balance: a.balance })));
  }, [data.assets]);

  const categoryLabel = (cat: string) => {
    if (cat === 'savings') return '储蓄';
    if (cat === 'fund') return '消费基金';
    if (cat === 'cashflow') return '现金流';
    if (cat === 'debt') return '负债';
    return cat;
  };

  if (loading) return (
    <div className="min-h-screen bg-ledger-bg flex items-center justify-center">
      <p className="text-ledger-muted text-sm tracking-widest">加载中…</p>
    </div>
  );

  const categories = {
    savings: filteredAssets.filter(a => a.category === 'savings'),
    fund: filteredAssets.filter(a => a.category === 'fund'),
    cashflow: filteredAssets.filter(a => a.category === 'cashflow'),
    debt: filteredAssets.filter(a => a.category === 'debt'),
  };

  const goalAccounts = filteredAssets.filter(a => a.targetBalance && a.balance !== null);

  return (
    <div className="min-h-screen bg-ledger-bg">
      <div className="max-w-5xl mx-auto px-6 py-12 space-y-16">

        {/* Header */}
        <header className="flex items-start justify-between">
          <div className="space-y-1">
            <h1 className="font-serif italic text-3xl text-ledger-fg tracking-tight">{context.family.familyName}</h1>
            <p className="text-[12px] text-ledger-muted tracking-wide">
              {data.members.map(m => m.name).join(' & ')} · {format(new Date(), 'yyyy')}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={() => setShowHistory(true)}
              className="flex items-center gap-2 px-4 py-2.5 text-[12px] text-ledger-muted hover:text-ledger-fg border border-ledger-border rounded-xl bg-white hover:bg-ledger-bg transition-all">
              <History size={14} /> 历史记录
            </button>
            <button onClick={() => setShowEntryModal(true)}
              className="flex items-center gap-2 px-4 py-2.5 text-[12px] text-white bg-ledger-fg rounded-xl hover:bg-ledger-fg/90 transition-all">
              <PlusCircle size={14} /> 记一笔
            </button>
            {/* T-27 顶栏账号入口 */}
            <div className="relative">
              <button
                onClick={() => setShowAccountMenu(s => !s)}
                className="flex items-center gap-2 px-3 py-2 text-[12px] text-ledger-fg border border-ledger-border rounded-xl bg-white hover:bg-ledger-bg transition-all"
              >
                <Avatar name={context.member.name} src={context.user.avatar} size={24} />
                <span>{context.member.name}</span>
                {context.member.permissionLevel === 'owner' && <Crown size={12} className="text-amber-500" />}
              </button>
              {showAccountMenu && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setShowAccountMenu(false)} />
                  <div className="absolute right-0 top-full mt-2 w-44 bg-white border border-ledger-border rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.08)] z-40 py-1.5">
                    <button
                      onClick={() => { setShowAccountMenu(false); onOpenAccount(); }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-[12px] text-ledger-fg hover:bg-ledger-bg text-left"
                    >
                      <UserCircle size={14} /> 账户中心
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* T-28 视角切换（动态从 HouseholdMember 读取） */}
        <div className="flex gap-2">
          {(['联合', ...data.members.map(m => m.name)] as ViewKey[]).map(v => (
            <button key={v} onClick={() => setActiveView(v)}
              className={cn(
                "px-4 py-1.5 text-[12px] rounded-full border transition-all",
                activeView === v
                  ? "bg-ledger-fg text-white border-ledger-fg"
                  : "bg-white text-ledger-muted border-ledger-border hover:border-ledger-fg/30"
              )}>
              {v === '联合' ? '家庭总账' : `${v}的账户`}
            </button>
          ))}
        </div>

        {/* 01 财务概览 */}
        <section>
          <h2 className="ledger-section-title">01 财务概览</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard
              title="家庭储蓄资产"
              value={formatCurrency(totalAssets)}
              subtext={`储蓄+基金账户余额合计`}
              trend={monthlyGrowth !== 0 ? monthlyGrowth : undefined}
              active={activeKpi === 'assets'}
              onClick={() => setActiveKpi('assets')}
            />
            <StatCard
              title="本月结余"
              value={formatCurrency(monthlyBalance)}
              subtext={`结余率 ${balanceRate}%`}
              active={activeKpi === 'operations'}
              onClick={() => setActiveKpi('operations')}
            />
            <StatCard
              title="本月储蓄金额"
              value={formatCurrency(monthlySavings)}
              subtext={`储蓄率 ${savingsRate}%`}
              trend={monthlySavingsGrowth}
              active={activeKpi === 'savings'}
              onClick={() => setActiveKpi('savings')}
            />
            <StatCard
              title="理财收益"
              value={activeHoldings.length === 0 ? '—' : (isInvestmentStale ? '数据较旧' : (totalInvestmentGain >= 0 ? '+' : '') + formatCurrency(totalInvestmentGain))}
              subtext={activeHoldings.length === 0
                ? '点击配置理财账户'
                : `本金 ${formatCurrency(totalInvestmentCost)}${weightedExpectedRate != null ? ` · 预期年化 ${weightedExpectedRate}%` : ''}`}
              active={activeKpi === 'investment'}
              onClick={() => setActiveKpi('investment')}
              gainColor={activeHoldings.length > 0 && !isInvestmentStale}
            />
          </div>
        </section>

        {/* KPI 展开区 */}
        <AnimatePresence mode="wait">

          {/* KPI-1: 资产配置与构成 */}
          {activeKpi === 'assets' && (
            <motion.section key="assets"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}>
              <h2 className="ledger-section-title">02 资产配置与构成</h2>
              <div className="grid md:grid-cols-2 gap-6">
                {/* 账户列表 */}
                <div className="ledger-card space-y-6 relative overflow-hidden">
                  <Illustration type="leaf" />
                  {(['savings', 'fund', 'cashflow', 'debt'] as const).map(cat => {
                    const accs = categories[cat];
                    if (accs.length === 0) return null;
                    const labels: Record<string, string> = { savings: '储蓄账户', fund: '消费基金', cashflow: '现金流账户', debt: '负债账户' };
                    return (
                      <div key={cat}>
                        <p className="text-[10px] tracking-[0.12em] text-ledger-muted mb-3 font-medium">{labels[cat]}</p>
                        <div className="space-y-2">
                          {accs.map(acc => (
                            <div key={acc.name} className="flex items-center justify-between py-2 border-b border-ledger-border last:border-0">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] text-ledger-muted">{acc.owner}</span>
                                <span className="text-[13px] text-ledger-fg">{acc.name}</span>
                              </div>
                              <span className="font-mono text-[13px] text-ledger-fg">{formatCurrency(acc.balance)}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 年度目标进度 */}
                <div className="ledger-card space-y-6 relative overflow-hidden">
                  <Illustration type="mountain" />
                  <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">03 账户年度目标</p>
                  {goalAccounts.length === 0 ? (
                    <p className="text-[12px] text-ledger-muted">暂无目标账户</p>
                  ) : (
                    <div className="space-y-5">
                      {goalAccounts.map(acc => {
                        const pct = Math.min(100, Math.round((acc.balance! / acc.targetBalance!) * 100));
                        const done = pct >= 100;
                        return (
                          <div key={acc.name} className="space-y-2">
                            <div className="flex justify-between items-baseline">
                              <span className="text-[13px] text-ledger-fg">{acc.name}</span>
                              <span className="font-mono text-[11px] text-ledger-muted">目标 {formatCurrency(acc.targetBalance ?? null)}</span>
                            </div>
                            <div className="h-1.5 bg-ledger-border rounded-full overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }} animate={{ width: `${pct}%` }}
                                transition={{ duration: 0.8, ease: 'easeOut' }}
                                className={cn("h-full rounded-full", done ? "bg-ledger-gain" : "bg-ledger-fg")}
                              />
                            </div>
                            <div className="flex justify-between">
                              <span className="font-mono text-[11px] text-ledger-muted">{formatCurrency(acc.balance)}</span>
                              <span className={cn("text-[10px] font-medium", done ? "text-ledger-gain" : "text-ledger-muted")}>
                                {done ? '已达成' : `${pct}%`}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </motion.section>
          )}

          {/* KPI-2: 月经营明细 */}
          {activeKpi === 'operations' && latestRecord && (
            <motion.section key="operations"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}>
              <h2 className="ledger-section-title">02 本月经营明细</h2>
              <div className="grid md:grid-cols-2 gap-6">
                {/* 收入来源 */}
                <div className="ledger-card space-y-5">
                  <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">收入来源</p>
                  <div className="space-y-4">
                    {(() => {
                      const transferIn = latestRecord.allocations.filter(a => a.type === 'transfer').reduce((s, a) => s + a.amount, 0);
                      const items = activeView === '联合'
                        ? [{ label: `${ownerName} · 税后工资`, amount: latestRecord.incomeRun }, { label: `${spouseName} · 税后工资`, amount: latestRecord.incomeNing }]
                        : activeView === ownerName
                          ? [{ label: `${ownerName} · 税后工资`, amount: latestRecord.incomeRun }]
                          : [{ label: `${spouseName} · 税后工资`, amount: latestRecord.incomeNing }, { label: `${ownerName}转入`, amount: transferIn }];
                      return items.map(item => {
                        const pct = monthlyIncome === 0 ? 0 : Math.round((item.amount / monthlyIncome) * 100);
                        return (
                          <div key={item.label} className="space-y-1.5">
                            <div className="flex justify-between items-baseline">
                              <span className="text-[13px] text-ledger-fg">{item.label}</span>
                              <div className="flex items-baseline gap-2">
                                {(activeView === '联合' || activeView === spouseName) && <span className="text-[11px] text-ledger-muted">{pct}%</span>}
                                <span className="font-mono text-[13px] text-ledger-fg">{formatCurrency(item.amount)}</span>
                              </div>
                            </div>
                            {(activeView === '联合' || activeView === spouseName) && (
                              <div className="h-1 bg-ledger-border rounded-full overflow-hidden">
                                <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }}
                                  transition={{ duration: 0.6, ease: 'easeOut' }}
                                  className="h-full bg-ledger-fg rounded-full" />
                              </div>
                            )}
                          </div>
                        );
                      });
                    })()}
                    <div className="flex justify-between pt-2 border-t border-ledger-border">
                      <span className="text-[12px] text-ledger-muted">合计</span>
                      <span className="font-mono text-[13px] font-medium text-ledger-fg">{formatCurrency(monthlyIncome)}</span>
                    </div>
                  </div>
                </div>

                {/* 支出明细 + 结余 */}
                <div className="ledger-card space-y-5">
                  <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">支出明细</p>
                  {(['required', 'improve', 'optional'] as const).map(level => {
                    const items = latestRecord.allocations.filter(a =>
                      a.type === 'expense' && a.necessity === level &&
                      (viewExpenseAccountNames === null || viewExpenseAccountNames.has(a.accountName))
                    );
                    if (items.length === 0) return null;
                    const levelLabel: Record<string, string> = { required: '固定支出', improve: '品质支出', optional: '可选支出' };
                    const subtotal = items.reduce((s, a) => s + a.amount, 0);
                    return (
                      <div key={level} className="space-y-2">
                        <p className="text-[10px] text-ledger-muted tracking-wide">{levelLabel[level]}</p>
                        {items.map(a => (
                          <div key={a.accountName} className="flex justify-between py-1 border-b border-ledger-border last:border-0">
                            <span className="text-[12px] text-ledger-fg">{a.accountName}</span>
                            <span className="font-mono text-[12px] text-ledger-fg">{formatCurrency(a.amount)}</span>
                          </div>
                        ))}
                        <div className="flex justify-between pt-1">
                          <span className="text-[11px] text-ledger-muted">小计</span>
                          <span className="font-mono text-[11px] text-ledger-muted">{formatCurrency(subtotal)}</span>
                        </div>
                      </div>
                    );
                  })}
                  {/* 内部转账（仅家主视角显示，转出方才有支出） */}
                  {activeView === ownerName && (() => {
                    const transfers = latestRecord.allocations.filter(a => a.type === 'transfer');
                    if (transfers.length === 0) return null;
                    const subtotal = transfers.reduce((s, a) => s + a.amount, 0);
                    return (
                      <div className="space-y-2">
                        <p className="text-[10px] text-ledger-muted tracking-wide">内部转账</p>
                        {transfers.map(a => (
                          <div key={a.accountName} className="flex justify-between py-1 border-b border-ledger-border last:border-0">
                            <span className="text-[12px] text-ledger-fg">{a.accountName}</span>
                            <span className="font-mono text-[12px] text-ledger-fg">{formatCurrency(a.amount)}</span>
                          </div>
                        ))}
                        <div className="flex justify-between pt-1">
                          <span className="text-[11px] text-ledger-muted">小计</span>
                          <span className="font-mono text-[11px] text-ledger-muted">{formatCurrency(subtotal)}</span>
                        </div>
                      </div>
                    );
                  })()}
                  <div className="flex justify-between pt-3 border-t-2 border-ledger-fg/10">
                    <div>
                      <p className="text-[13px] font-medium text-ledger-fg">月结余</p>
                      <p className="text-[11px] text-ledger-muted mt-0.5">结余率 {balanceRate}%</p>
                    </div>
                    <span className="font-mono text-xl font-medium text-ledger-gain">{formatCurrency(monthlyBalance)}</span>
                  </div>
                </div>
              </div>
            </motion.section>
          )}

          {/* KPI-3: 储蓄明细 */}
          {activeKpi === 'savings' && latestRecord && (
            <motion.section key="savings"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}>
              <h2 className="ledger-section-title">02 本月储蓄明细</h2>
              <div className="grid md:grid-cols-2 gap-6">
                {/* 各账户存入 */}
                <div className="ledger-card space-y-5">
                  <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">本月各账户存入</p>
                  <div className="space-y-2">
                    {latestRecord.allocations.filter(a => {
                      if (a.type !== 'save') return false;
                      if (activeView === '联合') return true;
                      const ownerNames = new Set(data.assets.filter(acc => acc.owner === activeView && (acc.category === 'savings' || acc.category === 'fund')).map(acc => acc.name));
                      return ownerNames.has(a.accountName);
                    }).map(a => (
                      <div key={a.accountName} className="flex justify-between py-2 border-b border-ledger-border last:border-0">
                        <div className="flex items-center gap-2">
                          <span className={cn(
                            "text-[9px] px-1.5 py-0.5 rounded font-medium",
                            a.necessity === 'required' ? "bg-slate-100 text-slate-500" :
                            a.necessity === 'improve' ? "bg-amber-50 text-amber-600" : "bg-slate-50 text-slate-400"
                          )}>
                            {a.necessity === 'required' ? '必要' : a.necessity === 'improve' ? '品质' : '可选'}
                          </span>
                          <span className="text-[13px] text-ledger-fg">{a.accountName}</span>
                        </div>
                        <span className="font-mono text-[13px] text-ledger-fg">{formatCurrency(a.amount)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between pt-2 border-t border-ledger-border">
                      <span className="text-[12px] text-ledger-muted">本月合计</span>
                      <span className="font-mono text-[13px] font-medium text-ledger-fg">{formatCurrency(monthlySavings)}</span>
                    </div>
                  </div>
                </div>

                {/* 储蓄率 + 年度累计 */}
                <div className="ledger-card space-y-6">
                  <div className="space-y-3">
                    <div className="flex justify-between items-baseline">
                      <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">储蓄率</p>
                      <span className="font-mono text-2xl font-medium text-ledger-fg">{savingsRate}%</span>
                    </div>
                    <div className="h-2 bg-ledger-border rounded-full overflow-hidden">
                      <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min(100, savingsRate)}%` }}
                        transition={{ duration: 0.8, ease: 'easeOut' }}
                        className={cn("h-full rounded-full", savingsRate >= 30 ? "bg-ledger-gain" : "bg-amber-400")} />
                    </div>
                    <div className="flex justify-between text-[11px] text-ledger-muted">
                      <span>当前 {savingsRate}%</span>
                      <span>建议目标 30%</span>
                    </div>
                  </div>

                  <div className="space-y-3 pt-4 border-t border-ledger-border">
                    <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">年度累计储蓄</p>
                    <div className="flex justify-between items-baseline">
                      <span className="font-mono text-xl font-medium text-ledger-fg">{formatCurrency(yearlySavings)}</span>
                      <div className="text-right">
                        <p className="text-[11px] text-ledger-muted">月均</p>
                        <p className="font-mono text-[13px] text-ledger-fg">{formatCurrency(avgMonthlySavings)}</p>
                      </div>
                    </div>
                    <p className="text-[11px] text-ledger-muted">共 {filteredRecords.length} 个月记录</p>
                  </div>
                </div>
              </div>
            </motion.section>
          )}

          {/* KPI-4: 理财账户详情 */}
          {activeKpi === 'investment' && (
            <motion.section key="investment"
              initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}>
              <h2 className="ledger-section-title">02 理财账户详情</h2>
              {activeHoldings.length === 0 && data.assets.filter(a => a.hasHolding).length === 0 ? (
                <div className="ledger-card flex flex-col items-center justify-center py-12 gap-4">
                  <BarChart2 size={32} className="text-ledger-muted" />
                  <p className="text-[13px] text-ledger-muted">暂无理财数据</p>
                  <p className="text-[11px] text-ledger-muted">在「记一笔 → 理财管理」中开启账户并添加持仓</p>
                  <button onClick={() => { setShowEntryModal(true); setEntryTab('investment'); }}
                    className="px-4 py-2 text-[12px] bg-ledger-fg text-white rounded-xl hover:bg-ledger-fg/90 transition-all">
                    去配置
                  </button>
                </div>
              ) : (
                <div className="grid md:grid-cols-2 gap-6">
                  {/* A. 账户概览列表 */}
                  <div className="ledger-card space-y-4">
                    <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">账户持仓概览</p>
                    {accountRates.length === 0 ? (
                      <p className="text-[12px] text-ledger-muted">暂无已开启理财的账户</p>
                    ) : (
                      <div className="space-y-1">
                        {accountRates.map(acc => (
                          <div key={acc.name}>
                            <button onClick={() => setExpandedAccount(expandedAccount === acc.name ? null : acc.name)}
                              className="w-full flex items-center justify-between py-2.5 border-b border-ledger-border hover:bg-ledger-bg/50 transition-colors px-1 rounded">
                              <span className="text-[13px] text-ledger-fg">{acc.name}</span>
                              <div className="flex items-center gap-3">
                                <span className={cn("font-mono text-[12px]", acc.gain >= 0 ? "text-[#C0392B]" : "text-[#2D7A4F]")}>
                                  {acc.gain >= 0 ? '+' : ''}{formatCurrency(acc.gain)}
                                </span>
                                {acc.rate != null && <span className="text-[11px] text-ledger-muted">{acc.rate}%</span>}
                                <ChevronRight size={12} className={cn("text-ledger-muted transition-transform", expandedAccount === acc.name ? "rotate-90" : "")} />
                              </div>
                            </button>
                            <AnimatePresence>
                              {expandedAccount === acc.name && (
                                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }}
                                  className="overflow-hidden">
                                  <div className="pl-3 py-2 space-y-2 bg-ledger-bg/30 rounded-b">
                                    {activeHoldings.filter(h => h.accountName === acc.name).map(h => {
                                      const prod = data.products.find(p => p.productId === h.productId);
                                      return (
                                        <div key={h.holdingId} className="flex justify-between items-start text-[11px] py-1">
                                          <div>
                                            <p className="text-ledger-fg">{prod?.name ?? '未知产品'}</p>
                                            <p className="text-ledger-muted">{prod?.type} · 本金 {formatCurrency(h.costAmount)} · 同步 {h.lastSyncedAt}</p>
                                          </div>
                                          <div className="text-right">
                                            <p className="font-mono text-ledger-fg">{formatCurrency(h.currentAmount)}</p>
                                            <p className={cn("font-mono", (h.currentAmount - h.costAmount) >= 0 ? "text-[#C0392B]" : "text-[#2D7A4F]")}>
                                              {(h.currentAmount - h.costAmount) >= 0 ? '+' : ''}{formatCurrency(h.currentAmount - h.costAmount)}
                                            </p>
                                          </div>
                                        </div>
                                      );
                                    })}
                                    {activeHoldings.filter(h => h.accountName === acc.name).length === 0 && (
                                      <p className="text-[11px] text-ledger-muted py-1">暂无持仓</p>
                                    )}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        ))}
                        <div className="flex justify-between pt-3 border-t border-ledger-border">
                          <span className="text-[12px] text-ledger-muted">总本金</span>
                          <span className="font-mono text-[12px] text-ledger-fg">{formatCurrency(totalInvestmentCost)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[12px] text-ledger-muted">账面总收益</span>
                          <span className={cn("font-mono text-[13px] font-medium", totalInvestmentGain >= 0 ? "text-[#C0392B]" : "text-[#2D7A4F]")}>
                            {totalInvestmentGain >= 0 ? '+' : ''}{formatCurrency(totalInvestmentGain)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* B. 收益率分布 + C. 同步提醒 */}
                  <div className="space-y-4">
                    {/* B. 收益率分布条形图 */}
                    <div className="ledger-card space-y-4">
                      <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">预期年化分布</p>
                      {accountRates.filter(a => a.rate != null).length === 0 ? (
                        <p className="text-[12px] text-ledger-muted">暂无收益率数据</p>
                      ) : (
                        <div className="space-y-3">
                          {[...accountRates].filter(a => a.rate != null).sort((a, b) => (a.rate ?? 0) - (b.rate ?? 0)).map(acc => {
                            const maxRate = Math.max(...accountRates.filter(a => a.rate != null).map(a => a.rate!));
                            const pct = maxRate === 0 ? 0 : Math.round(((acc.rate ?? 0) / maxRate) * 100);
                            return (
                              <div key={acc.name} className="space-y-1">
                                <div className="flex justify-between text-[11px]">
                                  <span className="text-ledger-fg">{acc.name}</span>
                                  <span className="font-mono text-ledger-muted">{acc.rate}%</span>
                                </div>
                                <div className="h-1.5 bg-ledger-border rounded-full overflow-hidden">
                                  <motion.div initial={{ width: 0 }} animate={{ width: `${pct}%` }}
                                    transition={{ duration: 0.6, ease: 'easeOut' }}
                                    className="h-full bg-ledger-gain rounded-full" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* C. 同步提醒 */}
                    <div className="ledger-card space-y-3">
                      <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium">同步状态</p>
                      {staleSyncAccounts.length === 0 ? (
                        <p className="text-[12px] text-ledger-muted">暂无持仓数据</p>
                      ) : (
                        <>
                          <p className="text-[12px] text-ledger-fg">距上次同步已过 <span className="font-mono font-medium">{daysSinceLastSync}</span> 天</p>
                          {staleSyncAccounts.filter(a => a.days > 90).length > 0 && (
                            <div className="space-y-1">
                              <p className="text-[11px] text-ledger-muted">建议更新：</p>
                              {staleSyncAccounts.filter(a => a.days > 90).map(a => (
                                <p key={a.name} className="text-[11px] text-amber-600">{a.name}（上次同步：{a.lastSync}）</p>
                              ))}
                            </div>
                          )}
                          <button onClick={() => { setShowEntryModal(true); setEntryTab('investment'); }}
                            className="w-full py-2 text-[12px] border border-ledger-border rounded-xl text-ledger-fg hover:bg-ledger-bg transition-all">
                            去更新 →
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </motion.section>
          )}

        </AnimatePresence>

        {/* 04 趋势图（跟随 activeKpi） */}
        <section>
          <h2 className="ledger-section-title">04 {activeChartLabel}趋势</h2>
          <div className="ledger-card">
            <div className="flex justify-between items-start mb-6">
              <div>
                <p className="text-[10px] tracking-[0.12em] text-ledger-muted font-medium mb-1">2026 年度 · {activeChartLabel}</p>
                <p className="font-mono text-2xl font-medium text-ledger-fg">{formatCurrency(activeChartValue)}</p>
              </div>
              {activeKpi === 'assets' && monthlyGrowth !== 0 && (
                <span className={cn(
                  "text-[11px] font-mono px-2.5 py-1 rounded-lg flex items-center gap-1",
                  monthlyGrowth >= 0 ? "text-emerald-700 bg-emerald-50" : "text-rose-700 bg-rose-50"
                )}>
                  {monthlyGrowth >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                  {Math.abs(monthlyGrowth)}% 月环比
                </span>
              )}
            </div>
            {activeChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={160}>
                <LineChart data={activeChartData} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                  <Tooltip
                    contentStyle={{ background: 'white', border: '1px solid rgba(0,0,0,0.08)', borderRadius: 8, fontSize: 12, fontFamily: 'DM Mono' }}
                    formatter={(v: number) => [formatCurrency(v), activeChartLabel]}
                    labelStyle={{ color: '#888', fontSize: 11 }}
                  />
                  <Line type="monotone" dataKey="value" stroke="#1A1A1A" strokeWidth={1.5}
                    dot={{ r: 3, fill: '#1A1A1A', strokeWidth: 0 }}
                    activeDot={{ r: 5, fill: '#1A1A1A', strokeWidth: 0 }}
                    connectNulls />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-40 flex items-center justify-center text-ledger-muted text-[12px]">暂无趋势数据</div>
            )}
          </div>
        </section>

        {/* 系统建议 */}
        {systemSuggestions.length > 0 && (
          <section>
            <h2 className="ledger-section-title">05 智能建议</h2>
            <div className="grid gap-3">
              {systemSuggestions.map((tip, i) => (
                <div key={i} className="ledger-card flex items-start gap-3 py-4">
                  <Lightbulb size={16} className="text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-[13px] text-ledger-fg leading-relaxed">{tip}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Footer */}
        <footer className="flex justify-between items-center pt-8 border-t border-ledger-border">
          <div>
            <p className="font-serif italic text-ledger-muted text-sm">润宁家庭账本</p>
            <p className="text-[11px] text-ledger-muted mt-1">一起把日子过得更好。</p>
          </div>
          <div className="text-right text-[11px] text-ledger-muted space-y-1">
            <p>数据本地存储 · 隐私安全</p>
            <p>最近更新：{latestRecord ? format(parseISO(latestRecord.createdAt), 'yyyy年MM月dd日') : '—'}</p>
          </div>
        </footer>

      </div>

      {/* 记一笔 Modal */}
      <Modal isOpen={showEntryModal} onClose={() => setShowEntryModal(false)} title="记一笔">
        <div className="flex gap-2 mb-6">
          {(['income', 'assets', 'investment'] as const).map(tab => (
            <button key={tab} onClick={() => setEntryTab(tab)}
              className={cn(
                "px-4 py-2 text-[12px] rounded-xl border transition-all",
                entryTab === tab ? "bg-ledger-fg text-white border-ledger-fg" : "bg-white text-ledger-muted border-ledger-border hover:border-ledger-fg/30"
              )}>
              {tab === 'income' ? '月度收入分配' : tab === 'assets' ? '手动更新余额' : '理财管理'}
            </button>
          ))}
        </div>

        {entryTab === 'income' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] text-ledger-muted mb-1.5 block">月份</label>
                <input type="month" value={newEntry.month}
                  onChange={e => setNewEntry(p => ({ ...p, month: e.target.value }))}
                  className="w-full border border-ledger-border rounded-xl px-3 py-2.5 text-[13px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" />
              </div>
              <div>
                <label className="text-[11px] text-ledger-muted mb-1.5 block">归属</label>
                <select value={newEntry.owner}
                  onChange={e => setNewEntry(p => ({ ...p, owner: e.target.value as ViewKey }))}
                  className="w-full border border-ledger-border rounded-xl px-3 py-2.5 text-[13px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                  <option value="联合">联合</option>
                  {data.members.map(m => (
                    <option key={m.memberId} value={m.name}>{m.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] text-ledger-muted mb-1.5 block">{ownerName} · 税后收入</label>
                <input type="number" value={newEntry.incomeRun || ''}
                  onChange={e => setNewEntry(p => ({ ...p, incomeRun: Number(e.target.value) }))}
                  className="w-full border border-ledger-border rounded-xl px-3 py-2.5 text-[13px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="0" />
              </div>
              <div>
                <label className="text-[11px] text-ledger-muted mb-1.5 block">{spouseName} · 税后收入</label>
                <input type="number" value={newEntry.incomeNing || ''}
                  onChange={e => setNewEntry(p => ({ ...p, incomeNing: Number(e.target.value) }))}
                  className="w-full border border-ledger-border rounded-xl px-3 py-2.5 text-[13px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="0" />
              </div>
            </div>
            <div>
              <p className="text-[11px] text-ledger-muted mb-3">各账户分配金额</p>
              <div className="space-y-2">
                {newEntry.allocations.map((alloc, i) => {
                  const acc = data.assets.find(a => a.name === alloc.accountName);
                  return (
                    <div key={alloc.accountName} className="flex items-center gap-3">
                      <div className="flex-1">
                        <p className="text-[12px] text-ledger-fg">{alloc.accountName}</p>
                        {acc && <p className="text-[10px] text-ledger-muted">{acc.owner} · {categoryLabel(acc.category)}</p>}
                      </div>
                      <input type="number" value={alloc.amount || ''}
                        onChange={e => setNewEntry(p => ({
                          ...p,
                          allocations: p.allocations.map((a, j) => j === i ? { ...a, amount: Number(e.target.value) } : a)
                        }))}
                        className="w-28 border border-ledger-border rounded-xl px-3 py-2 text-[13px] text-right bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="0" />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 理财收益到账（T-20） */}
            <div className="border border-amber-100 rounded-xl p-4 space-y-3 bg-amber-50/30">
              <p className="text-[11px] text-amber-700 font-medium">理财收益到账（赎回/到期兑付）</p>
              <p className="text-[10px] text-ledger-muted">仅在资金真实到账时填写，如基金赎回、固定理财到期。</p>
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <label className="text-[11px] text-ledger-muted mb-1 block">到账金额</label>
                  <input type="number" value={newEntry.investmentIncome || ''}
                    onChange={e => setNewEntry(p => ({ ...p, investmentIncome: Number(e.target.value) }))}
                    className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="0" />
                </div>
                <div className="flex-1">
                  <label className="text-[11px] text-ledger-muted mb-1 block">来源说明</label>
                  <input type="text" value={newEntry.investmentIncomeNote || ''}
                    onChange={e => setNewEntry(p => ({ ...p, investmentIncomeNote: e.target.value }))}
                    className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="如：教育金账户基金赎回" />
                </div>
              </div>
            </div>
            <button onClick={handleSubmitEntry}
              className="w-full py-3 bg-ledger-fg text-white rounded-xl text-[13px] font-medium hover:bg-ledger-fg/90 transition-all flex items-center justify-center gap-2">
              <Check size={15} /> 保存记录
            </button>
          </div>
        )}

        {entryTab === 'assets' && (
          <div className="space-y-4">
            {assetUpdates.map((upd, i) => {
              const acc = data.assets.find(a => a.name === upd.name);
              return (
                <div key={upd.name} className="flex items-center gap-3">
                  <div className="flex-1">
                    <p className="text-[12px] text-ledger-fg">{upd.name}</p>
                    {acc && <p className="text-[10px] text-ledger-muted">{acc.owner} · {categoryLabel(acc.category)}</p>}
                  </div>
                  <input type="number" value={upd.balance ?? ''}
                    onChange={e => setAssetUpdates(prev => prev.map((a, j) => j === i ? { ...a, balance: e.target.value === '' ? null : Number(e.target.value) } : a))}
                    className="w-32 border border-ledger-border rounded-xl px-3 py-2 text-[13px] text-right bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="—" />
                </div>
              );
            })}
            <button onClick={() => handleUpdateAssets(assetUpdates)}
              className="w-full py-3 bg-ledger-fg text-white rounded-xl text-[13px] font-medium hover:bg-ledger-fg/90 transition-all flex items-center justify-center gap-2 mt-2">
              <Check size={15} /> 更新余额
            </button>
          </div>
        )}

        {/* Tab 3: 理财管理 */}
        {entryTab === 'investment' && (
          <div className="space-y-6">

            {/* 区块 A: 账户持仓管理 */}
            <div className="space-y-3">
              <p className="text-[11px] tracking-[0.1em] text-ledger-muted font-medium">账户持仓管理</p>

              {/* 未开启的 savings/fund 账户 */}
              {data.assets.filter(a => !a.hasHolding && (a.category === 'savings' || a.category === 'fund')).map(acc => (
                <div key={acc.name} className="flex items-center justify-between py-2 px-3 border border-ledger-border rounded-xl">
                  <div>
                    <p className="text-[12px] text-ledger-fg">{acc.name}</p>
                    <p className="text-[10px] text-ledger-muted">{acc.owner} · {categoryLabel(acc.category)}</p>
                  </div>
                  <button onClick={() => handleToggleHolding(acc.name, true)}
                    className="text-[11px] px-3 py-1.5 border border-ledger-border rounded-lg text-ledger-muted hover:text-ledger-fg hover:border-ledger-fg/30 transition-all">
                    开启理财
                  </button>
                </div>
              ))}

              {/* 已开启的账户 + 持仓列表 */}
              {data.assets.filter(a => a.hasHolding).map(acc => (
                <div key={acc.name} className="border border-ledger-border rounded-xl overflow-hidden">
                  <div className="flex items-center justify-between px-3 py-2.5 bg-ledger-bg/50">
                    <div>
                      <p className="text-[12px] font-medium text-ledger-fg">{acc.name}</p>
                      <p className="text-[10px] text-ledger-muted">{acc.owner} · {categoryLabel(acc.category)}</p>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => { setShowHoldingForm({ accountName: acc.name }); setHoldingForm({ productId: '', currentAmount: 0, costAmount: 0, note: '' }); }}
                        className="text-[11px] px-3 py-1.5 bg-ledger-fg text-white rounded-lg hover:bg-ledger-fg/90 transition-all">
                        + 添加持仓
                      </button>
                      <button onClick={() => handleToggleHolding(acc.name, false)}
                        className="text-[11px] px-2 py-1.5 border border-ledger-border rounded-lg text-ledger-muted hover:text-rose-600 transition-all">
                        关闭
                      </button>
                    </div>
                  </div>
                  {activeHoldings.filter(h => h.accountName === acc.name).map(h => {
                    const prod = data.products.find(p => p.productId === h.productId);
                    return (
                      <div key={h.holdingId} className="flex items-center justify-between px-3 py-2 border-t border-ledger-border">
                        <div>
                          <p className="text-[12px] text-ledger-fg">{prod?.name ?? '未知产品'}</p>
                          <p className="text-[10px] text-ledger-muted">{prod?.type} · 本金 {formatCurrency(h.costAmount)} · {h.lastSyncedAt}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-[12px] text-ledger-fg">{formatCurrency(h.currentAmount)}</span>
                          <button onClick={() => {
                            const prod = data.products.find(p => p.productId === h.productId);
                            setShowHoldingForm({ accountName: acc.name, holding: h });
                            setHoldingForm({
                              productId: h.productId,
                              currentAmount: h.currentAmount,
                              costAmount: h.costAmount,
                              note: h.note ?? '',
                              owner: h.owner ?? '',
                              syncMonth: h.syncMonth ?? format(new Date(), 'yyyy-MM'),
                              productName: prod?.name ?? '',
                              productType: prod?.type ?? '活期',
                              productExpectedRate: prod?.expectedRate ?? '',
                              productLiquidity: prod?.liquidity ?? '随时可取',
                            });
                          }}
                            className="text-[10px] text-ledger-muted hover:text-ledger-fg transition-colors">编辑</button>
                          <button onClick={() => handleClearHolding(h.holdingId)}
                            className="text-[10px] text-ledger-muted hover:text-rose-600 transition-colors">清仓</button>
                        </div>
                      </div>
                    );
                  })}
                  {activeHoldings.filter(h => h.accountName === acc.name).length === 0 && (
                    <p className="text-[11px] text-ledger-muted px-3 py-2 border-t border-ledger-border">暂无持仓，点击「添加持仓」开始配置</p>
                  )}
                </div>
              ))}
            </div>

            {/* 持仓表单（内联） */}
            {showHoldingForm && (
              <div className="border border-ledger-fg/20 rounded-xl p-4 space-y-4 bg-ledger-bg/30">
                <p className="text-[11px] font-medium text-ledger-fg">{showHoldingForm.holding ? '编辑持仓' : '新增持仓'} · {showHoldingForm.accountName}</p>

                {/* 选择产品 */}
                <div>
                  <label className="text-[11px] text-ledger-muted mb-1.5 block">选择产品</label>
                  <div className="flex gap-2">
                    <select value={holdingForm.productId} onChange={e => {
                      const prod = data.products.find(p => p.productId === e.target.value);
                      setHoldingForm(p => ({
                        ...p,
                        productId: e.target.value,
                        productName: prod?.name ?? '',
                        productType: prod?.type ?? '活期',
                        productExpectedRate: prod?.expectedRate ?? '',
                        productLiquidity: prod?.liquidity ?? '随时可取',
                      }));
                    }}
                      className="flex-1 border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                      <option value="">-- 选择产品 --</option>
                      {data.products.map(p => <option key={p.productId} value={p.productId}>{p.name} ({p.type})</option>)}
                    </select>
                    <button onClick={() => setShowProductForm(true)}
                      className="px-3 py-2 text-[11px] border border-ledger-border rounded-xl text-ledger-muted hover:text-ledger-fg transition-all">
                      + 新建
                    </button>
                  </div>
                </div>

                {/* 产品属性编辑（问题1：选中产品后可直接编辑） */}
                {holdingForm.productId && (
                  <div className="space-y-3 border border-ledger-border rounded-xl p-3 bg-white">
                    <p className="text-[10px] text-ledger-muted font-medium tracking-wide">产品属性</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] text-ledger-muted mb-1 block">产品名称</label>
                        <input type="text" value={holdingForm.productName}
                          onChange={e => setHoldingForm(p => ({ ...p, productName: e.target.value }))}
                          className="w-full border border-ledger-border rounded-lg px-2 py-1.5 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" />
                      </div>
                      <div>
                        <label className="text-[11px] text-ledger-muted mb-1 block">预期年化 %</label>
                        <input type="number" step="0.1" value={holdingForm.productExpectedRate}
                          onChange={e => setHoldingForm(p => ({ ...p, productExpectedRate: e.target.value }))}
                          className="w-full border border-ledger-border rounded-lg px-2 py-1.5 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="如：3.8" />
                      </div>
                      <div>
                        <label className="text-[11px] text-ledger-muted mb-1 block">产品类型</label>
                        <select value={holdingForm.productType} onChange={e => setHoldingForm(p => ({ ...p, productType: e.target.value as Product['type'] }))}
                          className="w-full border border-ledger-border rounded-lg px-2 py-1.5 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                          {(['活期', '定期', '指数基金', '其他'] as const).map(t => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] text-ledger-muted mb-1 block">流动性</label>
                        <select value={holdingForm.productLiquidity} onChange={e => setHoldingForm(p => ({ ...p, productLiquidity: e.target.value as Product['liquidity'] }))}
                          className="w-full border border-ledger-border rounded-lg px-2 py-1.5 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                          {(['随时可取', '1个月内', '1年以上'] as const).map(l => <option key={l} value={l}>{l}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* 持仓金额 */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-ledger-muted mb-1.5 block">当前市值</label>
                    <input type="number" value={holdingForm.currentAmount || ''} onChange={e => setHoldingForm(p => ({ ...p, currentAmount: Number(e.target.value) }))}
                      className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="0" />
                  </div>
                  <div>
                    <label className="text-[11px] text-ledger-muted mb-1.5 block">累计投入本金</label>
                    <input type="number" value={holdingForm.costAmount || ''} onChange={e => setHoldingForm(p => ({ ...p, costAmount: Number(e.target.value) }))}
                      className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="0" />
                  </div>
                </div>

                {/* 理财负责人 + 同步月份（问题5/6） */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-ledger-muted mb-1.5 block">理财负责人</label>
                    <select value={holdingForm.owner} onChange={e => setHoldingForm(p => ({ ...p, owner: e.target.value as ViewKey | '' }))}
                      className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                      <option value="">默认（跟随账户）</option>
                      <option value="联合">联合</option>
                      {data.members.map(m => (
                        <option key={m.memberId} value={m.name}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-ledger-muted mb-1.5 block">数据月份</label>
                    <input type="month" value={holdingForm.syncMonth}
                      onChange={e => setHoldingForm(p => ({ ...p, syncMonth: e.target.value }))}
                      className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] text-ledger-muted mb-1.5 block">备注（选填）</label>
                  <input type="text" value={holdingForm.note} onChange={e => setHoldingForm(p => ({ ...p, note: e.target.value }))}
                    className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="可选备注" />
                </div>
                <div className="flex gap-2">
                  <button onClick={handleSaveHolding} disabled={!holdingForm.productId || holdingForm.currentAmount <= 0}
                    className="flex-1 py-2.5 bg-ledger-fg text-white rounded-xl text-[12px] font-medium hover:bg-ledger-fg/90 transition-all disabled:opacity-40 flex items-center justify-center gap-2">
                    <Check size={13} /> 保存持仓
                  </button>
                  <button onClick={() => setShowHoldingForm(null)}
                    className="px-4 py-2.5 border border-ledger-border rounded-xl text-[12px] text-ledger-muted hover:text-ledger-fg transition-all">
                    取消
                  </button>
                </div>
              </div>
            )}

            {/* 新建产品表单（内联） */}
            {showProductForm && (
              <div className="border border-ledger-fg/20 rounded-xl p-4 space-y-4 bg-ledger-bg/30">
                <p className="text-[11px] font-medium text-ledger-fg">新建理财产品</p>
                <div>
                  <label className="text-[11px] text-ledger-muted mb-1.5 block">产品名称</label>
                  <input type="text" value={productForm.name} onChange={e => setProductForm(p => ({ ...p, name: e.target.value }))}
                    className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="如：余额宝、沪深300指数" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[11px] text-ledger-muted mb-1.5 block">产品类型</label>
                    <select value={productForm.type} onChange={e => setProductForm(p => ({ ...p, type: e.target.value as Product['type'] }))}
                      className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                      {(['活期', '定期', '指数基金', '其他'] as const).map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] text-ledger-muted mb-1.5 block">流动性</label>
                    <select value={productForm.liquidity} onChange={e => setProductForm(p => ({ ...p, liquidity: e.target.value as Product['liquidity'] }))}
                      className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                      {(['随时可取', '1个月内', '1年以上'] as const).map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-[11px] text-ledger-muted mb-1.5 block">预期年化收益率 % （选填）</label>
                  <input type="number" step="0.1" value={productForm.expectedRate} onChange={e => setProductForm(p => ({ ...p, expectedRate: e.target.value }))}
                    className="w-full border border-ledger-border rounded-xl px-3 py-2 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="如：3.8" />
                </div>
                <div className="flex gap-2">
                  <button onClick={handleSaveProduct} disabled={!productForm.name}
                    className="flex-1 py-2.5 bg-ledger-fg text-white rounded-xl text-[12px] font-medium hover:bg-ledger-fg/90 transition-all disabled:opacity-40 flex items-center justify-center gap-2">
                    <Check size={13} /> 保存产品
                  </button>
                  <button onClick={() => setShowProductForm(false)}
                    className="px-4 py-2.5 border border-ledger-border rounded-xl text-[12px] text-ledger-muted hover:text-ledger-fg transition-all">
                    取消
                  </button>
                </div>
              </div>
            )}

            {/* 区块 B: 快速同步 */}
            {activeHoldings.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] tracking-[0.1em] text-ledger-muted font-medium">快速同步</p>
                  <div className="flex items-center gap-2">
                    <label className="text-[11px] text-ledger-muted">同步月份</label>
                    <input type="month" value={syncMonth} onChange={e => setSyncMonth(e.target.value)}
                      className="border border-ledger-border rounded-lg px-2 py-1 text-[11px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" />
                  </div>
                </div>
                <div className="border border-ledger-border rounded-xl overflow-hidden">
                  <div className="grid grid-cols-4 px-3 py-2 bg-ledger-bg/50 text-[10px] text-ledger-muted font-medium">
                    <span>账户</span><span>产品</span><span className="text-right">上次金额</span><span className="text-right">新金额</span>
                  </div>
                  {activeHoldings.map(h => {
                    const prod = data.products.find(p => p.productId === h.productId);
                    return (
                      <div key={h.holdingId} className="grid grid-cols-4 items-center px-3 py-2 border-t border-ledger-border">
                        <span className="text-[11px] text-ledger-muted truncate">{h.accountName}</span>
                        <span className="text-[11px] text-ledger-fg truncate">{prod?.name ?? '—'}</span>
                        <span className="font-mono text-[11px] text-ledger-muted text-right">{formatCurrency(h.currentAmount)}</span>
                        <input type="number" value={syncAmounts[h.holdingId] ?? h.currentAmount}
                          onChange={e => setSyncAmounts(prev => ({ ...prev, [h.holdingId]: Number(e.target.value) }))}
                          className="w-full border border-ledger-border rounded-lg px-2 py-1 text-[11px] text-right bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" />
                      </div>
                    );
                  })}
                </div>
                <button onClick={handleQuickSync}
                  className="w-full py-3 bg-ledger-fg text-white rounded-xl text-[13px] font-medium hover:bg-ledger-fg/90 transition-all flex items-center justify-center gap-2">
                  <Check size={15} /> 一键同步（{syncMonth}）
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* 历史记录 Modal */}
      <Modal isOpen={showHistory} onClose={() => setShowHistory(false)} title="历史记录">
        {data.records.length === 0 ? (
          <p className="text-[13px] text-ledger-muted text-center py-8">暂无记录</p>
        ) : (
          <div className="space-y-4">
            {[...data.records].sort((a, b) => b.month.localeCompare(a.month)).map(r => {
              const income = r.incomeRun + r.incomeNing;
              const saved = r.allocations.filter(a => a.type === 'save').reduce((s, a) => s + a.amount, 0);
              return (
                <div key={r.id} className="border border-ledger-border rounded-xl p-4 space-y-3">
                  <div className="flex justify-between items-baseline">
                    <span className="font-serif italic text-[15px] text-ledger-fg">{r.month}</span>
                    <span className="text-[11px] text-ledger-muted">{r.owner}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[12px]">
                    <div>
                      <p className="text-ledger-muted">月度收入</p>
                      <p className="font-mono text-ledger-fg">{formatCurrency(income)}</p>
                    </div>
                    <div>
                      <p className="text-ledger-muted">本月储蓄</p>
                      <p className="font-mono text-ledger-fg">{formatCurrency(saved)}</p>
                    </div>
                  </div>
                  {r.allocations.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-ledger-border">
                      {r.allocations.map(a => (
                        <div key={a.accountName} className="flex justify-between text-[11px]">
                          <span className="text-ledger-muted">{a.accountName}</span>
                          <span className="font-mono text-ledger-fg">{formatCurrency(a.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

    </div>
  );
}
