const SIGNED_DECIMAL_DRAFT = /^-?(?:\d*(?:\.\d*)?)?$/;
const COMPLETE_SIGNED_DECIMAL = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * Normalize common mobile keyboard variants while preserving intermediate
 * states such as "-" and "-." so a controlled input does not jump back to 0.
 */
export function normalizeSignedDecimalDraft(raw: string): string | null {
  const normalized = raw
    .trim()
    .replace(/[−–—﹣－]/g, '-')
    .replace(/，/g, ',')
    .replace(',', '.');

  return SIGNED_DECIMAL_DRAFT.test(normalized) ? normalized : null;
}

export function parseSignedDecimalDraft(raw: string): number | null {
  if (!COMPLETE_SIGNED_DECIMAL.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}
