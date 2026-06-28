import React from 'react';
import { cn } from './utils';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
}

/**
 * 默认是首字汉字/字母 + 黑色背景；如有 src 则展示图片。
 */
export function Avatar({ name, src, size = 32, className }: AvatarProps) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn('rounded-full object-cover', className)}
        style={{ width: size, height: size }}
      />
    );
  }
  const initial = (name || '·').slice(0, 1);
  return (
    <div
      className={cn('rounded-full bg-ledger-fg text-white flex items-center justify-center font-mono', className)}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.4) }}
    >
      {initial}
    </div>
  );
}
