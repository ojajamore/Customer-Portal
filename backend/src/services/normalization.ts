const SIZE_TOKEN =
  /\b\d+(?:[.,]\d+)?\s*(?:kg|g|mg|ml|l|lt|oz|lb|pack|pcs?|ct|x)\b|\bx\d+\b/gi;

const clean = (value: string, stripSizeTokens: boolean): string => {
  let text = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/®|™|©/g, ' ');

  if (stripSizeTokens) text = text.replace(SIZE_TOKEN, ' ');

  return text
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
};

export const normalizeProductName = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const normalized = clean(value, true);
  return normalized ? normalized.slice(0, 120) : null;
};

export const normalizeBrand = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const normalized = clean(value, false);
  return normalized ? normalized.slice(0, 80) : null;
};

export default { normalizeBrand, normalizeProductName };
