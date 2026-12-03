import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import {
  deleteSubmissionsByDocumentIds,
  isRetentionCronEnabled,
  isRetentionDryRun,
  purgeAuditLogs,
  purgeExpiredImages,
  purgeOldSubmissions,
  purgeSpamSubmissions,
  registerRetentionCron,
  retentionCronSchedule,
  runRetention,
} from '../dist/src/services/retention.js';

const directory = await mkdtemp(path.join(os.tmpdir(), 'yvos-retention-'));
process.env.PRIVATE_UPLOAD_DIR = directory;
after(async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await rm(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      if (error?.code !== 'EBUSY') throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
});

const imageFile = async (name) => {
  const target = path.join(directory, name);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, 'webp');
  return target;
};

const withEnv = async (values, fn) => {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );

  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }

  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const fakeDb = (respond, { denyWrites = false } = {}) => {
  const calls = [];
  const fail = () => {
    throw new Error('write attempted');
  };
  const db = (table) => {
    const query = {
      columns: [],
      wheres: [],
      ins: [],
      joins: [],
      select(...args) {
        calls.push(['select', table, args, query.wheres, query.ins]);
        query.columns = args;
        return query;
      },
      pluck(column) {
        calls.push(['pluck', table, column, query.wheres, query.ins]);
        query.columns = [column];
        return query;
      },
      join(...args) {
        query.joins.push(args);
        return query;
      },
      where(...args) {
        query.wheres.push(args);
        return query;
      },
      whereIn(column, values) {
        query.ins.push([column, values]);
        return query;
      },
      del() {
        calls.push(['del', table, query.wheres, query.ins]);
        if (denyWrites) fail();
        return Promise.resolve(1);
      },
      update: fail,
      insert: fail,
      then(resolve, reject) {
        return Promise.resolve(respond(table, query)).then(resolve, reject);
      },
    };
    return query;
  };
  db.calls = calls;
  db.transaction = denyWrites ? fail : async (fn) => fn(db);
  return db;
};

const deletedTables = (db) =>
  db.calls.filter(([operation]) => operation === 'del').map(([, table]) => table);

test('cron settings default to enabled nightly and dry run off', async () => {
  await withEnv(
    {
      RETENTION_CRON_ENABLED: undefined,
      RETENTION_CRON_SCHEDULE: undefined,
      RETENTION_DRY_RUN: undefined,
      TZ: undefined,
    },
    () => {
      assert.equal(isRetentionCronEnabled(), true);
      assert.equal(retentionCronSchedule(), '0 3 * * *');
      assert.equal(isRetentionDryRun(), false);
    },
  );

  await withEnv(
    { RETENTION_CRON_ENABLED: 'false', RETENTION_CRON_SCHEDULE: '0 4 * * *', RETENTION_DRY_RUN: '1' },
    () => {
      assert.equal(isRetentionCronEnabled(), false);
      assert.equal(retentionCronSchedule(), '0 4 * * *');
      assert.equal(isRetentionDryRun(), true);
    },
  );
});

test('registers the retention cron task with a schedule and timezone', async () => {
  await withEnv(
    { RETENTION_CRON_ENABLED: undefined, RETENTION_CRON_SCHEDULE: undefined, TZ: 'Europe/London' },
    () => {
      const added = [];
      const registered = registerRetentionCron({
        cron: {
          add(tasks) {
            added.push(tasks);
          },
        },
      });

      assert.equal(registered, true);
      assert.equal(added.length, 1);
      assert.deepEqual(Object.keys(added[0]), ['retention']);
      assert.equal(typeof added[0].retention.task, 'function');
      assert.deepEqual(added[0].retention.options, {
        rule: '0 3 * * *',
        tz: 'Europe/London',
      });
    },
  );
});

test('expired images lose their file, link and row', async () => {
  const file = await imageFile('2026/11/expired.webp');
  const respond = (table) => (table === 'submission_images' ? [{ id: 7, storage_path: '2026/11/expired.webp' }] : []);
  const db = fakeDb(respond);

  assert.equal(await purgeExpiredImages(db, false), 1);
  assert.equal(existsSync(file), false);
  assert.deepEqual(deletedTables(db), ['submission_images_submission_lnk', 'submission_images']);
  assert.deepEqual(db.calls[1][3][0], ['submission_image_id', [7]]);
});

test('old submissions are hard-deleted with dependants', async () => {
  const file = await imageFile('2026/11/old-submission.webp');
  const respond = (table) => {
    if (table === 'submissions') return [11, 12];
    if (table === 'submission_images as i') {
      return [{ id: 8, storage_path: '2026/11/old-submission.webp' }];
    }
    return [];
  };
  const db = fakeDb(respond);

  assert.equal(await purgeOldSubmissions(db, false), 2);
  assert.equal(existsSync(file), false);
  assert.deepEqual(deletedTables(db), [
    'submission_images_submission_lnk',
    'submission_images',
    'status_histories',
    'management_notes',
    'match_suggestions',
    'submissions_category_lnk',
    'submissions_branch_lnk',
    'submissions_demand_group_lnk',
    'status_histories_submission_lnk',
    'management_notes_submission_lnk',
    'match_suggestions_submission_lnk',
    'submissions',
  ]);
  const select = db.calls.find(([operation, table]) => operation === 'pluck' && table === 'submissions');
  assert.equal(select[3][0][0], 'created_at');
  assert.equal(select[3][0][1], '<');
  assert.ok(Math.abs(Date.parse(select[3][0][2]) - (Date.now() - 24 * 30.44 * 86400000)) < 86400000 * 2);
});

test('a submission can be hard-deleted by document id', async () => {
  const file = await imageFile('2026/11/manager-delete.webp');
  const db = fakeDb((table, query) => {
    if (table === 'submissions') {
      return query.ins.some(([column]) => column === 'document_id') ? [41] : [];
    }
    if (table === 'submission_images as i') {
      return [{ id: 12, storage_path: '2026/11/manager-delete.webp' }];
    }
    return [];
  });

  assert.equal(await deleteSubmissionsByDocumentIds(db, ['doc-41']), 1);
  assert.equal(existsSync(file), false);
  assert.deepEqual(deletedTables(db).at(-1), 'submissions');
  const select = db.calls.find(([operation, table]) => operation === 'pluck' && table === 'submissions');
  assert.deepEqual(select[4][0], ['document_id', ['doc-41']]);
});

test('spam submissions older than the spam window are purged', async () => {
  const file = await imageFile('2026/11/spam.webp');
  const respond = (table) => {
    if (table === 'submissions') return [13];
    if (table === 'submission_images as i') {
      return [{ id: 9, storage_path: '2026/11/spam.webp' }];
    }
    return [];
  };
  const db = fakeDb(respond);

  assert.equal(await purgeSpamSubmissions(db, false), 1);
  assert.equal(existsSync(file), false);
  assert.deepEqual(deletedTables(db).at(-1), 'submissions');
  const select = db.calls.find(([operation, table]) => operation === 'pluck' && table === 'submissions');
  const where = select[3].find(([column]) => column === 'is_spam');
  assert.deepEqual(where, ['is_spam', true]);
  const dateWhere = select[3].find(([column]) => column === 'created_at');
  assert.ok(Math.abs(Date.parse(dateWhere[2]) - (Date.now() - 30 * 86400000)) < 60000);
});

test('audit rows beyond the policy are pruned', async () => {
  const db = fakeDb((table) => (table === 'audit_logs' ? [21, 22] : []));

  assert.equal(await purgeAuditLogs(db, false), 2);
  assert.deepEqual(deletedTables(db), ['audit_logs_actor_lnk', 'audit_logs']);
  assert.deepEqual(db.calls[1][3][0], ['audit_log_id', [21, 22]]);
});

test('dry run reports counts and performs no writes', async () => {
  const file = await imageFile('2026/11/dry-run.webp');
  const logs = [];
  const previous = globalThis.strapi;
  globalThis.strapi = { log: { info: (line) => logs.push(line) } };

  await withEnv({ RETENTION_DRY_RUN: '1' }, async () => {
    const respond = (table, query) => {
      if (table === 'submission_images') {
        return [{ id: 10, storage_path: '2026/11/dry-run.webp' }];
      }
      if (table === 'submissions') {
        return query.wheres.some(([column]) => column === 'is_spam') ? [31] : [30];
      }
      if (table === 'audit_logs') return [32];
      return [];
    };
    const db = fakeDb(respond, { denyWrites: true });

    try {
      assert.deepEqual(await runRetention(db), {
        images: 1,
        submissions: 1,
        spam: 1,
        auditLogs: 1,
      });
      assert.equal(db.calls.some(([operation]) => ['del', 'update', 'insert'].includes(operation)), false);
      assert.equal(existsSync(file), true);
      assert.match(logs.join('\n'), /dryRun=true images=1 submissions=1 spam=1 auditLogs=1/);
    } finally {
      globalThis.strapi = previous;
    }
  });
});
