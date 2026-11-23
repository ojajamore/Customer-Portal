import { getContract } from './contract';
import { ValidationError } from './validation';

export const assertTransition = (from: unknown, to: unknown): void => {
  const contract = getContract();
  const allowed: string[] = contract.statusTransitions[String(from)] ?? [];

  if (!allowed.includes(String(to))) {
    throw new ValidationError([
      {
        field: 'toStatus',
        rule: 'forbidden',
        message: `Cannot change status from ${String(from)} to ${String(to)}`,
      },
    ]);
  }
};

export default { assertTransition };
