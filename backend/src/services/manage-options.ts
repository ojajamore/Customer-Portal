import { getContract } from './contract';

export const getManageOptions = (): Record<string, any> => {
  const contract = getContract();
  return {
    type: contract.enums.type,
    status: contract.enums.status,
    priority: contract.enums.priority,
    statusTransitions: contract.statusTransitions,
  };
};

export default { getManageOptions };
