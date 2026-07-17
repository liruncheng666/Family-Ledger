import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(amount: number | null) {
  if (amount === null) return '—';
  return new Intl.NumberFormat("zh-CN", {
    style: "currency",
    currency: "CNY",
    minimumFractionDigits: 0,
  }).format(amount);
}

/**
 * 生成唯一 ID（P1）。旧代码用 `${prefix}-${Date.now()}`，两人同一毫秒新建会撞 ID。
 * 优先用 crypto.randomUUID（HTTPS/localhost 可用），降级用时间戳+随机数。
 */
export function genId(prefix: string): string {
  const uuid = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${uuid}`;
}
