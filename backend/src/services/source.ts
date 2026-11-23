import { getContract } from './contract';

export const normalizeSource = (value: unknown): string => {
  const { allowed, fallback } = getContract().sourceTags;
  const tag = typeof value === 'string' ? value.trim() : '';
  return allowed.includes(tag) ? tag : fallback;
};

export default { normalizeSource };
