'use strict';

// ============================================================
//  น้ำเสียง · Water Voices — zero-dependency Node.js server
//  ศูนย์แจ้งเหตุและติดตามการแก้ไขมลพิษทางน้ำ
//  - static site (site/)
//  - API: แจ้งเหตุ / ติดตามสถานะ / จุดเสี่ยงบนแผนที่
//  - เก็บข้อมูลเป็น JSONL ใน data/reports.jsonl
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
const SITE_PREFIX = SITE_DIR.endsWith(path.sep) ? SITE_DIR : SITE_DIR + path.sep;

const SYMPTOMS = ['dark', 'smell', 'fishkill', 'chemical'];
const ROUTES = ['local', 'pcd', 'industry', 'ngo'];
const STATUSES = ['received', 'forwarded', 'fixing', 'done'];

const STAFF_PIN = String(process.env.STAFF_PIN || '1234');
const SEED_DATA = String(process.env.SEED_DATA || '1') !== '0';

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
    desc: 'ปัญหาน้ำเสียในชุมชน หมู่บ้าน และแหล่งน้ำสาธารณะ',
    phone: '1567',
    phoneLabel: 'ศูนย์ดำรงธรรม 1567',
    email: '',
    channel: 'call'
  },
  pcd: {
    label: 'กรมควบคุมมลพิษ',
    full: 'กรมควบคุมมลพิษ',
    desc: 'มลพิษทางน้ำที่กระทบสิ่งแวดล้อมและสุขภาพวงกว้าง',
    phone: '1650',
    phoneLabel: 'สายด่วน 1650',
    email: 'saraban@pcd.go.th',
    channel: 'both'
  },
  industry: {
    label: 'อุตสาหกรรมจังหวัด',
    full: 'สำนักงานอุตสาหกรรมจังหวัด / กรมโรงงานอุตสาหกรรม',
    desc: 'สงสัยว่าน้ำเสียมาจากโรงงานหรือสถานประกอบการ',
    phone: '1564',
    phoneLabel: 'สายด่วน 1564',
    email: '',
    channel: 'call'
  },
  ngo: {
    label: 'เอกชน/อาสาสมัคร',
    full: 'เครือข่ายอาสาสมัครและภาคประชาสังคม',
    desc: 'ให้ทีมอาสาสมัครในพื้นที่ช่วยตรวจสอบและติดตาม',
    phone: '',
    phoneLabel: '',
    email: '',
    channel: 'network'
  }
};

const STATUS_META = {
  received: { label: 'รอรับเรื่อง', short: 'รอรับ', desc: 'เรื่องถึงศูนย์แล้ว กำลังส่งต่อหน่วยงาน' },
  forwarded: { label: 'ส่งต่อหน่วยงานแล้ว', short: 'ส่งต่อแล้ว', desc: 'ส่งเรื่องไปยังหน่วยงานที่รับผิดชอบแล้ว' },
  fixing: { label: 'กำลังแก้ไข', short: 'กำลังแก้ไข', desc: 'หน่วยงานลงพื้นที่หรือดำเนินการแก้ไข' },
  done: { label: 'แก้ไขเสร็จสิ้น', short: 'เสร็จสิ้น', desc: 'ดำเนินการแก้ไขและตรวจสอบแล้ว' }
};

// "ip|bucket" -> array ของ timestamp
const rateLog = new Map();

let fileQueue = Promise.resolve();

function withFileLock(task) {
  const run = fileQueue.then(task, task);
  fileQueue = run.then(() => undefined, () => undefined);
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
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': buffer.length,
    'Cache-Control': opts.cache ? 'public, max-age=120' : 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Access-Control-Allow-Origin': '*',
    'Server': 'NamSiang',
    'Connection': 'close'
  });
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
  const reports = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line[0] !== '{') continue;
    try {
      const report = JSON.parse(line);
      if (report && typeof report === 'object' && report.code) reports.push(report);
    } catch (err) {}
  }
  return reports;
}

function publicReport(report) {
  const agency = AGENCIES[report.route] || AGENCIES.local;
  return {
    code: report.code,
    symptoms: Array.isArray(report.symptoms) ? report.symptoms : [],
    note: report.note || '',
    lat: report.lat == null ? null : report.lat,
    lng: report.lng == null ? null : report.lng,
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
    status: STATUSES.includes(report.status) ? report.status : 'received',
    history: Array.isArray(report.history) ? report.history.slice(-12) : [],
    createdAt: report.createdAt || nowIso(),
    updatedAt: report.updatedAt || report.createdAt || nowIso(),
    sample: Boolean(report.sample),
    hasPhoto: Boolean(report.photo),
    photoUrl: report.photo ? '/api/reports/' + encodeURIComponent(report.code) + '/photo' : null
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
    photo: photo,
    status: 'received',
    history: [{ status: 'received', at: nowIso(), by: 'system' }],
    createdAt: nowIso(),
    updatedAt: nowIso(),
    sample: false,
    source: 'web'
  };

  try {
    await withFileLock(async () => {
      const existing = await readReports();
      const used = new Set(existing.map((item) => item.code));
      for (let attempt = 0; attempt < 12; attempt++) {
        const candidate = randomCode();
        if (!used.has(candidate)) { report.code = candidate; break; }
      }
      if (!report.code) {
        const err = new Error('code_collision');
        err.code = 'code_collision';
        throw err;
      }
      await fsp.mkdir(DATA_DIR, { recursive: true });
      await fsp.appendFile(REPORT_FILE, JSON.stringify(report) + '\n', 'utf8');
    });
  } catch (err) {
    sendJson(res, 500, { error: 'storage_failed', message: 'บันทึกเรื่องไม่สำเร็จ กรุณาลองใหม่' });
    return;
  }

  sendJson(res, 201, { ok: true, report: publicReport(report) });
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
  const pin = limit(data.pin, 40);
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
      if (!Array.isArray(report.history)) report.history = [];
      report.history.push({ status: status, at: at, by: 'staff' });
      if (report.history.length > 40) report.history = report.history.slice(-40);
      reports[index] = report;
      await fsp.writeFile(REPORT_FILE,
        reports.map((item) => JSON.stringify(item)).join('\n') + '\n', 'utf8');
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
  sendJson(res, 200, { ok: true, report: publicReport(updated) });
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
    await fsp.writeFile(REPORT_FILE,
      seeds.map((item) => JSON.stringify(item)).join('\n') + '\n', 'utf8');
  });
}

// ------------------------------------------------------------
//  API router
// ------------------------------------------------------------

async function handleApi(req, res, method, pathname, query, body, ip) {
  if (pathname === '/api/health') {
    sendJson(res, 200, { ok: true, mode: 'live', time: nowIso() });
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
    await seedReportsIfEmpty();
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
