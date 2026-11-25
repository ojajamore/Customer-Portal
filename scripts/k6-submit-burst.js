import http from 'k6/http';
import { check } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:8090').replace(/\/$/, '');
const HOST_HEADER = __ENV.HOST_HEADER || 'localhost';
const SUBMIT_URL = `${BASE_URL}/api/public/submissions?src=shelf`;
const CATEGORIES_URL = `${BASE_URL}/api/public/categories`;
const KNOWN_STATUSES = [200, 201, 202, 204, 400, 401, 403, 404, 413, 415, 429, 500, 502, 503, 504];

const statusCounters = {};
for (const status of KNOWN_STATUSES) {
  statusCounters[status] = new Counter(`submit_status_${status}`);
}
const statusOther = new Counter('submit_status_other');
const submitResponses = new Counter('submit_responses');
const rateLimitHits = new Counter('submit_rate_limit_429');
const serverErrors = new Counter('submit_server_errors_5xx');

export const options = {
  scenarios: {
    submit_burst: {
      executor: 'per-vu-iterations',
      vus: 20,
      iterations: 1,
      maxDuration: '60s',
    },
  },
  thresholds: {
    submit_rate_limit_429: ['count>0'],
    submit_server_errors_5xx: ['count==0'],
  },
};

function hex(value, length) {
  let text = Math.floor(value).toString(16);
  while (text.length < length) {
    text = `0${text}`;
  }
  return text.slice(-length);
}

function clientRequestId() {
  const time = hex(Date.now() % 0x100000000, 8);
  const vu = hex(__VU, 4);
  const iteration = `4${hex(__ITER, 3)}`;
  const variant = `8${hex(Math.floor(Math.random() * 0x1000), 3)}`;
  const tail = `${hex(Math.floor(Math.random() * 0x100000000), 8)}${hex(Math.floor(Math.random() * 0x10000), 4)}`;
  return `${time}-${vu}-${iteration}-${variant}-${tail}`;
}

function multipart(fields) {
  const boundary = `----yvosburst${hex(Date.now() % 0x100000000, 8)}${hex(__VU, 4)}${hex(__ITER, 4)}`;
  let body = '';
  for (const name of Object.keys(fields)) {
    body += `--${boundary}\r\n`;
    body += `Content-Disposition: form-data; name="${name}"\r\n\r\n`;
    body += `${fields[name]}\r\n`;
  }
  body += `--${boundary}--\r\n`;
  return { body, boundary };
}

export function setup() {
  const params = { headers: { Host: HOST_HEADER }, tags: { phase: 'setup' } };
  const response = http.get(CATEGORIES_URL, params);
  if (response.status !== 200) {
    throw new Error(`categories endpoint returned ${response.status}`);
  }
  let payload;
  try {
    payload = JSON.parse(response.body);
  } catch (error) {
    throw new Error('categories endpoint did not return JSON');
  }
  const list = Array.isArray(payload) ? payload : (payload && Array.isArray(payload.data) ? payload.data : []);
  const category = list.find((item) => item && typeof item.id === 'string' && item.id.length > 0);
  if (!category) {
    throw new Error('categories endpoint returned no usable category id');
  }
  return { categoryId: category.id };
}

function recordStatus(status) {
  submitResponses.add(1);
  if (statusCounters[status]) {
    statusCounters[status].add(1);
  } else {
    statusOther.add(1);
  }
  if (status === 429) {
    rateLimitHits.add(1);
  }
  if (status >= 500) {
    serverErrors.add(1);
  }
}

export default function (data) {
  const payload = {
    type: 'missing_product',
    clientRequestId: clientRequestId(),
    website: '',
    formType: 'missing_product',
    submittedAt: new Date().toISOString(),
    storeLocation: 'k6-probe',
    fieldValues: {
      storeLocation: 'k6-probe',
      productName: 'k6 probe item',
      category: data.categoryId,
    },
  };
  const form = multipart({
    data: JSON.stringify(payload),
    website: '',
    turnstileToken: 'dummy-turnstile-token',
  });
  const params = {
    headers: {
      Host: HOST_HEADER,
      'Content-Type': `multipart/form-data; boundary=${form.boundary}`,
    },
    tags: { phase: 'submit' },
  };
  const response = http.post(SUBMIT_URL, form.body, params);
  recordStatus(response.status);
  check(response, { 'no 5xx response': (result) => result.status < 500 });
}

function metricCount(data, name) {
  const metric = data.metrics[name];
  return metric && metric.values ? metric.values.count : 0;
}

export function handleSummary(data) {
  const lines = ['Custom status counters:'];
  for (const status of KNOWN_STATUSES) {
    lines.push(`  ${status}: ${metricCount(data, `submit_status_${status}`)}`);
  }
  lines.push(`  other: ${metricCount(data, 'submit_status_other')}`);
  lines.push(`  total: ${metricCount(data, 'submit_responses')}`);
  lines.push(`  429: ${metricCount(data, 'submit_rate_limit_429')}`);
  lines.push(`  5xx: ${metricCount(data, 'submit_server_errors_5xx')}`);
  console.log(lines.join('\n'));
  return { 'backups/submit-burst-summary.json': JSON.stringify(data, null, 2) };
}
