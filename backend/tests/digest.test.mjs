import assert from 'node:assert/strict';
import { after, test } from 'node:test';

import {
  dailyDigestLookbackHours,
  dailyDigestMail,
  dailyDigestSchedule,
  isDailyDigestEnabled,
  registerDigestCron,
  sendDailyDigest,
} from '../dist/src/services/digest.js';

const envKeys = [
  'DAILY_DIGEST_ENABLED',
  'DAILY_DIGEST_SCHEDULE',
  'DAILY_DIGEST_LOOKBACK_HOURS',
  'SMTP_HOST',
  'SMTP_USER',
  'ALERT_EMAIL_TO',
  'ALERT_EMAIL_FROM',
  'TZ',
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const originalStrapi = globalThis.strapi;

after(() => {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  globalThis.strapi = originalStrapi;
});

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

const fakeKnex = (rows) => {
  const calls = [];
  const query = {
    select(...args) {
      calls.push(['select', ...args]);
      return query;
    },
    where(...args) {
      calls.push(['where', ...args]);
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve(rows).then(resolve, reject);
    },
  };
  const knex = (table) => {
    calls.push(['table', table]);
    return query;
  };
  knex.calls = calls;
  return knex;
};

test('digest defaults to disabled with a 07:00 schedule and 24 hour window', async () => {
  await withEnv(
    {
      DAILY_DIGEST_ENABLED: undefined,
      DAILY_DIGEST_SCHEDULE: undefined,
      DAILY_DIGEST_LOOKBACK_HOURS: undefined,
    },
    () => {
      assert.equal(isDailyDigestEnabled(), false);
      assert.equal(dailyDigestSchedule(), '0 7 * * *');
      assert.equal(dailyDigestLookbackHours(), 24);
    },
  );

  for (const value of ['1', 'true', 'TRUE', 'yes', 'on']) {
    await withEnv({ DAILY_DIGEST_ENABLED: value }, () => {
      assert.equal(isDailyDigestEnabled(), true);
    });
  }

  for (const value of [undefined, '', 'false', '0', 'no', 'off']) {
    await withEnv({ DAILY_DIGEST_ENABLED: value }, () => {
      assert.equal(isDailyDigestEnabled(), false);
    });
  }

  await withEnv(
    { DAILY_DIGEST_SCHEDULE: '0 8 * * *', DAILY_DIGEST_LOOKBACK_HOURS: '12' },
    () => {
      assert.equal(dailyDigestSchedule(), '0 8 * * *');
      assert.equal(dailyDigestLookbackHours(), 12);
    },
  );
});

test('registers the digest cron only when enabled', async () => {
  await withEnv({ DAILY_DIGEST_ENABLED: 'false' }, () => {
    const added = [];
    const registered = registerDigestCron({
      cron: {
        add(tasks) {
          added.push(tasks);
        },
      },
    });

    assert.equal(registered, false);
    assert.deepEqual(added, []);
  });

  await withEnv(
    {
      DAILY_DIGEST_ENABLED: '1',
      DAILY_DIGEST_SCHEDULE: undefined,
      TZ: 'Europe/London',
    },
    () => {
      const added = [];
      const registered = registerDigestCron({
        cron: {
          add(tasks) {
            added.push(tasks);
          },
        },
      });

      assert.equal(registered, true);
      assert.equal(added.length, 1);
      assert.deepEqual(Object.keys(added[0]), ['daily-digest']);
      assert.equal(typeof added[0]['daily-digest'].task, 'function');
      assert.deepEqual(added[0]['daily-digest'].options, {
        rule: '0 7 * * *',
        tz: 'Europe/London',
      });
    },
  );
});

test('digest mail carries counts and references but never customer free text', () => {
  const marker = 'FREE_TEXT_MARKER_SHOULD_NOT_LEAK';
  const mail = dailyDigestMail(
    [
      {
        reference: 'YVOS-2026-0001',
        type: 'missing_product',
        priority: 'normal',
        comments: marker,
        description: marker,
      },
      {
        reference: 'YVOS-2026-0002',
        type: 'product_feedback',
        priority: 'urgent',
        comments: marker,
      },
      {
        reference: 'YVOS-2026-0003',
        type: 'missing_product',
        priority: 'normal',
        comments: marker,
      },
    ],
    'digest@example.test',
    'staff@example.test',
    new Date('2026-11-25T12:34:56.000Z'),
  );

  assert.equal(mail.from, 'digest@example.test');
  assert.equal(mail.to, 'staff@example.test');
  assert.equal(mail.subject, 'Daily digest 2026-11-25');
  assert.equal(
    mail.text,
    'Count: 3\n' +
      'References: YVOS-2026-0001, YVOS-2026-0002, YVOS-2026-0003\n' +
      'Type: missing_product=2, product_feedback=1\n' +
      'Priority: normal=2, urgent=1\n',
  );
  assert.equal(JSON.stringify(mail).includes(marker), false);
});

test('sendDailyDigest uses the injected sender and metadata-only query', async () => {
  const previous = globalThis.strapi;
  const knex = fakeKnex([
    {
      reference: 'YVOS-2026-0004',
      type: 'food_safety',
      priority: 'urgent',
      comments: 'FREE_TEXT_MARKER_SHOULD_NOT_LEAK',
    },
  ]);
  const logs = [];
  globalThis.strapi = {
    db: { connection: knex },
    log: {
      info: (line) => logs.push(line),
      warn: (line) => logs.push(line),
      error: (line) => logs.push(line),
    },
  };

  try {
    await withEnv(
      {
        DAILY_DIGEST_ENABLED: '1',
        DAILY_DIGEST_LOOKBACK_HOURS: '24',
        SMTP_HOST: 'smtp.example.test',
        SMTP_USER: '',
        ALERT_EMAIL_TO: 'staff@example.test',
        ALERT_EMAIL_FROM: 'digest@example.test',
      },
      async () => {
        const sent = [];
        await sendDailyDigest(
          async (mail) => sent.push(mail),
          new Date('2026-11-25T12:00:00.000Z'),
        );

        assert.deepEqual(knex.calls, [
          ['table', 'submissions as s'],
          ['select', 's.reference', 's.type', 's.priority'],
          ['where', 's.is_spam', false],
          ['where', 's.created_at', '>=', '2026-11-24T12:00:00.000Z'],
        ]);
        assert.equal(sent.length, 1);
        assert.equal(sent[0].text.includes('FREE_TEXT_MARKER_SHOULD_NOT_LEAK'), false);
        assert.match(sent[0].text, /Count: 1/);
        assert.match(sent[0].text, /References: YVOS-2026-0004/);
        assert.match(logs.join('\n'), /daily-digest sent count=1/);
      },
    );
  } finally {
    globalThis.strapi = previous;
  }
});

test('sendDailyDigest skips when SMTP is not configured', async () => {
  const previous = globalThis.strapi;
  const logs = [];
  let sendCalled = false;
  globalThis.strapi = {
    log: {
      info: (line) => logs.push(line),
      warn: (line) => logs.push(line),
      error: (line) => logs.push(line),
    },
  };

  try {
    await withEnv(
      {
        SMTP_HOST: undefined,
        SMTP_USER: undefined,
        ALERT_EMAIL_TO: undefined,
        ALERT_EMAIL_FROM: undefined,
      },
      async () => {
        await sendDailyDigest(() => {
          sendCalled = true;
          throw new Error('should not send');
        });
        assert.equal(sendCalled, false);
        assert.match(logs.join('\n'), /daily-digest skipped: SMTP destination not configured/);
      },
    );
  } finally {
    globalThis.strapi = previous;
  }
});
