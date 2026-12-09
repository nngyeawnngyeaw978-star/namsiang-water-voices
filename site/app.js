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

  const VIEWS = ['home', 'report', 'track', 'map'];
  const PHOTO_MAX_CHARS = 2800000;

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
    justSubmitted: false,
    map: null,
    mapLayer: null,
    meLayer: null,
    markerByCode: new Map(),
    leafletPromise: null,
    mapFitted: false,
    showSamples: true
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

  async function copyText(text) {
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
      toast('คัดลอกรหัสเรื่องแล้ว');
    } catch (err) {
      toast('คัดลอกไม่ได้ กรุณาจดรหัสไว้: ' + text);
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
      photo: state.photoData
    };

    if (button) button.disabled = true;
    if (buttonLabel) buttonLabel.textContent = 'กำลังส่งเรื่อง…';

    try {
      const data = await api('/api/reports', { method: 'POST', body: payload });
      const report = data && data.report ? data.report : null;
      if (!report) throw new Error('ส่งเรื่องไม่สำเร็จ กรุณาลองใหม่');
      state.lastCode = report.code;
      state.justSubmitted = true;

      const form = $('#report-form');
      const success = $('#report-success');
      const codeEl = $('#success-code');
      if (form) form.hidden = true;
      if (success) success.hidden = false;
      if (codeEl) codeEl.textContent = report.code;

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
      '<div class="case-actions">' +
        '<button type="button" class="btn btn-ghost btn-small contact-toggle" data-code="' + esc(report.code) + '" aria-expanded="false" aria-controls="contact-' + esc(report.code) + '">' +
          icon('i-phone') + ' ติดต่อ ' + esc(agency.label) +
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
    if (agency.phone) {
      actions.push('<a class="btn btn-primary btn-small" href="tel:' + esc(String(agency.phone).replace(/[^\d+]/g, '')) + '">' +
        icon('i-phone') + ' โทร ' + esc(agency.phone) + '</a>');
    }
    if (agency.email) {
      const subject = encodeURIComponent('ติดตามเรื่องแจ้งเหตุน้ำเสีย ' + report.code);
      actions.push('<a class="btn btn-ghost btn-small" href="mailto:' + esc(agency.email) + '?subject=' + subject + '">' +
        icon('i-mail') + ' อีเมล</a>');
    }
    actions.push('<button type="button" class="btn btn-ghost btn-small" data-copy-code="' + esc(report.code) + '">' +
      icon('i-copy') + ' คัดลอกรหัส</button>');

    let note = 'แจ้งรหัสเรื่อง ' + report.code + ' เมื่อติดต่อ เพื่อให้เจ้าหน้าที่ค้นหาเรื่องได้ทันที';
    if (agency.channel === 'network') {
      note = 'ศูนย์จะประสานทีมอาสาสมัครในพื้นที่ให้ตรวจสอบและติดต่อกลับตามข้อมูลที่คุณให้ไว้';
    }

    return '<div class="contact-panel" id="contact-' + esc(report.code) + '" hidden>' +
      '<h4>' + esc(agency.full || agency.label) + '</h4>' +
      '<p class="agency-desc">' + esc(statusInfo(report.status).desc) + '</p>' +
      '<div class="contact-actions">' + actions.join('') + '</div>' +
      '<p class="contact-note">' + esc(note) + '</p>' +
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
      const mapLink = event.target.closest('[data-map-code]');
      if (mapLink) {
        state.focusCode = mapLink.getAttribute('data-map-code') || '';
      }

      const caseLink = event.target.closest('[data-case-code]');
      if (caseLink) {
        state.pendingCaseCode = caseLink.getAttribute('data-case-code') || '';
      }

      const copy = event.target.closest('[data-copy-code]');
      if (copy) {
        copyText(copy.getAttribute('data-copy-code') || '');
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
    setupGlobal();
    renderRoute();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
