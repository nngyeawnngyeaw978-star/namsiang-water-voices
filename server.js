'use strict';

// ============================================================
//  น้ำเสียง · Water Voices — zero-dependency Node.js server
//  พอร์ตเดียวกับ server.cs: static site, stories, hearts,
//  chat (SSE + polling presence) และ JSONL storage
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
const CHAT_DIR = path.join(DATA_DIR, 'chat');
const STORY_FILE = path.join(DATA_DIR, 'stories.jsonl');
const SITE_PREFIX = SITE_DIR.endsWith(path.sep) ? SITE_DIR : SITE_DIR + path.sep;

const ROOMS = ['lobby', 'river', 'coast', 'lake', 'help'];
const ISSUES = ['community', 'agriculture', 'industry', 'waste', 'erosion', 'ecosystem'];
const SEVERITIES = ['low', 'medium', 'high', 'critical'];
const REGIONS = ['north', 'northeast', 'central', 'east', 'west', 'south'];

const MAX_BODY = 256 * 1024;
const SSE_PING_MS = 4000;
const POLL_WINDOW_MS = 25000;
const DEFAULT_PORT = 8080;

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

// room -> Set ของ SSE clients
const sseRooms = new Map();
// room -> Map(ip -> lastSeenMillis) สำหรับ polling presence
const roomPollers = new Map();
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

function makeId(prefix, hexLength) {
  return prefix + Date.now().toString(16) + '_' + randomHex(hexLength);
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
  await fsp.mkdir(CHAT_DIR, { recursive: true });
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
    '<body style="font-family:sans-serif;background:#062a2f;color:#eafffa;display:grid;place-items:center;min-height:100vh;margin:0">' +
    '<div style="text-align:center"><h1 style="font-size:3rem;margin:0">404</h1>' +
    '<p>ไม่พบหน้าที่คุณกำลังหา</p><a href="/" style="color:#5eead4">กลับหน้าแรก</a></div></body></html>';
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
//  Rate limit / presence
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

function pollTouch(room, ip) {
  const now = Date.now();
  let map = roomPollers.get(room);
  if (!map) { map = new Map(); roomPollers.set(room, map); }
  map.set(ip, now);
  for (const entry of map) {
    if (entry[1] < now - POLL_WINDOW_MS) map.delete(entry[0]);
  }
  const sse = sseRooms.get(room);
  return map.size + (sse ? sse.size : 0);
}

// ------------------------------------------------------------
//  Stories
// ------------------------------------------------------------

async function sendStories(res) {
  const lines = (await readLines(STORY_FILE))
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line[0] === '{');
  sendJson(res, 200, '{"stories":[' + lines.join(',') + ']}');
}

async function addStory(res, body) {
  const form = parseForm(body);
  const name = limit(getValue(form, 'name'), 60);
  const province = limit(getValue(form, 'province'), 80);
  const region = getValue(form, 'region');
  const issue = getValue(form, 'issue');
  const severity = getValue(form, 'severity');
  const title = limit(getValue(form, 'title'), 160);
  const text = limit(getValue(form, 'body'), 3000);
  const type = getValue(form, 'type') === 'interview' ? 'interview' : 'story';
  let anonymous = getValue(form, 'anon') === '1';

  if (!province || !text || !title ||
      !REGIONS.includes(region) ||
      !ISSUES.includes(issue) ||
      !SEVERITIES.includes(severity)) {
    sendJson(res, 400, { error: 'invalid_story' });
    return;
  }

  let displayName = name;
  if (!displayName) { displayName = 'ผู้ไม่ระบุชื่อ'; anonymous = true; }

  const answers = [];
  for (let i = 0; i < 5; i++) answers.push(limit(getValue(form, 'a' + i), 2000));

  const story = {
    id: makeId('s_', 5),
    type: type,
    name: displayName,
    anonymous: anonymous,
    province: province,
    region: region,
    issue: issue,
    severity: severity,
    title: title,
    body: text,
    answers: answers,
    createdAt: nowIso(),
    hearts: 0,
    sample: false
  };
  const json = JSON.stringify(story);

  try {
    await withFileLock(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      await fsp.appendFile(STORY_FILE, json + '\n', 'utf8');
    });
  } catch (err) {
    sendJson(res, 500, { error: 'storage_failed' });
    return;
  }

  sendJson(res, 200, '{"story":' + json + '}');
}

async function heartStory(res, id) {
  if (!isSafeId(id)) {
    sendJson(res, 400, { error: 'bad_id' });
    return;
  }

  let hearts = -1;
  try {
    await withFileLock(async () => {
      const lines = await readLines(STORY_FILE);
      const markerText = '"id":"' + id + '"';
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (line.indexOf(markerText) < 0) continue;
        const marker = line.lastIndexOf('"hearts":');
        if (marker < 0) continue;
        const start = marker + '"hearts":'.length;
        let end = start;
        while (end < line.length && line[end] >= '0' && line[end] <= '9') end++;
        if (end === start) continue;
        const oldValue = Number.parseInt(line.slice(start, end), 10);
        if (!Number.isInteger(oldValue)) continue;
        hearts = oldValue + 1;
        lines[i] = line.slice(0, start) + String(hearts) + line.slice(end);
        break;
      }
      if (hearts >= 0) {
        await fsp.writeFile(STORY_FILE, lines.join('\n') + '\n', 'utf8');
      }
    });
  } catch (err) {
    sendJson(res, 500, { error: 'storage_failed' });
    return;
  }

  if (hearts < 0) {
    sendJson(res, 404, { error: 'not_found' });
    return;
  }

  sendJson(res, 200, { id: id, hearts: hearts });
}

// ------------------------------------------------------------
//  Chat
// ------------------------------------------------------------

function sseSend(client, payload) {
  if (client.closed || client.res.writableEnded) return false;
  try {
    client.res.write(payload);
    return true;
  } catch (err) {
    cleanupClient(client, false);
    return false;
  }
}

function broadcast(room, payload) {
  const clients = sseRooms.get(room);
  if (!clients || clients.size === 0) return;
  const snapshot = Array.from(clients);
  for (let i = 0; i < snapshot.length; i++) {
    if (!sseSend(snapshot[i], payload)) cleanupClient(snapshot[i], false);
  }
}

function broadcastPresence(room, count) {
  broadcast(room, 'event: presence\ndata: {"count":' + count + '}\n\n');
}

function cleanupClient(client, notify) {
  if (client.closed) return;
  client.closed = true;
  if (client.timer) {
    clearInterval(client.timer);
    client.timer = null;
  }
  const clients = sseRooms.get(client.room);
  let remaining = 0;
  if (clients) {
    clients.delete(client);
    remaining = clients.size;
    if (remaining === 0) sseRooms.delete(client.room);
  }
  if (notify) broadcastPresence(client.room, remaining);
}

function startSse(req, res, room) {
  const client = { res: res, room: room, closed: false, timer: null };
  let clients = sseRooms.get(room);
  if (!clients) { clients = new Set(); sseRooms.set(room, clients); }
  clients.add(client);

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
    'Access-Control-Allow-Origin': '*',
    'Server': 'NamSiang',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  });
  res.flushHeaders();

  sseSend(client, 'event: hello\ndata: {"room":' + JSON.stringify(room) + '}\n\n');
  broadcastPresence(room, clients.size);

  client.timer = setInterval(() => {
    if (!sseSend(client, 'event: ping\ndata: {}\n\n')) cleanupClient(client, false);
  }, SSE_PING_MS);

  req.on('aborted', () => cleanupClient(client, true));
  res.on('close', () => cleanupClient(client, true));
  res.on('error', () => cleanupClient(client, false));
}

async function postChat(res, room, body) {
  if (!ROOMS.includes(room)) {
    sendJson(res, 404, { error: 'bad_room' });
    return;
  }

  const form = parseForm(body);
  const name = limit(getValue(form, 'name'), 40);
  const text = limit(getValue(form, 'text'), 800);
  if (!name || !text) {
    sendJson(res, 400, { error: 'empty_message' });
    return;
  }

  const message = {
    id: makeId('m_', 4),
    room: room,
    name: name,
    text: text,
    createdAt: nowIso()
  };
  const json = JSON.stringify(message);

  try {
    await withFileLock(async () => {
      await fsp.mkdir(CHAT_DIR, { recursive: true });
      await fsp.appendFile(path.join(CHAT_DIR, room + '.jsonl'), json + '\n', 'utf8');
    });
  } catch (err) {
    sendJson(res, 500, { error: 'storage_failed' });
    return;
  }

  broadcast(room, 'event: message\ndata: ' + json + '\n\n');
  sendJson(res, 200, '{"message":' + json + '}');
}

async function sendHistory(res, room, query, ip) {
  if (!ROOMS.includes(room)) {
    sendJson(res, 404, { error: 'bad_room' });
    return;
  }

  const online = pollTouch(room, ip);

  let limitValue = 120;
  const params = parseForm(query);
  const rawLimit = getValue(params, 'limit');
  if (rawLimit !== '' && /^[+-]?\d+$/.test(rawLimit)) {
    const parsed = Number.parseInt(rawLimit, 10);
    if (Number.isInteger(parsed)) limitValue = Math.max(1, Math.min(300, parsed));
  }

  const lines = await readLines(path.join(CHAT_DIR, room + '.jsonl'));
  const selected = [];
  for (let i = lines.length - 1; i >= 0 && selected.length < limitValue; i--) {
    const line = lines[i].trim();
    if (line.length > 0 && line[0] === '{') selected.push(line);
  }
  selected.reverse();

  sendJson(res, 200, '{"room":' + JSON.stringify(room) +
    ',"online":' + online +
    ',"messages":[' + selected.join(',') + ']}');
}

// ------------------------------------------------------------
//  API router
// ------------------------------------------------------------

async function handleApi(req, res, method, pathname, query, body, ip) {
  if (pathname === '/api/health') {
    sendJson(res, 200, { ok: true, mode: 'live' });
    return;
  }

  if (pathname === '/api/stories') {
    if (method === 'GET') { await sendStories(res); return; }
    if (method === 'POST') {
      if (!rateAllowed(ip, 'story', 6, 600)) {
        sendJson(res, 429, { error: 'rate_limited' });
        return;
      }
      await addStory(res, body);
      return;
    }
  }

  if (pathname.startsWith('/api/stories/') && pathname.endsWith('/heart') && method === 'POST') {
    const id = pathname.slice('/api/stories/'.length, pathname.length - '/heart'.length);
    await heartStory(res, id);
    return;
  }

  if (pathname.startsWith('/api/chat/')) {
    const rest = pathname.slice('/api/chat/'.length);
    const segments = rest.split('/').filter((part) => part.length > 0);

    if (segments.length === 1 && method === 'POST') {
      if (!rateAllowed(ip, 'chat', 30, 60)) {
        sendJson(res, 429, { error: 'rate_limited' });
        return;
      }
      await postChat(res, segments[0], body);
      return;
    }

    if (segments.length === 2 && segments[1] === 'history' && method === 'GET') {
      await sendHistory(res, segments[0], query, ip);
      return;
    }

    if (segments.length === 2 && segments[1] === 'stream' && method === 'GET') {
      if (!ROOMS.includes(segments[0])) {
        sendJson(res, 404, { error: 'bad_room' });
        return;
      }
      startSse(req, res, segments[0]);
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
      if (err.code === 413) sendJson(res, 413, { error: 'payload_too_large' });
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
  } catch (err) {
    console.error('สร้างโฟลเดอร์ data ไม่ได้: ' + (err && err.message ? err.message : err));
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
    for (const clients of sseRooms.values()) {
      for (const client of clients) {
        try { client.res.end(); } catch (err) {}
      }
    }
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
