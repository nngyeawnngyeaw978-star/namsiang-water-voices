'use strict';

// ============================================================
//  น้ำเสียง · Water Voices — zero-dependency Node.js server
//  ศูนย์แจ้งเหตุและติดตามการแก้ไขมลพิษทางน้ำ
//  - static site (site/)
//  - API: แจ้งเหตุ / ติดตามสถานะ / จุดเสี่ยงบนแผนที่
//  - หน้าผู้ดูแล: แยกตามผู้ส่ง + รายละเอียดเคส + ส่งออก CSV/JSON
//  - เก็บข้อมูล: Supabase / Google Sheets Webhook / ไฟล์ JSONL สำรอง
//  รัน: node server.js
//  Render: ใช้ process.env.PORT และผูกกับ 0.0.0.0 อัตโนมัติ
// ============================================================

const http = require('node:http');
const net = require('node:net');
const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const ROOT_DIR = __dirname;
const SITE_DIR = path.resolve(process.env.SITE_DIR || path.join(ROOT_DIR, 'site'));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT_DIR, 'data'));
const REPORT_FILE = path.join(DATA_DIR, 'reports.jsonl');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const SITE_PREFIX = SITE_DIR.endsWith(path.sep) ? SITE_DIR : SITE_DIR + path.sep;

const SYMPTOMS = ['dark', 'smell', 'fishkill', 'chemical'];
const ROUTES = ['local', 'pcd', 'industry', 'ngo'];
const STATUSES = ['received', 'forwarded', 'fixing', 'done'];

const STAFF_PIN = String(process.env.STAFF_PIN || '1234');
const SEED_DATA = String(process.env.SEED_DATA || '1') !== '0';

const SUPABASE_URL = envUrl('SUPABASE_URL');
const SUPABASE_KEY = String(
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ''
).trim();
const SUPABASE_TABLE = /^[A-Za-z_][A-Za-z0-9_]*$/.test(String(process.env.SUPABASE_TABLE || 'reports'))
  ? String(process.env.SUPABASE_TABLE || 'reports')
  : 'reports';
const SHEETS_WEBHOOK_URL = envUrl('SHEETS_WEBHOOK_URL') || envUrl('BACKUP_WEBHOOK_URL');
const SHEETS_WEBHOOK_TOKEN = String(process.env.SHEETS_WEBHOOK_TOKEN || '').trim();

const REMOTE_MODE = SUPABASE_URL && SUPABASE_KEY
  ? 'supabase'
  : (SHEETS_WEBHOOK_URL ? 'webhook' : 'file');

const BACKUP_KEEP = clampInt(process.env.BACKUP_KEEP, 8, 1, 50);
const BACKUP_INTERVAL_MS = clampInt(process.env.BACKUP_INTERVAL_MINUTES, 10, 1, 1440) * 60 * 1000;

const MAX_BODY = 4 * 1024 * 1024;          // รูปถูกย่อฝั่งเบราว์เซอร์ก่อนส่ง
const MAX_PHOTO_CHARS = 3 * 1024 * 1024;   // ขนาด data URL สูงสุด
const DEFAULT_PORT = 8080;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const CACHE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.ico', '.woff2']);

// หน่วยงานปลายทาง + ช่องทางติดต่อเร็ว
const AGENCIES = {
  local: {
    label: 'อบต./เทศบาล',
    full: 'องค์กรปกครองส่วนท้องถิ่น (อบต./เทศบาล)',
    desc: 'รับแจ้งปัญหาน้ำเสียในพื้นที่ ท่อระบายน้ำ และคลองชุมชน',
    phone: '1567',
    phoneLabel: 'ศูนย์ดำรงธรรม 1567',
    email: '',
    channel: 'call'
  },
  pcd: {
    label: 'กรมควบคุมมลพิษ',
    full: 'กรมควบคุมมลพิษ (คพ.)',
    desc: 'ร้องเรียนมลพิษน้ำ กลิ่น น้ำเสียอุตสาหกรรม และพื้นที่เสี่ยง',
    phone: '1650',
    phoneLabel: 'สายด่วน 1650',
    email: 'saraban@pcd.go.th',
    channel: 'both'
  },
  industry: {
    label: 'อุตสาหกรรมจังหวัด',
    full: 'สำนักงานอุตสาหกรรมจังหวัด / กรมโรงงานอุตสาหกรรม',
    desc: 'กรณีสงสัยโรงงานปล่อยน้ำเสียหรือสารเคมี',
    phone: '1564',
    phoneLabel: 'สายด่วน 1564',
    email: '',
    channel: 'call'
  },
  ngo: {
    label: 'เอกชน/อาสาสมัคร',
    full: 'เครือข่ายอาสาสมัครและภาคประชาสังคม',
    desc: 'ส่งต่อให้ทีมอาสาในพื้นที่ช่วยตรวจสอบและติดตาม',
    phone: '',
    phoneLabel: '',
    email: '',
    channel: 'network'
  }
};

const PILOT_PHUKET = {
  key: 'phuket',
  label: 'พื้นที่นำร่อง ภูเก็ต',
  matchText: /ภูเก็ต|phuket|กะทู้|ถลาง|เมืองภูเก็ต|ราไวย์|ฉลอง|วิชิต|ป่าตอง|กะรน|กะตะ|ราไวย|เชิงทะเล|ไม้ขาว|ศรีสุนทร|เทพกระษัตรี|ป่าคลอก|กมลา|เกาะแก้ว/i,
  bounds: { minLat: 7.7, maxLat: 8.2, minLng: 98.2, maxLng: 98.55 },
  contacts: [
    { label: 'สายด่วนมลพิษ คพ.', phone: '1650', email: 'saraban@pcd.go.th', note: 'น้ำเสีย/กลิ่น/สารเคมี/โรงงานปล่อยของเสีย' },
    { label: 'ศูนย์ดำรงธรรม', phone: '1567', email: '', note: 'รับเรื่องร้องเรียนส่งต่อหน่วยงานรัฐในพื้นที่' },
    { label: 'สายด่วนจังหวัดภูเก็ต (ดามรงค์)', phone: '1132', email: '', note: 'แจ้งเหตุในพื้นที่ภูเก็ต เพื่อประสาน อบต./เทศบาล/หน่วยงานท้องถิ่น' },
    { label: 'อบต./เทศบาลพื้นที่', phone: '', email: '', note: 'ท่อระบายน้ำ/คลองชุมชน/น้ำเสียในชุมชน ให้แจ้งผ่าน 1132 หรือ 1567 เพื่อส่งเข้าหน่วยงานพื้นที่' }
  ]
};

function detectPilot(report) {
  const text = [report && report.locationText, report && report.note].join(' ');
  const lat = Number(report && report.lat);
  const lng = Number(report && report.lng);
  const inBounds = Number.isFinite(lat) && Number.isFinite(lng)
    && lat >= PILOT_PHUKET.bounds.minLat && lat <= PILOT_PHUKET.bounds.maxLat
    && lng >= PILOT_PHUKET.bounds.minLng && lng <= PILOT_PHUKET.bounds.maxLng;
  if (inBounds || PILOT_PHUKET.matchText.test(text)) return PILOT_PHUKET;
  return null;
}

const STATUS_META = {
  received: { label: 'รอรับเรื่อง', short: 'รอรับ', desc: 'เรื่องถึงศูนย์แล้ว กำลังส่งต่อหน่วยงาน' },
  forwarded: { label: 'ส่งต่อหน่วยงานแล้ว', short: 'ส่งต่อแล้ว', desc: 'ส่งเรื่องไปยังหน่วยงานที่รับผิดชอบแล้ว' },
  fixing: { label: 'กำลังแก้ไข', short: 'กำลังแก้ไข', desc: 'หน่วยงานลงพื้นที่หรือดำเนินการแก้ไข' },
  done: { label: 'แก้ไขเสร็จสิ้น', short: 'เสร็จสิ้น', desc: 'ดำเนินการแก้ไขและตรวจสอบแล้ว' }
};

// "ip|bucket" -> array ของ timestamp
const rateLog = new Map();

let fileQueue = Promise.resolve();
let remoteQueue = Promise.resolve();

const remoteState = {
  lastSyncAt: '',
  lastError: '',
  lastErrorAt: ''
};

const backupState = {
  lastBackupAt: '',
  lastBackupMs: 0,
  count: 0,
  lastCount: 0
};

function withFileLock(task) {
  const run = fileQueue.then(task, task);
  fileQueue = run.then(() => undefined, () => undefined);
  return run;
}

function withRemoteQueue(task) {
  const run = remoteQueue.then(task, task);
  remoteQueue = run.then(() => undefined, () => undefined);
  return run;
}

// ------------------------------------------------------------
//  ตัวช่วยพื้นฐาน
// ------------------------------------------------------------

function nowIso() {
  return new Date().toISOString();
}

function randomHex(length) {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

function randomCode() {
  let code = 'NS-';
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
  }
  return code;
}

function envUrl(name) {
  const raw = String(process.env[name] || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.toString().replace(/\/+$/, '');
  } catch (err) {
    return '';
  }
}

function clampInt(raw, fallback, min, max) {
  const value = Number.parseInt(String(raw == null ? '' : raw), 10);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs || 10000);
  try {
    return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}

function normalizePhone(value) {
  const digits = String(value || '').replace(/[^\d]/g, '');
  return digits.length >= 6 ? digits : '';
}

function cleanSenderToken(value) {
  return String(value || '').trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80);
}

function cleanSenderCode(value) {
  const raw = String(value || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  return raw.length >= 4 ? raw : '';
}

function senderKeyFor(report) {
  const code = cleanSenderCode(report && report.senderCode);
  if (code) return 'code:' + code;
  const phone = normalizePhone(report && report.reporterPhone);
  if (phone) return 'phone:' + phone;
  const token = cleanSenderToken(report && report.senderToken);
  if (token) return 'token:' + token;
  const name = String((report && report.reporterName) || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (name) return 'name:' + name;
  return 'case:' + String((report && report.code) || '');
}

function senderIdFor(report) {
  if (report && /^SND-[A-Z0-9]{6}$/.test(String(report.senderId || ''))) return report.senderId;
  const digest = crypto.createHash('sha1').update(senderKeyFor(report)).digest('hex');
  return 'SND-' + digest.slice(0, 6).toUpperCase();
}

function normalizeReport(input) {
  if (!input || typeof input !== 'object' || !input.code) return null;
  const report = input;
  if (!Array.isArray(report.symptoms)) report.symptoms = [];
  if (!Array.isArray(report.history)) report.history = [];
  if (!STATUSES.includes(report.status)) report.status = 'received';
  if (!ROUTES.includes(report.route)) report.route = 'local';
  report.reporterName = limit(report.reporterName, 60);
  report.reporterPhone = limit(report.reporterPhone, 20);
  report.reporterContact = limit(report.reporterContact, 80);
  report.senderCode = cleanSenderCode(report.senderCode);
  report.senderToken = cleanSenderToken(report.senderToken);
  report.senderId = senderIdFor(report);
  report.createdAt = report.createdAt || nowIso();
  report.updatedAt = report.updatedAt || report.createdAt;
  return report;
}

function isNewerReport(candidate, current) {
  if (!current) return true;
  const left = Date.parse(candidate.updatedAt || candidate.createdAt || '') || 0;
  const right = Date.parse(current.updatedAt || current.createdAt || '') || 0;
  return left > right;
}

function parseForm(body) {
  const result = new Map();
  if (!body) return result;
  const pairs = String(body).split('&');
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i];
    if (!pair) continue;
    const eq = pair.indexOf('=');
    const rawKey = eq >= 0 ? pair.slice(0, eq) : pair;
    const rawValue = eq >= 0 ? pair.slice(eq + 1) : '';
    let key = rawKey;
    let value = rawValue;
    try { key = decodeURIComponent(rawKey.replace(/\+/g, ' ')); } catch (err) {}
    try { value = decodeURIComponent(rawValue.replace(/\+/g, ' ')); } catch (err) {}
    result.set(key, value);
  }
  return result;
}

function parseBody(body) {
  if (!body) return {};
  const text = String(body).trim();
  if (text.startsWith('{')) {
    try { return JSON.parse(text); } catch (err) {}
  }
  const form = parseForm(text);
  const obj = {};
  for (const entry of form) obj[entry[0]] = entry[1];
  return obj;
}

function getValue(map, key) {
  return map.has(key) ? map.get(key) : '';
}

function limit(value, max) {
  if (value == null) return '';
  const text = String(value).trim();
  return text.length <= max ? text : text.slice(0, max);
}

function isSafeId(id) {
  if (!id || id.length > 120) return false;
  return /^[\p{L}\p{N}_-]+$/u.test(id);
}

function isSafeCode(code) {
  return typeof code === 'string' && /^NS-[A-Z0-9]{4,12}$/i.test(code);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function roundCoord(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 1e6) / 1e6;
}

async function readLines(file) {
  try {
    let text = await fsp.readFile(file, 'utf8');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    const lines = text.split(/\r\n|\n|\r/);
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines;
  } catch (err) {
    return [];
  }
}

async function ensureDataDirs() {
  await fsp.mkdir(DATA_DIR, { recursive: true });
}

function isPrivateIp(ip) {
  if (ip === '127.0.0.1' || ip === '::1' || ip === '0.0.0.0' || ip === '::') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('169.254.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip)) return true;
  if (/^f[cd][0-9a-f]{2}:/i.test(ip)) return true;
  if (/^fe[89ab][0-9a-f]:/i.test(ip)) return true;
  return false;
}

function clientIp(req) {
  let ip = 'local';
  try { ip = req.socket.remoteAddress || 'local'; } catch (err) {}
  if (ip.startsWith('::ffff:')) ip = ip.slice('::ffff:'.length);

  // เบื้องหลัง proxy/Cloudflare/Render: ใช้ IP จริงของผู้ใช้ ถ้าคำขอมาจาก proxy ที่ไว้ใจได้
  if (isPrivateIp(ip) || process.env.RENDER) {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string') {
      const value = cf.trim();
      if (value.length > 0 && value.length <= 64) return 'cf:' + value;
    }

    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      const first = forwarded.split(',')[0].trim();
      if (net.isIP(first)) return 'xff:' + first;
    }

    const real = req.headers['x-real-ip'];
    if (typeof real === 'string') {
      const value = real.trim();
      if (net.isIP(value)) return 'xff:' + value;
    }
  }

  return ip;
}

// ------------------------------------------------------------
//  การตอบกลับ
// ------------------------------------------------------------

function sendBuffer(res, status, type, body, options) {
  const opts = options || {};
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8');
  const headers = {
    'Content-Type': type,
    'Content-Length': buffer.length,
    'Cache-Control': opts.cache ? 'public, max-age=120' : 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Access-Control-Allow-Origin': '*',
    'Server': 'NamSiang',
    'Connection': 'close'
  };
  if (opts.headers) {
    for (const key of Object.keys(opts.headers)) headers[key] = opts.headers[key];
  }
  res.writeHead(status, headers);
  if (opts.headOnly) res.end();
  else res.end(buffer);
}

function sendJson(res, status, value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  sendBuffer(res, status, 'application/json; charset=utf-8', text);
}

function sendNotFound(res, headOnly) {
  const html = '<!DOCTYPE html><html lang="th"><meta charset="utf-8"><title>ไม่พบหน้า</title>' +
    '<body style="font-family:sans-serif;background:#ffffff;color:#0b1f33;display:grid;place-items:center;min-height:100vh;margin:0">' +
    '<div style="text-align:center"><h1 style="font-size:3rem;margin:0">404</h1>' +
    '<p>ไม่พบหน้าที่คุณกำลังหา</p><a href="/" style="color:#0b63b6">กลับหน้าแรก</a></div></body></html>';
  sendBuffer(res, 404, 'text/html; charset=utf-8', html, { headOnly: headOnly });
}

// ------------------------------------------------------------
//  Static files
// ------------------------------------------------------------

async function serveStatic(res, pathname, method) {
  let requestPath = (pathname === '/' || pathname === '') ? '/index.html' : pathname;
  const relative = requestPath.replace(/^\/+/, '').split('/').join(path.sep);

  if (relative.includes('..') || relative.includes('\0')) {
    sendBuffer(res, 400, 'text/plain; charset=utf-8', 'Bad request');
    return;
  }

  let full;
  try { full = path.resolve(SITE_DIR, relative); }
  catch (err) { sendNotFound(res, method === 'HEAD'); return; }

  if (!full.startsWith(SITE_PREFIX)) {
    sendNotFound(res, method === 'HEAD');
    return;
  }

  try {
    const stat = await fsp.stat(full);
    if (!stat.isFile()) { sendNotFound(res, method === 'HEAD'); return; }
    const bytes = await fsp.readFile(full);
    const ext = path.extname(full).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    sendBuffer(res, 200, type, bytes, {
      headOnly: method === 'HEAD',
      cache: CACHE_EXT.has(ext)
    });
  } catch (err) {
    sendNotFound(res, method === 'HEAD');
  }
}

// ------------------------------------------------------------
//  Rate limit
// ------------------------------------------------------------

function rateAllowed(ip, bucket, max, seconds) {
  const key = ip + '|' + bucket;
  const now = Date.now();
  const windowStart = now - seconds * 1000;
  let list = rateLog.get(key);
  if (!list) { list = []; rateLog.set(key, list); }
  for (let i = list.length - 1; i >= 0; i--) {
    if (list[i] < windowStart) list.splice(i, 1);
  }
  if (list.length >= max) return false;
  list.push(now);
  return true;
}

// ------------------------------------------------------------
//  Reports storage
// ------------------------------------------------------------

async function readReports() {
  const lines = await readLines(REPORT_FILE);
  const byCode = new Map();
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line[0] !== '{') continue;
    try {
      const report = normalizeReport(JSON.parse(line));
      if (!report) continue;
      const key = String(report.code).toUpperCase();
      const existing = byCode.get(key);
      if (!existing || isNewerReport(report, existing)) byCode.set(key, report);
    } catch (err) {}
  }
  const reports = Array.from(byCode.values());
  reports.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  return reports;
}

async function writeReportsSnapshot(reports) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const text = reports.length
    ? reports.map((item) => JSON.stringify(item)).join('\n') + '\n'
    : '';
  const temp = REPORT_FILE + '.tmp-' + process.pid + '-' + Date.now().toString(36);
  await fsp.writeFile(temp, text, 'utf8');
  try {
    await fsp.rename(temp, REPORT_FILE);
  } catch (err) {
    await fsp.rm(REPORT_FILE, { force: true });
    await fsp.rename(temp, REPORT_FILE);
  }
}

// ------------------------------------------------------------
//  ไฟล์สำรองอัตโนมัติ (data/backups)
// ------------------------------------------------------------

async function listBackupFiles() {
  try {
    const names = await fsp.readdir(BACKUP_DIR);
    return names
      .filter((name) => /^reports-.*\.jsonl$/.test(name))
      .sort();
  } catch (err) {
    return [];
  }
}

async function refreshBackupState() {
  const names = await listBackupFiles();
  backupState.count = names.length;
  if (!names.length) return;
  const latest = path.join(BACKUP_DIR, names[names.length - 1]);
  try {
    const stat = await fsp.stat(latest);
    backupState.lastBackupMs = stat.mtimeMs;
    backupState.lastBackupAt = new Date(stat.mtimeMs).toISOString();
    backupState.lastCount = (await readLines(latest)).filter((line) => line.trim().length > 0).length;
  } catch (err) {}
}

async function restoreFromBackupIfNeeded() {
  const current = await readReports();
  if (current.length) return 0;
  const names = await listBackupFiles();
  if (!names.length) return 0;

  const latest = path.join(BACKUP_DIR, names[names.length - 1]);
  const lines = await readLines(latest);
  const restored = [];
  const seen = new Set();
  for (const line of lines) {
    const text = line.trim();
    if (!text || text[0] !== '{') continue;
    try {
      const report = normalizeReport(JSON.parse(text));
      if (!report) continue;
      const key = String(report.code).toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      restored.push(report);
    } catch (err) {}
  }
  if (!restored.length) return 0;

  restored.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  await withFileLock(async () => { await writeReportsSnapshot(restored); });
  console.log('  กู้คืนข้อมูลจากไฟล์สำรองล่าสุด: ' + restored.length + ' เรื่อง');
  return restored.length;
}

async function maybeBackup(reports, reason) {
  const now = Date.now();
  const count = Array.isArray(reports) ? reports.length : 0;
  const countChanged = count > 0 && count !== backupState.lastCount;
  if (reason !== 'startup' && !countChanged && backupState.lastBackupMs > 0 && now - backupState.lastBackupMs < BACKUP_INTERVAL_MS) {
    return null;
  }
  if (!Array.isArray(reports) || reports.length === 0) return null;

  await fsp.mkdir(BACKUP_DIR, { recursive: true });
  const stamp = new Date(now).toISOString().replace(/[:.]/g, '-');
  const target = path.join(BACKUP_DIR, 'reports-' + stamp + '.jsonl');
  await fsp.writeFile(target, reports.map((item) => JSON.stringify(item)).join('\n') + '\n', 'utf8');

  const names = await listBackupFiles();
  while (names.length > BACKUP_KEEP) {
    const oldest = names.shift();
    try { await fsp.rm(path.join(BACKUP_DIR, oldest), { force: true }); } catch (err) {}
  }

  backupState.lastBackupMs = now;
  backupState.lastBackupAt = new Date(now).toISOString();
  backupState.lastCount = reports.length;
  backupState.count = names.length;
  return target;
}

function storageStatus() {
  const labels = {
    supabase: 'ฐานข้อมูล Supabase',
    webhook: 'Google Sheets Webhook',
    file: 'ไฟล์สำรองในเครื่อง'
  };
  let backupRelative = path.relative(ROOT_DIR, BACKUP_DIR).replace(/\\/g, '/');
  if (!backupRelative || backupRelative.startsWith('..')) backupRelative = 'backups';
  return {
    mode: REMOTE_MODE,
    label: labels[REMOTE_MODE] || labels.file,
    remoteEnabled: REMOTE_MODE !== 'file',
    fileBackup: true,
    backupDir: backupRelative,
    backupCount: backupState.count,
    lastBackupAt: backupState.lastBackupAt,
    lastRemoteSyncAt: remoteState.lastSyncAt,
    lastRemoteError: remoteState.lastError,
    lastRemoteErrorAt: remoteState.lastErrorAt
  };
}

// ------------------------------------------------------------
//  ฐานข้อมูลภายนอก: Supabase REST / Google Sheets Webhook
//  ไฟล์ JSONL ถูกเขียนทุกครั้งควบคู่กันเสมอ
// ------------------------------------------------------------

let remoteSnapshot = new Map();
let remoteHydrated = false;

function rememberRemoteError(err) {
  remoteState.lastError = String(err && err.message ? err.message : err).slice(0, 240);
  remoteState.lastErrorAt = nowIso();
}

function rememberRemoteSuccess() {
  remoteState.lastSyncAt = nowIso();
  remoteState.lastError = '';
  remoteState.lastErrorAt = '';
}

function supabaseHeaders(prefer) {
  const headers = {
    'apikey': SUPABASE_KEY,
    'Authorization': 'Bearer ' + SUPABASE_KEY,
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  };
  if (prefer) headers['Prefer'] = prefer;
  return headers;
}

async function supabaseFetchReports() {
  const reports = [];
  const pageSize = 1000;
  let offset = 0;
  while (offset < 20000) {
    const url = SUPABASE_URL + '/rest/v1/' + SUPABASE_TABLE +
      '?select=code,payload&order=updated_at.asc&limit=' + pageSize + '&offset=' + offset;
    const response = await fetchWithTimeout(url, { headers: supabaseHeaders() }, 12000);
    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw new Error('supabase_list_' + response.status + (detail ? ':' + detail.slice(0, 120) : ''));
    }
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('supabase_bad_response');
    for (const row of rows) {
      let payload = row && row.payload;
      if (typeof payload === 'string') {
        try { payload = JSON.parse(payload); } catch (err) { payload = null; }
      }
      const report = normalizeReport(payload);
      if (report) reports.push(report);
    }
    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return reports;
}

async function supabaseUpsert(report) {
  const url = SUPABASE_URL + '/rest/v1/' + SUPABASE_TABLE + '?on_conflict=code';
  const body = JSON.stringify([{
    code: report.code,
    payload: report,
    updated_at: report.updatedAt || nowIso()
  }]);
  const response = await fetchWithTimeout(url, {
    method: 'POST',
    headers: supabaseHeaders('resolution=merge-duplicates,return=minimal'),
    body: body
  }, 12000);
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error('supabase_upsert_' + response.status + (detail ? ':' + detail.slice(0, 120) : ''));
  }
}

async function webhookFetchReports() {
  const separator = SHEETS_WEBHOOK_URL.indexOf('?') >= 0 ? '&' : '?';
  let url = SHEETS_WEBHOOK_URL + separator + 'action=list';
  if (SHEETS_WEBHOOK_TOKEN) url += '&token=' + encodeURIComponent(SHEETS_WEBHOOK_TOKEN);
  const response = await fetchWithTimeout(url, {
    headers: { 'Accept': 'application/json' }
  }, 12000);
  if (!response.ok) throw new Error('webhook_list_' + response.status);
  const data = await response.json();
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.reports) ? data.reports : []);
  return list.map((item) => normalizeReport(item)).filter(Boolean);
}

async function webhookUpsert(report) {
  // Google Sheets จำกัดความยาวต่อเซลล์ 50,000 ตัวอักษร
  // ถ้ารูปใหญ่เกินไป ให้เก็บเฉพาะข้อมูลเคสไว้ก่อน (ไฟล์ในเครื่องยังมีรูปครบ)
  const payload = Object.assign({}, report);
  if (payload.photo && JSON.stringify(payload).length > 45000) {
    payload.photo = '';
    payload.photoOmitted = true;
  }
  const response = await fetchWithTimeout(SHEETS_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({
      action: 'upsert',
      token: SHEETS_WEBHOOK_TOKEN,
      report: payload
    })
  }, 12000);
  if (!response.ok) throw new Error('webhook_upsert_' + response.status);
  let data = null;
  try { data = await response.json(); } catch (err) {}
  if (data && data.ok === false) throw new Error('webhook_rejected');
}

async function remoteFetchReports() {
  if (REMOTE_MODE === 'supabase') return supabaseFetchReports();
  if (REMOTE_MODE === 'webhook') return webhookFetchReports();
  return [];
}

async function remoteSaveReport(report) {
  if (REMOTE_MODE === 'file' || !report || report.sample) return false;
  return withRemoteQueue(async () => {
    try {
      if (REMOTE_MODE === 'supabase') await supabaseUpsert(report);
      else await webhookUpsert(report);
      remoteSnapshot.set(String(report.code).toUpperCase(), report);
      rememberRemoteSuccess();
      return true;
    } catch (err) {
      rememberRemoteError(err);
      throw err;
    }
  });
}

async function hydrateFromRemote() {
  if (REMOTE_MODE === 'file') return { loaded: 0 };
  try {
    const remote = await remoteFetchReports();
    const local = await readReports();
    const merged = new Map();

    for (const report of local) merged.set(String(report.code).toUpperCase(), report);
    for (const report of remote) {
      const key = String(report.code).toUpperCase();
      const existing = merged.get(key);
      if (!existing || isNewerReport(report, existing)) merged.set(key, report);
    }

    const list = Array.from(merged.values());
    list.sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    await withFileLock(async () => { await writeReportsSnapshot(list); });

    remoteSnapshot = new Map(remote.map((report) => [String(report.code).toUpperCase(), report]));
    remoteHydrated = true;
    rememberRemoteSuccess();
    console.log('  ฐานข้อมูล:  ' + storageStatus().label + ' (โหลด ' + remote.length + ' เรื่อง, รวมไฟล์สำรอง ' + list.length + ' เรื่อง)');
    return { loaded: remote.length, total: list.length };
  } catch (err) {
    rememberRemoteError(err);
    console.warn('  เตือน: เชื่อมต่อฐานข้อมูลภายนอกไม่สำเร็จ — ใช้ไฟล์สำรองต่อ (' + (err && err.message ? err.message : err) + ')');
    return { error: String(err && err.message ? err.message : err) };
  }
}

async function syncLocalToRemote() {
  if (REMOTE_MODE === 'file' || !remoteHydrated) return;
  const local = (await readReports()).filter((report) => !report.sample);
  if (!local.length) return;

  let uploaded = 0;
  let failed = 0;
  for (const report of local) {
    const key = String(report.code).toUpperCase();
    const remote = remoteSnapshot.get(key);
    if (remote && !isNewerReport(report, remote)) continue;
    try {
      await remoteSaveReport(report);
      if (report.photo) await new Promise((resolve) => setTimeout(resolve, 40));
      uploaded += 1;
    } catch (err) {
      failed += 1;
    }
  }
  if (uploaded || failed) {
    console.log('  สำรองขึ้นฐานข้อมูล: สำเร็จ ' + uploaded + ' เรื่อง' + (failed ? ', ไม่สำเร็จ ' + failed + ' เรื่อง' : ''));
  }
}

async function afterWrite(report, reports) {
  let warning = '';
  if (REMOTE_MODE !== 'file' && report && !report.sample) {
    try {
      await remoteSaveReport(report);
    } catch (err) {
      warning = 'บันทึกไฟล์สำรองในเครื่องแล้ว แต่ส่งขึ้น' + storageStatus().label + 'ไม่สำเร็จ';
    }
  }
  try {
    await maybeBackup(reports || await readReports());
  } catch (err) {
    console.warn('สำรองไฟล์ไม่สำเร็จ: ' + (err && err.message ? err.message : err));
  }
  return warning;
}

function formatCoord(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(5) : '';
}

function publicReport(report) {
  const agency = AGENCIES[report.route] || AGENCIES.local;
  const lat = report.lat == null ? null : report.lat;
  const lng = report.lng == null ? null : report.lng;
  const mapUrl = (lat != null && lng != null)
    ? 'https://www.google.com/maps?q=' + encodeURIComponent(lat + ',' + lng)
    : '';
  const senderId = senderIdFor(report);
  const pilot = detectPilot(report);
  return {
    code: report.code,
    senderId: senderId,
    senderCode: cleanSenderCode(report.senderCode) || '',
    symptoms: Array.isArray(report.symptoms) ? report.symptoms : [],
    note: report.note || '',
    lat: lat,
    lng: lng,
    accuracy: report.accuracy == null ? null : report.accuracy,
    locationText: report.locationText || '',
    route: report.route || 'local',
    agency: {
      label: agency.label,
      full: agency.full,
      phone: agency.phone,
      phoneLabel: agency.phoneLabel,
      email: agency.email,
      channel: agency.channel
    },
    pilot: pilot ? { key: pilot.key, label: pilot.label, contacts: pilot.contacts } : null,
    status: STATUSES.includes(report.status) ? report.status : 'received',
    history: Array.isArray(report.history) ? report.history.slice(-12) : [],
    createdAt: report.createdAt || nowIso(),
    updatedAt: report.updatedAt || report.createdAt || nowIso(),
    sample: Boolean(report.sample),
    hasPhoto: Boolean(report.photo),
    photoUrl: report.photo ? '/api/reports/' + encodeURIComponent(report.code) + '/photo' : null,
    mapUrl: mapUrl
  };
}

function adminReport(report) {
  const base = publicReport(report);
  return Object.assign({}, base, {
    senderId: senderIdFor(report),
    senderCode: report.senderCode || '',
    reporterName: report.reporterName || '',
    reporterPhone: report.reporterPhone || '',
    reporterContact: report.reporterContact || '',
    history: Array.isArray(report.history) ? report.history.slice(-40) : []
  });
}

function buildAdminGroups(reports) {
  const map = new Map();
  for (const report of reports) {
    const senderId = report.senderId || senderIdFor(report);
    let group = map.get(senderId);
    if (!group) {
      group = {
        senderId: senderId,
        name: '',
        phone: '',
        contact: '',
        reportCount: 0,
        codes: [],
        latestReport: null,
        statusCounts: { received: 0, forwarded: 0, fixing: 0, done: 0 }
      };
      map.set(senderId, group);
    }
    group.reportCount += 1;
    group.codes.push(report.code);
    if (!group.name && report.reporterName) group.name = report.reporterName;
    if (!group.phone && report.reporterPhone) group.phone = report.reporterPhone;
    if (!group.contact && report.reporterContact) group.contact = report.reporterContact;
    if (!group.latestReport || isNewerReport(report, group.latestReport)) group.latestReport = report;
    const status = STATUSES.includes(report.status) ? report.status : 'received';
    group.statusCounts[status] += 1;
  }

  const groups = Array.from(map.values()).map((group) => {
    const latest = group.latestReport || {};
    return {
      senderId: group.senderId,
      name: group.name,
      phone: group.phone,
      contact: group.contact,
      reportCount: group.reportCount,
      codes: group.codes,
      latestAt: latest.createdAt || latest.updatedAt || '',
      latestUpdatedAt: latest.updatedAt || latest.createdAt || '',
      latestStatus: latest.status || 'received',
      latestCode: latest.code || '',
      latestLocation: latest.locationText || '',
      latestSymptoms: Array.isArray(latest.symptoms) ? latest.symptoms : [],
      latestPhotoUrl: latest.photoUrl || null,
      statusCounts: group.statusCounts
    };
  });

  groups.sort((a, b) => String(b.latestAt || '').localeCompare(String(a.latestAt || '')));
  return groups;
}

async function buildAdminPayload() {
  const all = await readReports();
  const real = all.filter((report) => !report.sample);
  const reports = real
    .map(adminReport)
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const groups = buildAdminGroups(reports);
  const stats = {
    reports: reports.length,
    senders: groups.length,
    received: 0,
    forwarded: 0,
    fixing: 0,
    done: 0,
    open: 0,
    photos: 0,
    samples: all.length - real.length
  };
  for (const report of reports) {
    const status = STATUSES.includes(report.status) ? report.status : 'received';
    stats[status] += 1;
    if (report.photoUrl) stats.photos += 1;
  }
  stats.open = stats.received + stats.forwarded + stats.fixing;

  return {
    ok: true,
    generatedAt: nowIso(),
    storage: storageStatus(),
    stats: stats,
    groups: groups,
    reports: reports
  };
}

function statsFor(reports) {
  const stats = { total: 0, received: 0, forwarded: 0, fixing: 0, done: 0, open: 0, samples: 0 };
  for (let i = 0; i < reports.length; i++) {
    const report = reports[i];
    if (report.sample) { stats.samples++; continue; }
    stats.total++;
    const status = STATUSES.includes(report.status) ? report.status : 'received';
    stats[status]++;
  }
  stats.open = stats.received + stats.forwarded + stats.fixing;
  return stats;
}

function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

function requestOrigin(req) {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const protocol = forwardedProto || (process.env.RENDER ? 'https' : 'http');
  const host = forwardedHost || req.headers.host || 'localhost';
  return protocol + '://' + host;
}

function historyText(history) {
  if (!Array.isArray(history) || history.length === 0) return '';
  return history.map((item) => {
    const when = item.at || '';
    const status = STATUS_META[item.status] ? STATUS_META[item.status].label : (item.status || '');
    const note = item.note ? ' (' + item.note + ')' : '';
    return when + ' ' + status + note;
  }).join(' | ');
}

async function exportReports(res, body, req) {
  const data = parseBody(body);
  const pin = limit(data.pin, 64);
  if (!safeEqual(pin, STAFF_PIN)) {
    sendJson(res, 403, { error: 'bad_pin', message: 'รหัสผู้ดูแลไม่ถูกต้อง' });
    return;
  }
  const format = data.format === 'json' ? 'json' : 'csv';
  const all = await readReports();
  const stamp = nowIso().replace(/[:.]/g, '-').slice(0, 19);
  const origin = requestOrigin(req);

  if (format === 'json') {
    const payload = JSON.stringify({
      exportedAt: nowIso(),
      storage: storageStatus(),
      stats: statsFor(all),
      reports: all.map((report) => Object.assign({}, report, {
        senderId: senderIdFor(report),
        photoUrl: report.photo ? origin + '/api/reports/' + encodeURIComponent(report.code) + '/photo' : null
      }))
    }, null, 2);
    sendBuffer(res, 200, 'application/json; charset=utf-8', payload, {
      headers: {
        'Content-Disposition': 'attachment; filename="namsiang-reports-' + stamp + '.json"'
      }
    });
    return;
  }

  const headers = [
    'รหัสเรื่อง', 'รหัสผู้ส่ง', 'รหัสผู้ส่งที่กรอก', 'ชื่อผู้แจ้ง', 'เบอร์โทร', 'ช่องทางติดต่อ',
    'วันที่แจ้ง', 'วันที่อัปเดต', 'สถานะ', 'อาการ', 'หน่วยงาน',
    'ละติจูด', 'ลองจิจูด', 'ความแม่นยำ (ม.)', 'จุดสังเกต', 'รายละเอียด',
    'มีรูป', 'ลิงก์รูป', 'แผนที่', 'ข้อมูลตัวอย่าง', 'ประวัติสถานะ'
  ];
  const lines = [headers.map(csvCell).join(',')];
  const symptomLabels = { dark: 'น้ำดำ', smell: 'กลิ่นเหม็น', fishkill: 'ปลาตาย', chemical: 'สารเคมี' };
  for (const report of all) {
    const agency = AGENCIES[report.route] || AGENCIES.local;
    const status = STATUS_META[report.status] ? STATUS_META[report.status].label : report.status;
    const mapUrl = (report.lat != null && report.lng != null) ? ('https://www.google.com/maps?q=' + report.lat + ',' + report.lng) : '';
    const row = [
      report.code,
      senderIdFor(report),
      report.senderCode || '',
      report.reporterName || '',
      report.reporterPhone || '',
      report.reporterContact || '',
      report.createdAt || '',
      report.updatedAt || '',
      status,
      (report.symptoms || []).map((key) => symptomLabels[key] || key).join(' · '),
      agency.full,
      report.lat == null ? '' : report.lat,
      report.lng == null ? '' : report.lng,
      report.accuracy == null ? '' : report.accuracy,
      report.locationText || '',
      report.note || '',
      report.photo ? 'มี' : '',
      report.photo ? origin + '/api/reports/' + encodeURIComponent(report.code) + '/photo' : '',
      mapUrl,
      report.sample ? 'ใช่' : '',
      historyText(report.history)
    ];
    lines.push(row.map(csvCell).join(','));
  }
  const payload = '\uFEFF' + lines.join('\r\n') + '\r\n';
  sendBuffer(res, 200, 'text/csv; charset=utf-8', payload, {
    headers: {
      'Content-Disposition': 'attachment; filename="namsiang-reports-' + stamp + '.csv"'
    }
  });
}

async function sendReports(res, query) {
  const params = parseForm(query);
  const rawStatus = getValue(params, 'status');
  const rawLimit = getValue(params, 'limit');
  let limitValue = 200;
  if (/^\d+$/.test(rawLimit)) {
    limitValue = Math.max(1, Math.min(300, Number.parseInt(rawLimit, 10)));
  }

  const all = await readReports();
  const stats = statsFor(all);
  let selected = all;
  if (STATUSES.includes(rawStatus)) {
    selected = selected.filter((report) => report.status === rawStatus);
  }
  selected.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  sendJson(res, 200, {
    reports: selected.slice(0, limitValue).map(publicReport),
    stats: stats,
    meta: buildMeta()
  });
}

function buildMeta() {
  return {
    statuses: STATUSES.map((key) => ({
      key: key,
      label: STATUS_META[key].label,
      short: STATUS_META[key].short,
      desc: STATUS_META[key].desc
    })),
    symptoms: [
      { key: 'dark', label: 'น้ำดำ' },
      { key: 'smell', label: 'กลิ่นเหม็น' },
      { key: 'fishkill', label: 'ปลาตาย' },
      { key: 'chemical', label: 'สารเคมี' }
    ],
    routes: ROUTES.map((key) => ({ key: key, ...AGENCIES[key] })),
    staffPinRequired: true
  };
}

function cleanPhoto(value) {
  if (typeof value !== 'string' || !value) return null;
  if (value.length > MAX_PHOTO_CHARS) return null;
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return null;
  return value;
}

async function createReport(res, body, ip) {
  const data = parseBody(body);
  const symptoms = Array.isArray(data.symptoms)
    ? Array.from(new Set(data.symptoms.filter((item) => SYMPTOMS.includes(item))))
    : [];
  if (symptoms.length === 0) {
    sendJson(res, 400, { error: 'missing_symptoms', message: 'กรุณาเลือกอาการอย่างน้อย 1 ข้อ' });
    return;
  }

  const route = ROUTES.includes(data.route) ? data.route : '';
  if (!route) {
    sendJson(res, 400, { error: 'bad_route', message: 'กรุณาเลือกหน่วยงานปลายทาง' });
    return;
  }

  let lat = roundCoord(data.lat);
  let lng = roundCoord(data.lng);
  if (lat == null || lng == null || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    lat = null;
    lng = null;
  }
  let accuracy = Number(data.accuracy);
  if (!Number.isFinite(accuracy) || accuracy <= 0 || accuracy > 100000) accuracy = null;
  else accuracy = Math.round(accuracy);

  const photo = cleanPhoto(data.photo);
  const created = nowIso();
  let senderCode = cleanSenderCode(data.senderCode);
  if (!senderCode) {
    // สร้างรหัสผู้ส่งอัตโนมัติ เพื่อให้ผู้ดูแลติดตามรายคนได้ และผู้แจ้งใช้อ้างอิงภายหลัง
    senderCode = 'U-' + randomCode().slice(3, 9);
  }
  const report = {
    id: 'r_' + Date.now().toString(16) + '_' + randomHex(6),
    code: '',
    symptoms: symptoms,
    note: limit(data.note, 1500),
    lat: lat,
    lng: lng,
    accuracy: accuracy,
    locationText: limit(data.locationText, 160),
    route: route,
    reporterName: limit(data.reporterName, 60),
    reporterPhone: limit(data.reporterPhone, 20),
    reporterContact: limit(data.reporterContact, 80),
    senderCode: senderCode,
    senderToken: cleanSenderToken(data.senderToken),
    senderId: '',
    photo: photo,
    status: 'received',
    history: [{ status: 'received', at: created, by: 'system', note: 'รับแจ้งเหตุ' }],
    createdAt: created,
    updatedAt: created,
    sample: false,
    source: 'web'
  };

  try {
    await withFileLock(async () => {
      const existing = await readReports();
      const used = new Set(existing.map((item) => String(item.code).toUpperCase()));
      for (let attempt = 0; attempt < 12; attempt++) {
        const candidate = randomCode();
        if (!used.has(candidate.toUpperCase())) { report.code = candidate; break; }
      }
      if (!report.code) {
        const err = new Error('code_collision');
        err.code = 'code_collision';
        throw err;
      }
      report.senderId = senderIdFor(report);
      existing.push(report);
      await writeReportsSnapshot(existing);
    });
  } catch (err) {
    sendJson(res, 500, { error: 'storage_failed', message: 'บันทึกเรื่องไม่สำเร็จ กรุณาลองใหม่' });
    return;
  }

  const storageWarning = await afterWrite(report);
  sendJson(res, 201, {
    ok: true,
    report: publicReport(report),
    storage: storageStatus(),
    storageWarning: storageWarning
  });
}

async function sendReportPhoto(res, code) {
  if (!isSafeCode(code)) { sendJson(res, 404, { error: 'not_found' }); return; }
  const reports = await readReports();
  const report = reports.find((item) => String(item.code).toUpperCase() === code.toUpperCase());
  if (!report || !report.photo) { sendJson(res, 404, { error: 'not_found' }); return; }

  const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(report.photo);
  if (!match) { sendJson(res, 404, { error: 'not_found' }); return; }
  let bytes;
  try { bytes = Buffer.from(match[2], 'base64'); }
  catch (err) { sendJson(res, 404, { error: 'not_found' }); return; }
  if (!bytes.length || bytes.length > 3 * 1024 * 1024) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  sendBuffer(res, 200, match[1], bytes, { cache: true });
}

async function updateStatus(res, body) {
  const data = parseBody(body);
  const code = limit(data.code, 40).toUpperCase();
  const pin = limit(data.pin, 64);
  const status = data.status;

  if (!isSafeCode(code)) {
    sendJson(res, 400, { error: 'bad_code', message: 'รหัสเรื่องไม่ถูกต้อง' });
    return;
  }
  if (!safeEqual(pin, STAFF_PIN)) {
    sendJson(res, 403, { error: 'bad_pin', message: 'รหัสเจ้าหน้าที่ไม่ถูกต้อง' });
    return;
  }
  if (!STATUSES.includes(status)) {
    sendJson(res, 400, { error: 'bad_status', message: 'สถานะไม่ถูกต้อง' });
    return;
  }

  let updated = null;
  try {
    await withFileLock(async () => {
      const reports = await readReports();
      const index = reports.findIndex((item) => String(item.code).toUpperCase() === code);
      if (index < 0) return;
      const report = reports[index];
      const at = nowIso();
      report.status = status;
      report.updatedAt = at;
      report.senderId = senderIdFor(report);
      if (!Array.isArray(report.history)) report.history = [];
      report.history.push({
        status: status,
        at: at,
        by: 'admin',
        note: limit(data.note, 160) || ''
      });
      if (report.history.length > 40) report.history = report.history.slice(-40);
      reports[index] = report;
      await writeReportsSnapshot(reports);
      updated = report;
    });
  } catch (err) {
    sendJson(res, 500, { error: 'storage_failed', message: 'อัปเดตสถานะไม่สำเร็จ' });
    return;
  }

  if (!updated) {
    sendJson(res, 404, { error: 'not_found', message: 'ไม่พบรหัสเรื่องนี้' });
    return;
  }
  const storageWarning = await afterWrite(updated);
  sendJson(res, 200, {
    ok: true,
    report: publicReport(updated),
    storage: storageStatus(),
    storageWarning: storageWarning
  });
}

async function logForward(res, body) {
  const data = parseBody(body);
  const code = limit(data.code, 40).toUpperCase();
  const channel = limit(data.channel, 40).toLowerCase();
  const allowed = ['copy', 'phone', 'email', 'line', 'web', 'other'];
  const useChannel = allowed.includes(channel) ? channel : 'other';

  if (!isSafeCode(code)) {
    sendJson(res, 400, { error: 'bad_code', message: 'รหัสเรื่องไม่ถูกต้อง' });
    return;
  }

  let updated = null;
  try {
    await withFileLock(async () => {
      const reports = await readReports();
      const index = reports.findIndex((item) => String(item.code).toUpperCase() === code);
      if (index < 0) return;
      const report = reports[index];
      const at = nowIso();
      if (!Array.isArray(report.history)) report.history = [];
      report.history.push({
        status: report.status || 'received',
        at: at,
        by: 'reporter',
        action: 'forwarded',
        channel: useChannel,
        agency: (AGENCIES[report.route] || AGENCIES.local).label,
        note: limit(data.note, 160) || ('ผู้แจ้งกดส่งต่อผ่าน ' + useChannel)
      });
      if (report.history.length > 40) report.history = report.history.slice(-40);
      report.updatedAt = at;
      report.senderId = senderIdFor(report);
      reports[index] = report;
      await writeReportsSnapshot(reports);
      updated = report;
    });
  } catch (err) {
    sendJson(res, 500, { error: 'storage_failed', message: 'บันทึกประวัติการส่งต่อไม่สำเร็จ' });
    return;
  }

  if (!updated) {
    sendJson(res, 404, { error: 'not_found', message: 'ไม่พบรหัสเรื่องนี้' });
    return;
  }

  const storageWarning = await afterWrite(updated);
  sendJson(res, 200, { ok: true, report: publicReport(updated), storage: storageStatus(), storageWarning: storageWarning });
}

async function forwardReport(res, body) {
  const data = parseBody(body);
  const code = limit(data.code, 40).toUpperCase();
  const pin = limit(data.pin, 64);
  const route = ROUTES.includes(data.route) ? data.route : '';
  const note = limit(data.note, 200);

  if (!isSafeCode(code)) {
    sendJson(res, 400, { error: 'bad_code', message: 'รหัสเรื่องไม่ถูกต้อง' });
    return;
  }
  if (!safeEqual(pin, STAFF_PIN)) {
    sendJson(res, 403, { error: 'bad_pin', message: 'รหัสผู้ดูแลไม่ถูกต้อง' });
    return;
  }
  if (!route) {
    sendJson(res, 400, { error: 'bad_route', message: 'กรุณาเลือกหน่วยงานที่จะส่งต่อ' });
    return;
  }

  let updated = null;
  try {
    await withFileLock(async () => {
      const reports = await readReports();
      const index = reports.findIndex((item) => String(item.code).toUpperCase() === code);
      if (index < 0) return;
      const report = reports[index];
      const at = nowIso();
      const agency = AGENCIES[route];
      report.route = route;
      report.status = 'forwarded';
      report.updatedAt = at;
      report.senderId = senderIdFor(report);
      if (!Array.isArray(report.history)) report.history = [];
      report.history.push({
        status: 'forwarded',
        at: at,
        by: 'admin',
        route: route,
        note: note || ('ส่งต่อให้ ' + agency.full)
      });
      if (report.history.length > 40) report.history = report.history.slice(-40);
      reports[index] = report;
      await writeReportsSnapshot(reports);
      updated = report;
    });
  } catch (err) {
    sendJson(res, 500, { error: 'storage_failed', message: 'ส่งต่อเรื่องไม่สำเร็จ' });
    return;
  }

  if (!updated) {
    sendJson(res, 404, { error: 'not_found', message: 'ไม่พบรหัสเรื่องนี้' });
    return;
  }

  const storageWarning = await afterWrite(updated);
  sendJson(res, 200, {
    ok: true,
    report: adminReport(updated),
    storage: storageStatus(),
    storageWarning: storageWarning
  });
}

async function sendSingleReport(res, code) {
  if (!isSafeCode(code)) { sendJson(res, 404, { error: 'not_found' }); return; }
  const reports = await readReports();
  const report = reports.find((item) => String(item.code).toUpperCase() === code.toUpperCase());
  if (!report) { sendJson(res, 404, { error: 'not_found' }); return; }
  sendJson(res, 200, { report: publicReport(report) });
}

// ------------------------------------------------------------
//  ข้อมูลตัวอย่าง (สาธิต) — เขียนครั้งเดียวเมื่อไฟล์ว่าง
// ------------------------------------------------------------

function isoDaysAgo(days, hours) {
  const date = new Date(Date.now() - days * 24 * 60 * 60 * 1000 - (hours || 0) * 60 * 60 * 1000);
  return date.toISOString();
}

function seedReport(options) {
  const created = isoDaysAgo(options.days, options.hours || 0);
  const statusOrder = ['received', 'forwarded', 'fixing', 'done'];
  const lastIndex = Math.max(0, statusOrder.indexOf(options.status));
  const history = [];
  for (let i = 0; i <= lastIndex; i++) {
    const step = statusOrder[i];
    history.push({
      status: step,
      at: i === 0 ? created : isoDaysAgo(Math.max(0, options.days - i), 0),
      by: i === 0 ? 'system' : 'staff'
    });
  }
  return {
    id: 'seed_' + options.code,
    code: options.code,
    symptoms: options.symptoms,
    note: 'ข้อมูลตัวอย่างสำหรับสาธิตระบบ — ไม่ใช่เหตุการณ์จริงในพื้นที่',
    lat: options.lat,
    lng: options.lng,
    accuracy: 30,
    locationText: options.locationText,
    route: options.route,
    reporterName: '',
    reporterPhone: '',
    photo: null,
    status: options.status,
    history: history,
    createdAt: created,
    updatedAt: history[history.length - 1].at,
    sample: true,
    source: 'seed'
  };
}

async function seedReportsIfEmpty() {
  if (!SEED_DATA) return;
  const existing = await readReports();
  if (existing.length > 0) return;

  const seeds = [
    seedReport({
      code: 'NS-DEMO1', symptoms: ['dark', 'smell'], status: 'fixing', route: 'local',
      lat: 16.4322, lng: 102.8236, days: 3,
      locationText: 'ลำน้ำพอง บ้านกุดกว้าง อ.เมือง จ.ขอนแก่น'
    }),
    seedReport({
      code: 'NS-DEMO2', symptoms: ['dark', 'fishkill'], status: 'forwarded', route: 'pcd',
      lat: 13.5477, lng: 100.2744, days: 5,
      locationText: 'คลองมหาชัย ต.มหาชัย อ.เมือง จ.สมุทรสาคร'
    }),
    seedReport({
      code: 'NS-DEMO3', symptoms: ['chemical', 'smell'], status: 'received', route: 'industry',
      lat: 18.7883, lng: 98.9853, days: 1,
      locationText: 'แม่น้ำปิง ใกล้สะพานนวรัฐ อ.เมือง จ.เชียงใหม่'
    }),
    seedReport({
      code: 'NS-DEMO4', symptoms: ['chemical'], status: 'done', route: 'industry',
      lat: 12.6814, lng: 101.2816, days: 12,
      locationText: 'คลองใกล้เขตนิคมอุตสาหกรรม อ.ปลวกแดง จ.ระยอง'
    }),
    seedReport({
      code: 'NS-DEMO5', symptoms: ['dark', 'fishkill'], status: 'fixing', route: 'pcd',
      lat: 14.3532, lng: 100.5689, days: 7,
      locationText: 'คลองสาขาแม่น้ำเจ้าพระยา อ.บางปะอิน จ.พระนครศรีอยุธยา'
    }),
    seedReport({
      code: 'NS-DEMO6', symptoms: ['smell', 'fishkill'], status: 'done', route: 'ngo',
      lat: 15.2448, lng: 104.8473, days: 18,
      locationText: 'ลำน้ำมูล อ.วารินชำราบ จ.อุบลราชธานี'
    })
  ];

  await withFileLock(async () => {
    await fsp.mkdir(DATA_DIR, { recursive: true });
    try {
      await fsp.access(REPORT_FILE);
      const lines = await readLines(REPORT_FILE);
      if (lines.some((line) => line.trim().length > 0)) return;
    } catch (err) {}
    await writeReportsSnapshot(seeds);
  });
}

// ------------------------------------------------------------
//  API router
// ------------------------------------------------------------

async function handleApi(req, res, method, pathname, query, body, ip) {
  if (pathname === '/api/health') {
    const storage = storageStatus();
    sendJson(res, 200, {
      ok: true,
      mode: 'live',
      time: nowIso(),
      storage: {
        mode: storage.mode,
        remoteEnabled: storage.remoteEnabled,
        lastSyncAt: storage.lastRemoteSyncAt,
        lastError: storage.lastRemoteError
      }
    });
    return;
  }

  if (pathname === '/api/meta' && method === 'GET') {
    sendJson(res, 200, buildMeta());
    return;
  }

  if (pathname === '/api/reports') {
    if (method === 'GET') { await sendReports(res, query); return; }
    if (method === 'POST') {
      if (!rateAllowed(ip, 'report', 8, 600)) {
        sendJson(res, 429, { error: 'rate_limited', message: 'แจ้งบ่อยเกินไป กรุณารอสักครู่' });
        return;
      }
      await createReport(res, body, ip);
      return;
    }
  }

  if (pathname === '/api/reports/status' && method === 'POST') {
    if (!rateAllowed(ip, 'status', 30, 60)) {
      sendJson(res, 429, { error: 'rate_limited', message: 'ทำรายการบ่อยเกินไป' });
      return;
    }
    await updateStatus(res, body);
    return;
  }

  if (pathname === '/api/reports/forward' && method === 'POST') {
    if (!rateAllowed(ip, 'forward', 30, 60)) {
      sendJson(res, 429, { error: 'rate_limited', message: 'ทำรายการบ่อยเกินไป' });
      return;
    }
    await forwardReport(res, body);
    return;
  }

  if (pathname === '/api/reports/forward-log' && method === 'POST') {
    if (!rateAllowed(ip, 'forwardlog', 60, 60)) {
      sendJson(res, 429, { error: 'rate_limited', message: 'ทำรายการบ่อยเกินไป' });
      return;
    }
    await logForward(res, body);
    return;
  }

  if (pathname === '/api/admin/reports' && method === 'POST') {
    if (!rateAllowed(ip, 'admin', 120, 60)) {
      sendJson(res, 429, { error: 'rate_limited', message: 'เรียกดูบ่อยเกินไป กรุณารอสักครู่' });
      return;
    }
    const data = parseBody(body);
    const pin = limit(data.pin, 64);
    if (!safeEqual(pin, STAFF_PIN)) {
      sendJson(res, 403, { error: 'bad_pin', message: 'รหัสผู้ดูแลไม่ถูกต้อง' });
      return;
    }
    const payload = await buildAdminPayload();
    sendJson(res, 200, payload);
    return;
  }

  if (pathname === '/api/admin/export' && method === 'POST') {
    if (!rateAllowed(ip, 'export', 20, 60)) {
      sendJson(res, 429, { error: 'rate_limited', message: 'ดาวน์โหลดบ่อยเกินไป กรุณารอสักครู่' });
      return;
    }
    await exportReports(res, body, req);
    return;
  }

  if (pathname.startsWith('/api/reports/')) {
    const rest = pathname.slice('/api/reports/'.length);
    const segments = rest.split('/').filter((part) => part.length > 0);

    if (segments.length === 1 && method === 'GET') {
      await sendSingleReport(res, segments[0]);
      return;
    }
    if (segments.length === 2 && segments[1] === 'photo' && method === 'GET') {
      await sendReportPhoto(res, segments[0]);
      return;
    }
  }

  sendJson(res, 404, { error: 'not_found' });
}

// ------------------------------------------------------------
//  HTTP request
// ------------------------------------------------------------

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;

    req.on('data', (chunk) => {
      if (tooLarge) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        tooLarge = true;
        const err = new Error('payload_too_large');
        err.code = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', reject);
  });
}

async function handleRequest(req, res) {
  const ip = clientIp(req);
  let body;
  try {
    body = await readBody(req);
  } catch (err) {
    if (!res.headersSent) {
      if (err.code === 413) sendJson(res, 413, { error: 'payload_too_large', message: 'ไฟล์ใหญ่เกินไป' });
      else sendJson(res, 400, { error: 'bad_request' });
    } else {
      try { res.destroy(); } catch (e) {}
    }
    return;
  }

  const rawUrl = req.url || '/';
  let pathname = rawUrl;
  let query = '';
  const q = rawUrl.indexOf('?');
  if (q >= 0) {
    pathname = rawUrl.slice(0, q);
    query = rawUrl.slice(q + 1);
  }

  try { pathname = decodeURIComponent(pathname); } catch (err) {}

  try {
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, req.method, pathname, query, body, ip);
    } else {
      await serveStatic(res, pathname, req.method);
    }
  } catch (err) {
    console.error('request failed:', err && err.stack ? err.stack : err);
    if (!res.headersSent) sendJson(res, 500, { error: 'internal_error' });
    else {
      try { res.destroy(); } catch (e) {}
    }
  }
}

// ------------------------------------------------------------
//  Startup
// ------------------------------------------------------------

function localIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    const list = interfaces[name] || [];
    for (const item of list) {
      if (item.family === 'IPv4' && !item.internal) return item.address;
    }
  }
  return 'localhost';
}

function listen(server, port, host) {
  return new Promise((resolve, reject) => {
    function onError(err) {
      server.removeListener('listening', onListening);
      reject(err);
    }
    function onListening() {
      server.removeListener('error', onError);
      resolve();
    }
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

async function main() {
  try {
    await fsp.access(SITE_DIR);
  } catch (err) {
    console.error('ไม่พบโฟลเดอร์ site/ กรุณาวาง server.js ไว้ในโฟลเดอร์เดียวกับ site/');
    console.error('Expected: ' + SITE_DIR);
    process.exit(1);
  }

  try {
    await ensureDataDirs();
    await refreshBackupState();
    await restoreFromBackupIfNeeded();
    await hydrateFromRemote();
    await seedReportsIfEmpty();
    await maybeBackup(await readReports(), 'startup');
  } catch (err) {
    console.error('เตรียมโฟลเดอร์ข้อมูลไม่สำเร็จ: ' + (err && err.message ? err.message : err));
    process.exit(1);
  }

  let port = DEFAULT_PORT;
  let fixedPort = false;
  if (process.env.PORT != null && String(process.env.PORT) !== '') {
    const parsed = Number(process.env.PORT);
    if (!Number.isInteger(parsed) || parsed <= 0 || parsed >= 65536) {
      console.error('PORT ไม่ถูกต้อง: ' + process.env.PORT);
      process.exit(1);
    }
    port = parsed;
    fixedPort = true;
  }

  const host = process.env.HOST || '0.0.0.0';
  const server = http.createServer(handleRequest);
  server.requestTimeout = 0;
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;

  const attempts = fixedPort ? 1 : 12;
  let boundPort = null;
  for (let i = 0; i < attempts; i++) {
    const candidate = port + i;
    try {
      await listen(server, candidate, host);
      boundPort = candidate;
      break;
    } catch (err) {
      if (err && err.code === 'EADDRINUSE' && !fixedPort) continue;
      console.error('เปิดพอร์ตไม่ได้: ' + (err && err.message ? err.message : err));
      process.exit(1);
    }
  }

  if (boundPort == null) {
    console.error('เปิดพอร์ตไม่ได้ (ลองแล้ว 12 พอร์ต)');
    process.exit(1);
  }

  try {
    await fsp.writeFile(path.join(DATA_DIR, 'node-url.txt'),
      'http://localhost:' + boundPort + '\n', 'utf8');
  } catch (err) {}

  syncLocalToRemote().catch((err) => {
    console.warn('สำรองข้อมูลเดิมขึ้นฐานข้อมูลไม่สำเร็จ: ' + (err && err.message ? err.message : err));
  });

  console.log('');
  console.log('  น้ำเสียง · Water Voices (Node.js)');
  console.log('  ─────────────────────────────────────');
  console.log('  เว็บไซต์:   http://localhost:' + boundPort);
  if (fixedPort) {
    console.log('  โหมด:       PORT=' + boundPort + ' (deploy)');
  } else {
    console.log('  LAN:        http://' + localIp() + ':' + boundPort + '  (มือถือใน Wi-Fi เดียวกัน)');
  }
  console.log('  ข้อมูล:     ' + DATA_DIR);
  console.log('  ฐานข้อมูล:  ' + storageStatus().label + (REMOTE_MODE === 'file' ? ' (ยังไม่ได้ตั้งค่าฐานข้อมูลภายนอก)' : ''));
  console.log('  สำรอง:      ' + storageStatus().backupDir + ' (เก็บล่าสุด ' + BACKUP_KEEP + ' ชุด)');
  console.log('  หยุดทำงาน:  กด Ctrl+C');
  console.log('');

  function shutdown() {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

// ทำความสะอาด rate log เป็นครั้งคราว
setInterval(() => {
  const now = Date.now();
  for (const entry of rateLog) {
    const list = entry[1];
    if (!list || list.length === 0) { rateLog.delete(entry[0]); continue; }
    const last = list[list.length - 1];
    if (last < now - 15 * 60 * 1000) rateLog.delete(entry[0]);
  }
}, 10 * 60 * 1000).unref();

main();
