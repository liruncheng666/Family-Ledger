import React, { useEffect, useState } from 'react';
import { cn } from '../lib/utils';
import { normalizeSignedDecimalDraft, parseSignedDecimalDraft } from '../lib/signedNumber';

interface SignedNumberInputProps {
  value: number;
  onValueChange: (value: number) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}

/**
 * Signed-decimal editor for desktop and mobile. The sign button supports
 * mobile numeric keyboards that do not expose a minus key.
 */
export function SignedNumberInput({
  value,
  onValueChange,
  className,
  placeholder = '0（可为负）',
  ariaLabel = '有符号金额',
}: SignedNumberInputProps) {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const updateDraft = (raw: string) => {
    const normalized = normalizeSignedDecimalDraft(raw);
    if (normalized === null) return;
    setDraft(normalized);
    const parsed = parseSignedDecimalDraft(normalized);
    if (parsed !== null) onValueChange(parsed);
  };

  const toggleSign = () => {
    const parsed = parseSignedDecimalDraft(draft);
    if (parsed === null || parsed === 0) {
      if (draft.startsWith('-')) {
        setDraft('0');
        onValueChange(0);
      } else {
        setDraft('-');
      }
      return;
    }
    const next = -parsed;
    setDraft(String(next));
    onValueChange(next);
  };

  const settleDraft = () => {
    if (parseSignedDecimalDraft(draft) === null) setDraft(String(value));
  };

  return (
    <div className="flex w-full">
      <input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="done"
        value={draft}
        onChange={event => updateDraft(event.target.value)}
        onBlur={settleDraft}
        aria-label={ariaLabel}
        placeholder={placeholder}
        className={cn(
          'min-w-0 flex-1 border border-ledger-border rounded-l-xl px-3 py-3 text-[12px] bg-ledger-bg focus:outline-none focus:ring-1 focus:ring-ledger-fg/20',
          className,
        )}
      />
      <button
        type="button"
        onPointerDown={event => event.preventDefault()}
        onClick={toggleSign}
        aria-label="切换金额正负号"
        title="切换正负号"
        className="min-h-[44px] min-w-[48px] border border-l-0 border-ledger-border rounded-r-xl bg-white px-3 text-sm font-mono text-ledger-fg hover:bg-ledger-bg active:bg-slate-100 transition-colors"
      >
        ±
      </button>
    </div>
  );
}
