import React, { useState } from 'react';
import { motion } from 'motion/react';
import { login } from '../lib/auth';

interface Props {
  onLoggedIn: () => void;
}

export default function LoginPage({ onLoggedIn }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setError('请填写用户名和密码');
      return;
    }
    setError(null);
    setLoading(true);
    const r = await login(username.trim(), password);
    setLoading(false);
    if (r.ok) onLoggedIn();
    else setError((r as { ok: false; error: string }).error);
  };

  return (
    <div className="min-h-screen bg-ledger-bg flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="ledger-card w-full max-w-md p-6 md:p-10"
      >
        <div className="mb-8 text-center">
          <div className="font-serif italic text-2xl text-ledger-fg mb-2">家庭账本</div>
          <div className="text-[11px] tracking-[0.15em] text-ledger-muted uppercase">Sign in to continue</div>
        </div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <label className="text-[11px] tracking-[0.08em] text-ledger-muted font-medium">用户名</label>
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              className="px-4 py-3 bg-ledger-bg border border-ledger-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-ledger-fg/20"
              placeholder="请输入用户名"
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-[11px] tracking-[0.08em] text-ledger-muted font-medium">密码</label>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              className="px-4 py-3 bg-ledger-bg border border-ledger-border rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-ledger-fg/20"
              placeholder="请输入用户密码"
            />
          </div>
          {error && (
            <div className="text-xs text-rose-700 bg-rose-50 px-3 py-2 rounded-lg">{error}</div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="mt-2 px-4 py-3 bg-ledger-fg text-white rounded-xl text-sm font-medium hover:bg-ledger-fg/90 transition-colors disabled:opacity-60"
          >
            {loading ? '登录中...' : '登录'}
          </button>
          <p className="text-[11px] text-ledger-muted text-center mt-2">
            首次使用？联系家主获取账号
          </p>
        </form>
      </motion.div>
    </div>
  );
}
