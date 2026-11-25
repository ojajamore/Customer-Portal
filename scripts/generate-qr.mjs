import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
let encoder;
try {
  encoder = require('../admin/node_modules/@rc-component/qrcode/lib/libs/qrcodegen.js');
} catch {
  console.error('QR FAIL: run npm ci in admin/ first');
  process.exit(1);
}
const { QrCode, Ecc } = encoder;

const readJson = (file) =>
  JSON.parse(readFileSync(join(ROOT, file), 'utf8').replace(/^\uFEFF/, ''));

const readEnvValue = (name) => {
  const envFile = join(ROOT, '.env');
  let value = '';
  if (existsSync(envFile)) {
    const line = readFileSync(envFile, 'utf8')
      .split(/\r?\n/)
      .find((item) => item.startsWith(`${name}=`));
    if (line) value = line.slice(name.length + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return value || process.env[name] || '';
};

const escapeXml = (value) =>
  value.replace(/[<>&"']/g, (char) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&apos;'
  })[char]);

const renderSvg = (url) => {
  const qr = QrCode.encodeText(url.toString(), Ecc.MEDIUM);
  const modules = qr.getModules();
  const quiet = 4;
  const scale = 8;
  const size = (qr.size + quiet * 2) * scale;
  const path = [];
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (modules[y][x]) {
        path.push(`M${(x + quiet) * scale} ${(y + quiet) * scale}h${scale}v${scale}h-${scale}z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">\n  <rect width="${size}" height="${size}" fill="#fff"/>\n  <desc>${escapeXml(url.toString())}</desc>\n  <path fill="#000" d="${path.join('')}"/>\n</svg>\n`;
};

const findings = [];
const fail = (where, message) => findings.push(`${where}: ${message}`);
const force = process.argv.includes('--force');
const rules = readJson('contracts/submission-rules.json');
const strapiSchema = readJson('backend/src/api/submission/content-types/submission/schema.json');
const config = readJson('scripts/qr-placements.json');
const origin = readEnvValue('PORTAL_ORIGIN');

let originUrl;
if (!origin) {
  fail('.env', 'PORTAL_ORIGIN is required');
} else {
  try {
    originUrl = new URL(origin);
    if (originUrl.protocol !== 'https:') fail('.env', 'PORTAL_ORIGIN must use https');
    if (originUrl.pathname !== '/' || originUrl.search || originUrl.hash) {
      fail('.env', 'PORTAL_ORIGIN must be an origin only');
    }
  } catch {
    fail('.env', 'PORTAL_ORIGIN is not a valid URL');
  }
}

if (!config.path || config.path !== '/') {
  fail('scripts/qr-placements.json', 'path must be / so shoppers can choose a feedback type');
}
if (!Array.isArray(config.placements) || config.placements.length === 0) {
  fail('scripts/qr-placements.json', 'placements must be a non-empty array');
}

const ids = new Set();
const sources = new Set();
const prepared = [];

for (const placement of config.placements ?? []) {
  const where = `scripts/qr-placements.json:${placement?.id ?? 'unknown'}`;
  if (!placement?.id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(placement.id)) {
    fail(where, 'id must be lower-dash-case');
  }
  if (!placement?.src || !/^[a-z][a-z0-9_]*$/.test(placement.src)) {
    fail(where, 'src must match ^[a-z][a-z0-9_]*$');
  }
  if (placement?.src && placement.src.length > rules.limits.sourceTag) {
    fail(where, `src exceeds ${rules.limits.sourceTag} characters`);
  }
  if (!rules.sourceTags.allowed.includes(placement?.src)) {
    fail(where, 'src is not in contracts/submission-rules.json sourceTags.allowed');
  }
  if (!strapiSchema.attributes.source.enum.includes(placement?.src)) {
    fail(where, 'src is not in the Strapi submission source enum');
  }
  if (ids.has(placement?.id)) fail(where, 'duplicate id');
  if (sources.has(placement?.src)) fail(where, 'duplicate src');
  ids.add(placement?.id);
  sources.add(placement?.src);

  if (!originUrl || config.path !== '/') continue;
  const url = new URL(config.path, originUrl);
  url.searchParams.set('src', placement.src);
  if (url.origin !== originUrl.origin || url.pathname !== '/' || url.searchParams.get('src') !== placement.src) {
    fail(where, 'generated URL does not carry the exact src tag');
  }
  prepared.push({
    id: placement.id,
    label: placement.label ?? placement.id,
    src: placement.src,
    url: url.toString(),
    file: join(ROOT, 'qr-codes', `${placement.id}.svg`)
  });
}

const manifestPath = join(ROOT, 'qr-codes', 'manifest.json');
const targets = [...prepared.map((item) => item.file), manifestPath];
const existing = targets.filter((file) => existsSync(file));
if (existing.length > 0 && !force) {
  fail('qr-codes', `outputs already exist; rerun with --force: ${existing.map((file) => relative(ROOT, file)).join(', ')}`);
}

if (findings.length > 0) {
  findings.forEach((finding) => console.error(`QR FAIL ${finding}`));
  process.exit(1);
}

mkdirSync(join(ROOT, 'qr-codes'), { recursive: true });
for (const item of prepared) {
  writeFileSync(item.file, renderSvg(new URL(item.url)), 'utf8');
}
writeFileSync(
  manifestPath,
  `${JSON.stringify({
    generatedAt: new Date().toISOString(),
    origin,
    path: config.path,
    codes: prepared.map((item) => ({
      id: item.id,
      label: item.label,
      src: item.src,
      url: item.url,
      file: `qr-codes/${item.id}.svg`
    }))
  }, null, 2)}\n`,
  'utf8'
);

console.log(`QR OK (${prepared.length} codes)`);
for (const item of prepared) console.log(`${item.id} -> ${item.url}`);
