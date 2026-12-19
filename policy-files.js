/* policy-files.js — ไฟล์แนบของกรมธรรม์ (รูปถ่าย / ไฟล์ PDF)
   ─────────────────────────────────────────────────────────────────
   เก็บที่ไหน  ตัวไฟล์อยู่ใน IndexedDB ของเครื่อง (idb-images.js — ที่เดียวกับรูปลูกค้า) ชื่อ = id ขึ้นต้น img_
              ในข้อมูลกรมธรรม์เก็บแค่รายการ policy.files = [{ id, name, type, size, at }]
              สำรองขึ้น Google Drive ของตัวแทนเองโดย drive-sync.js (โฟลเดอร์ของแอป ที่เดียวกับรูปลูกค้า)
              · ส่งขึ้นอัตโนมัติเมื่อเชื่อมต่อ · เครื่องอื่นโหลดลงมาเมื่อกดเปิดไฟล์ (ไม่โหลดทุกไฟล์มาทุกเครื่อง)
              · ลบไฟล์ = ลบจากเครื่องนี้ และเข้าคิวลบจาก Drive ในการซิงก์ครั้งถัดไป
   รับไฟล์     รูป (JPG / PNG / WebP / GIF / HEIC ฯลฯ) และ PDF · ไฟล์ละไม่เกิน 20 MB · กรมธรรม์ละไม่เกิน 20 ไฟล์
              รูปที่ด้านยาวเกิน 2,400 จุด หรือใหญ่กว่า 1.5 MB ถูกย่อ/บีบเป็น JPEG ก่อนเก็บ (ยังอ่านตัวหนังสือในหน้ากรมธรรม์ได้ชัด)
              ไม่รับ SVG / HTML / ไฟล์ชนิดอื่น — ไฟล์ถูกเปิดในแท็บของแอปเอง จึงรับเฉพาะชนิดที่เปิดแล้วไม่รันสคริปต์
              และตอนเปิดจะกำหนดชนิดไฟล์จากรายการของแอปเอง ไม่เชื่อชนิดที่ติดมากับไฟล์
   ใช้ที่      policies.html — หัวข้อ "ไฟล์แนบ" ในหน้าต่างรายละเอียดกรมธรรม์ + ในฟอร์มเพิ่ม/แก้ไข (รวมรูปจาก "เพิ่มจากรูป")
   ทดสอบ      tests.html กลุ่ม "ไฟล์แนบกรมธรรม์"
*/
(function () {
  if (window.PolicyFiles) return;

  const MAX_BYTES = 20 * 1024 * 1024;         /* ต่อไฟล์ที่เก็บ (เท่ากับแอปสรุปกรมธรรม์เดิม) */
  const IMG_INPUT_MAX = 50 * 1024 * 1024;     /* รูปต้นฉบับที่รับมาย่อ */
  const MAX_FILES = 20;                       /* ต่อกรมธรรม์ */
  const IMG_MAX_EDGE = 2400;                  /* ด้านยาวสูงสุดของรูปที่เก็บ (จุด) */
  const IMG_QUALITY = 0.85;
  const IMG_KEEP_BYTES = 1.5 * 1024 * 1024;   /* รูปที่ไม่เกินขนาดนี้และไม่เกินด้านยาว → เก็บตามเดิม */
  const NAME_MAX = 100;
  const PENDING_KEY = 'aia_pf_pending';       /* localStorage: { id: เวลา } ของไฟล์ที่เลือกในฟอร์มแต่ยังไม่ได้บันทึกกับกรมธรรม์ */
  const PENDING_KEEP_MS = 24 * 3600 * 1000;

  /* ชนิดที่เบราว์เซอร์แสดงได้ทุกเครื่อง · ชนิดรูปที่บางเครื่องเปิดไม่ได้ (เก็บตามเดิมถ้าเครื่องนี้ถอดไม่ได้ — ดาวน์โหลดไปเปิดเอง) */
  const SAFE_IMAGE = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
  const RAW_IMAGE = { 'image/heic': 'heic', 'image/heif': 'heif', 'image/tiff': 'tif', 'image/bmp': 'bmp', 'image/avif': 'avif' };
  const EXT_TYPE = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif',
                     tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp', avif: 'image/avif', pdf: 'application/pdf' };
  const PDF = 'application/pdf';

  const REASONS = {
    type:   'รับเฉพาะรูปภาพและไฟล์ PDF',
    size:   'ใหญ่เกิน 20 MB',
    empty:  'ไฟล์ว่าง',
    notpdf: 'ไม่ใช่ไฟล์ PDF ที่เปิดได้',
    broken: 'เปิดรูปนี้ไม่ได้ (ไฟล์อาจเสีย)',
    limit:  'กรมธรรม์ละไม่เกิน ' + MAX_FILES + ' ไฟล์',
    store:  'บันทึกลงเครื่องไม่สำเร็จ (พื้นที่เก็บข้อมูลของเบราว์เซอร์อาจเต็ม)',
  };

  /* ═══════════════ ชื่อ · ชนิด · ขนาด (ฟังก์ชันล้วน ทดสอบได้) ═══════════════ */
  /* อักขระควบคุม (0–31, 127) — สร้างจากรหัส ไม่พิมพ์ตัวอักขระลงในไฟล์ */
  const CTRL = new RegExp('[' + String.fromCharCode(0) + '-' + String.fromCharCode(31) + String.fromCharCode(127) + ']', 'g');

  function extOf(name) {
    const m = /\.([A-Za-z0-9]{1,5})$/.exec(String(name == null ? '' : name));
    return m ? m[1].toLowerCase() : '';
  }
  /** ชนิดไฟล์ที่แอปรับ ('' = ไม่รับ) — ดูจากชนิดที่เบราว์เซอร์บอก ถ้าไม่บอก (มือถือบางรุ่น) ดูจากนามสกุล */
  function typeOf(type, name) {
    const t = String(type == null ? '' : type).toLowerCase().split(';')[0].trim();
    if (t === PDF || SAFE_IMAGE[t] || RAW_IMAGE[t]) return t;
    if (t === 'image/jpg' || t === 'image/pjpeg') return 'image/jpeg';
    if (!t || t === 'application/octet-stream') return EXT_TYPE[extOf(name)] || '';
    /* ชื่อชนิดรูปแบบเก่า/เฉพาะเครื่อง (image/x-png · image/x-ms-bmp ฯลฯ) → ดูจากนามสกุล · SVG ไม่รับเสมอ */
    if (/^image\//.test(t) && t.indexOf('svg') === -1) { const e = EXT_TYPE[extOf(name)] || ''; return e && e !== PDF ? e : ''; }
    return '';
  }
  function kindOf(type, name) {
    const t = typeOf(type, name);
    return !t ? '' : t === PDF ? 'pdf' : 'image';
  }
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    const mb = n / 1024 / 1024;
    return (mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10) + ' MB';
  }
  /** ชื่อไฟล์ที่ปลอดภัยสำหรับแสดงและดาวน์โหลด: ไม่มีอักขระควบคุม / ตัวคั่นโฟลเดอร์ · ไม่ขึ้นต้นด้วยจุด · ยาวไม่เกิน 100 ตัว */
  function cleanName(name, fallback) {
    let s = String(name == null ? '' : name).replace(CTRL, '').replace(/[\\/:*?"<>|]/g, '_').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').trim();
    if (!s) s = fallback || 'ไฟล์แนบ';
    if (s.length > NAME_MAX) {
      const e = extOf(s), tail = e ? '.' + e : '';
      s = s.slice(0, s.length - tail.length).slice(0, NAME_MAX - tail.length).trim() + tail;
    }
    return s;
  }
  function setExt(name, ext) {
    const e = extOf(name);
    if (e === ext || (ext === 'jpg' && e === 'jpeg')) return name;
    return (e ? name.slice(0, -(e.length + 1)) : name) + '.' + ext;
  }
  /** ชื่อไม่ซ้ำกับที่มีอยู่ (ไม่สนตัวพิมพ์): a.jpg → a (2).jpg */
  function uniqueName(name, taken) {
    const set = {};
    (taken || []).forEach(t => { set[String(t).toLowerCase()] = 1; });
    if (!set[name.toLowerCase()]) return name;
    const e = extOf(name), base = e ? name.slice(0, -(e.length + 1)) : name;
    for (let i = 2; i < 1000; i++) {
      const cand = base + ' (' + i + ')' + (e ? '.' + e : '');
      if (!set[cand.toLowerCase()]) return cand;
    }
    return name;
  }
  function isRef(s) { return typeof s === 'string' && s.indexOf('img_') === 0 && s.length <= 80; }
  /** รายการไฟล์แนบของกรมธรรม์ (ตัดรายการที่รูปแบบไม่ถูกต้องออก — ข้อมูลอาจมาจากไฟล์สำรอง/การนำเข้า) */
  function list(policy) {
    const arr = policy && Array.isArray(policy.files) ? policy.files : [];
    const seen = {};
    return arr.filter(f => {
      if (!f || !isRef(f.id) || seen[f.id]) return false;
      seen[f.id] = 1;
      return true;
    }).map(f => {
      const type = typeOf(f.type, f.name);
      return { id: f.id, name: cleanName(f.name, type === PDF ? 'เอกสาร.pdf' : 'ไฟล์แนบ'), type: type, size: Math.max(0, Number(f.size) || 0), at: typeof f.at === 'string' ? f.at : '' };
    });
  }
  function metaOf(id, p, at) { return { id: id, name: p.name, type: p.type, size: p.size, at: at || new Date().toISOString() }; }
  /** ชนิดที่ใช้ตอนเปิดไฟล์ — จากรายการของแอปเท่านั้น (ชนิดที่ไม่รู้จัก = ให้ดาวน์โหลด ไม่เปิดในแท็บ) */
  function safeType(meta) { return typeOf(meta && meta.type, meta && meta.name) || 'application/octet-stream'; }
  function viewable(meta) { const t = safeType(meta); return t === PDF || !!SAFE_IMAGE[t]; }

  /* ═══════════════ เตรียมไฟล์ก่อนเก็บ ═══════════════ */
  function readHead(blob, n) {
    return new Promise(resolve => {
      try {
        const fr = new FileReader();
        fr.onload = () => resolve(new Uint8Array(fr.result));
        fr.onerror = () => resolve(new Uint8Array(0));
        fr.readAsArrayBuffer(blob.slice(0, n));
      } catch (e) { resolve(new Uint8Array(0)); }
    });
  }
  /** ไฟล์ PDF จริงขึ้นต้นด้วย %PDF- (อยู่ใน 1,024 ไบต์แรก) */
  async function isPdf(blob) {
    const head = await readHead(blob, 1024);
    let s = '';
    for (let i = 0; i < head.length; i++) s += String.fromCharCode(head[i]);
    return s.indexOf('%PDF-') !== -1;
  }
  function decodeImage(blob) {
    return new Promise((resolve, reject) => {
      let url = '';
      try { url = URL.createObjectURL(blob); } catch (e) { reject(e); return; }
      const img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); (img.naturalWidth > 0 && img.naturalHeight > 0) ? resolve(img) : reject(new Error('empty')); };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
      img.src = url;
    });
  }
  function dataUrlBlob(dataUrl) {
    const comma = dataUrl.indexOf(','), bin = atob(dataUrl.slice(comma + 1));
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: (/data:([^;,]+)/.exec(dataUrl.slice(0, comma)) || [])[1] || 'image/jpeg' });
  }
  function canvasJpeg(cv) {
    return new Promise(resolve => {
      if (cv.toBlob) cv.toBlob(b => resolve(b || null), 'image/jpeg', IMG_QUALITY);
      else { try { resolve(dataUrlBlob(cv.toDataURL('image/jpeg', IMG_QUALITY))); } catch (e) { resolve(null); } }
    });
  }
  function retype(blob, type) { return blob.slice(0, blob.size, type); }

  /**
   * ไฟล์ที่ผู้ใช้เลือก → { blob, name, type, size, kind, resized?, raw? } หรือ { error: รหัสเหตุผล, name }
   * รูป: ถอดรูปได้ → เก็บตามเดิมถ้าเล็กพอ ไม่อย่างนั้นย่อด้านยาวเหลือ 2,400 จุด เป็น JPEG · ถอดไม่ได้ (เช่น HEIC บนคอมพิวเตอร์) → เก็บตามเดิม
   * PDF: ตรวจหัวไฟล์ว่าเป็น PDF จริง แล้วเก็บตามเดิม
   */
  async function prepare(file) {
    const rawName = file && file.name;
    const type = typeOf(file && file.type, rawName);
    const name0 = cleanName(rawName, type === PDF ? 'เอกสาร.pdf' : 'รูปภาพ');
    if (!file || !type) return { error: 'type', name: name0 };
    const size = Number(file.size) || 0;
    if (!size) return { error: 'empty', name: name0 };
    if (type === PDF) {
      if (size > MAX_BYTES) return { error: 'size', name: name0 };
      if (!(await isPdf(file))) return { error: 'notpdf', name: name0 };
      return { blob: retype(file, PDF), name: setExt(name0, 'pdf'), type: PDF, size: size, kind: 'pdf' };
    }
    if (size > IMG_INPUT_MAX) return { error: 'size', name: name0 };
    let img = null;
    try { img = await decodeImage(file); } catch (e) { img = null; }
    if (!img) {
      if (SAFE_IMAGE[type]) return { error: 'broken', name: name0 };
      if (size > MAX_BYTES) return { error: 'size', name: name0 };
      return { blob: retype(file, type), name: setExt(name0, RAW_IMAGE[type]), type: type, size: size, kind: 'image', raw: true };
    }
    const w = img.naturalWidth, h = img.naturalHeight, edge = Math.max(w, h);
    const original = () => ({ blob: retype(file, type), name: setExt(name0, SAFE_IMAGE[type]), type: type, size: size, kind: 'image', width: w, height: h });
    if (SAFE_IMAGE[type] && edge <= IMG_MAX_EDGE && size <= IMG_KEEP_BYTES) return original();
    const scale = Math.min(1, IMG_MAX_EDGE / edge);
    const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale));
    let out = null;
    try {
      const cv = document.createElement('canvas');
      cv.width = cw; cv.height = ch;
      const g = cv.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);      /* พื้นขาวแทนส่วนโปร่งใส (PNG → JPEG) */
      g.drawImage(img, 0, 0, cw, ch);
      out = await canvasJpeg(cv);
    } catch (e) { out = null; }
    /* ย่อไม่สำเร็จ (เช่น หน่วยความจำไม่พอ) หรือบีบแล้วไม่เล็กลง (รูปขนาดเดิม) → เก็บไฟล์เดิมถ้าไม่เกิน 20 MB — ไม่ทิ้งไฟล์ของผู้ใช้ */
    if (!out || (scale === 1 && out.size >= size && SAFE_IMAGE[type])) {
      if (size > MAX_BYTES) return { error: 'size', name: name0 };
      if (SAFE_IMAGE[type]) return original();
      return { blob: retype(file, type), name: setExt(name0, RAW_IMAGE[type]), type: type, size: size, kind: 'image', raw: true };
    }
    return { blob: out, name: setExt(name0, 'jpg'), type: 'image/jpeg', size: out.size, kind: 'image', width: cw, height: ch, resized: true };
  }

  /* ═══════════════ ไฟล์ที่เลือกไว้ในฟอร์มแต่ยังไม่ได้บันทึก (กันไฟล์ค้างในเครื่องเมื่อปิดแท็บกลางคัน) ═══════════════ */
  function readPending() { try { return JSON.parse(localStorage.getItem(PENDING_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function writePending(m) {
    try { if (Object.keys(m).length) localStorage.setItem(PENDING_KEY, JSON.stringify(m)); else localStorage.removeItem(PENDING_KEY); } catch (e) {}
  }
  function hold(ids) { const m = readPending(), now = new Date().toISOString(); (ids || []).forEach(id => { m[id] = now; }); writePending(m); }
  function release(ids) { const m = readPending(); (ids || []).forEach(id => { delete m[id]; }); writePending(m); }
  /** id ของไฟล์แนบที่ข้อมูลในเครื่องยังอ้างถึง (ผู้ใช้ทุกคนบนเครื่องนี้) */
  function referencedIds() {
    const out = {};
    let users = [];
    try { users = JSON.parse(localStorage.getItem('aia_users') || '[]') || []; } catch (e) { users = []; }
    users.forEach(u => ((u && u.data && u.data.clients) || []).forEach(c => ((c && c.policies) || []).forEach(p => list(p).forEach(f => { out[f.id] = 1; }))));
    return out;
  }
  /** ลบไฟล์ค้างที่เลือกไว้เกิน 24 ชั่วโมงและไม่มีกรมธรรม์ใดอ้างถึง */
  async function sweep(now) {
    const m = readPending(), ids = Object.keys(m);
    if (!ids.length || !window.IMG) return 0;
    const cutoff = new Date((now || Date.now()) - PENDING_KEEP_MS).toISOString();
    const used = referencedIds();
    let removed = 0;
    for (const id of ids) {
      if (used[id]) { delete m[id]; continue; }
      if (m[id] > cutoff) continue;
      try { await window.IMG.remove(id); removed++; } catch (e) {}
      delete m[id];
    }
    writePending(m);
    return removed;
  }

  /* ═══════════════ เก็บ / ลบ / อ่าน ═══════════════ */
  /**
   * take(ไฟล์ที่เลือก, { existing: รายการที่กรมธรรม์มีอยู่แล้ว, pending: true = ยังไม่ผูกกับกรมธรรม์ })
   * → { added: [meta], rejected: [{ name, reason, code }], resized: จำนวนรูปที่ถูกย่อ }  (ตัวไฟล์ถูกเก็บลงเครื่องแล้ว)
   */
  async function take(files, opts) {
    opts = opts || {};
    const existing = (opts.existing || []).slice();
    const res = { added: [], rejected: [], resized: 0 };
    for (const file of Array.from(files || [])) {
      const nameShown = cleanName(file && file.name);
      if (existing.length + res.added.length >= MAX_FILES) { res.rejected.push({ name: nameShown, code: 'limit', reason: REASONS.limit }); continue; }
      let p;
      try { p = await prepare(file); } catch (e) { p = { error: 'broken', name: nameShown }; }
      if (p.error) { res.rejected.push({ name: p.name, code: p.error, reason: REASONS[p.error] || REASONS.broken }); continue; }
      p.name = uniqueName(p.name, existing.concat(res.added).map(f => f.name));
      try {
        if (!window.IMG) throw new Error('no_store');
        const id = window.IMG.genId();
        await window.IMG.putBlob(id, p.blob);
        if (opts.pending) hold([id]);
        res.added.push(metaOf(id, p));
        if (p.resized) res.resized++;
      } catch (e) {
        res.rejected.push({ name: p.name, code: 'store', reason: REASONS.store });
      }
    }
    return res;
  }
  /** canvas → Blob ชนิด JPEG (รูปที่แอปวาดเอง เช่น รูปที่ใช้ "เพิ่มจากรูป") — ไม่สำเร็จ → null */
  function canvasBlob(canvas) {
    if (!canvas) return Promise.resolve(null);
    try { return canvasJpeg(canvas).catch(() => null); } catch (e) { return Promise.resolve(null); }
  }
  /**
   * เก็บรูป JPEG ที่แอปเตรียมเอง (ไม่ย่อ/บีบซ้ำ) → ผลรูปแบบเดียวกับ take()
   * ใช้กับรูปจาก canvasBlob() เท่านั้น — ไฟล์ที่ผู้ใช้เลือกต้องผ่าน take() (ตรวจชนิดและย่อรูป)
   */
  async function takeImageBlob(blob, name, opts) {
    opts = opts || {};
    const res = { added: [], rejected: [], resized: 0 };
    const existing = opts.existing || [];
    const shown = setExt(cleanName(name, 'รูปกรมธรรม์'), 'jpg');
    if (existing.length >= MAX_FILES) { res.rejected.push({ name: shown, code: 'limit', reason: REASONS.limit }); return res; }
    if (!blob || !blob.size) { res.rejected.push({ name: shown, code: 'broken', reason: REASONS.broken }); return res; }
    if (blob.size > MAX_BYTES) { res.rejected.push({ name: shown, code: 'size', reason: REASONS.size }); return res; }
    try {
      if (!window.IMG) throw new Error('no_store');
      const id = window.IMG.genId();
      await window.IMG.putBlob(id, retype(blob, 'image/jpeg'));
      if (opts.pending) hold([id]);
      res.added.push(metaOf(id, { name: uniqueName(shown, existing.map(f => f.name)), type: 'image/jpeg', size: blob.size }));
    } catch (e) {
      res.rejected.push({ name: shown, code: 'store', reason: REASONS.store });
    }
    return res;
  }
  /**
   * ลบตัวไฟล์ออกจากเครื่อง · remote !== false → เข้าคิวลบจาก Google Drive ด้วย
   * เรียกหลังเอารายการออกจากกรมธรรม์แล้วเท่านั้น — ไฟล์ที่ข้อมูลในเครื่องยังอ้างถึงอยู่ (กรมธรรม์ใดก็ตาม) จะไม่ถูกลบ
   * คืนจำนวนไฟล์ที่ลบจริง
   */
  function discard(metas, opts) {
    opts = opts || {};
    const used = referencedIds();
    const ids = (metas || []).map(f => (f && f.id) || f).filter(isRef);
    release(ids);
    const gone = ids.filter(id => !used[id]);
    return Promise.all(gone.map(id => {
      if (opts.remote !== false && window.DriveSync && typeof window.DriveSync.trashFile === 'function') { try { window.DriveSync.trashFile(id); } catch (e) {} }
      return window.IMG ? window.IMG.remove(id).catch(() => {}) : null;
    })).then(() => gone.length);
  }
  function hasLocal(id) { return window.IMG ? window.IMG.has(id).catch(() => false) : Promise.resolve(false); }
  /** ตัวไฟล์จากเครื่องนี้ (ชนิดกำหนดจากรายการของแอป) — ไม่มีในเครื่อง → null */
  async function localBlob(meta) {
    if (!window.IMG || !meta || !isRef(meta.id)) return null;
    let b = null;
    try { b = await window.IMG.getBlob(meta.id); } catch (e) { b = null; }
    return b ? b.slice(0, b.size, safeType(meta)) : null;
  }
  function driveOn() { return !!(window.DriveSync && typeof window.DriveSync.enabled === 'function' && window.DriveSync.enabled() && typeof window.DriveSync.fetchFile === 'function'); }
  /** โหลดไฟล์ที่แนบจากเครื่องอื่นลงมาจาก Google Drive (ต้องเรียกจากการกดของผู้ใช้ — อาจเปิดหน้าต่างขอสิทธิ์ของ Google) */
  async function fetchRemote(meta) {
    if (!driveOn()) throw new Error('แอปนี้ยังไม่ได้เปิดการสำรองกับ Google Drive');
    try { await window.DriveSync.fetchFile(meta.id, { interactive: true }); }
    catch (e) { throw new Error(typeof window.DriveSync.errorText === 'function' ? window.DriveSync.errorText(e) : ((e && e.message) || 'โหลดจาก Google Drive ไม่สำเร็จ')); }
    return localBlob(meta);
  }

  /* ═══════════════ หน้าจอ: รายการไฟล์ ═══════════════ */
  function injectStyles() {
    if (document.getElementById('pfl-styles')) return;
    const s = document.createElement('style');
    s.id = 'pfl-styles';
    s.textContent = `
      .pfl-list{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
      .pfl-item{display:flex;align-items:center;gap:10px;padding:8px 10px;background:#F6F7FB;border:1px solid #E4E7F0;border-radius:10px;min-width:0}
      .pfl-open{display:flex;align-items:center;gap:10px;flex:1;min-width:0;padding:0;border:0;background:none;text-align:left;cursor:pointer;font:inherit;color:inherit;border-radius:8px}
      .pfl-open:focus-visible,.pfl-del:focus-visible,.pfl-btn:focus-visible,.pfl-x:focus-visible{outline:2px solid #2E4CA6;outline-offset:2px}
      .pfl-thumb{flex:none;width:44px;height:44px;border-radius:8px;border:1px solid #E4E7F0;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;font:600 .64rem 'IBM Plex Mono','IBM Plex Sans Thai',monospace;color:#1B2A5E;letter-spacing:.04em}
      .pfl-thumb img{width:100%;height:100%;object-fit:cover;display:block}
      .pfl-thumb.pdf{background:#FBF2E4;border-color:#EBD9B8;color:#8A5A12}
      .pfl-text{flex:1;min-width:0;display:block}
      .pfl-name{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;font-weight:700;font-size:.88rem;line-height:1.35;color:#101A3D;overflow:hidden;overflow-wrap:anywhere}
      .pfl-open:hover .pfl-name{color:#2E4CA6;text-decoration:underline}
      .pfl-meta{display:block;font-size:.76rem;color:#6C7490;margin-top:2px;line-height:1.45}
      .pfl-away{color:#8A5A12;font-weight:600}
      .pfl-del{flex:none;width:36px;height:36px;border-radius:8px;border:1.5px solid #E4E7F0;background:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:.85rem}
      .pfl-del:hover{border-color:#B3261E;background:#FBEAE8}
      .pfl-empty{color:#6C7490;font-size:.85rem;text-align:center;padding:12px 0}
      .pfl-hint{margin:8px 0 0;font-size:.74rem;color:#6C7490;line-height:1.5}
      .pfl-add-row{display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center}
      .pfl-busy{opacity:.6;pointer-events:none}
      .pfl-view{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9600;background:rgba(16,26,61,.94);display:flex;flex-direction:column;font-family:var(--font,'IBM Plex Sans Thai','Sarabun',sans-serif);color:#fff}
      .pfl-bar{flex:none;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 14px;background:#101A3D;border-bottom:2px solid #C79A3F}
      .pfl-title{flex:1;min-width:120px;font-weight:600;font-size:.92rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pfl-title small{display:block;font-weight:400;font-size:.74rem;color:#C6D0E6;margin-top:1px}
      .pfl-btn{display:inline-flex;align-items:center;justify-content:center;min-height:36px;padding:0 14px;border-radius:10px;border:1px solid #8FA0C7;background:transparent;color:#fff;font:600 .82rem var(--font,'IBM Plex Sans Thai','Sarabun',sans-serif);cursor:pointer;text-decoration:none;white-space:nowrap}
      .pfl-btn:hover{background:rgba(255,255,255,.12)}
      .pfl-btn.gold{background:#C79A3F;border-color:#C79A3F;color:#101A3D}
      .pfl-btn.gold:hover{background:#D4AB55}
      .pfl-x{flex:none;width:36px;height:36px;border-radius:10px;border:1px solid #8FA0C7;background:transparent;color:#fff;font-size:1rem;cursor:pointer}
      .pfl-x:hover{background:rgba(255,255,255,.12)}
      .pfl-stage{flex:1;min-height:0;overflow:auto;display:flex;align-items:center;justify-content:center;padding:12px}
      .pfl-stage.zoom{display:block}
      .pfl-stage img{max-width:100%;max-height:100%;object-fit:contain;background:#fff;border-radius:6px;cursor:zoom-in;display:block}
      .pfl-stage.zoom img{max-width:none;max-height:none;cursor:zoom-out}
      .pfl-stage iframe{width:100%;height:100%;border:0;background:#fff;border-radius:6px}
      .pfl-card{max-width:420px;text-align:center;background:#fff;color:#101A3D;border-radius:16px;padding:22px 20px;line-height:1.6;font-size:.9rem}
      .pfl-card b{display:block;font-size:1rem;margin-bottom:4px;overflow-wrap:anywhere}
      .pfl-card .pfl-btn{margin-top:12px;border-color:#1B2A5E;background:#1B2A5E;color:#fff}
      .pfl-card .pfl-btn:hover{background:#101A3D}
      .pfl-card .pfl-err{color:#B3261E;margin-top:8px;font-size:.84rem}
      @media (max-width:600px){.pfl-bar{padding:8px 10px}.pfl-title{flex-basis:100%;order:-1}.pfl-btn{padding:0 10px;font-size:.78rem}.pfl-x{margin-left:auto}}
    `;
    document.head.appendChild(s);
  }
  function fmtWhen(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return isNaN(d) ? '' : d.toLocaleDateString('th-TH-u-ca-gregory', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) { return ''; }
  }
  function kindLabel(meta) { const t = safeType(meta); return t === PDF ? 'PDF' : /^image\//.test(t) ? 'รูปภาพ' : 'ไฟล์'; }
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function revokeAll(box) {
    (box._pflUrls || []).forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
    box._pflUrls = [];
  }
  /**
   * วาดรายการไฟล์ลงในกล่อง · opts: { empty: ข้อความเมื่อไม่มีไฟล์, onRemove(meta) (ไม่ส่ง = ไม่มีปุ่มลบ), hint: ข้อความใต้รายการ (false = ไม่แสดง) }
   * ชื่อไฟล์ใส่ด้วย textContent เสมอ (ไม่ถูกตีความเป็น HTML)
   */
  function renderList(box, files, opts) {
    opts = opts || {};
    if (!box) return;
    injectStyles();
    revokeAll(box);
    box.textContent = '';
    const token = (box._pflToken = (box._pflToken || 0) + 1);
    files = files || [];
    if (!files.length) {
      if (opts.empty) box.appendChild(el('div', 'pfl-empty', opts.empty));
    } else {
      const ul = el('ul', 'pfl-list');
      files.forEach(f => {
        const li = el('li', 'pfl-item');
        li.setAttribute('data-file-id', f.id);
        const open = el('button', 'pfl-open');
        open.type = 'button';
        open.title = 'เปิดดูไฟล์';
        const isPdfFile = safeType(f) === PDF;
        const th = el('span', 'pfl-thumb' + (isPdfFile ? ' pdf' : ''), isPdfFile ? 'PDF' : 'IMG');
        th.setAttribute('aria-hidden', 'true');
        const tx = el('span', 'pfl-text');
        tx.appendChild(el('span', 'pfl-name', f.name));
        const meta = el('span', 'pfl-meta', [kindLabel(f), fmtSize(f.size), fmtWhen(f.at)].filter(Boolean).join(' · '));
        tx.appendChild(meta);
        open.appendChild(th); open.appendChild(tx);
        open.addEventListener('click', () => openViewer(f));
        li.appendChild(open);
        if (typeof opts.onRemove === 'function') {
          const del = el('button', 'pfl-del', '🗑️');
          del.type = 'button';
          del.title = 'ลบไฟล์นี้';
          del.setAttribute('aria-label', 'ลบไฟล์ ' + f.name);
          del.addEventListener('click', () => opts.onRemove(f));
          li.appendChild(del);
        }
        ul.appendChild(li);
        /* รูปย่อ / สถานะ "ยังไม่ได้อยู่ในเครื่องนี้" — ตามหลังการวาด (อ่านจาก IndexedDB · PDF ถามแค่ว่ามีไหม ไม่อ่านทั้งไฟล์) */
        const away = () => {
          li.setAttribute('data-away', '1');
          meta.appendChild(document.createTextNode(' · '));
          meta.appendChild(el('span', 'pfl-away', driveOn() ? 'อยู่ใน Google Drive — กดเพื่อโหลด' : 'ยังไม่ได้อยู่ในเครื่องนี้'));
        };
        if (!SAFE_IMAGE[safeType(f)]) {
          hasLocal(f.id).then(have => { if (box._pflToken === token && !have) away(); });
          return;
        }
        localBlob(f).then(b => {
          if (box._pflToken !== token) return;
          if (!b) { away(); return; }
          const u = URL.createObjectURL(b);
          box._pflUrls.push(u);
          const im = document.createElement('img');
          im.alt = '';
          im.onerror = () => { th.textContent = 'IMG'; };
          im.src = u;
          th.textContent = '';
          th.appendChild(im);
        });
      });
      box.appendChild(ul);
    }
    if (opts.note) box.appendChild(opts.note);
    if (opts.hint !== false) box.appendChild(el('p', 'pfl-hint', opts.hint || HINT));
  }
  /** ล้างรายการ (คืนหน่วยความจำของรูปย่อ) — เรียกเมื่อปิดหน้าต่างที่แสดงรายการ */
  function clearList(box) {
    if (!box) return;
    revokeAll(box);
    box._pflToken = (box._pflToken || 0) + 1;
    box.textContent = '';
  }
  const HINT = 'เก็บในเครื่องนี้ และสำรองใน Google Drive ของคุณเมื่อเชื่อมต่อ · รับรูปภาพและ PDF ไฟล์ละไม่เกิน 20 MB · รูปใหญ่จะถูกย่อให้อัตโนมัติ';

  /** ข้อความสรุปหลังแนบ: "แนบแล้ว 2 ไฟล์ · ไม่ได้แนบ 1 ไฟล์: ชื่อ (เหตุผล)" · word = คำแทน "แนบแล้ว" (ในฟอร์มที่ยังไม่บันทึกใช้ "เลือกไว้") */
  function resultText(res, word) {
    const parts = [];
    if (res.added.length) parts.push('📁 ' + (word || 'แนบแล้ว') + ' ' + res.added.length + ' ไฟล์');
    if (res.rejected.length) {
      const first = res.rejected[0];
      parts.push('ไม่ได้แนบ ' + res.rejected.length + ' ไฟล์: ' + first.name + ' (' + first.reason + ')' + (res.rejected.length > 1 ? ' และอื่น ๆ' : ''));
    }
    return parts.join(' · ');
  }

  /* ═══════════════ หน้าจอ: เปิดดูไฟล์ ═══════════════ */
  let _view = null;      /* { root, url, opener, onKey, meta } */
  let _lastUrl = '';     /* URL ของไฟล์ที่เปิดล่าสุด — คืนหน่วยความจำเมื่อเปิดไฟล์ถัดไป (แท็บใหม่ที่เปิดไว้อาจยังอ่านอยู่) */
  function closeViewer() {
    if (!_view) return;
    const v = _view;
    _view = null;
    document.removeEventListener('keydown', v.onKey, true);
    if (v.root && v.root.parentNode) v.root.parentNode.removeChild(v.root);
    if (v.opener && document.contains(v.opener)) { try { v.opener.focus(); } catch (e) {} }
  }
  function canShareFile(file) {
    try { return !!(navigator.canShare && navigator.share && navigator.canShare({ files: [file] })); } catch (e) { return false; }
  }
  function inlinePdf() {
    const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    return navigator.pdfViewerEnabled === true && !coarse;
  }
  /** เปิดหน้าต่างดูไฟล์ (ทับทั้งจอ) — คืน Promise ที่เสร็จเมื่อแสดงไฟล์หรือข้อความแล้ว */
  function openViewer(meta) {
    closeViewer();
    injectStyles();
    const root = el('div', 'pfl-view');
    root.id = 'pfl-view';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'ไฟล์แนบ ' + meta.name);
    const bar = el('div', 'pfl-bar');
    const title = el('div', 'pfl-title', meta.name);
    title.appendChild(el('small', '', [kindLabel(meta), fmtSize(meta.size), fmtWhen(meta.at)].filter(Boolean).join(' · ')));
    const actions = el('span', 'pfl-add-row');
    const x = el('button', 'pfl-x', '✕');
    x.type = 'button'; x.title = 'ปิด'; x.setAttribute('aria-label', 'ปิด');
    x.addEventListener('click', closeViewer);
    bar.appendChild(title); bar.appendChild(actions); bar.appendChild(x);
    const stage = el('div', 'pfl-stage');
    stage.appendChild(el('div', 'pfl-card', 'กำลังเปิดไฟล์…'));
    root.appendChild(bar); root.appendChild(stage);
    const onKey = e => {
      /* Esc ปิดเฉพาะหน้าต่างดูไฟล์ — ไม่ให้หน้าต่างที่อยู่ข้างหลัง (รายละเอียดกรมธรรม์/ฟอร์ม) ปิดตาม */
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeViewer(); return; }
      if (e.key !== 'Tab') return;
      const f = Array.from(root.querySelectorAll('button, a[href]')).filter(n => !n.disabled && n.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !root.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !root.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    _view = { root: root, opener: document.activeElement, onKey: onKey, meta: meta };
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(root);
    x.focus();

    const mine = _view;
    const show = blob => {
      if (_view !== mine) return;
      if (_lastUrl) { try { URL.revokeObjectURL(_lastUrl); } catch (e) {} }
      const url = URL.createObjectURL(blob);
      _lastUrl = url; mine.url = url;
      const type = safeType(meta);
      actions.textContent = '';
      stage.textContent = '';
      stage.className = 'pfl-stage';
      const file = (() => { try { return new File([blob], meta.name, { type: type }); } catch (e) { return null; } })();
      if (file && canShareFile(file)) {
        const sh = el('button', 'pfl-btn', 'แชร์');
        sh.type = 'button';
        sh.addEventListener('click', () => { navigator.share({ files: [file], title: meta.name }).catch(() => {}); });
        actions.appendChild(sh);
      }
      const dl = el('a', 'pfl-btn', 'ดาวน์โหลด');
      dl.href = url; dl.setAttribute('download', meta.name);
      actions.appendChild(dl);
      if (viewable(meta)) {
        const nt = el('a', 'pfl-btn gold', 'เปิดในแท็บใหม่');
        nt.href = url; nt.target = '_blank'; nt.rel = 'noopener';
        actions.appendChild(nt);
      }
      if (SAFE_IMAGE[type]) {
        const im = document.createElement('img');
        im.alt = meta.name;
        im.title = 'กดเพื่อขยาย / ย่อ';
        im.addEventListener('click', () => stage.classList.toggle('zoom'));
        im.onerror = () => { stage.textContent = ''; stage.appendChild(card(meta.name, 'เปิดรูปนี้ในแอปไม่ได้ — กด “ดาวน์โหลด” เพื่อเปิดด้วยแอปอื่น')); };
        im.src = url;
        stage.appendChild(im);
      } else if (type === PDF && inlinePdf()) {
        const fr = document.createElement('iframe');
        fr.title = meta.name;
        fr.src = url;
        stage.appendChild(fr);
      } else if (type === PDF) {
        const c = card(meta.name, 'ไฟล์ PDF · ' + fmtSize(meta.size));
        const a = el('a', 'pfl-btn', 'เปิดไฟล์ PDF');
        a.href = url; a.target = '_blank'; a.rel = 'noopener';
        c.appendChild(a);
        stage.appendChild(c);
      } else {
        stage.appendChild(card(meta.name, 'เบราว์เซอร์นี้แสดงไฟล์ชนิดนี้ไม่ได้ — กด “ดาวน์โหลด” เพื่อเปิดด้วยแอปอื่น'));
      }
    };
    const missing = msg => {
      if (_view !== mine) return;
      stage.textContent = '';
      const c = card(meta.name, driveOn()
        ? 'ไฟล์นี้แนบจากอีกเครื่อง และยังไม่ได้โหลดมาเครื่องนี้'
        : 'ไฟล์นี้ยังไม่ได้อยู่ในเครื่องนี้ — แนบจากอีกเครื่อง และแอปนี้ยังไม่ได้เปิดการสำรองกับ Google Drive');
      if (msg) c.appendChild(el('div', 'pfl-err', msg));
      if (driveOn()) {
        const b = el('button', 'pfl-btn', 'โหลดจาก Google Drive');
        b.type = 'button';
        b.addEventListener('click', () => {
          b.disabled = true; b.textContent = 'กำลังโหลด…';
          fetchRemote(meta).then(blob => { blob ? show(blob) : missing('ไม่พบไฟล์นี้ใน Google Drive'); }, e => missing((e && e.message) || 'โหลดไม่สำเร็จ'));
        });
        c.appendChild(b);
      }
      stage.appendChild(c);
    };
    return localBlob(meta).then(blob => { blob ? show(blob) : missing(''); }, () => missing(''));
  }
  function card(title, text) {
    const c = el('div', 'pfl-card');
    c.appendChild(el('b', '', title));
    c.appendChild(document.createTextNode(text));
    return c;
  }

  window.PolicyFiles = {
    MAX_BYTES, MAX_FILES, IMG_MAX_EDGE, HINT, REASONS,
    list, kindOf, typeOf, fmtSize, cleanName, uniqueName, safeType, viewable,
    prepare, take, canvasBlob, takeImageBlob, discard, hold, release, sweep, hasLocal, localBlob, fetchRemote,
    renderList, clearList, resultText, open: openViewer, close: closeViewer, isOpen: () => !!_view,
    _test: { setExt, extOf, isPdf, referencedIds, readPending, PENDING_KEY, inlinePdf, driveOn },
  };

  /* เก็บกวาดไฟล์ค้างจากฟอร์มที่ปิดไปโดยไม่ได้บันทึก (เกิน 24 ชั่วโมง) — หลังหน้าโหลดเสร็จ ไม่ขวางการทำงาน */
  setTimeout(() => { sweep().catch(() => {}); }, 4000);
})();
