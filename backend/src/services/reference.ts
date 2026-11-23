import { randomUUID } from 'node:crypto';
import { getContract } from './contract';

export const nextReference = async (trx: any, now: Date = new Date()): Promise<string> => {
  const { prefix } = getContract().reference;
  const year = now.getUTCFullYear();
  const rows: Array<{ last_value?: number | string; lastValue?: number | string }> =
    await trx('reference_counters')
      .insert({
        document_id: randomUUID(),
        year,
        last_value: 1,
        locale: 'en',
        published_at: null,
        created_at: now,
        updated_at: now,
      })
      .onConflict('year')
      .merge({
        last_value: trx.raw('"reference_counters"."last_value" + 1'),
        updated_at: now,
      })
      .returning(['last_value']);

  const raw = rows[0]?.last_value ?? rows[0]?.lastValue ?? 0;
  const value = Number(raw);
  return `${prefix}-${year}-${String(value).padStart(6, '0')}`;
};

export default { nextReference };
