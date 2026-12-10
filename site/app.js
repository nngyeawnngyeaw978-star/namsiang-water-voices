'use strict';

/* ============================================================
   น้ำเสียง · Water Voices — frontend
   SPA แบบไม่ใช้เฟรมเวิร์ก: แจ้งเหตุ / ติดตามสถานะ / แผนที่จุดเสี่ยง
   ============================================================ */

(function () {
  const STATUS = {
    received: { label: 'รอรับเรื่อง', short: 'รอรับ', className: 'received' },
    forwarded: { label: 'ส่งต่อหน่วยงานแล้ว', short: 'ส่งต่อแล้ว', className: 'forwarded' },
    fixing: { label: 'กำลังแก้ไข', short: 'กำลังแก้ไข', className: 'fixing' },
    done: { label: 'แก้ไขเสร็จสิ้น', short: 'เสร็จสิ้น', className: 'done' }
  };
  const STATUS_ORDER = ['received', 'forwarded', 'fixing', 'done'];

  const SYMPTOMS = {
    dark: 'น้ำดำ',
    smell: 'กลิ่นเหม็น',
    fishkill: 'ปลาตาย',
    chemical: 'สารเคมี'
  };

  const AGENCY_FALLBACK = {
    local: {
      label: 'อบต./เทศบาล', full: 'องค์กรปกครองส่วนท้องถิ่น (อบต./เทศบาล)',
      phone: '1567', phoneLabel: 'ศูนย์ดำรงธรรม 1567', email: '', channel: 'call'
    },
    pcd: {
      label: 'กรมควบคุมมลพิษ', full: 'กรมควบคุมมลพิษ',
      phone: '1650', phoneLabel: 'สายด่วน 1650', email: 'saraban@pcd.go.th', channel: 'both'
    },
    industry: {
      label: 'อุตสาหกรรมจังหวัด', full: 'สำนักงานอุตสาหกรรมจังหวัด / กรมโรงงานอุตสาหกรรม',
      phone: '1564', phoneLabel: 'สายด่วน 1564', email: '', channel: 'call'
    },
    ngo: {
      label: 'เอกชน/อาสาสมัคร', full: 'เครือข่ายอาสาสมัครและภาคประชาสังคม',
      phone: '', phoneLabel: '', email: '', channel: 'network'
    }
  };

  const PIN_COLORS = {
    received: '#d97706',
    forwarded: '#2563eb',
    fixing: '#7c3aed',
    done: '#16a34a'
  };

  const VIEWS = ['home', 'report', 'track', 'map', 'admin'];
  const PHOTO_MAX_CHARS = 2800000;
  const ADMIN_PIN_KEY = 'namsiang-admin-pin';
  const SENDER_TOKEN_KEY = 'namsiang-sender-token';

  const state = {
    reports: [],
    stats: { total: 0, received: 0, forwarded: 0, fixing: 0, done: 0, open: 0, samples: 0 },
    meta: null,
    filter: 'all',
    query: '',
    pendingCaseCode: '',
    focusCode: '',
    reportsPromise: null,
    geo: { lat: null, lng: null, accuracy: null },
    geoAttempted: false,
    photoData: null,
    recognition: null,
    listening: false,
    lastCode: '',
    lastReport: null,
    justSubmitted: false,
    map: null,
    mapLayer: null,
    meLayer: null,
    markerByCode: new Map(),
    leafletPromise: null,
    mapFitted: false,
    showSamples: true,
    adminPin: '',
    admin: null,
    adminLoading: false,
    adminError: '',
    adminQuery: '',
    adminFilter: 'all',
    adminMode: 'groups',
    adminSenderId: '',
    adminDetailCode: '',
    adminPromise: null
  };

  // ----------------------------------------------------------
  //  Utilities
  // ----------------------------------------------------------

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }

  function normalizeCode(code) {
    return String(code == null ? '' : code).trim().toUpperCase();
  }

  function statusInfo(key) {
    return STATUS[key] || STATUS.received;
  }

  function agencyFor(report) {
    if (report && report.agency && report.agency.label) return report.agency;
    if (state.meta && Array.isArray(state.meta.routes)) {
      const found = state.meta.routes.find(function (item) { return item.key === report.route; });
      if (found) return found;
    }
    return AGENCY_FALLBACK[report && report.route] || AGENCY_FALLBACK.local;
  }

  function symptomsLabel(report) {
    const list = Array.isArray(report.symptoms) ? report.symptoms : [];
    return list.map(function (key) { return SYMPTOMS[key] || key; }).join(' · ') || 'ไม่ระบุอาการ';
  }

  const dateFormatter = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });

  function formatDate(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    try { return dateFormatter.format(date); } catch (err) { return ''; }
  }

  const dateTimeFormatter = new Intl.DateTimeFormat('th-TH', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });

  function formatDateTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    try { return dateTimeFormatter.format(date); } catch (err) { return ''; }
  }

  function senderToken() {
    try {
      let token = localStorage.getItem(SENDER_TOKEN_KEY);
      if (!token || !/^[A-Za-z0-9_-]{8,80}$/.test(token)) {
        token = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        localStorage.setItem(SENDER_TOKEN_KEY, token);
      }
      return token;
    } catch (err) {
      return '';
    }
  }

  function getSenderCode() {
    const input = $('#sender-code');
    if (input && input.value.trim()) return input.value.trim();
    try { return localStorage.getItem('namsiang-sender-code') || ''; } catch (err) { return ''; }
  }
  function saveSenderCode(code) {
    try {
      if (code) localStorage.setItem('namsiang-sender-code', code);
    } catch (err) {}
  }

  function formatCoords(lat, lng, accuracy) {
    let text = 'ละติจูด ' + Number(lat).toFixed(5) + ' · ลองจิจูด ' + Number(lng).toFixed(5);
    if (accuracy && Number.isFinite(Number(accuracy))) {
      text += ' · ความแม่นยำ ±' + Math.round(Number(accuracy)) + ' ม.';
    }
    return text;
  }

  function icon(name, className) {
    return '<svg class="icon ' + (className || '') + '" aria-hidden="true"><use href="#' + name + '"></use></svg>';
  }

  function pilotFor(report) {
    return report && report.pilot ? report.pilot : null;
  }

  function reportMapUrl(report) {
    if (report && report.mapUrl) return report.mapUrl;
    if (report && report.lat != null && report.lng != null) {
      return 'https://www.google.com/maps?q=' + encodeURIComponent(report.lat + ',' + report.lng);
    }
    return '';
  }

  function buildForwardMessage(report) {
    const agency = agencyFor(report);
    const lines = [];
    lines.push('แจ้งเหตุมลพิษทางน้ำ (น้ำเสียง Water Voices)');
    lines.push('รหัสเรื่อง: ' + (report.code || '-'));
    if (report.senderId) lines.push('รหัสผู้ส่ง: ' + report.senderId);
    lines.push('อาการ: ' + symptomsLabel(report));
    if (report.locationText) lines.push('จุดสังเกต: ' + report.locationText);
    if (report.lat != null && report.lng != null) {
      lines.push('พิกัด: ' + Number(report.lat).toFixed(5) + ', ' + Number(report.lng).toFixed(5));
      lines.push('แผนที่: ' + reportMapUrl(report));
    }
    lines.push('เวลาที่แจ้ง: ' + (formatDateTime(report.createdAt) || '-'));
    lines.push('หน่วยงานที่ควรรับเรื่อง: ' + (agency.full || agency.label || '-'));
    if (report.note) lines.push('รายละเอียด: ' + report.note);
    const photo = report.photoUrl ? (location.origin + report.photoUrl) : '';
    if (photo) lines.push('รูป: ' + photo);
    const track = location.origin + location.pathname + '#track';
    lines.push('ติดตามสถานะ: ' + track + ' (ค้นหารหัส ' + (report.code || '') + ')');
    const pilot = pilotFor(report);
    if (pilot) {
      lines.push('พื้นที่นำร่อง: ' + pilot.label);
      lines.push('ช่องทางแนะนำ: 1650 คพ., 1567 ศูนย์ดำรงธรรม, 1132 สายด่วนจังหวัดภูเก็ต');
    }
    lines.push('ขอความช่วยเหลือให้ตรวจสอบและดำเนินการต่อไป');
    return lines.join('\n');
  }

  async function logForwardAction(code, channel, note) {
    try {
      await api('/api/reports/forward-log', { method: 'POST', body: { code: code, channel: channel, note: note || '' } });
    } catch (err) {
      // ไม่บล็อกการใช้งานปุ่มโทร/คัดลอก หากบันทึกประวัติไม่สำเร็จ
    }
  }

  async function api(path, options) {
    const opts = options || {};
    const config = { method: opts.method || 'GET', headers: {} };
    if (opts.body != null) {
      config.headers['Content-Type'] = 'application/json';
      config.body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    }
    const response = await fetch(path, config);
    let data = {};
    try { data = await response.json(); } catch (err) {}
    if (!response.ok) {
      const error = new Error(data && data.message ? data.message : 'request_failed');
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  let toastTimer = null;
  function toast(message) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3600);
  }

  async function copyText(text, successMessage) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      }
      toast(successMessage || 'คัดลอกแล้ว');
    } catch (err) {
      toast('คัดลอกไม่ได้ กรุณาคัดลอกเอง');
    }
  }

  // ----------------------------------------------------------
  //  Data
  // ----------------------------------------------------------

  function computeStats(reports) {
    const stats = { total: 0, received: 0, forwarded: 0, fixing: 0, done: 0, open: 0, samples: 0 };
    reports.forEach(function (report) {
      if (report.sample) { stats.samples += 1; return; }
      stats.total += 1;
      const key = STATUS[report.status] ? report.status : 'received';
      stats[key] += 1;
    });
    stats.open = stats.received + stats.forwarded + stats.fixing;
    return stats;
  }

  function refreshReports() {
    if (state.reportsPromise) return state.reportsPromise;
    state.reportsPromise = api('/api/reports?limit=300')
      .then(function (data) {
        state.reports = Array.isArray(data.reports) ? data.reports : [];
        state.stats = data.stats || computeStats(state.reports);
        if (data.meta) state.meta = data.meta;
        renderHomeStats();
        return state.reports;
      })
      .finally(function () { state.reportsPromise = null; });
    return state.reportsPromise;
  }

  function renderHomeStats() {
    const stats = state.stats || computeStats(state.reports);
    const total = $('#stat-total');
    const fixing = $('#stat-fixing');
    const done = $('#stat-done');
    if (total) total.textContent = String(stats.total || 0);
    if (fixing) fixing.textContent = String(stats.fixing || 0);
    if (done) done.textContent = String(stats.done || 0);

    const hint = $('#home-hint');
    if (!hint) return;
    if (!stats.total) {
      hint.hidden = false;
      if (stats.samples > 0) {
        hint.textContent = 'ยังไม่มีเรื่องจริงในระบบ — ดูข้อมูลตัวอย่างสาธิตได้ที่หน้าติดตาม หรือเริ่มแจ้งเหตุเรื่องแรก';
      } else {
        hint.textContent = 'ยังไม่มีเรื่องที่แจ้ง — เริ่มแจ้งเหตุน้ำเสียเป็นคนแรก';
      }
    } else {
      hint.hidden = true;
    }
  }

  // ----------------------------------------------------------
  //  Routing
  // ----------------------------------------------------------

  function currentView() {
    const hash = location.hash.replace(/^#\/?/, '').split('?')[0];
    return VIEWS.indexOf(hash) >= 0 ? hash : 'home';
  }

  function renderRoute() {
    const view = currentView();
    VIEWS.forEach(function (name) {
      const section = $('#view-' + name);
      if (section) section.hidden = name !== view;
    });
    document.body.setAttribute('data-view', view);
    if (view !== 'report') {
      stopSpeech();
      state.justSubmitted = false;
    }

    if (view === 'home') {
      refreshReports().catch(function () {});
    } else if (view === 'report') {
      enterReport();
    } else if (view === 'track') {
      enterTrack();
    } else if (view === 'map') {
      enterMap();
    } else if (view === 'admin') {
      enterAdmin();
    }

    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function enterHome() {
    refreshReports().catch(function () {});
  }

  // ----------------------------------------------------------
  //  Report form
  // ----------------------------------------------------------

  function enterReport() {
    const form = $('#report-form');
    const success = $('#report-success');
    if (state.justSubmitted && state.lastCode) {
      if (form) form.hidden = true;
      if (success) success.hidden = false;
      const codeEl = $('#success-code');
      if (codeEl) codeEl.textContent = state.lastCode;
    } else {
      if (form) form.hidden = false;
      if (success) success.hidden = true;
      if (!state.geoAttempted) {
        state.geoAttempted = true;
        window.setTimeout(function () { captureLocation(); }, 350);
      }
    }
  }

  function setLocStatus(title, status) {
    const titleEl = $('#loc-title-text');
    const statusEl = $('#loc-status');
    if (titleEl) titleEl.textContent = title;
    if (statusEl) statusEl.textContent = status;
  }

  function captureLocation() {
    const button = $('#loc-btn');
    const coords = $('#loc-coords');

    if (!navigator.geolocation) {
      setLocStatus('เบราว์เซอร์ไม่รองรับตำแหน่ง', 'กรุณาพิมพ์จุดสังเกตด้านล่างแทน');
      return;
    }

    setLocStatus('กำลังค้นหาตำแหน่งปัจจุบัน…', 'อนุญาตให้เข้าถึงตำแหน่ง เพื่อให้เจ้าหน้าที่ไปถูกจุด');
    if (button) button.disabled = true;

    navigator.geolocation.getCurrentPosition(
      function (position) {
        state.geo = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy
        };
        if (button) button.disabled = false;
        setLocStatus('ได้ตำแหน่งปัจจุบันแล้ว', 'ตำแหน่งจะถูกส่งพร้อมเรื่อง เพื่อให้เจ้าหน้าที่ไปถูกจุด');
        if (coords) {
          coords.hidden = false;
          coords.textContent = formatCoords(state.geo.lat, state.geo.lng, state.geo.accuracy);
        }
      },
      function (error) {
        if (button) button.disabled = false;
        let title = 'ยังไม่ได้ตำแหน่ง';
        let message = 'คุณสามารถพิมพ์จุดสังเกตหรือชื่อสถานที่ด้านล่างแทนได้';
        if (error && error.code === 1) {
          message = 'ไม่ได้รับอนุญาตให้ใช้ตำแหน่ง กรุณาพิมพ์จุดสังเกตด้านล่างแทน';
        } else if (error && error.code === 3) {
          message = 'ค้นหาตำแหน่งนานเกินไป กรุณากดปุ่มอีกครั้ง หรือพิมพ์จุดสังเกตด้านล่าง';
        } else if (error && error.code === 2) {
          message = 'ระบุตำแหน่งไม่ได้ในขณะนี้ กรุณาพิมพ์จุดสังเกตด้านล่างแทน';
        }
        setLocStatus(title, message);
        if (coords) coords.hidden = true;
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  }

  function setupPhoto() {
    const input = $('#photo-input');
    const button = $('#photo-btn');
    const preview = $('#photo-preview');
    const image = $('#photo-img');
    const remove = $('#photo-remove');
    const hint = $('#photo-hint');
    if (!input || !button) return;

    button.addEventListener('click', function () { input.click(); });

    input.addEventListener('change', async function () {
      const file = input.files && input.files[0];
      if (!file) return;
      if (!file.type || file.type.indexOf('image/') !== 0) {
        toast('กรุณาเลือกไฟล์รูปภาพ');
        input.value = '';
        return;
      }
      button.disabled = true;
      button.querySelector('span').textContent = 'กำลังย่อรูป…';
      try {
        const dataUrl = await compressImage(file);
        state.photoData = dataUrl;
        if (image) image.src = dataUrl;
        if (preview) preview.hidden = false;
        if (button) button.hidden = true;
        if (hint) hint.textContent = 'รูปพร้อมส่ง (' + Math.round(dataUrl.length / 1024) + ' KB โดยประมาณ)';
      } catch (err) {
        toast(err && err.message ? err.message : 'เตรียมรูปไม่สำเร็จ กรุณาเลือกรูปอื่น');
        input.value = '';
      } finally {
        button.disabled = false;
        if (button) button.querySelector('span').textContent = 'ถ่ายรูป / เลือกรูป';
      }
    });

    if (remove) {
      remove.addEventListener('click', function () {
        state.photoData = null;
        input.value = '';
        if (preview) preview.hidden = true;
        if (image) image.removeAttribute('src');
        if (button) {
          button.hidden = false;
          button.querySelector('span').textContent = 'ถ่ายรูป / เลือกรูป';
        }
        if (hint) hint.textContent = 'รูปจะถูกย่อขนาดก่อนส่ง เพื่อให้อัปโหลดได้เร็ว';
      });
    }
  }

  function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result)); };
      reader.onerror = function () { reject(new Error('อ่านไฟล์รูปไม่สำเร็จ')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('เปิดรูปไม่สำเร็จ กรุณาเลือกรูปอื่น')); };
      img.src = src;
    });
  }

  async function compressImage(file) {
    if (file.size > 25 * 1024 * 1024) throw new Error('รูปใหญ่เกิน 25 MB กรุณาเลือกรูปที่เล็กลง');
    const raw = await readFileAsDataURL(file);
    const img = await loadImage(raw);
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    if (!width || !height) throw new Error('เปิดรูปไม่สำเร็จ กรุณาเลือกรูปอื่น');

    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    let dataUrl = drawCompressed(img, width, height, canvas, 0.74);

    let quality = 0.66;
    let attempts = 0;
    while (dataUrl.length > PHOTO_MAX_CHARS && attempts < 5) {
      dataUrl = drawCompressed(img, width, height, canvas, quality);
      quality -= 0.1;
      attempts += 1;
    }
    while (dataUrl.length > PHOTO_MAX_CHARS && width > 640) {
      width = Math.round(width * 0.75);
      height = Math.round(height * 0.75);
      canvas.width = width;
      canvas.height = height;
      dataUrl = drawCompressed(img, width, height, canvas, 0.6);
    }
    if (dataUrl.length > PHOTO_MAX_CHARS) {
      throw new Error('รูปใหญ่เกินไป กรุณาถ่ายใหม่หรือเลือกรูปอื่น');
    }
    return dataUrl;
  }

  function drawCompressed(img, width, height, canvas, quality) {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  }

  function setupSpeech() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const button = $('#mic-btn');
    const label = $('#mic-label');
    const hint = $('#mic-hint');
    if (!button || !label) return;

    if (!SpeechRecognition) {
      button.disabled = true;
      label.textContent = 'เบราว์เซอร์ไม่รองรับการพูด';
      if (hint) hint.textContent = 'ใช้ Chrome หรือ Safari รุ่นใหม่เพื่อพูดแทนการพิมพ์';
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'th-TH';
    recognition.continuous = true;
    recognition.interimResults = true;
    state.recognition = recognition;

    recognition.onstart = function () {
      state.listening = true;
      button.classList.add('is-listening');
      button.setAttribute('aria-pressed', 'true');
      label.textContent = 'กำลังฟัง… แตะเพื่อหยุด';
      if (hint) hint.textContent = 'พูดได้เลย ระบบจะเติมข้อความให้อัตโนมัติ';
    };

    recognition.onend = function () {
      state.listening = false;
      button.classList.remove('is-listening');
      button.setAttribute('aria-pressed', 'false');
      label.textContent = 'พูดแทนการพิมพ์';
      if (hint) hint.textContent = 'รองรับเสียงภาษาไทย แตะแล้วพูดได้เลย';
    };

    recognition.onerror = function (event) {
      const code = event && event.error;
      let message = 'ฟังเสียงไม่สำเร็จ กรุณาลองอีกครั้ง';
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        message = 'ไม่ได้รับอนุญาตให้ใช้ไมโครโฟน กรุณาอนุญาตในการตั้งค่าเบราว์เซอร์';
      } else if (code === 'no-speech') {
        message = 'ยังไม่ได้ยินเสียง กรุณาแตะแล้วพูดอีกครั้ง';
      } else if (code === 'audio-capture') {
        message = 'ไม่พบไมโครโฟนในอุปกรณ์นี้';
      } else if (code === 'network') {
        message = 'เครือข่ายขัดข้องระหว่างแปลงเสียงเป็นข้อความ';
      }
      toast(message);
    };

    recognition.onresult = function (event) {
      let finalText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalText += event.results[i][0].transcript;
        }
      }
      if (!finalText.trim()) return;
      const note = $('#note');
      if (!note) return;
      const current = note.value.trim();
      note.value = (current ? current + ' ' : '') + finalText.trim();
      note.focus();
    };

    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', function () {
      if (state.listening) {
        try { recognition.stop(); } catch (err) {}
        return;
      }
      try {
        recognition.start();
      } catch (err) {
        toast('เริ่มฟังเสียงไม่สำเร็จ กรุณาลองอีกครั้ง');
      }
    });
  }

  function stopSpeech() {
    if (!state.recognition || !state.listening) return;
    try { state.recognition.stop(); } catch (err) {}
  }

  function setupReportForm() {
    const form = $('#report-form');
    if (!form) return;

    const locButton = $('#loc-btn');
    if (locButton) {
      locButton.addEventListener('click', function () {
        state.geoAttempted = true;
        captureLocation();
      });
    }

    $$('input[name="symptoms"]').forEach(function (input) {
      input.addEventListener('change', function () {
        if ($$('input[name="symptoms"]:checked').length > 0) {
          const error = $('#symptom-error');
          if (error) error.hidden = true;
        }
      });
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      await submitReport();
    });

    const copy = $('#copy-code');
    if (copy) {
      copy.addEventListener('click', function () { copyText(state.lastCode || ''); });
    }

    const trackLink = $('#success-track');
    if (trackLink) {
      trackLink.addEventListener('click', function () {
        if (state.lastCode) state.pendingCaseCode = state.lastCode;
      });
    }

    const newButton = $('#new-report');
    if (newButton) {
      newButton.addEventListener('click', function () {
        resetReportForm();
      });
    }
  }

  function resetReportForm() {
    const form = $('#report-form');
    const success = $('#report-success');
    if (form) {
      form.reset();
      form.hidden = false;
    }
    if (success) success.hidden = true;

    state.geo = { lat: null, lng: null, accuracy: null };
    state.geoAttempted = false;
    state.photoData = null;
    state.lastCode = '';
    state.justSubmitted = false;

    const preview = $('#photo-preview');
    const image = $('#photo-img');
    const photoButton = $('#photo-btn');
    const photoInput = $('#photo-input');
    const photoHint = $('#photo-hint');
    if (preview) preview.hidden = true;
    if (image) image.removeAttribute('src');
    if (photoButton) {
      photoButton.hidden = false;
      photoButton.querySelector('span').textContent = 'ถ่ายรูป / เลือกรูป';
    }
    if (photoInput) photoInput.value = '';
    if (photoHint) photoHint.textContent = 'รูปจะถูกย่อขนาดก่อนส่ง เพื่อให้อัปโหลดได้เร็ว';

    const coords = $('#loc-coords');
    if (coords) { coords.hidden = true; coords.textContent = ''; }
    setLocStatus('กำลังค้นหาตำแหน่งปัจจุบัน…', 'อนุญาตให้เข้าถึงตำแหน่ง เพื่อให้เจ้าหน้าที่ไปถูกจุด');

    hideError('#symptom-error');
    hideError('#route-error');
    hideError('#form-error');

    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.setTimeout(captureLocation, 300);
  }

  function hideError(selector) {
    const el = $(selector);
    if (el) el.hidden = true;
  }

  function showError(selector, message) {
    const el = $(selector);
    if (!el) return;
    if (message) el.textContent = message;
    el.hidden = false;
  }

  async function submitReport() {
    const symptoms = $$('input[name="symptoms"]:checked').map(function (input) { return input.value; });
    const routeInput = $('input[name="route"]:checked');
    const button = $('#submit-btn');
    const buttonLabel = button ? button.querySelector('span') : null;

    hideError('#symptom-error');
    hideError('#route-error');
    hideError('#form-error');

    if (!symptoms.length) {
      showError('#symptom-error');
      const first = $('input[name="symptoms"]');
      if (first) first.focus();
      window.scrollTo({ top: Math.max(0, $('#symptoms').getBoundingClientRect().top + window.scrollY - 140), behavior: 'smooth' });
      return;
    }
    if (!routeInput) {
      showError('#route-error');
      return;
    }

    const payload = {
      symptoms: symptoms,
      note: ($('#note') || {}).value || '',
      lat: state.geo.lat,
      lng: state.geo.lng,
      accuracy: state.geo.accuracy,
      locationText: ($('#location-text') || {}).value || '',
      route: routeInput.value,
      reporterName: ($('#reporter-name') || {}).value || '',
      reporterPhone: ($('#reporter-phone') || {}).value || '',
      reporterContact: ($('#reporter-contact') || {}).value || '',
      senderCode: getSenderCode(),
      senderToken: senderToken(),
      photo: state.photoData
    };

    if (button) button.disabled = true;
    if (buttonLabel) buttonLabel.textContent = 'กำลังส่งเรื่อง…';

    try {
      const data = await api('/api/reports', { method: 'POST', body: payload });
      const report = data && data.report ? data.report : null;
      if (!report) throw new Error('ส่งเรื่องไม่สำเร็จ กรุณาลองใหม่');
      state.lastCode = report.code;
      state.lastReport = report;
      state.justSubmitted = true;
      if (report.senderId) saveSenderCode(report.senderId);

      const form = $('#report-form');
      const success = $('#report-success');
      const codeEl = $('#success-code');
      const senderEl = $('#success-sender');
      if (form) form.hidden = true;
      if (success) success.hidden = false;
      if (codeEl) codeEl.textContent = report.code;
      if (senderEl) senderEl.textContent = report.senderId || '-';
      renderQuickForward(report);

      refreshReports().catch(function () {});
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('ส่งเรื่องสำเร็จ เลขรหัส ' + report.code);
    } catch (err) {
      let message = err && err.message ? err.message : 'ส่งเรื่องไม่สำเร็จ กรุณาลองใหม่';
      if (err && err.status === 413) message = 'รูปหรือข้อมูลใหญ่เกินไป กรุณาเลือกรูปที่เล็กลง';
      showError('#form-error', message);
      const errorBox = $('#form-error');
      if (errorBox) {
        errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } finally {
      if (button) button.disabled = false;
      if (buttonLabel) buttonLabel.textContent = 'ส่งแจ้งเหตุ';
    }
  }

  // ----------------------------------------------------------
  //  Tracking list
  // ----------------------------------------------------------

  function setupTrack() {
    const form = $('#track-search');
    const input = $('#track-input');
    if (form && input) {
      form.addEventListener('submit', function (event) {
        event.preventDefault();
        state.query = input.value.trim();
        state.filter = 'all';
        updateFilterChips();
        renderTrack();
      });
      input.addEventListener('input', function () {
        state.query = input.value.trim();
        renderTrack();
      });
    }

    const filter = $('#status-filter');
    if (filter) {
      filter.addEventListener('click', function (event) {
        const chip = event.target.closest('.chip');
        if (!chip) return;
        state.filter = chip.getAttribute('data-status') || 'all';
        updateFilterChips();
        renderTrack();
      });
    }

    const list = $('#track-list');
    if (list) {
      list.addEventListener('click', function (event) {
        if (event.target.closest('#clear-filter')) {
          state.filter = 'all';
          state.query = '';
          if (input) input.value = '';
          updateFilterChips();
          renderTrack();
        }
      });
    }
  }

  function updateFilterChips() {
    $$('#status-filter .chip').forEach(function (chip) {
      const active = (chip.getAttribute('data-status') || 'all') === state.filter;
      chip.classList.toggle('is-active', active);
    });
  }

  async function enterTrack() {
    updateFilterChips();
    renderTrack();

    if (state.pendingCaseCode) {
      state.query = state.pendingCaseCode;
      state.filter = 'all';
      const input = $('#track-input');
      if (input) input.value = state.pendingCaseCode;
      updateFilterChips();
    }

    try {
      await refreshReports();
    } catch (err) {
      if (!state.reports.length) {
        const list = $('#track-list');
        if (list) {
          list.innerHTML = '<div class="empty">' + icon('i-alert') +
            '<strong>โหลดรายการไม่สำเร็จ</strong><p>กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองใหม่</p>' +
            '<button type="button" class="btn btn-ghost btn-small" id="retry-track">ลองใหม่</button></div>';
          const retry = $('#retry-track');
          if (retry) retry.addEventListener('click', enterTrack);
        }
        return;
      }
      toast('โหลดข้อมูลใหม่ไม่สำเร็จ กำลังแสดงข้อมูลล่าสุด');
    }

    renderTrack();

    if (state.pendingCaseCode) {
      const pending = state.pendingCaseCode;
      const found = state.reports.some(function (report) { return report.code === pending; });
      if (found) {
        const card = document.getElementById('case-' + pending);
        if (card) {
          card.classList.add('is-highlight');
          window.setTimeout(function () { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 120);
        }
      } else {
        toast('ไม่พบรหัสเรื่อง ' + pending);
      }
      state.pendingCaseCode = '';
    }
  }

  function filteredReports() {
    let list = state.reports.slice();
    if (state.filter !== 'all') {
      list = list.filter(function (report) { return report.status === state.filter; });
    }
    const query = state.query.trim().toLowerCase();
    if (query) {
      list = list.filter(function (report) {
        const haystack = [
          report.code,
          report.locationText,
          report.note,
          symptomsLabel(report),
          report.agency && report.agency.label
        ].join(' ').toLowerCase();
        return haystack.indexOf(query) >= 0;
      });
    }
    return list;
  }

  function renderTrack() {
    const list = $('#track-list');
    if (!list) return;

    const counts = { all: state.reports.length, received: 0, forwarded: 0, fixing: 0, done: 0 };
    state.reports.forEach(function (report) {
      if (counts[report.status] != null) counts[report.status] += 1;
    });
    Object.keys(counts).forEach(function (key) {
      const el = document.getElementById('count-' + key);
      if (el) el.textContent = String(counts[key]);
    });

    const filtered = filteredReports();
    const note = $('#track-note');
    if (note) {
      const parts = [];
      if (state.query || state.filter !== 'all') parts.push('พบ ' + filtered.length + ' เรื่อง');
      else parts.push('ทั้งหมด ' + state.reports.length + ' เรื่อง');
      if (state.stats && state.stats.samples > 0) parts.push('ป้าย “ตัวอย่าง” คือข้อมูลสาธิตสำหรับทดลองระบบ');
      note.textContent = parts.join(' · ');
    }

    if (!state.reports.length) {
      list.innerHTML = '<div class="empty">' + icon('i-list') +
        '<strong>ยังไม่มีเรื่องที่แจ้ง</strong><p>เมื่อมีคนแจ้งเหตุ รายการและสถานะจะปรากฏที่นี่</p>' +
        '<a class="btn btn-primary btn-small" href="#report">แจ้งเหตุตอนนี้</a></div>';
      return;
    }

    if (!filtered.length) {
      list.innerHTML = '<div class="empty">' + icon('i-search') +
        '<strong>ไม่พบเรื่องที่ตรงกับคำค้น</strong><p>ลองค้นด้วยรหัสเรื่องหรือชื่อสถานที่อีกครั้ง</p>' +
        '<button type="button" class="btn btn-ghost btn-small" id="clear-filter">ล้างตัวกรอง</button></div>';
      return;
    }

    list.innerHTML = filtered.map(caseCardHtml).join('');
  }

  function caseCardHtml(report) {
    const info = statusInfo(report.status);
    const agency = agencyFor(report);
    const statusIndex = Math.max(0, STATUS_ORDER.indexOf(report.status));
    const steps = STATUS_ORDER.map(function (key, index) {
      let className = 'step';
      if (index < statusIndex) className += ' is-done';
      if (index === statusIndex) className += ' is-current';
      return '<span class="' + className + '"><span class="step-bar"></span><span class="step-lbl">' +
        esc(STATUS[key].short) + '</span></span>';
    }).join('');

    const metaParts = [];
    if (report.locationText) metaParts.push(esc(report.locationText));
    if (report.lat != null && report.lng != null) metaParts.push(esc(formatCoords(report.lat, report.lng, 0)));
    metaParts.push(esc(formatDate(report.createdAt)));
    if (report.senderId) metaParts.push('ผู้ส่ง ' + esc(report.senderId));

    const photo = report.photoUrl
      ? '<img class="case-photo" src="' + esc(report.photoUrl) + '" alt="รูปเหตุน้ำเสียรหัส ' + esc(report.code) + '" loading="lazy">'
      : '';

    const note = report.note && !report.sample
      ? '<p class="case-note">' + esc(report.note) + '</p>'
      : '';

    return '<article class="case' + (report.sample ? ' is-sample' : '') + '" id="case-' + esc(report.code) + '">' +
      '<div class="case-top">' +
        '<span class="case-code">' + esc(report.code) +
          (report.sample ? ' <span class="sample-tag">ตัวอย่าง</span>' : '') +
        '</span>' +
        '<span class="badge badge-' + info.className + '">' + esc(info.label) + '</span>' +
      '</div>' +
      '<h3>' + esc(symptomsLabel(report)) + '</h3>' +
      '<p class="case-meta">' + metaParts.join(' · ') + '</p>' +
      photo +
      '<div class="steps" aria-label="ความคืบหน้า: ' + esc(info.label) + '">' + steps + '</div>' +
      note +
      '<div class="case-actions case-actions-primary">' +
        '<a class="btn btn-primary btn-small" href="tel:' + esc(String((agency.phone||'1650')).replace(/[^\d+]/g,'')) + '" data-forward-log="phone" data-code="' + esc(report.code) + '">' + icon('i-phone') + ' โทรแจ้ง ' + esc(agency.phone || '1650') + '</a>' +
        '<button type="button" class="btn btn-ghost btn-small" data-copy-forward="' + esc(report.code) + '">' + icon('i-copy') + ' คัดลอกข้อความแจ้งเหตุ</button>' +
        '<button type="button" class="btn btn-ghost btn-small contact-toggle" data-code="' + esc(report.code) + '" aria-expanded="false" aria-controls="contact-' + esc(report.code) + '">' +
          icon('i-mail') + ' ช่องทางอื่น/อีเมล' +
        '</button>' +
        (report.lat != null && report.lng != null
          ? '<a class="btn btn-ghost btn-small" href="#map" data-map-code="' + esc(report.code) + '">' + icon('i-map') + ' ดูบนแผนที่</a>'
          : '') +
      '</div>' +
      contactPanelHtml(report, agency) +
    '</article>';
  }

  function contactPanelHtml(report, agency) {
    const actions = [];
    const mailSubject = encodeURIComponent('แจ้งเหตุมลพิษทางน้ำ ' + report.code + ' (' + (pilotFor(report) ? pilotFor(report).label : 'พื้นที่ทั่วไป') + ')');
    const mailBody = encodeURIComponent(buildForwardMessage(report));
    if (agency.phone) {
      actions.push('<a class="btn btn-primary btn-small" href="tel:' + esc(String(agency.phone).replace(/[^\d+]/g, '')) + '" data-forward-log="phone" data-code="' + esc(report.code) + '">' +
        icon('i-phone') + ' โทร ' + esc(agency.phone) + '</a>');
    }
    if (agency.email) {
      actions.push('<a class="btn btn-ghost btn-small" href="mailto:' + esc(agency.email) + '?subject=' + mailSubject + '&body=' + mailBody + '" data-forward-log="email" data-code="' + esc(report.code) + '">' +
        icon('i-mail') + ' เปิดอีเมลพร้อมข้อความ</a>');
    }
    actions.push('<a class="btn btn-ghost btn-small" href="https://line.me/R/share?text=' + mailBody + '" target="_blank" rel="noopener" data-forward-log="line" data-code="' + esc(report.code) + '">' +
      icon('i-mail') + ' ส่งต่อทาง LINE</a>');
    actions.push('<button type="button" class="btn btn-ghost btn-small" data-copy-forward="' + esc(report.code) + '">' +
      icon('i-copy') + ' คัดลอกข้อความแจ้งเหตุ</button>');
    actions.push('<button type="button" class="btn btn-ghost btn-small" data-copy-code="' + esc(report.code) + '">' +
      icon('i-copy') + ' คัดลอกรหัส</button>');

    const pilot = pilotFor(report);
    let note = 'คัดลอกข้อความแล้วส่งต่อ LINE/อีเมล/แบบฟอร์มของหน่วยงานได้ทันที ระบบจะบันทึกว่าคุณกดส่งต่อแล้ว';
    if (pilot) {
      note = 'พื้นที่นำร่อง ' + pilot.label + ': โทร 1650 (คพ.) / 1567 (ศูนย์ดำรงธรรม) / 1132 (สายด่วนภูเก็ต) ได้ทันที แล้วกด “คัดลอกข้อความแจ้งเหตุ” เพื่อส่งต่อใน LINE/อีเมล';
    } else if (agency.channel === 'network') {
      note = 'คัดลอกข้อความแล้วส่งต่อให้ทีมอาสา/เครือข่ายในพื้นที่ได้ทันที';
    }

    const extra = pilot ? ('<div class="pilot-contacts">' + pilot.contacts.map(function (c) {
      const tel = c.phone ? '<a href="tel:' + esc(c.phone.replace(/[^\d+]/g,'')) + '" data-forward-log="phone" data-code="' + esc(report.code) + '">' + esc(c.phone) + '</a>' : '<span class="muted">ใช้ข้อความส่งต่อ</span>';
      return '<div class="pilot-contact"><strong>' + esc(c.label) + '</strong><span>' + tel + '</span><small>' + esc(c.note || '') + '</small></div>';
    }).join('') + '</div>') : '';

    return '<div class="contact-panel" id="contact-' + esc(report.code) + '" hidden>' +
      '<h4>' + esc(agency.full || agency.label) + '</h4>' +
      '<p class="agency-desc">' + esc(statusInfo(report.status).desc) + '</p>' +
      extra +
      '<div class="contact-actions">' + actions.join('') + '</div>' +
      '<p class="contact-note">' + esc(note) + '</p>' +
    '</div>';
  }

  function renderQuickForward(report) {
    const box = $('#success-forward');
    if (!box || !report) return;
    const agency = agencyFor(report);
    const mailSubject = encodeURIComponent('แจ้งเหตุมลพิษทางน้ำ ' + report.code);
    const mailBody = encodeURIComponent(buildForwardMessage(report));
    const pilot = pilotFor(report);
    const primaryPhone = (agency.phone || (pilot && pilot.contacts && pilot.contacts[0] && pilot.contacts[0].phone) || '1650').replace(/[^\d+]/g,'');
    const primaryLabel = agency.phone ? ('โทร ' + agency.phone) : 'โทร 1650';
    const email = agency.email || 'saraban@pcd.go.th';
    box.innerHTML = '<div class="quick-forward card">' +
      '<strong>ส่งต่อให้หน่วยงานทันที (กดได้จริง)</strong>' +
      '<p class="hint">คัดลอกข้อความแล้ววางใน LINE/อีเมล/แบบฟอร์มได้เลย พร้อมพิกัดและลิงก์ติดตาม</p>' +
      '<div class="contact-actions">' +
        '<a class="btn btn-primary btn-small" href="tel:' + esc(primaryPhone) + '" data-forward-log="phone" data-code="' + esc(report.code) + '">' + icon('i-phone') + ' ' + esc(primaryLabel) + '</a>' +
        '<a class="btn btn-ghost btn-small" href="mailto:' + esc(email) + '?subject=' + mailSubject + '&body=' + mailBody + '" data-forward-log="email" data-code="' + esc(report.code) + '">' + icon('i-mail') + ' เปิดอีเมลพร้อมข้อความ</a>' +
        '<a class="btn btn-ghost btn-small" href="https://line.me/R/share?text=' + mailBody + '" target="_blank" rel="noopener" data-forward-log="line" data-code="' + esc(report.code) + '">' + icon('i-mail') + ' ส่งต่อทาง LINE</a>' +
        '<button type="button" class="btn btn-ghost btn-small" data-copy-forward="' + esc(report.code) + '">' + icon('i-copy') + ' คัดลอกข้อความแจ้งเหตุ</button>' +
      '</div>' +
      '<p class="hint">รหัสผู้ส่งของคุณ: <b id="success-sender">' + esc(report.senderId || '-') + '</b> (ใช้ดูเรื่องที่ส่งมาทั้งหมด)</p>' +
    '</div>';
  }

  // ----------------------------------------------------------
  //  Map
  // ----------------------------------------------------------

  function setupMapControls() {
    const locate = $('#map-locate');
    if (locate) {
      locate.addEventListener('click', function () {
        if (!state.map) { toast('แผนที่ยังไม่พร้อม กรุณาลองใหม่'); return; }
        if (!navigator.geolocation) { toast('เบราว์เซอร์ไม่รองรับตำแหน่ง'); return; }
        locate.disabled = true;
        navigator.geolocation.getCurrentPosition(
          function (position) {
            locate.disabled = false;
            const L = window.L;
            if (!L || !state.map) return;
            if (state.meLayer) state.meLayer.clearLayers();
            const marker = L.marker([position.coords.latitude, position.coords.longitude], {
              icon: L.divIcon({ className: '', html: '<span class="map-me"></span>', iconSize: [20, 20], iconAnchor: [10, 10] })
            });
            if (state.meLayer) marker.addTo(state.meLayer);
            state.map.setView([position.coords.latitude, position.coords.longitude], 14);
            toast('แสดงตำแหน่งของคุณแล้ว');
          },
          function () {
            locate.disabled = false;
            toast('ขอตำแหน่งไม่สำเร็จ กรุณาอนุญาตการใช้ตำแหน่ง');
          },
          { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
        );
      });
    }

    const refresh = $('#map-refresh');
    if (refresh) {
      refresh.addEventListener('click', async function () {
        refresh.disabled = true;
        try {
          await refreshReports();
          updateMapPoints();
          toast('อัปเดตแผนที่แล้ว');
        } catch (err) {
          toast('อัปเดตแผนที่ไม่สำเร็จ');
        } finally {
          refresh.disabled = false;
        }
      });
    }

    const samples = $('#show-samples');
    if (samples) {
      samples.addEventListener('change', function () {
        state.showSamples = Boolean(samples.checked);
        updateMapPoints();
      });
    }
  }

  function mapPoints() {
    return state.reports.filter(function (report) {
      if (!state.showSamples && report.sample) return false;
      return report.lat != null && report.lng != null;
    });
  }

  async function enterMap() {
    renderMapList(mapPoints());
    const leafletPromise = loadLeaflet();

    try {
      await refreshReports();
    } catch (err) {
      toast('โหลดจุดเสี่ยงไม่สำเร็จ กำลังแสดงข้อมูลล่าสุด');
    }
    renderMapList(mapPoints());

    try {
      const L = await leafletPromise;
      initMap(L);
      updateMapPoints();
      const map = state.map;
      if (map) window.setTimeout(function () { map.invalidateSize(); }, 80);
    } catch (err) {
      showMapFallback();
    }
  }

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (state.leafletPromise) return state.leafletPromise;

    state.leafletPromise = new Promise(function (resolve, reject) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      document.head.appendChild(css);

      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      script.async = true;

      const timer = window.setTimeout(function () {
        reject(new Error('leaflet_timeout'));
      }, 10000);

      script.onload = function () {
        window.clearTimeout(timer);
        if (window.L) resolve(window.L);
        else reject(new Error('leaflet_missing'));
      };
      script.onerror = function () {
        window.clearTimeout(timer);
        reject(new Error('leaflet_error'));
      };
      document.head.appendChild(script);
    });

    state.leafletPromise.catch(function () { state.leafletPromise = null; });
    return state.leafletPromise;
  }

  function initMap(L) {
    const container = $('#map');
    if (!container) throw new Error('map_missing');
    container.classList.remove('is-unavailable');
    const fallback = $('#map-fallback');
    if (fallback) fallback.hidden = true;

    if (state.map) return state.map;

    state.map = L.map(container, { scrollWheelZoom: false, zoomControl: true, attributionControl: true })
      .setView([13.7563, 100.5018], 6);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(state.map);

    state.mapLayer = L.layerGroup().addTo(state.map);
    state.meLayer = L.layerGroup().addTo(state.map);
    return state.map;
  }

  function showMapFallback() {
    const container = $('#map');
    const fallback = $('#map-fallback');
    if (container) container.classList.add('is-unavailable');
    if (fallback) fallback.hidden = false;
    renderMapList(mapPoints());
  }

  function pinIcon(L, report) {
    const color = PIN_COLORS[report.status] || PIN_COLORS.received;
    return L.divIcon({
      className: '',
      html: '<span class="map-pin' + (report.sample ? ' is-sample' : '') + '" style="--pin:' + color + '"></span>',
      iconSize: [32, 32],
      iconAnchor: [16, 30],
      popupAnchor: [0, -28]
    });
  }

  function popupHtml(report) {
    const info = statusInfo(report.status);
    const sample = report.sample ? ' · จุดตัวอย่าง' : '';
    return '<div class="popup-title">' + esc(symptomsLabel(report)) + '</div>' +
      '<div class="popup-meta">' + esc(report.locationText || 'ไม่ระบุจุดสังเกต') + '</div>' +
      '<div class="popup-meta">' + esc(formatDate(report.createdAt)) + esc(sample) + '</div>' +
      '<span class="popup-badge ' + info.className + '">' + esc(info.label) + '</span>' +
      '<div style="margin-top:8px"><a href="#track" data-case-code="' + esc(report.code) + '" class="popup-link">ดูสถานะเรื่องนี้ →</a></div>';
  }

  function updateMapPoints() {
    const points = mapPoints();
    renderMapList(points);

    if (!state.map || !state.mapLayer || !window.L) return;
    const L = window.L;
    state.mapLayer.clearLayers();
    state.markerByCode.clear();

    const bounds = [];
    points.forEach(function (report) {
      const marker = L.marker([report.lat, report.lng], {
        icon: pinIcon(L, report),
        title: report.code + ' · ' + symptomsLabel(report),
        keyboard: true
      }).bindPopup(popupHtml(report));
      marker.addTo(state.mapLayer);
      state.markerByCode.set(report.code, marker);
      bounds.push([report.lat, report.lng]);
    });

    if (!state.mapFitted && bounds.length) {
      state.map.fitBounds(bounds, { padding: [42, 42], maxZoom: 11 });
      state.mapFitted = true;
    } else if (!bounds.length) {
      state.map.setView([13.7563, 100.5018], 6);
    }

    if (state.focusCode) {
      const marker = state.markerByCode.get(state.focusCode);
      if (marker) {
        state.map.setView(marker.getLatLng(), 13);
        marker.openPopup();
      }
      state.focusCode = '';
    }
  }

  function renderMapList(points) {
    const list = $('#map-list');
    if (!list) return;
    const count = $('#map-count');
    if (count) count.textContent = '(' + points.length + ' จุด)';

    if (!points.length) {
      list.innerHTML = '<div class="empty">' + icon('i-map') +
        '<strong>ยังไม่มีจุดเสี่ยงบนแผนที่</strong><p>เมื่อมีการแจ้งเหตุพร้อมตำแหน่ง หมุดจะปรากฏที่นี่</p>' +
        '<a class="btn btn-primary btn-small" href="#report">แจ้งเหตุตอนนี้</a></div>';
      return;
    }

    list.innerHTML = points.map(function (report) {
      const info = statusInfo(report.status);
      return '<article class="map-item' + (report.sample ? ' is-sample' : '') + '">' +
        '<span class="dot dot-' + info.className + '" aria-hidden="true"></span>' +
        '<div class="map-item-body">' +
          '<h3>' + esc(symptomsLabel(report)) +
            (report.sample ? ' <span class="sample-tag">ตัวอย่าง</span>' : '') + '</h3>' +
          '<p>' + esc(report.locationText || 'ไม่ระบุจุดสังเกต') + ' · ' + esc(formatDate(report.createdAt)) + '</p>' +
          '<p>' + esc(info.label) + '</p>' +
        '</div>' +
        '<a class="btn btn-ghost btn-small" href="#track" data-case-code="' + esc(report.code) + '">ดูสถานะ</a>' +
      '</article>';
    }).join('');
  }

  // ----------------------------------------------------------
  //  Admin · ข้อมูลผู้แจ้งแยกตามรายคน
  // ----------------------------------------------------------

  function getAdminPin() {
    if (state.adminPin) return state.adminPin;
    try { state.adminPin = sessionStorage.getItem(ADMIN_PIN_KEY) || ''; } catch (err) { state.adminPin = ''; }
    return state.adminPin;
  }

  function setAdminPin(pin) {
    state.adminPin = pin || '';
    try {
      if (pin) sessionStorage.setItem(ADMIN_PIN_KEY, pin);
      else sessionStorage.removeItem(ADMIN_PIN_KEY);
    } catch (err) {}
  }

  function enterAdmin() {
    const gate = $('#admin-gate');
    const app = $('#admin-app');
    if (!getAdminPin()) {
      if (gate) gate.hidden = false;
      if (app) app.hidden = true;
      return;
    }
    if (gate) gate.hidden = true;
    if (app) app.hidden = false;
    loadAdmin().catch(function () {});
  }

  function showAdminGateError(message) {
    const gate = $('#admin-gate');
    const app = $('#admin-app');
    if (gate) gate.hidden = false;
    if (app) app.hidden = true;
    const error = $('#admin-login-error');
    if (error && message) {
      error.textContent = message;
      error.hidden = false;
    }
  }

  function loadAdmin(force) {
    if (state.adminPromise && !force) return state.adminPromise;
    const pin = getAdminPin();
    if (!pin) {
      showAdminGateError('');
      return Promise.resolve(null);
    }
    state.adminLoading = true;
    state.adminPromise = api('/api/admin/reports', { method: 'POST', body: { pin: pin } })
      .then(function (data) {
        state.admin = data || null;
        state.adminError = '';
        const gate = $('#admin-gate');
        const app = $('#admin-app');
        if (gate) gate.hidden = true;
        if (app) app.hidden = false;
      })
      .catch(function (err) {
        if (err && err.status === 403) {
          setAdminPin('');
          state.admin = null;
          state.adminError = '';
          state.adminMode = 'groups';
          showAdminGateError('รหัสผู้ดูแลไม่ถูกต้อง กรุณาลองใหม่');
        } else {
          state.adminError = err && err.message ? err.message : 'โหลดข้อมูลไม่สำเร็จ';
        }
      })
      .finally(function () {
        state.adminLoading = false;
        state.adminPromise = null;
        renderAdmin();
      });
    return state.adminPromise;
  }

  function adminReportMap() {
    const map = new Map();
    if (!state.admin || !Array.isArray(state.admin.reports)) return map;
    state.admin.reports.forEach(function (report) { map.set(normalizeCode(report.code), report); });
    return map;
  }

  function reportMatchesQuery(report, query) {
    if (!query) return true;
    const hay = [
      report.code, report.senderId, report.reporterName, report.reporterPhone,
      report.reporterContact, report.locationText, report.note
    ].join(' ').toLowerCase();
    return hay.indexOf(query) >= 0;
  }

  function groupMatches(group, query, status, byCode) {
    if (status !== 'all' && !(group.statusCounts && group.statusCounts[status] > 0)) return false;
    if (!query) return true;
    const direct = [group.name, group.phone, group.contact, group.senderId, group.latestLocation].join(' ').toLowerCase();
    if (direct.indexOf(query) >= 0) return true;
    return (group.codes || []).some(function (code) {
      const report = byCode.get(normalizeCode(code));
      return report ? reportMatchesQuery(report, query) : false;
    });
  }

  function adminStatusBadge(status) {
    const info = statusInfo(status);
    return '<span class="status-badge status-' + esc(info.className) + '">' + esc(info.label) + '</span>';
  }

  function adminContactLine(label, value, href) {
    if (!value) return '';
    const body = href
      ? '<a href="' + esc(href) + '">' + esc(value) + '</a>'
      : esc(value);
    return '<div class="admin-contact"><span>' + esc(label) + '</span><strong>' + body + '</strong></div>';
  }

  function adminInitial(text) {
    const value = String(text || '').trim();
    if (!value) return '?';
    return value.slice(0, 1).toUpperCase();
  }

  function adminPhotoThumb(report, className) {
    if (report && report.photoUrl) {
      return '<img class="' + className + '" src="' + esc(report.photoUrl) + '" alt="รูปประกอบเรื่อง ' +
        esc(report.code) + '" loading="lazy">';
    }
    return '<span class="' + className + ' photo-empty">' + icon('i-camera') + '<small>ไม่มีรูป</small></span>';
  }

  function renderAdmin() {
    const gate = $('#admin-gate');
    const app = $('#admin-app');
    if (!state.admin) {
      if (gate) gate.hidden = false;
      if (app) app.hidden = true;
      if (state.adminError) {
        const error = $('#admin-login-error');
        if (error) { error.textContent = state.adminError; error.hidden = false; }
      }
      return;
    }
    if (gate) gate.hidden = true;
    if (app) app.hidden = false;

    const stats = state.admin.stats || {};
    const setText = function (selector, value) {
      const el = $(selector);
      if (el) el.textContent = String(value == null ? 0 : value);
    };
    setText('#admin-stat-senders', stats.senders);
    setText('#admin-stat-reports', stats.reports);
    setText('#admin-stat-open', stats.open);
    setText('#admin-stat-done', stats.done);
    setText('#admin-count-all', stats.reports);
    setText('#admin-count-received', stats.received);
    setText('#admin-count-forwarded', stats.forwarded);
    setText('#admin-count-fixing', stats.fixing);
    setText('#admin-count-done', stats.done);

    renderAdminStorage();
    renderAdminMode();
    renderAdminGroups();
    renderAdminSender();
    renderAdminDetail();
  }

  function renderAdminStorage() {
    const storage = (state.admin && state.admin.storage) || {};
    const title = $('#admin-storage-title');
    const note = $('#admin-storage-note');
    if (!title || !note) return;

    if (storage.mode === 'supabase') {
      title.textContent = 'เก็บข้อมูลถาวรด้วย Supabase';
      note.textContent = 'ข้อมูลซิงก์ขึ้นฐานข้อมูลภายนอกทุกครั้งที่แจ้งหรืออัปเดต' +
        (storage.lastRemoteSyncAt ? ' · ซิงก์ล่าสุด ' + formatDateTime(storage.lastRemoteSyncAt) : '') +
        (storage.lastRemoteError ? ' · ล่าสุดมีปัญหา: ' + storage.lastRemoteError : '');
    } else if (storage.mode === 'webhook') {
      title.textContent = 'เก็บข้อมูลถาวรด้วย Google Sheets Webhook';
      note.textContent = 'ข้อมูลซิงก์ผ่าน Webhook ทุกครั้งที่แจ้งหรืออัปเดต' +
        (storage.lastRemoteSyncAt ? ' · ซิงก์ล่าสุด ' + formatDateTime(storage.lastRemoteSyncAt) : '') +
        (storage.lastRemoteError ? ' · ล่าสุดมีปัญหา: ' + storage.lastRemoteError : '');
    } else {
      title.textContent = 'ยังใช้ไฟล์สำรองในเครื่อง';
      note.textContent = 'ข้อมูลอาจหายเมื่อเซิร์ฟเวอร์รีสตาร์ท — ตั้งค่า SUPABASE_URL/KEY หรือ SHEETS_WEBHOOK_URL เพื่อเก็บถาวร';
    }

    note.textContent += ' · สำรองในเครื่อง ' + (storage.backupCount || 0) + ' ชุด' +
      (storage.lastBackupAt ? ' (ล่าสุด ' + formatDateTime(storage.lastBackupAt) + ')' : '');
  }

  function renderAdminMode() {
    const mode = state.adminMode || 'groups';
    const groups = $('#admin-groups');
    const sender = $('#admin-sender');
    const detail = $('#admin-detail');
    if (groups) groups.hidden = mode !== 'groups';
    if (sender) sender.hidden = mode !== 'sender';
    if (detail) detail.hidden = mode !== 'detail';

    $$('.admin-stats, .admin-toolbar, .admin-export, .admin-storage').forEach(function (el) {
      el.hidden = mode !== 'groups';
    });
  }

  function renderAdminGroups() {
    const list = $('#admin-groups');
    const note = $('#admin-note');
    if (!list) return;

    if (state.adminError) {
      list.innerHTML = '<div class="empty"><strong>โหลดข้อมูลไม่สำเร็จ</strong><p>' + esc(state.adminError) + '</p></div>';
      return;
    }

    const query = state.adminQuery.trim().toLowerCase();
    const filter = state.adminFilter || 'all';
    const byCode = adminReportMap();
    const groups = (state.admin.groups || []).filter(function (group) {
      return groupMatches(group, query, filter, byCode);
    });

    if (note) {
      note.textContent = groups.length
        ? 'พบ ' + groups.length + ' ผู้ส่ง' + (query || filter !== 'all' ? ' ตามเงื่อนไขที่เลือก' : '') + ' · เรียงตามการส่งล่าสุด'
        : '';
    }

    if (!groups.length) {
      list.innerHTML = '<div class="empty"><strong>ไม่พบผู้ส่งที่ตรงเงื่อนไข</strong>' +
        '<p>' + (state.admin.stats && state.admin.stats.reports ? 'ลองล้างคำค้นหรือเลือกสถานะ “ทั้งหมด”' : 'ยังไม่มีเรื่องที่แจ้งเข้ามา') + '</p></div>';
      return;
    }

    list.innerHTML = groups.map(function (group) {
      const name = group.name || (group.phone ? 'ผู้แจ้ง ' + group.phone : 'ผู้แจ้งไม่ระบุชื่อ');
      const latest = byCode.get(normalizeCode(group.latestCode)) || {};
      const coords = (latest.lat != null && latest.lng != null)
        ? 'พิกัด ' + Number(latest.lat).toFixed(5) + ', ' + Number(latest.lng).toFixed(5)
        : '';
      return '<article class="card admin-sender-card">' +
        '<button type="button" class="admin-sender-open" data-open-sender="' + esc(group.senderId) + '">' +
          '<span class="admin-avatar" aria-hidden="true">' + esc(adminInitial(group.name || group.phone || group.senderId)) + '</span>' +
          '<span class="admin-sender-info">' +
            '<span class="admin-sender-top">' +
              '<strong class="admin-sender-name">' + esc(name) + '</strong>' +
              '<span class="admin-count-badge">' + group.reportCount + ' เรื่อง</span>' +
            '</span>' +
            '<span class="admin-sender-id">รหัสผู้ส่ง ' + esc(group.senderId) + '</span>' +
            '<span class="admin-sender-meta">' +
              (group.phone ? 'โทร ' + esc(group.phone) + ' · ' : '') +
              (group.contact ? esc(group.contact) + ' · ' : '') +
              'ล่าสุด ' + esc(formatDateTime(group.latestAt) || '-') +
            '</span>' +
            '<span class="admin-sender-latest">' +
              adminStatusBadge(group.latestStatus) +
              '<span class="admin-sender-place">' + esc(group.latestLocation || 'ไม่ระบุพื้นที่') + '</span>' +
            '</span>' +
            '<span class="admin-sender-symptoms">' + esc(symptomsLabel(latest)) + '</span>' +
            (coords ? '<span class="admin-sender-coords">' + esc(coords) + '</span>' : '') +
          '</span>' +
          adminPhotoThumb(latest, 'admin-sender-photo') +
        '</button>' +
      '</article>';
    }).join('');
  }

  function renderAdminSender() {
    const head = $('#admin-sender-head');
    const list = $('#admin-sender-list');
    const countEl = $('#admin-sender-count');
    if (!head || !list) return;

    const group = (state.admin.groups || []).find(function (item) {
      return item.senderId === state.adminSenderId;
    });
    if (!group) {
      head.innerHTML = '<div class="empty"><strong>ไม่พบข้อมูลผู้ส่งรายนี้</strong></div>';
      list.innerHTML = '';
      return;
    }

    const byCode = adminReportMap();
    const query = state.adminQuery.trim().toLowerCase();
    const filter = state.adminFilter || 'all';
    let reports = (group.codes || []).map(function (code) { return byCode.get(normalizeCode(code)); })
      .filter(Boolean)
      .sort(function (a, b) { return String(b.createdAt || '').localeCompare(String(a.createdAt || '')); });
    reports = reports.filter(function (report) {
      if (filter !== 'all' && report.status !== filter) return false;
      return reportMatchesQuery(report, query);
    });

    const displayName = group.name || (group.phone ? 'ผู้แจ้ง ' + group.phone : 'ผู้แจ้งไม่ระบุชื่อ');
    head.innerHTML = '<div class="admin-sender-head-main">' +
        '<span class="admin-avatar admin-avatar-lg" aria-hidden="true">' + esc(adminInitial(group.name || group.phone || group.senderId)) + '</span>' +
        '<div>' +
          '<h2>' + esc(displayName) + '</h2>' +
          '<p class="admin-sender-id">รหัสผู้ส่ง ' + esc(group.senderId) + ' · แจ้งทั้งหมด ' + group.reportCount + ' เรื่อง</p>' +
        '</div>' +
      '</div>' +
      '<div class="admin-contacts">' +
        adminContactLine('เบอร์โทร', group.phone || 'ไม่ระบุ', group.phone ? 'tel:' + group.phone : '') +
        adminContactLine('ช่องทางติดต่อ', group.contact || 'ไม่ระบุ', '') +
        adminContactLine('ส่งล่าสุด', formatDateTime(group.latestAt) || '-', '') +
      '</div>' +
      '<div class="admin-status-summary">' +
        STATUS_ORDER.map(function (key) {
          return '<span class="summary-chip">' + esc(STATUS[key].short) + ' <strong>' + (group.statusCounts[key] || 0) + '</strong></span>';
        }).join('') +
      '</div>';

    if (countEl) countEl.textContent = reports.length ? '(' + reports.length + ')' : '';

    if (!reports.length) {
      list.innerHTML = '<div class="empty"><strong>ไม่พบเรื่องที่ตรงเงื่อนไข</strong><p>ลองเปลี่ยนคำค้นหรือตัวกรองสถานะ</p></div>';
      return;
    }

    list.innerHTML = reports.map(function (report) {
      const created = formatDateTime(report.createdAt);
      return '<article class="card admin-case-mini" data-open-case="' + esc(report.code) + '" role="button" tabindex="0">' +
        '<div class="admin-case-top">' +
          '<strong class="admin-case-code">' + esc(report.code) + '</strong>' +
          adminStatusBadge(report.status) +
        '</div>' +
        '<p class="admin-case-when">' + esc(created) + '</p>' +
        '<p class="admin-case-place">' + esc(report.locationText || 'ไม่ระบุพื้นที่') + ' · ' + esc(symptomsLabel(report)) + '</p>' +
        (report.note ? '<p class="admin-case-note">' + esc(report.note) + '</p>' : '') +
        '<div class="admin-case-foot">' + adminPhotoThumb(report, 'admin-case-photo') +
          '<span class="admin-case-more">ดูรายละเอียด ' + icon('i-arrow-right') + '</span>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function renderAdminDetail() {
    const body = $('#admin-detail-body');
    if (!body) return;

    const code = normalizeCode(state.adminDetailCode);
    const report = adminReportMap().get(code);
    if (!report) {
      body.innerHTML = '<div class="empty"><strong>ไม่พบเรื่องนี้</strong><p>อาจถูกลบหรือรหัสไม่ถูกต้อง</p></div>';
      return;
    }

    const agency = agencyFor(report);
    const created = formatDateTime(report.createdAt);
    const updated = formatDateTime(report.updatedAt);
    const coords = (report.lat != null && report.lng != null)
      ? formatCoords(report.lat, report.lng, report.accuracy)
      : 'ไม่ได้ระบุพิกัด';
    const mapUrl = (report.lat != null && report.lng != null)
      ? 'https://www.google.com/maps?q=' + encodeURIComponent(report.lat + ',' + report.lng)
      : '';

    const statusButtons = STATUS_ORDER.map(function (key) {
      const info = STATUS[key];
      const active = report.status === key;
      return '<button type="button" class="btn btn-small status-action status-' + esc(info.className) + (active ? ' is-current' : '') +
        '" data-admin-status="' + esc(key) + '" data-code="' + esc(report.code) + '"' + (active ? ' disabled aria-pressed="true"' : '') + '>' +
        esc(info.label) + '</button>';
    }).join('');

    const forwardButtons = ['local', 'pcd', 'industry', 'ngo'].map(function (key) {
      const target = (state.meta && Array.isArray(state.meta.routes))
        ? state.meta.routes.find(function (item) { return item.key === key; })
        : null;
      const info = target || AGENCY_FALLBACK[key];
      const current = report.route === key;
      return '<button type="button" class="btn btn-ghost btn-small forward-action" data-admin-forward="' + esc(key) +
        '" data-code="' + esc(report.code) + '">' + esc(info.label) + (current ? ' (ปัจจุบัน)' : '') + '</button>';
    }).join('');

    body.innerHTML =
      '<article class="card admin-detail-card">' +
        '<div class="admin-detail-head">' +
          '<div>' +
            '<p class="eyebrow">รายละเอียดเคส</p>' +
            '<h2>' + esc(report.code) + '</h2>' +
            '<p class="admin-detail-when">แจ้งเมื่อ ' + esc(created) + ' · อัปเดตล่าสุด ' + esc(updated) + '</p>' +
          '</div>' +
          adminStatusBadge(report.status) +
        '</div>' +

        '<section class="admin-detail-section">' +
          '<h3>ข้อมูลผู้แจ้ง</h3>' +
          '<div class="admin-contacts">' +
            adminContactLine('ชื่อ', report.reporterName || 'ไม่ระบุ', '') +
            adminContactLine('เบอร์โทร', report.reporterPhone || 'ไม่ระบุ', report.reporterPhone ? 'tel:' + report.reporterPhone : '') +
            adminContactLine('ช่องทางติดต่อ', report.reporterContact || 'ไม่ระบุ', '') +
            adminContactLine('รหัสผู้ส่ง', report.senderId || '-', '') +
          '</div>' +
        '</section>' +

        '<section class="admin-detail-section">' +
          '<h3>สิ่งที่แจ้ง</h3>' +
          '<div class="admin-detail-grid">' +
            '<div><span>อาการ</span><strong>' + esc(symptomsLabel(report)) + '</strong></div>' +
            '<div><span>หน่วยงานที่เลือก</span><strong>' + esc(agency.full || agency.label) + '</strong></div>' +
            '<div><span>จุดสังเกต</span><strong>' + esc(report.locationText || 'ไม่ระบุ') + '</strong></div>' +
            '<div><span>พิกัด</span><strong>' + esc(coords) + '</strong></div>' +
          '</div>' +
          (report.note ? '<p class="admin-detail-note">' + esc(report.note) + '</p>' : '<p class="admin-detail-note muted">ไม่มีรายละเอียดเพิ่มเติม</p>') +
          (mapUrl ? '<p><a class="inline-link" href="' + esc(mapUrl) + '" target="_blank" rel="noopener">เปิดพิกัดใน Google Maps ' + icon('i-arrow-right') + '</a></p>' : '') +
        '</section>' +

        '<section class="admin-detail-section">' +
          '<h3>รูปภาพจากผู้แจ้ง</h3>' +
          (report.photoUrl
            ? '<a href="' + esc(report.photoUrl) + '" target="_blank" rel="noopener"><img class="admin-detail-photo" src="' + esc(report.photoUrl) + '" alt="รูปประกอบเรื่อง ' + esc(report.code) + '"></a>'
            : '<p class="muted">ไม่มีรูปภาพ</p>') +
        '</section>' +

        '<section class="admin-detail-section">' +
          '<h3>เปลี่ยนสถานะ</h3>' +
          '<div class="admin-actions">' + statusButtons + '</div>' +
        '</section>' +

        '<section class="admin-detail-section">' +
          '<h3>ส่งต่อหน่วยงานทันที</h3>' +
          '<p class="hint">กดปุ่มเพื่อส่งต่อทันที ระบบจะเปลี่ยนสถานะเป็น “ส่งต่อหน่วยงานแล้ว”</p>' +
          '<div class="admin-actions">' + forwardButtons + '</div>' +
        '</section>' +

        '<section class="admin-detail-section">' +
          '<h3>ประวัติการดำเนินการ</h3>' +
          adminHistoryHtml(report.history) +
        '</section>' +
      '</article>';
  }

  function adminHistoryHtml(history) {
    const list = Array.isArray(history) ? history.slice().reverse() : [];
    if (!list.length) return '<p class="muted">ยังไม่มีประวัติ</p>';
    return '<ol class="admin-history">' + list.map(function (item) {
      const info = statusInfo(item.status);
      const note = item.note ? '<span class="admin-history-note">' + esc(item.note) + '</span>' : '';
      return '<li>' +
        '<span class="admin-history-dot status-' + esc(info.className) + '"></span>' +
        '<div><strong>' + esc(info.label) + '</strong>' +
        '<span class="admin-history-when">' + esc(formatDateTime(item.at)) + '</span>' + note + '</div>' +
      '</li>';
    }).join('') + '</ol>';
  }

  async function adminSetStatus(code, status) {
    const pin = getAdminPin();
    if (!pin) { showAdminGateError('กรุณาใส่รหัสผู้ดูแลใหม่'); return; }
    try {
      await api('/api/reports/status', { method: 'POST', body: { code: code, pin: pin, status: status } });
      toast('อัปเดตสถานะ ' + code + ' แล้ว');
      await loadAdmin(true);
      refreshReports().catch(function () {});
    } catch (err) {
      toast(err && err.message ? err.message : 'อัปเดตสถานะไม่สำเร็จ');
    }
  }

  async function adminForward(code, route) {
    const pin = getAdminPin();
    if (!pin) { showAdminGateError('กรุณาใส่รหัสผู้ดูแลใหม่'); return; }
    try {
      await api('/api/reports/forward', { method: 'POST', body: { code: code, pin: pin, route: route } });
      toast('ส่งต่อเรื่อง ' + code + ' ให้หน่วยงานแล้ว');
      await loadAdmin(true);
      refreshReports().catch(function () {});
    } catch (err) {
      toast(err && err.message ? err.message : 'ส่งต่อไม่สำเร็จ');
    }
  }

  async function downloadExport(format) {
    const pin = getAdminPin();
    if (!pin) { showAdminGateError('กรุณาใส่รหัสผู้ดูแลใหม่'); return; }
    try {
      const response = await fetch('/api/admin/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pin, format: format })
      });
      if (!response.ok) {
        let message = 'ดาวน์โหลดไม่สำเร็จ';
        try {
          const data = await response.json();
          if (data && data.message) message = data.message;
        } catch (err) {}
        throw new Error(message);
      }
      const blob = await response.blob();
      const disposition = response.headers.get('Content-Disposition') || '';
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match ? match[1] : ('namsiang-reports.' + (format === 'json' ? 'json' : 'csv'));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      toast('ดาวน์โหลดข้อมูลทั้งหมดแล้ว');
    } catch (err) {
      toast(err && err.message ? err.message : 'ดาวน์โหลดไม่สำเร็จ');
    }
  }

  function setupAdmin() {
    const login = $('#admin-login-form');
    if (login) {
      login.addEventListener('submit', async function (event) {
        event.preventDefault();
        const input = $('#admin-pin');
        const pin = input ? input.value.trim() : '';
        const error = $('#admin-login-error');
        if (error) error.hidden = true;
        if (!pin) {
          if (error) { error.textContent = 'กรุณาใส่รหัสผู้ดูแล'; error.hidden = false; }
          return;
        }
        const button = $('#admin-login-btn');
        if (button) button.disabled = true;
        setAdminPin(pin);
        state.adminMode = 'groups';
        state.adminSenderId = '';
        state.adminDetailCode = '';
        await loadAdmin(true);
        if (button) button.disabled = false;
        if (state.admin && input) input.value = '';
      });
    }

    const logout = $('#admin-logout');
    if (logout) {
      logout.addEventListener('click', function () {
        setAdminPin('');
        state.admin = null;
        state.adminMode = 'groups';
        state.adminSenderId = '';
        state.adminDetailCode = '';
        const pin = $('#admin-pin');
        if (pin) pin.value = '';
        showAdminGateError('');
        const error = $('#admin-login-error');
        if (error) error.hidden = true;
        toast('ออกจากหน้าผู้ดูแลแล้ว');
      });
    }

    const refresh = $('#admin-refresh');
    if (refresh) {
      refresh.addEventListener('click', async function () {
        refresh.disabled = true;
        try { await loadAdmin(true); toast('อัปเดตข้อมูลแล้ว'); }
        finally { refresh.disabled = false; }
      });
    }

    const search = $('#admin-search');
    if (search) {
      search.addEventListener('input', function () {
        state.adminQuery = search.value || '';
        if (state.adminMode === 'detail') state.adminMode = 'sender';
        renderAdmin();
      });
    }

    const filters = $('#admin-status-filter');
    if (filters) {
      filters.addEventListener('click', function (event) {
        const chip = event.target.closest('[data-status]');
        if (!chip) return;
        state.adminFilter = chip.getAttribute('data-status') || 'all';
        $$('#admin-status-filter .chip').forEach(function (item) {
          item.classList.toggle('is-active', item === chip);
        });
        if (state.adminMode === 'detail') state.adminMode = 'sender';
        renderAdmin();
      });
    }

    $$('[data-export]').forEach(function (button) {
      button.addEventListener('click', function () {
        downloadExport(button.getAttribute('data-export') || 'csv');
      });
    });
  }

  // ----------------------------------------------------------
  //  Staff status update
  // ----------------------------------------------------------

  function setupStaff() {
    const form = $('#staff-form');
    if (!form) return;
    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      const code = normalizeCode(($('#staff-code') || {}).value || '');
      const pin = ($('#staff-pin') || {}).value || '';
      const status = ($('#staff-status') || {}).value || 'received';
      const error = $('#staff-error');
      if (error) error.hidden = true;

      if (!code) {
        if (error) { error.textContent = 'กรุณากรอกรหัสเรื่อง'; error.hidden = false; }
        return;
      }

      const button = form.querySelector('button[type="submit"]');
      if (button) button.disabled = true;
      try {
        await api('/api/reports/status', { method: 'POST', body: { code: code, pin: pin, status: status } });
        toast('อัปเดตสถานะ ' + code + ' แล้ว');
        state.pendingCaseCode = code;
        await refreshReports();
        renderTrack();
        const card = document.getElementById('case-' + code);
        if (card) {
          card.classList.add('is-highlight');
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        state.pendingCaseCode = '';
      } catch (err) {
        if (error) {
          error.textContent = err && err.message ? err.message : 'อัปเดตสถานะไม่สำเร็จ';
          error.hidden = false;
        }
      } finally {
        if (button) button.disabled = false;
      }
    });
  }

  // ----------------------------------------------------------
  //  Global delegation
  // ----------------------------------------------------------

  function setupGlobal() {
    document.addEventListener('click', function (event) {
      const openSender = event.target.closest('[data-open-sender]');
      if (openSender) {
        state.adminSenderId = openSender.getAttribute('data-open-sender') || '';
        state.adminMode = 'sender';
        renderAdmin();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const openCase = event.target.closest('[data-open-case]');
      if (openCase) {
        state.adminDetailCode = openCase.getAttribute('data-open-case') || '';
        state.adminMode = 'detail';
        renderAdmin();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const adminBack = event.target.closest('[data-admin-back]');
      if (adminBack) {
        const target = adminBack.getAttribute('data-admin-back');
        state.adminMode = target === 'groups' ? 'groups' : 'sender';
        renderAdmin();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const statusButton = event.target.closest('[data-admin-status]');
      if (statusButton) {
        const code = statusButton.getAttribute('data-code') || '';
        const status = statusButton.getAttribute('data-admin-status') || '';
        adminSetStatus(code, status);
        return;
      }

      const forwardButton = event.target.closest('[data-admin-forward]');
      if (forwardButton) {
        const code = forwardButton.getAttribute('data-code') || '';
        const route = forwardButton.getAttribute('data-admin-forward') || '';
        adminForward(code, route);
        return;
      }

      const mapLink = event.target.closest('[data-map-code]');
      if (mapLink) {
        state.focusCode = mapLink.getAttribute('data-map-code') || '';
      }

      const caseLink = event.target.closest('[data-case-code]');
      if (caseLink) {
        state.pendingCaseCode = caseLink.getAttribute('data-case-code') || '';
      }

      const copyForward = event.target.closest('[data-copy-forward]');
      if (copyForward) {
        const code = copyForward.getAttribute('data-copy-forward') || '';
        let report = state.reports.find(function (r) { return normalizeCode(r.code) === normalizeCode(code); });
        if (!report && state.lastReport && normalizeCode(state.lastReport.code) === normalizeCode(code)) report = state.lastReport;
        const text = report ? buildForwardMessage(report) : ('แจ้งเหตุรหัส ' + code);
        copyText(text, 'คัดลอกข้อความแจ้งเหตุแล้ว ส่งต่อใน LINE/อีเมลได้เลย');
        logForwardAction(code, 'copy', 'คัดลอกข้อความแจ้งเหตุ');
        return;
      }

      const copy = event.target.closest('[data-copy-code]');
      if (copy) {
        copyText(copy.getAttribute('data-copy-code') || '', 'คัดลอกรหัสเรื่องแล้ว');
      }

      const fwd = event.target.closest('[data-forward-log]');
      if (fwd) {
        const code = fwd.getAttribute('data-code') || '';
        const channel = fwd.getAttribute('data-forward-log') || 'other';
        logForwardAction(code, channel, 'ผู้แจ้งกดปุ่มส่งต่อ');
      }

      const toggle = event.target.closest('.contact-toggle');
      if (toggle) {
        const code = toggle.getAttribute('data-code');
        const panel = document.getElementById('contact-' + code);
        if (panel) {
          panel.hidden = !panel.hidden;
          toggle.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
        }
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const card = event.target.closest('.admin-case-mini[data-open-case]');
      if (!card) return;
      event.preventDefault();
      state.adminDetailCode = card.getAttribute('data-open-case') || '';
      state.adminMode = 'detail';
      renderAdmin();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    window.addEventListener('hashchange', renderRoute);
  }

  // ----------------------------------------------------------
  //  Init
  // ----------------------------------------------------------

  function init() {
    setupPhoto();
    setupSpeech();
    setupReportForm();
    setupTrack();
    setupMapControls();
    setupStaff();
    setupAdmin();
    setupGlobal();
    renderRoute();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
