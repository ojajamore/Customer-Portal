import assert from 'node:assert/strict';
import net from 'node:net';
import { after, test } from 'node:test';

import { enqueueAlert, urgentAlertMail } from '../dist/src/services/alerts.js';

const payload = {
  reference: 'YVOS-2026-000123',
  type: 'product_feedback',
  priority: 'urgent',
};

const envKeys = [
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'ALERT_EMAIL_TO',
  'ALERT_EMAIL_FROM',
];
const originalEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
const originalStrapi = globalThis.strapi;
const logs = { info: [], warn: [], error: [] };

globalThis.strapi = {
  log: {
    info: (message) => logs.info.push(message),
    warn: (message) => logs.warn.push(message),
    error: (message) => logs.error.push(message),
  },
};

after(() => {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  globalThis.strapi = originalStrapi;
});

const smtpSink = async () => {
  let resolveMessage;
  const message = new Promise((resolve) => {
    resolveMessage = resolve;
  });
  const server = net.createServer((socket) => {
    socket.write('220 localhost ESMTP\r\n');
    let buffer = '';
    let inData = false;
    let data = '';

    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      let index;
      while ((index = buffer.indexOf('\r\n')) !== -1) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);

        if (inData) {
          if (line === '.') {
            inData = false;
            socket.write('250 OK\r\n');
            resolveMessage(data);
            data = '';
          } else {
            data += `${line}\r\n`;
          }
          continue;
        }

        const command = line.split(' ')[0].toUpperCase();
        if (command === 'EHLO' || command === 'HELO') {
          socket.write('250-localhost\r\n250 OK\r\n');
        } else if (command === 'DATA') {
          inData = true;
          socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
        } else if (command === 'QUIT') {
          socket.write('221 Bye\r\n');
          socket.end();
        } else {
          socket.write('250 OK\r\n');
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    message,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};

test('urgent alert mail contains only reference, type and priority', () => {
  const mail = urgentAlertMail(payload, 'alerts@example.test', 'staff@example.test');

  assert.equal(mail.from, 'alerts@example.test');
  assert.equal(mail.to, 'staff@example.test');
  assert.equal(mail.subject, 'Urgent submission YVOS-2026-000123');
  assert.equal(
    mail.text,
    'Reference: YVOS-2026-000123\nType: product_feedback\nPriority: urgent\n',
  );
});

test('enqueueAlert sends the three-field mail when SMTP is configured', async () => {
  process.env.SMTP_HOST = 'smtp.example.test';
  process.env.SMTP_PORT = '2525';
  process.env.SMTP_USER = '';
  process.env.SMTP_PASSWORD = '';
  process.env.ALERT_EMAIL_TO = 'staff@example.test';
  process.env.ALERT_EMAIL_FROM = 'alerts@example.test';
  logs.info.length = 0;

  const sent = [];
  await enqueueAlert(payload, async (mail) => sent.push(mail));

  assert.deepEqual(sent, [urgentAlertMail(payload, 'alerts@example.test', 'staff@example.test')]);
  assert.equal(logs.info.length, 1);
});

test('enqueueAlert delivers urgent mail through SMTP immediately', async () => {
  const sink = await smtpSink();
  let timer;

  try {
    process.env.SMTP_HOST = '127.0.0.1';
    process.env.SMTP_PORT = String(sink.port);
    process.env.SMTP_USER = '';
    process.env.SMTP_PASSWORD = '';
    process.env.ALERT_EMAIL_FROM = 'alerts@example.test';
    process.env.ALERT_EMAIL_TO = 'staff@example.test';

    await enqueueAlert(payload);
    const mail = await Promise.race([
      sink.message,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('mail delivery timed out')), 5000);
      }),
    ]);

    assert.match(mail, /Reference: YVOS-2026-000123/);
    assert.match(mail, /Type: product_feedback/);
    assert.match(mail, /Priority: urgent/);
  } finally {
    clearTimeout(timer);
    await sink.close();
  }
});

test('enqueueAlert skips when no destination is configured', async () => {
  delete process.env.SMTP_HOST;
  delete process.env.ALERT_EMAIL_TO;
  delete process.env.ALERT_EMAIL_FROM;
  delete process.env.SMTP_USER;
  logs.warn.length = 0;

  await enqueueAlert(payload, () => {
    throw new Error('should not send');
  });

  assert.equal(logs.warn.length, 1);
});
