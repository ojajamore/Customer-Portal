import { getContract } from './contract';
import { ApiError } from './errors';

export type ValidationDetail = {
  field: string;
  rule: 'unknown' | 'forbidden' | 'required' | 'maxLength' | 'format' | 'range' | 'options';
  message: string;
};

export class ValidationError extends ApiError {
  constructor(readonly details: ValidationDetail[]) {
    super(400, 'VALIDATION_ERROR', 'Submission validation failed', details);
    this.name = 'ValidationError';
  }
}

type FormField = Record<string, any>;
type FormValues = Record<string, unknown>;

const isObject = (value: unknown): value is FormValues =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

const conditionMatches = (condition: FormField | undefined, values: FormValues): boolean => {
  if (!condition?.field) return true;
  const actual = values[condition.field];
  if ('equals' in condition) return actual === condition.equals;
  if ('lte' in condition) return Number(actual) <= Number(condition.lte);
  if ('includes' in condition) return Array.isArray(actual) && actual.includes(condition.includes);
  return true;
};

const isVisible = (field: FormField, values: FormValues): boolean =>
  !field.visibleWhen || conditionMatches(field.visibleWhen, values);

const isRequired = (field: FormField, values: FormValues): boolean =>
  Boolean(field.required || (field.requiredWhen && conditionMatches(field.requiredWhen, values)));

const formFieldsFor = (type: string): FormField[] => {
  const contract = getContract();
  const definition = contract.forms?.types?.[type];
  const fields: FormField[] = [...(contract.forms?.shared?.store?.fields ?? [])];
  for (const section of definition?.sections ?? []) {
    if (section.shared) fields.push(...(contract.forms?.shared?.[section.shared]?.fields ?? []));
    fields.push(...(section.fields ?? []));
  }
  return fields.filter((field, index) => fields.findIndex((item) => item.name === field.name) === index);
};

const validateFormValues = (data: FormValues, type: string, details: ValidationDetail[]): void => {
  const values = data.fieldValues;
  if (!isObject(values)) {
    details.push({ field: 'fieldValues', rule: 'format', message: 'fieldValues must be an object' });
    return;
  }

  for (const field of formFieldsFor(type)) {
    if (!isVisible(field, values)) continue;
    const value = values[field.name];
    if (isRequired(field, values) && isEmpty(value)) {
      details.push({ field: `fieldValues.${field.name}`, rule: 'required', message: `${field.name} is required` });
      continue;
    }
    if (isEmpty(value)) continue;

    if (field.maxLength && typeof value === 'string' && value.length > field.maxLength) {
      details.push({
        field: `fieldValues.${field.name}`,
        rule: 'maxLength',
        message: `${field.name} must be at most ${field.maxLength} characters`,
      });
    }

    const optionValues = (field.options ?? []).map((option: FormField) => option.value);
    if (optionValues.length) {
      const selected = Array.isArray(value) ? value : [value];
      if (selected.some((item) => !optionValues.includes(item))) {
        details.push({ field: `fieldValues.${field.name}`, rule: 'options', message: `${field.name} has an invalid option` });
      }
    }

    if (field.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) {
      details.push({ field: `fieldValues.${field.name}`, rule: 'format', message: `${field.name} must be a valid email` });
    }
    if (field.kind === 'url') {
      try {
        new URL(String(value));
      } catch {
        details.push({ field: `fieldValues.${field.name}`, rule: 'format', message: `${field.name} must be a valid URL` });
      }
    }
    if (field.kind === 'date') {
      const date = String(value);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
        details.push({ field: `fieldValues.${field.name}`, rule: 'format', message: `${field.name} must be a valid date` });
      } else if (field.noFuture && date > new Date().toISOString().slice(0, 10)) {
        details.push({ field: `fieldValues.${field.name}`, rule: 'range', message: `${field.name} cannot be in the future` });
      }
    }
    if (field.kind === 'rating') {
      const rating = Number(value);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        details.push({ field: `fieldValues.${field.name}`, rule: 'range', message: `${field.name} must be between 1 and 5` });
      }
    }
    if (field.kind === 'ratingGroup') {
      if (!isObject(value)) {
        details.push({ field: `fieldValues.${field.name}`, rule: 'format', message: `${field.name} must be an object` });
      } else {
        for (const item of field.items ?? []) {
          if (isEmpty(value[item.name])) continue;
          const rating = Number(value[item.name]);
          if (Number.isFinite(rating) && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
            details.push({
              field: `fieldValues.${field.name}.${item.name}`,
              rule: 'range',
              message: `${field.name}.${item.name} must be between 1 and 5`,
            });
          }
        }
      }
    }
  }
};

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

  validateFormValues(data, type, details);
  if (details.length) throw new ValidationError(details);
};

export default { validateFields, ValidationError };
