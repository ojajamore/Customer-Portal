import rules from '@contract/submission-rules.json';

export const contract = rules;

export type SubmissionType =
  | 'missing_product'
  | 'product_suggestion'
  | 'product_feedback'
  | 'shopping_experience';

export const submissionTypes = contract.enums.type as SubmissionType[];

export function isSubmissionType(value: string | undefined): value is SubmissionType {
  return submissionTypes.includes(value as SubmissionType);
}
