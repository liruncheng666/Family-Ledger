import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Crown, User as UserIcon, Users, Settings, Mail, Trash2, Edit2, Check, X, LogOut, Camera, Database, ToggleLeft, ToggleRight, PlusCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format } from 'date-fns';
import type { AuthContext, Family, HouseholdMember, LifecycleStage, Account, Holding, Product } from '../types';
import { authFetch, changePassword, fetchAuthMe, logout, updateAvatar } from '../lib/auth';
import { Avatar } from '../lib/avatar';
import { cn, genId } from '../lib/utils';
import { SignedNumberInput } from '../components/SignedNumberInput';

type TabKey = 'profile' | 'family' | 'members' | 'data';

const LIFECYCLE_OPTIONS: LifecycleStage[] = ['生存焦虑期', '资产积累期', '财富增长期', '财富传承期'];

interface Props {
  context: AuthContext;
  onBack: () => void;
  onContextChange: (next: AuthContext) => void;
  onLoggedOut: () => void;
}

interface MemberWithUsername extends HouseholdMember {
  username: string;
  avatar?: string | null;
}

export default function AccountCenter({ context, onBack, onContextChange, onLoggedOut }: Props) {
  const [tab, setTab] = useState<TabKey>('profile');

  return (
    <div className="min-h-screen bg-ledger-bg p-6 md:p-10">
      <div className="max-w-5xl mx-auto">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-ledger-muted hover:text-ledger-fg transition-colors mb-6"
        >
          <ArrowLeft size={16} /> 返回首页
        </button>

        <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-6">
          <nav className="ledger-card p-3 h-fit">
            <NavItem icon={<UserIcon size={16} />} label="我的账号" active={tab === 'profile'} onClick={() => setTab('profile')} />
            <NavItem icon={<Settings size={16} />} label="家庭信息" active={tab === 'family'} onClick={() => setTab('family')} />
            <NavItem icon={<Users size={16} />} label="家庭成员" active={tab === 'members'} onClick={() => setTab('members')} />
            {context.member.permissionLevel === 'owner' && (
              <NavItem icon={<Database size={16} />} label="数据管理" active={tab === 'data'} onClick={() => setTab('data')} />
            )}
          </nav>

          <div>
            {tab === 'profile' && <ProfileTab context={context} onContextChange={onContextChange} onLoggedOut={onLoggedOut} />}
            {tab === 'family' && <FamilyTab context={context} onContextChange={onContextChange} />}
            {tab === 'members' && <MembersTab context={context} onContextChange={onContextChange} />}
            {tab === 'data' && context.member.permissionLevel === 'owner' && <DataTab context={context} />}
          </div>
        </div>
      </div>
    </div>
  );
}

function NavItem({ icon, label, active, onClick }: { icon: React.ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition-colors',
        active ? 'bg-ledger-fg text-white' : 'text-ledger-fg hover:bg-ledger-bg'
      )}
    >
      {icon} {label}
    </button>
  );
}

// ── F-03-A · 我的账号 ──────────────────────────────────────────────

function ProfileTab({ context, onContextChange, onLoggedOut }: { context: AuthContext; onContextChange: (c: AuthContext) => void; onLoggedOut: () => void }) {
  const { user, member } = context;
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSubmitPwd = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    if (newPwd !== confirmPwd) {
      setPwdMsg({ kind: 'err', text: '两次新密码不一致' });
      return;
    }
    if (newPwd.length < 4) {
      setPwdMsg({ kind: 'err', text: '新密码至少 4 位' });
      return;
    }
    setSubmitting(true);
    const r = await changePassword(oldPwd, newPwd);
    setSubmitting(false);
    if (r.ok) {
      setPwdMsg({ kind: 'ok', text: '密码已修改' });
      setOldPwd(''); setNewPwd(''); setConfirmPwd('');
    } else {
      setPwdMsg({ kind: 'err', text: (r as { ok: false; error: string }).error });
    }
  };

  const handleAvatarPick = () => fileInputRef.current?.click();

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setAvatarMsg({ kind: 'err', text: '请选择图片文件' });
      return;
    }
    if (file.size > 1024 * 1024) {
      setAvatarMsg({ kind: 'err', text: '图片需小于 1MB' });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      const r = await updateAvatar(dataUrl);
      if (r.ok) {
        setAvatarMsg({ kind: 'ok', text: '头像已更新' });
        onContextChange({ ...context, user: { ...context.user, avatar: r.avatar } });
      } else {
        setAvatarMsg({ kind: 'err', text: (r as { ok: false; error: string }).error });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleClearAvatar = async () => {
    const r = await updateAvatar(null);
    if (r.ok) {
      setAvatarMsg({ kind: 'ok', text: '已恢复为默认头像' });
      onContextChange({ ...context, user: { ...context.user, avatar: null } });
    } else {
      setAvatarMsg({ kind: 'err', text: (r as { ok: false; error: string }).error });
    }
  };

  const handleLogout = async () => {
    await logout();
    onLoggedOut();
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-6">
      <div className="ledger-card p-8">
        <h2 className="font-serif italic text-xl text-ledger-fg mb-6">我的账号</h2>

        {/* 头像区 */}
        <div className="flex items-center gap-5 mb-8 pb-8 border-b border-ledger-border">
          <div className="relative">
            <Avatar name={member.name} src={user.avatar} size={72} />
            <button
              onClick={handleAvatarPick}
              className="absolute -bottom-1 -right-1 w-7 h-7 bg-ledger-fg text-white rounded-full flex items-center justify-center hover:bg-ledger-fg/90 transition-colors shadow"
              title="更换头像"
            >
              <Camera size={14} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={handleAvatarChange}
            />
          </div>
          <div className="flex-1">
            <div className="font-medium text-ledger-fg">{member.name}</div>
            <div className="text-[11px] text-ledger-muted mt-0.5">默认头像为姓名首字符；点击相机图标更换为自定义图片</div>
            {user.avatar && (
              <button onClick={handleClearAvatar} className="text-[11px] text-ledger-muted hover:text-rose-600 mt-1.5">
                恢复默认头像
              </button>
            )}
          </div>
          {avatarMsg && (
            <div className={cn('text-xs px-3 py-2 rounded-lg',
              avatarMsg.kind === 'ok' ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50')}>
              {avatarMsg.text}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 text-sm">
          <Field label="用户名" value={user.username} />
          <Field label="账本中称呼" value={member.name} />
          <Field label="角色" value={member.role} />
          <Field label="权限" value={member.permissionLevel === 'owner' ? '家主' : '成员'} />
          <Field label="注册时间" value={user.createdAt ? format(new Date(user.createdAt), 'yyyy-MM-dd HH:mm') : '—'} />
          <Field label="最近登录" value={user.lastLoginAt ? format(new Date(user.lastLoginAt), 'yyyy-MM-dd HH:mm') : '—'} />
        </div>
      </div>

      <div className="ledger-card p-8">
        <h2 className="font-serif italic text-xl text-ledger-fg mb-6">修改密码</h2>
        <form onSubmit={handleSubmitPwd} className="flex flex-col gap-4 max-w-md">
          <PwdInput label="旧密码" value={oldPwd} onChange={setOldPwd} />
          <PwdInput label="新密码" value={newPwd} onChange={setNewPwd} />
          <PwdInput label="确认新密码" value={confirmPwd} onChange={setConfirmPwd} />
          {pwdMsg && (
            <div className={cn('text-xs px-3 py-2 rounded-lg', pwdMsg.kind === 'ok' ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50')}>
              {pwdMsg.text}
            </div>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2.5 bg-ledger-fg text-white rounded-xl text-sm hover:bg-ledger-fg/90 disabled:opacity-60 transition-colors w-fit"
          >
            {submitting ? '提交中...' : '保存修改'}
          </button>
        </form>
      </div>

      {/* 退出登录入口（弱化展示） */}
      <div className="flex justify-center pt-4">
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 px-4 py-2 text-[12px] text-ledger-muted hover:text-rose-600 transition-colors"
        >
          <LogOut size={14} /> 退出登录
        </button>
      </div>
    </motion.div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] tracking-[0.08em] text-ledger-muted">{label}</span>
      <span className="font-mono text-ledger-fg">{value}</span>
    </div>
  );
}

function PwdInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <label className="text-[11px] tracking-[0.08em] text-ledger-muted">{label}</label>
      <input
        type="password"
        value={value}
        onChange={e => onChange(e.target.value)}
        className="px-3 py-2 bg-ledger-bg border border-ledger-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ledger-fg/20"
      />
    </div>
  );
}

// ── F-03-B · 家庭信息 ──────────────────────────────────────────────

function FamilyTab({ context, onContextChange }: { context: AuthContext; onContextChange: (c: AuthContext) => void }) {
  // 需求4：家庭信息（含月收入/储蓄配额）放开给所有成员编辑，不再限制家主
  const isOwner = true;
  const [familyName, setFamilyName] = useState(context.family.familyName);
  const [stage, setStage] = useState<LifecycleStage | ''>(context.family.lifecycleStage ?? '');
  const [incomeTarget, setIncomeTarget] = useState<string>(context.family.monthlyIncomeTarget?.toString() ?? '');
  const [savingTarget, setSavingTarget] = useState<string>(context.family.monthlySavingTarget?.toString() ?? '');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // context 变化时重置表单
  useEffect(() => {
    setFamilyName(context.family.familyName);
    setStage(context.family.lifecycleStage ?? '');
    setIncomeTarget(context.family.monthlyIncomeTarget?.toString() ?? '');
    setSavingTarget(context.family.monthlySavingTarget?.toString() ?? '');
  }, [context.family]);

  const dirty =
    familyName !== context.family.familyName ||
    stage !== (context.family.lifecycleStage ?? '') ||
    incomeTarget !== (context.family.monthlyIncomeTarget?.toString() ?? '') ||
    savingTarget !== (context.family.monthlySavingTarget?.toString() ?? '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;
    setSaving(true);
    setMsg(null);
    const body = {
      familyName: familyName.trim(),
      lifecycleStage: stage || null,
      monthlyIncomeTarget: incomeTarget === '' ? null : Number(incomeTarget),
      monthlySavingTarget: savingTarget === '' ? null : Number(savingTarget),
    };
    const res = await authFetch('/api/family', { method: 'PATCH', body: JSON.stringify(body) });
    setSaving(false);
    if (res.ok) {
      const updated: Family = await res.json();
      onContextChange({ ...context, family: updated });
      setMsg({ kind: 'ok', text: '家庭信息已更新' });
    } else {
      const j = await res.json().catch(() => ({}));
      setMsg({ kind: 'err', text: j.error || '保存失败' });
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="ledger-card p-8">
      <div className="flex justify-between items-center mb-6">
        <h2 className="font-serif italic text-xl text-ledger-fg">家庭信息</h2>
        {!isOwner && <span className="text-[11px] text-ledger-muted bg-ledger-bg px-3 py-1 rounded-full">仅家主可编辑</span>}
      </div>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl">
        <div className="flex flex-col gap-2">
          <label className="text-[11px] tracking-[0.08em] text-ledger-muted">家庭名称（账本名）</label>
          <input
            type="text"
            disabled={!isOwner}
            value={familyName}
            onChange={e => setFamilyName(e.target.value)}
            className={cn('px-3 py-2 border border-ledger-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ledger-fg/20',
              isOwner ? 'bg-ledger-bg' : 'bg-slate-50 text-ledger-muted')}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-[11px] tracking-[0.08em] text-ledger-muted">生命周期阶段</label>
          <select
            disabled={!isOwner}
            value={stage}
            onChange={e => setStage(e.target.value as LifecycleStage | '')}
            className={cn('px-3 py-2 border border-ledger-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ledger-fg/20',
              isOwner ? 'bg-ledger-bg' : 'bg-slate-50 text-ledger-muted')}
          >
            <option value="">未设置</option>
            {LIFECYCLE_OPTIONS.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-[11px] tracking-[0.08em] text-ledger-muted">月收入目标（元）</label>
          <input
            type="number"
            disabled={!isOwner}
            value={incomeTarget}
            onChange={e => setIncomeTarget(e.target.value)}
            className={cn('px-3 py-2 border border-ledger-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ledger-fg/20',
              isOwner ? 'bg-ledger-bg' : 'bg-slate-50 text-ledger-muted')}
            placeholder="未设置"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label className="text-[11px] tracking-[0.08em] text-ledger-muted">月储蓄目标（元）</label>
          <input
            type="number"
            disabled={!isOwner}
            value={savingTarget}
            onChange={e => setSavingTarget(e.target.value)}
            className={cn('px-3 py-2 border border-ledger-border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-ledger-fg/20',
              isOwner ? 'bg-ledger-bg' : 'bg-slate-50 text-ledger-muted')}
            placeholder="未设置"
          />
        </div>
        <div className="flex flex-col gap-2 col-span-1 md:col-span-2 pt-4 border-t border-ledger-border">
          <span className="text-[11px] tracking-[0.08em] text-ledger-muted">家庭创建时间</span>
          <span className="font-mono text-sm text-ledger-fg">
            {context.family.createdAt ? format(new Date(context.family.createdAt), 'yyyy-MM-dd HH:mm') : '—'}
          </span>
        </div>
        {msg && (
          <div className={cn('col-span-1 md:col-span-2 text-xs px-3 py-2 rounded-lg',
            msg.kind === 'ok' ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50')}>
            {msg.text}
          </div>
        )}
        {isOwner && (
          <div className="col-span-1 md:col-span-2 flex justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={!dirty || saving}
              className="px-4 py-2.5 bg-ledger-fg text-white rounded-xl text-sm hover:bg-ledger-fg/90 disabled:opacity-40 transition-colors"
            >
              {saving ? '保存中...' : '保存修改'}
            </button>
          </div>
        )}
      </form>
    </motion.div>
  );
}

// ── F-03-C · 家庭成员 ──────────────────────────────────────────────

type ConfirmAction =
  | { kind: 'rename'; member: MemberWithUsername; newName: string; newRole: HouseholdMember['role']; newRatio: number | null }
  | { kind: 'remove'; member: MemberWithUsername }
  | { kind: 'transfer'; member: MemberWithUsername };

function MembersTab({ context, onContextChange }: { context: AuthContext; onContextChange: (c: AuthContext) => void }) {
  const isOwner = context.member.permissionLevel === 'owner';
  const [members, setMembers] = useState<MemberWithUsername[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: '', role: '丈夫' as MemberWithUsername['role'], incomeShareRatio: '' });
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);

  const loadMembers = async () => {
    const res = await authFetch('/api/family/members');
    if (res.ok) setMembers(await res.json());
  };

  useEffect(() => { loadMembers(); }, []);

  const startEdit = (m: MemberWithUsername) => {
    setEditingId(m.memberId);
    setEditForm({
      name: m.name,
      role: m.role,
      incomeShareRatio: m.incomeShareRatio?.toString() ?? '',
    });
    setMsg(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setMsg(null);
  };

  const submitEdit = async (m: MemberWithUsername) => {
    const newName = editForm.name.trim();
    const ratio = editForm.incomeShareRatio === '' ? null : Number(editForm.incomeShareRatio);

    if (!newName) {
      setMsg({ kind: 'err', text: '姓名不能为空' });
      return;
    }
    if (ratio !== null && (Number.isNaN(ratio) || ratio < 0 || ratio > 1)) {
      setMsg({ kind: 'err', text: '收入贡献比应为 0-1 之间的小数' });
      return;
    }

    if (newName !== m.name) {
      // 改名要走内联确认面板（因为会级联更新历史 owner 字段）
      setConfirmAction({ kind: 'rename', member: m, newName, newRole: editForm.role, newRatio: ratio });
      return;
    }

    await applyEdit(m, { name: newName, role: editForm.role, incomeShareRatio: ratio });
  };

  const applyEdit = async (m: MemberWithUsername, body: { name: string; role: HouseholdMember['role']; incomeShareRatio: number | null }) => {
    const res = await authFetch(`/api/family/members/${m.memberId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const json = await res.json();
      const wasRename = body.name !== m.name;
      setMsg({ kind: 'ok', text: wasRename ? `已更新，影响 ${json.cascadedCount} 条历史记录` : '已更新' });
      setEditingId(null);
      setConfirmAction(null);
      await loadMembers();
      if (m.memberId === context.member.memberId) {
        const ctx = await fetchAuthMe();
        if (ctx) onContextChange(ctx);
      }
    } else {
      const j = await res.json().catch(() => ({}));
      setMsg({ kind: 'err', text: j.error || '更新失败' });
      setConfirmAction(null);
    }
  };

  const applyRemove = async (m: MemberWithUsername) => {
    const res = await authFetch(`/api/family/members/${m.memberId}`, { method: 'DELETE' });
    if (res.ok) {
      setMsg({ kind: 'ok', text: '已移除' });
      setConfirmAction(null);
      await loadMembers();
    } else {
      const j = await res.json().catch(() => ({}));
      setMsg({ kind: 'err', text: j.error || '移除失败' });
      setConfirmAction(null);
    }
  };

  const applyTransfer = async (m: MemberWithUsername) => {
    const res = await authFetch('/api/family/transfer-ownership', {
      method: 'POST',
      body: JSON.stringify({ memberId: m.memberId }),
    });
    if (res.ok) {
      setMsg({ kind: 'ok', text: '家主已转让' });
      setConfirmAction(null);
      await loadMembers();
      const ctx = await fetchAuthMe();
      if (ctx) onContextChange(ctx);
    } else {
      const j = await res.json().catch(() => ({}));
      setMsg({ kind: 'err', text: j.error || '转让失败' });
      setConfirmAction(null);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-6">
      <div className="ledger-card p-8">
        <div className="flex justify-between items-center mb-6">
          <h2 className="font-serif italic text-xl text-ledger-fg">家庭成员</h2>
          {!isOwner && <span className="text-[11px] text-ledger-muted bg-ledger-bg px-3 py-1 rounded-full">仅家主可管理</span>}
        </div>
        {msg && (
          <div className={cn('text-xs px-3 py-2 rounded-lg mb-4',
            msg.kind === 'ok' ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50')}>
            {msg.text}
          </div>
        )}

        {/* 内联确认面板 */}
        {confirmAction && (
          <ConfirmInline action={confirmAction}
            onCancel={() => setConfirmAction(null)}
            onConfirm={async () => {
              if (confirmAction.kind === 'rename') {
                await applyEdit(confirmAction.member, {
                  name: confirmAction.newName,
                  role: confirmAction.newRole,
                  incomeShareRatio: confirmAction.newRatio,
                });
              } else if (confirmAction.kind === 'remove') {
                await applyRemove(confirmAction.member);
              } else if (confirmAction.kind === 'transfer') {
                await applyTransfer(confirmAction.member);
              }
            }} />
        )}

        <div className="flex flex-col gap-3">
          {members.map(m => {
            const isMe = m.memberId === context.member.memberId;
            const isEditing = editingId === m.memberId;
            return (
              <div key={m.memberId} className="flex items-center gap-4 p-4 bg-ledger-bg rounded-xl border border-ledger-border">
                <Avatar name={m.name} src={m.avatar} size={40} />
                {isEditing ? (
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      type="text"
                      value={editForm.name}
                      onChange={e => setEditForm(f => ({ ...f, name: e.target.value }))}
                      className="px-3 py-2 bg-white border border-ledger-border rounded-lg text-sm"
                      placeholder="姓名"
                    />
                    <select
                      value={editForm.role}
                      onChange={e => setEditForm(f => ({ ...f, role: e.target.value as any }))}
                      className="px-3 py-2 bg-white border border-ledger-border rounded-lg text-sm"
                    >
                      <option value="丈夫">丈夫</option>
                      <option value="妻子">妻子</option>
                      <option value="其他">其他</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      value={editForm.incomeShareRatio}
                      onChange={e => setEditForm(f => ({ ...f, incomeShareRatio: e.target.value }))}
                      className="px-3 py-2 bg-white border border-ledger-border rounded-lg text-sm"
                      placeholder="贡献比 0-1"
                    />
                  </div>
                ) : (
                  <div className="flex-1 grid grid-cols-2 md:grid-cols-4 gap-2 text-sm">
                    <div>
                      <div className="text-[10px] text-ledger-muted">姓名</div>
                      <div className="font-medium flex items-center gap-2">
                        {m.name}
                        {m.permissionLevel === 'owner' && <Crown size={12} className="text-amber-500" />}
                        {isMe && <span className="text-[10px] text-ledger-muted bg-white px-1.5 py-0.5 rounded">你</span>}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-ledger-muted">角色</div>
                      <div>{m.role}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-ledger-muted">用户名</div>
                      <div className="font-mono text-xs">{m.username}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-ledger-muted">贡献比</div>
                      <div className="font-mono">{m.incomeShareRatio !== null ? `${(m.incomeShareRatio * 100).toFixed(0)}%` : '—'}</div>
                    </div>
                  </div>
                )}
                {isOwner && (
                  <div className="flex gap-2 shrink-0">
                    {isEditing ? (
                      <>
                        <IconBtn icon={<Check size={14} />} onClick={() => submitEdit(m)} title="保存" />
                        <IconBtn icon={<X size={14} />} onClick={cancelEdit} title="取消" />
                      </>
                    ) : (
                      <>
                        <IconBtn icon={<Edit2 size={14} />} onClick={() => startEdit(m)} title="编辑" />
                        {!isMe && m.permissionLevel !== 'owner' && (
                          <IconBtn icon={<Crown size={14} />} onClick={() => setConfirmAction({ kind: 'transfer', member: m })} title="转让家主" />
                        )}
                        {!isMe && (
                          <IconBtn icon={<Trash2 size={14} />} onClick={() => setConfirmAction({ kind: 'remove', member: m })} title="移除成员" danger />
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* T-32 · 邀请新成员占位 */}
      <div className="ledger-card p-8 border-dashed">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-full bg-ledger-bg flex items-center justify-center text-ledger-muted">
            <Mail size={18} />
          </div>
          <div className="flex-1">
            <div className="font-medium text-ledger-fg mb-1">邀请新成员</div>
            <div className="text-sm text-ledger-muted">通过邀请码邀请家人加入家庭账本（功能即将上线）</div>
          </div>
          <button
            disabled
            className="px-4 py-2 bg-ledger-bg text-ledger-muted rounded-lg text-sm cursor-not-allowed"
          >
            敬请期待
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function ConfirmInline({ action, onConfirm, onCancel }: { action: ConfirmAction; onConfirm: () => void; onCancel: () => void }) {
  const text = action.kind === 'rename'
    ? `将"${action.member.name}"改名为"${action.newName}"会同步更新该家庭下所有 owner="${action.member.name}" 的历史记录。`
    : action.kind === 'remove'
      ? `确认移除成员"${action.member.name}"？该成员的登录账号将无法再访问本家庭数据。`
      : `确认将家主转让给"${action.member.name}"？转让后你将变为普通成员，无法编辑家庭信息。`;

  return (
    <div className="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-3">
      <div className="flex-1 text-sm text-amber-900">{text}</div>
      <div className="flex gap-2 shrink-0">
        <button onClick={onConfirm} className="px-3 py-1.5 bg-amber-600 text-white text-xs rounded-lg hover:bg-amber-700 transition-colors">
          确认
        </button>
        <button onClick={onCancel} className="px-3 py-1.5 bg-white text-amber-900 text-xs border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors">
          取消
        </button>
      </div>
    </div>
  );
}

function IconBtn({ icon, onClick, title, danger }: { icon: React.ReactNode; onClick: () => void; title: string; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={title}
      className={cn(
        'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg transition-colors',
        danger ? 'text-rose-600 hover:bg-rose-50' : 'text-ledger-muted hover:bg-white hover:text-ledger-fg'
      )}
    >
      {icon}
    </button>
  );
}

// ── 数据管理 Tab（仅家主可见）──────────────────────────────────────

type DataSubTab = 'balance' | 'investment';

function DataTab({ context }: { context: AuthContext }) {
  const [subTab, setSubTab] = useState<DataSubTab>('balance');
  const [assets, setAssets] = useState<Account[]>([]);
  const [balanceUpdates, setBalanceUpdates] = useState<{ name: string; balance: number | null }[]>([]);
  const [balanceMsg, setBalanceMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  // 理财配置状态
  const [expandedHoldingForm, setExpandedHoldingForm] = useState<{ accountName: string; holding?: Holding } | null>(null);
  const [holdingForm, setHoldingForm] = useState({ productId: '', currentAmount: 0, costAmount: 0, gainAmount: 0, note: '', syncMonth: format(new Date(), 'yyyy-MM'), productName: '', productType: '活期' as Product['type'], productExpectedRate: '' as string | number, productLiquidity: '随时可取' as Product['liquidity'] });
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [productForm, setProductForm] = useState({ name: '', type: '活期' as Product['type'], expectedRate: '' as string | number, liquidity: '随时可取' as Product['liquidity'] });
  const [investMsg, setInvestMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const fetchAll = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/ledger');
      const json = await res.json();
      setAssets(json.assets ?? []);
      setBalanceUpdates((json.assets ?? []).map((a: Account) => ({ name: a.name, balance: a.balance })));
      setHoldings((json.holdings ?? []).filter((h: Holding) => h.status === 'active'));
      setProducts(json.products ?? []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchAll(); }, []);

  const handleUpdateBalance = async () => {
    setBalanceMsg(null);
    const res = await authFetch('/api/ledger/assets', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(balanceUpdates),
    });
    if (res.ok) {
      setBalanceMsg({ kind: 'ok', text: '余额已更新' });
      await fetchAll();
    } else {
      setBalanceMsg({ kind: 'err', text: '更新失败' });
    }
  };

  const handleToggleHolding = async (name: string, hasHolding: boolean) => {
    await authFetch('/api/ledger/assets/holding-toggle', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, hasHolding }),
    });
    await fetchAll();
  };

  const handleSaveHolding = async () => {
    if (!expandedHoldingForm) return;
    // owner 跟账户走
    const holdingOwner = assets.find(a => a.name === expandedHoldingForm.accountName)?.owner ?? context.member.name;
    const holding: Holding = {
      holdingId: expandedHoldingForm.holding?.holdingId ?? genId('hold'),
      accountName: expandedHoldingForm.accountName,
      productId: holdingForm.productId,
      currentAmount: Number(holdingForm.currentAmount),
      costAmount: Number(holdingForm.costAmount),
      gainAmount: Number(holdingForm.gainAmount),
      lastSyncedAt: holdingForm.syncMonth + '-01',
      syncMonth: holdingForm.syncMonth,
      owner: holdingOwner,
      note: holdingForm.note,
      status: 'active',
    };
    await authFetch('/api/ledger/holdings', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(holding),
    });
    if (holdingForm.productId && holdingForm.productName) {
      await authFetch('/api/ledger/products', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: holdingForm.productId, name: holdingForm.productName, type: holdingForm.productType, expectedRate: holdingForm.productExpectedRate === '' ? null : Number(holdingForm.productExpectedRate), liquidity: holdingForm.productLiquidity }),
      });
    }
    setExpandedHoldingForm(null);
    setInvestMsg({ kind: 'ok', text: '持仓已保存' });
    await fetchAll();
  };

  const handleSaveProduct = async () => {
    const productId = genId('prod');
    await authFetch('/api/ledger/products', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, name: productForm.name, type: productForm.type, expectedRate: productForm.expectedRate === '' ? null : Number(productForm.expectedRate), liquidity: productForm.liquidity }),
    });
    setShowNewProduct(false);
    setProductForm({ name: '', type: '活期', expectedRate: '', liquidity: '随时可取' });
    await fetchAll();
    return productId;
  };

  const handleClearHolding = async (holdingId: string) => {
    await authFetch('/api/ledger/holdings/clear', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ holdingId }),
    });
    setInvestMsg({ kind: 'ok', text: '已清仓' });
    await fetchAll();
  };

  if (loading) return <div className="ledger-card p-8 text-center text-[12px] text-ledger-muted">加载中…</div>;

  const catLabel = (cat: string) => ({ savings: '储蓄', fund: '消费基金', cashflow: '现金流', debt: '负债' }[cat] ?? cat);

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-6">
      {/* Sub Tab 切换 */}
      <div className="flex gap-2">
        {(['balance', 'investment'] as const).map(t => (
          <button key={t} onClick={() => setSubTab(t)}
            className={cn('px-4 py-2 text-[12px] rounded-xl border transition-all',
              subTab === t ? 'bg-ledger-fg text-white border-ledger-fg' : 'bg-white text-ledger-muted border-ledger-border hover:border-ledger-fg/30')}>
            {t === 'balance' ? '手动更新余额' : '理财配置'}
          </button>
        ))}
      </div>

      {/* 手动更新余额 */}
      {subTab === 'balance' && (
        <div className="ledger-card space-y-4">
          <h2 className="font-serif italic text-xl text-ledger-fg">手动更新余额</h2>
          {assets.map((acc, i) => (
            <div key={acc.name} className="flex items-center gap-3">
              <div className="flex-1">
                <p className="text-[12px] text-ledger-fg">{acc.name}</p>
                <p className="text-[10px] text-ledger-muted">{acc.owner} · {catLabel(acc.category)}</p>
              </div>
              <input type="number"
                value={balanceUpdates[i]?.balance ?? ''}
                onChange={e => setBalanceUpdates(prev => prev.map((a, j) => j === i ? { ...a, balance: e.target.value === '' ? null : Number(e.target.value) } : a))}
                className="w-32 border border-ledger-border rounded-xl px-3 py-2.5 text-[13px] text-right bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="—" />
            </div>
          ))}
          {balanceMsg && (
            <div className={cn('text-xs px-3 py-2 rounded-lg', balanceMsg.kind === 'ok' ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50')}>
              {balanceMsg.text}
            </div>
          )}
          <button onClick={handleUpdateBalance}
            className="w-full py-3 bg-ledger-fg text-white rounded-xl text-[13px] font-medium hover:bg-ledger-fg/90 transition-all flex items-center justify-center gap-2">
            <Check size={15} /> 更新余额
          </button>
        </div>
      )}

      {/* 理财配置 */}
      {subTab === 'investment' && (
        <div className="ledger-card space-y-4">
          <h2 className="font-serif italic text-xl text-ledger-fg">理财配置</h2>
          {investMsg && (
            <div className={cn('text-xs px-3 py-2 rounded-lg', investMsg.kind === 'ok' ? 'text-emerald-700 bg-emerald-50' : 'text-rose-700 bg-rose-50')}>
              {investMsg.text}
            </div>
          )}

          {/* 未开启理财的账户 */}
          {assets.filter(a => !a.hasHolding && (a.category === 'savings' || a.category === 'fund')).map(acc => (
            <div key={acc.name} className="flex items-center justify-between py-2 px-3 border border-ledger-border rounded-xl">
              <div>
                <p className="text-[12px] text-ledger-fg">{acc.name}</p>
                <p className="text-[10px] text-ledger-muted">{acc.owner} · {catLabel(acc.category)}</p>
              </div>
              <button onClick={() => handleToggleHolding(acc.name, true)}
                className="text-[11px] px-3 py-1.5 border border-ledger-border rounded-lg text-ledger-muted hover:text-ledger-fg transition-all">
                开启理财
              </button>
            </div>
          ))}

          {/* 已开启理财的账户 */}
          {assets.filter(a => a.hasHolding).map(acc => (
            <div key={acc.name} className="border border-ledger-border rounded-xl overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2.5 bg-ledger-bg/50">
                <div>
                  <p className="text-[12px] font-medium text-ledger-fg">{acc.name}</p>
                  <p className="text-[10px] text-ledger-muted">{acc.owner} · {catLabel(acc.category)}</p>
                </div>
                <button
                  onClick={() => { setExpandedHoldingForm({ accountName: acc.name }); setHoldingForm({ productId: '', currentAmount: 0, costAmount: 0, gainAmount: 0, note: '', syncMonth: format(new Date(), 'yyyy-MM'), productName: '', productType: '活期', productExpectedRate: '', productLiquidity: '随时可取' }); }}
                  className="text-[11px] px-3 py-1.5 bg-ledger-fg text-white rounded-lg hover:bg-ledger-fg/90 transition-all flex items-center gap-1">
                  <PlusCircle size={12} /> 添加持仓
                </button>
              </div>

              {/* 持仓列表 */}
              {holdings.filter(h => h.accountName === acc.name).map(h => {
                const prod = products.find(p => p.productId === h.productId);
                const hGain = (h as any).gainAmount ?? (h.currentAmount - h.costAmount);
                return (
                  <div key={h.holdingId} className="flex items-center justify-between px-3 py-2 border-t border-ledger-border">
                    <div>
                      <p className="text-[12px] text-ledger-fg">{prod?.name ?? '未知产品'}</p>
                      <p className="text-[10px] text-ledger-muted">{prod?.type} · 本金 ¥{(h.currentAmount - hGain).toFixed(0)} · {h.lastSyncedAt}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[12px] text-ledger-fg">¥{h.currentAmount.toLocaleString()}</span>
                      <button onClick={() => {
                        setExpandedHoldingForm({ accountName: acc.name, holding: h });
                        setHoldingForm({ productId: h.productId, currentAmount: h.currentAmount, costAmount: h.costAmount, gainAmount: (h as any).gainAmount ?? (h.currentAmount - h.costAmount), note: h.note ?? '', syncMonth: h.syncMonth, productName: prod?.name ?? '', productType: prod?.type ?? '活期', productExpectedRate: prod?.expectedRate ?? '', productLiquidity: prod?.liquidity ?? '随时可取' });
                      }} className="text-[10px] text-ledger-muted hover:text-ledger-fg transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center">编辑</button>
                      <button onClick={() => handleClearHolding(h.holdingId)}
                        className="text-[10px] text-ledger-muted hover:text-rose-600 transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center">清仓</button>
                    </div>
                  </div>
                );
              })}
              {holdings.filter(h => h.accountName === acc.name).length === 0 && (
                <p className="text-[11px] text-ledger-muted px-3 py-2 border-t border-ledger-border">暂无持仓，点击「添加持仓」配置</p>
              )}
            </div>
          ))}

          {/* 持仓表单 */}
          {expandedHoldingForm && (
            <div className="border border-ledger-fg/20 rounded-xl p-4 space-y-4 bg-ledger-bg/30">
              <p className="text-[11px] font-medium text-ledger-fg">{expandedHoldingForm.holding ? '编辑持仓' : '新增持仓'} · {expandedHoldingForm.accountName}</p>
              <div>
                <label className="text-[11px] text-ledger-muted mb-1.5 block">选择产品</label>
                <div className="flex gap-2">
                  <select value={holdingForm.productId} onChange={e => {
                    const prod = products.find(p => p.productId === e.target.value);
                    setHoldingForm(p => ({ ...p, productId: e.target.value, productName: prod?.name ?? '', productType: prod?.type ?? '活期', productExpectedRate: prod?.expectedRate ?? '', productLiquidity: prod?.liquidity ?? '随时可取' }));
                  }} className="flex-1 border border-ledger-border rounded-xl px-3 py-2.5 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                    <option value="">-- 选择产品 --</option>
                    {products.map(p => <option key={p.productId} value={p.productId}>{p.name} ({p.type})</option>)}
                  </select>
                  <button onClick={() => setShowNewProduct(true)} className="px-3 text-[11px] border border-ledger-border rounded-xl text-ledger-muted hover:text-ledger-fg transition-all">+ 新建</button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-ledger-muted mb-1 block">当前市值</label>
                  <input type="number" value={holdingForm.currentAmount || ''} onChange={e => setHoldingForm(p => ({ ...p, currentAmount: Number(e.target.value) }))} className="w-full border border-ledger-border rounded-xl px-3 py-3 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="0" />
                </div>
                <div>
                  <label className="text-[11px] text-ledger-muted mb-1 block">持仓收益</label>
                  <SignedNumberInput
                    value={Number(holdingForm.gainAmount) || 0}
                    onValueChange={value => setHoldingForm(p => ({ ...p, gainAmount: value }))}
                    className="bg-white"
                    ariaLabel="持仓收益，可输入负数"
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] text-ledger-muted mb-1 block">数据月份</label>
                <input type="month" value={holdingForm.syncMonth} onChange={e => setHoldingForm(p => ({ ...p, syncMonth: e.target.value }))} className="w-full border border-ledger-border rounded-xl px-3 py-3 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" />
              </div>
              <div className="flex gap-2">
                <button onClick={handleSaveHolding} disabled={!holdingForm.productId}
                  className="flex-1 py-2.5 bg-ledger-fg text-white rounded-xl text-[12px] font-medium hover:bg-ledger-fg/90 disabled:opacity-40 transition-all flex items-center justify-center gap-2">
                  <Check size={13} /> 保存持仓
                </button>
                <button onClick={() => setExpandedHoldingForm(null)} className="px-4 py-2.5 border border-ledger-border rounded-xl text-[12px] text-ledger-muted hover:text-ledger-fg transition-all">取消</button>
              </div>
            </div>
          )}

          {/* 新建产品表单 */}
          {showNewProduct && (
            <div className="border border-ledger-fg/20 rounded-xl p-4 space-y-4 bg-ledger-bg/30">
              <p className="text-[11px] font-medium text-ledger-fg">新建理财产品</p>
              <div>
                <label className="text-[11px] text-ledger-muted mb-1.5 block">产品名称</label>
                <input type="text" value={productForm.name} onChange={e => setProductForm(p => ({ ...p, name: e.target.value }))} className="w-full border border-ledger-border rounded-xl px-3 py-3 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20" placeholder="如：余额宝、沪深300指数" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-ledger-muted mb-1.5 block">产品类型</label>
                  <select value={productForm.type} onChange={e => setProductForm(p => ({ ...p, type: e.target.value as Product['type'] }))} className="w-full border border-ledger-border rounded-xl px-3 py-3 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                    {(['活期', '定期', '指数基金', '其他'] as const).map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] text-ledger-muted mb-1.5 block">流动性</label>
                  <select value={productForm.liquidity} onChange={e => setProductForm(p => ({ ...p, liquidity: e.target.value as Product['liquidity'] }))} className="w-full border border-ledger-border rounded-xl px-3 py-3 text-[12px] bg-white focus:outline-none focus:ring-1 focus:ring-ledger-fg/20">
                    {(['随时可取', '1个月内', '1年以上'] as const).map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={handleSaveProduct} disabled={!productForm.name}
                  className="flex-1 py-2.5 bg-ledger-fg text-white rounded-xl text-[12px] font-medium hover:bg-ledger-fg/90 disabled:opacity-40 transition-all flex items-center justify-center gap-2">
                  <Check size={13} /> 保存产品
                </button>
                <button onClick={() => setShowNewProduct(false)} className="px-4 py-2.5 border border-ledger-border rounded-xl text-[12px] text-ledger-muted hover:text-ledger-fg transition-all">取消</button>
              </div>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}
