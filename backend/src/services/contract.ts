import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

type Contract = Record<string, any>;

const root = existsSync(path.join(process.cwd(), 'contracts'))
  ? process.cwd()
  : path.resolve(process.cwd(), '..');

let cached: Contract | undefined;

export const getContract = (): Contract => {
  if (cached) return cached;

  try {
    execFileSync(process.execPath, [path.join(root, 'scripts', 'validate-contracts.mjs')], {
      stdio: 'pipe',
    });
  } catch (error) {
    const detail = (error as { stderr?: Buffer }).stderr?.toString('utf8') ?? String(error);
    throw new Error(`Invalid submission contract: ${detail}`);
  }

  const contract: Contract = JSON.parse(
    readFileSync(path.join(root, 'contracts', 'submission-rules.json'), 'utf8'),
  );
  cached = contract;
  return contract;
};

export default { getContract };
