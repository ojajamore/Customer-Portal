import { getContract } from './contract';
import { ApiError } from './errors';

export type ValidationDetail = {
  field: string;
  rule: 'unknown' | 'forbidden' | 'required' | 'maxLength';
  message: string;
};

export class ValidationError extends ApiError {
  constructor(readonly details: ValidationDetail[]) {
    super(400, 'VALIDATION_ERROR', 'Submission validation failed', details);
    this.name = 'ValidationError';
  }
}

export const validateFields = (data: Record<string, unknown>, type: string): void => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new ValidationError([{ field: 'data', rule: 'unknown', message: 'data must be an object' }]);
  }

  const contract = getContract();
  const rule = contract.validation[type];

  if (!rule) {
    throw new ValidationError([{ field: 'type', rule: 'unknown', message: `Unsupported type: ${type}` }]);
  }

  const allowed = new Set<string>([...contract.fields.shared, ...rule.required, ...rule.optional]);
  const forbidden = new Set<string>([...contract.fields.serverOnly, ...rule.rejected]);
  const required = new Set<string>(['clientRequestId', 'type', ...rule.required]);
  const details: ValidationDetail[] = [];

  for (const field of Object.keys(data)) {
    if (allowed.has(field)) continue;
    const isForbidden = forbidden.has(field);
    details.push({
      field,
      rule: isForbidden ? 'forbidden' : 'unknown',
      message: isForbidden ? `${field} is not client-writable` : `${field} is not an allowed field`,
    });
  }
  if (details.length) throw new ValidationError(details);

  for (const field of required) {
    const value = data[field];
    if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
      details.push({ field, rule: 'required', message: `${field} is required` });
    }
  }

  for (const [field, rawLimit] of Object.entries(contract.limits)) {
    const limit = rawLimit as number;
    const value = data[field];
    if (Number.isInteger(limit) && typeof value === 'string' && value.length > limit) {
      details.push({ field, rule: 'maxLength', message: `${field} must be at most ${limit} characters` });
    }
  }

  if (details.length) throw new ValidationError(details);
};

export default { validateFields, ValidationError };
