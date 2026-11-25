import contract from '@contract/submission-rules.json';

export type SubmissionType = keyof typeof contract.validation;

export type FormCondition = {
  field: string;
  equals?: string;
  lte?: number;
  includes?: string;
};

export type FormOption = { value: string; label: string };

export type FormField = {
  name: string;
  kind: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  requiredWhen?: FormCondition;
  visibleWhen?: FormCondition;
  maxLength?: number;
  options?: FormOption[];
  items?: { name: string; label: string }[];
  legacy?: string;
  default?: string;
  noFuture?: boolean;
  scaleLabels?: Record<string, string>;
};

export type FormSection = { id: string; title?: string; fields: FormField[] };

export type FormDefinition = {
  title: string;
  subtitle: string;
  sections: FormSection[];
};

export type FieldValue = string | string[] | Record<string, string>;
export type FormValues = Record<string, FieldValue>;

const forms = contract.forms as unknown as {
  shared: Record<string, { title: string; fields: FormField[] }>;
  types: Record<string, { title: string; subtitle: string; sections: { id: string; title?: string; shared?: string; fields?: FormField[] }[] }>;
};

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);

const conditionMatches = (condition: FormCondition | undefined, values: FormValues): boolean => {
  if (!condition?.field) return true;
  const actual = values[condition.field];
  if ('equals' in condition) return actual === condition.equals;
  if ('lte' in condition) return Number(actual) <= Number(condition.lte);
  if ('includes' in condition) return Array.isArray(actual) && actual.includes(condition.includes as string);
  return true;
};

export const fieldVisible = (field: FormField, values: FormValues): boolean =>
  !field.visibleWhen || conditionMatches(field.visibleWhen, values);

export const fieldRequired = (field: FormField, values: FormValues): boolean =>
  Boolean(field.required || (field.requiredWhen && conditionMatches(field.requiredWhen, values)));

export function formDefinition(type: SubmissionType): FormDefinition {
  const definition = forms.types[type];
  return {
    title: definition.title,
    subtitle: definition.subtitle,
    sections: definition.sections.map((section) => ({
      id: section.id,
      title: section.shared ? forms.shared[section.shared].title : section.title,
      fields: section.shared
        ? forms.shared[section.shared].fields
        : (section.fields ?? []),
    })),
  };
}

export function formFields(type: SubmissionType): FormField[] {
  return formDefinition(type).sections.flatMap((section) => section.fields);
}

export function defaultValues(type: SubmissionType): FormValues {
  const values: FormValues = {};
  for (const field of formFields(type)) {
    if (field.default) values[field.name] = field.default;
    else if (field.kind === 'checkbox') values[field.name] = [];
    else if (field.kind === 'ratingGroup') values[field.name] = {};
    else values[field.name] = '';
  }
  return values;
}

export function visibleValues(type: SubmissionType, values: FormValues): FormValues {
  const result: FormValues = {};
  for (const field of formFields(type)) {
    if (!fieldVisible(field, values)) continue;
    const value = values[field.name];
    if (isEmpty(value)) continue;
    if (field.kind === 'rating') result[field.name] = String(Number(value));
    else if (field.kind === 'ratingGroup') {
      const source = (value ?? {}) as Record<string, string>;
      result[field.name] = Object.fromEntries(
        Object.entries(source).filter(([, rating]) => !isEmpty(rating)),
      );
    } else result[field.name] = value;
  }
  return result;
}

const feedbackCategoryFor = (type: SubmissionType, values: FormValues): string => {
  if (type === 'product_feedback') {
    const issues = values.whatWentWrong;
    if (Array.isArray(issues)) {
      if (issues.includes('expired')) return 'freshness_expiry';
      if (issues.includes('packaging')) return 'packaging';
      if (issues.includes('price')) return 'price';
    }
    return 'quality';
  }
  if (type === 'shopping_experience') {
    const topics = values.feedbackTopics;
    if (Array.isArray(topics)) {
      if (topics.includes('staff')) return 'staff_service';
      if (topics.includes('checkout')) return 'checkout';
      if (topics.includes('store')) return 'store_layout';
    }
    return 'other';
  }
  return 'other';
};

export function buildSubmissionPayload(
  type: SubmissionType,
  clientRequestId: string,
  src: string | null,
  values: FormValues,
  categories: { id: string; name: string }[],
): Record<string, unknown> {
  const fields = formFields(type);
  const fieldValues = visibleValues(type, values);
  const categoryValue = values.category;
  if (typeof categoryValue === 'string' && categoryValue) {
    fieldValues.categoryName = categories.find((category) => category.id === categoryValue)?.name ?? '';
  }

  const validation = contract.validation as unknown as Record<string, { rejected?: string[] }>;
  const payload: Record<string, unknown> = {
    type,
    clientRequestId,
    website: '',
    formType: type,
    submittedAt: new Date().toISOString(),
    storeLocation: String(fieldValues.storeLocation ?? ''),
    fieldValues,
  };
  if (!(validation[type]?.rejected ?? []).includes('feedbackCategory')) {
    payload.feedbackCategory = feedbackCategoryFor(type, values);
  }
  if (src) payload.src = src;

  for (const field of fields) {
    if (!field.legacy || !fieldVisible(field, values)) continue;
    const value = fieldValues[field.name];
    if (isEmpty(value)) continue;
    if (field.legacy === 'images') continue;
    if (field.legacy === 'rating') payload[field.legacy] = String(Number(value));
    else if (Array.isArray(value)) payload[field.legacy] = value.join(',');
    else payload[field.legacy] = String(value);
  }

  return payload;
}
