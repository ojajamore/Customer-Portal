import type { RegisterOptions } from 'react-hook-form';
import { contract, type SubmissionType } from './contract';

export type FieldKind = 'text' | 'textarea' | 'select' | 'rating';

export type FieldSpec = {
  name: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  maxLength?: number;
  options?: string[];
};

const LABELS: Record<string, string> = {
  productName: 'Product name',
  category: 'Category',
  brand: 'Brand',
  description: 'What would you like to see?',
  purchaseFrequency: 'How often would you buy it?',
  comments: 'Anything else we should know?',
  rating: 'Rating',
  feedbackCategory: 'What is this about?',
};

const KINDS: Record<string, FieldKind> = {
  productName: 'text',
  category: 'select',
  brand: 'text',
  description: 'textarea',
  purchaseFrequency: 'select',
  comments: 'textarea',
  rating: 'rating',
  feedbackCategory: 'select',
};

const LIMIT_KEYS: Record<string, keyof typeof contract.limits> = {
  productName: 'productName',
  brand: 'brand',
  description: 'description',
  comments: 'comments',
};

type MatrixRow = { required: string[]; optional: string[]; rejected: string[] };

export function fieldSpecs(type: SubmissionType): FieldSpec[] {
  const matrix = contract.validation[type] as MatrixRow;
  return [...matrix.required, ...matrix.optional]
    .filter((name) => name !== 'images')
    .map((name) => {
      const limitKey = LIMIT_KEYS[name];
      const maxLength = limitKey ? (contract.limits[limitKey] as number) : undefined;
      return {
        name,
        label: LABELS[name] ?? name,
        kind: KINDS[name] ?? 'text',
        required: matrix.required.includes(name),
        maxLength,
        options:
          name === 'purchaseFrequency'
            ? contract.enums.purchaseFrequency
            : name === 'feedbackCategory'
              ? contract.enums.feedbackCategory
              : name === 'rating'
                ? ['1', '2', '3', '4', '5']
                : undefined,
      };
    });
}

export function allowedFields(type: SubmissionType): Set<string> {
  const matrix = contract.validation[type] as MatrixRow;
  return new Set([
    ...contract.fields.shared,
    'src',
    ...matrix.required,
    ...matrix.optional,
  ]);
}

export function registerOptions(spec: FieldSpec): RegisterOptions<Record<string, string>, string> {
  const options: RegisterOptions<Record<string, string>, string> = {};
  if (spec.required) options.required = `${spec.label} is required`;
  if (spec.maxLength) {
    options.maxLength = {
      value: spec.maxLength,
      message: `Use ${spec.maxLength} characters or fewer`,
    };
  }
  if (spec.name === 'rating') {
    options.validate = (value) =>
      Number(value) >= 1 && Number(value) <= 5 ? true : 'Choose a rating from 1 to 5';
  }
  return options;
}
