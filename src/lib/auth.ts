import { useEffect, useState } from 'react';
import type { AuthContext } from '../types';

export type AuthState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'authenticated'; context: AuthContext };

/**
 * 全局 fetch 封装：自动带 cookie，401 抛出特定错误，由调用方处理跳转。
 */
export async function authFetch(input: RequestInfo, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.body && !(init?.headers as any)?.['Content-Type']
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(init?.headers ?? {}),
    },
  });
  return res;
}

export async function fetchAuthMe(): Promise<AuthContext | null> {
  const res = await authFetch('/api/auth/me');
  if (res.status === 401) return null;
  if (!res.ok) throw new Error('获取登录信息失败');
  return await res.json();
}

export async function login(username: string, password: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await authFetch('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  if (res.ok) return { ok: true };
  const j = await res.json().catch(() => ({}));
  return { ok: false, error: j.error || '登录失败' };
}

export async function logout(): Promise<void> {
  await authFetch('/api/auth/logout', { method: 'POST' });
}

export async function changePassword(oldPassword: string, newPassword: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await authFetch('/api/auth/password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword }),
  });
  if (res.ok) return { ok: true };
  const j = await res.json().catch(() => ({}));
  return { ok: false, error: j.error || '修改密码失败' };
}

export async function updateAvatar(avatar: string | null): Promise<{ ok: true; avatar: string | null } | { ok: false; error: string }> {
  const res = await authFetch('/api/auth/avatar', {
    method: 'POST',
    body: JSON.stringify({ avatar }),
  });
  if (res.ok) {
    const j = await res.json();
    return { ok: true, avatar: j.avatar };
  }
  const j = await res.json().catch(() => ({}));
  return { ok: false, error: j.error || '头像更新失败' };
}

/** 全局登录状态 hook */
export function useAuth() {
  const [state, setState] = useState<AuthState>({ status: 'loading' });

  const refresh = async () => {
    try {
      const ctx = await fetchAuthMe();
      if (!ctx) setState({ status: 'unauthenticated' });
      else setState({ status: 'authenticated', context: ctx });
    } catch (e) {
      setState({ status: 'unauthenticated' });
    }
  };

  useEffect(() => { refresh(); }, []);

  return { state, refresh, setState };
}
