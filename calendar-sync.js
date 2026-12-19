/* calendar-sync.js — แจ้งเตือนในปฏิทิน Google ของตัวแทนแต่ละคน (ตัวแทนเลือกเปิด/ยกเลิกเองได้ทุกเมื่อ)
   ─────────────────────────────────────────────────────────────────
   ทำอะไร      ตัวแทนกด "อนุญาตและเปิดการแจ้งเตือน" ที่หน้าแรก → Google ถามสิทธิ์ปฏิทิน 1 ครั้ง → แอปสร้างปฏิทินรองชื่อ
               "Money Match – แจ้งเตือน" ใน Google Calendar ของตัวแทนเอง แล้วเขียนรายการล่วงหน้า 60 วัน (กิจกรรมทั้งวัน + การเตือนของ Google):
               งวดชำระเบี้ย · ครบสัญญา · วันเกิดลูกค้า — รายการมาจาก CALC.reminderItems (calc.js หมวด 8) กติกาเดียวกับแผงแจ้งเตือนของหน้าแรก
               กด "ยกเลิกการแจ้งเตือน" → หยุดเขียน และลบปฏิทินนั้นพร้อมรายการทั้งหมดออกจาก Google
   สิทธิ์       https://www.googleapis.com/auth/calendar.app.created เพียงรายการเดียว — สร้างปฏิทินรอง และอ่าน/เขียนกิจกรรมได้เฉพาะในปฏิทินที่แอปสร้าง
               มองไม่เห็นปฏิทินหลักและนัดหมายอื่นของผู้ใช้ · ขอเมื่อผู้ใช้กดเปิดเองเท่านั้น (ไม่ขอตอนล็อกอิน)
               ยกเลิกในแอป = เลิกใช้และลบปฏิทิน · ไม่เรียก google.accounts.oauth2.revoke เพราะคำสั่งนั้นถอนทุกสิทธิ์ของแอป (รวมสิทธิ์ Drive)
   เก็บอะไรที่ไหน
               การตั้งค่า (เปิด/ปิด · รหัสปฏิทิน · เรื่องที่เตือน · เตือนล่วงหน้ากี่วัน · อีเมลสรุป) = data.calendarSync ของผู้ใช้ — ไปกับข้อมูลของตัวแทน
               (ไฟล์ Export · Google Drive) เครื่องอื่นของตัวแทนจึงเขียนลงปฏิทินเดียวกัน ไม่สร้างซ้ำ (สิทธิ์นี้ค้นรายชื่อปฏิทินไม่ได้ แอปต้องจำรหัสเอง)
               + สำเนาในเครื่อง (aia_cal_set_<uid>) กันกรณีข้อมูลผู้ใช้ถูกเขียนทับด้วยสำเนาที่เก่ากว่า — ฝั่งที่ at ใหม่กว่าชนะ
               ผลการอัปเดตล่าสุดของเครื่องนี้ = aia_cal_state_<uid> · สิทธิ์ (token อายุราว 1 ชั่วโมง) = sessionStorage
   อัปเดตเมื่อไร ตอนกดเปิด · ตอนกด "อัปเดตปฏิทิน" · และเองอัตโนมัติเมื่อข้อมูลเปลี่ยน/ขึ้นวันใหม่ ระหว่างที่สิทธิ์ยังไม่หมดอายุ
               Google ให้ขอสิทธิ์ใหม่ได้เฉพาะเมื่อผู้ใช้กดเอง (แอปไม่มีเซิร์ฟเวอร์) → สิทธิ์หมดแล้วมีข้อมูลเปลี่ยน การ์ดจะบอกให้กดอัปเดต
               รายการถูกเขียนล่วงหน้า 60 วัน จึงยังเตือนต่อได้แม้ไม่ได้เปิดแอป · วันผ่านไปเฉย ๆ การ์ดไม่รบกวน จนไม่ได้อัปเดตครบ 30 วันจึงชวนให้กด
               + มีรายการ "เปิดแอปเพื่ออัปเดต" ในปฏิทินราวสัปดาห์ที่ 7 กันรายการหมดเงียบ ๆ
   การจับคู่     กิจกรรมทุกรายการมี extendedProperties.private { mmApp:'1', mmKey: ตัวบ่งชี้รายการ, mmSig: ลายเซ็นเนื้อหา }
               อัปเดต = อ่านกิจกรรมของแอปตั้งแต่วันนี้ แล้วเทียบ: ไม่มี → เพิ่ม · เนื้อหาเปลี่ยน → แก้ · ไม่ต้องการแล้ว → ลบ (กิจกรรมที่ผ่านไปแล้วไม่แตะ)
               กิจกรรมที่ผู้ใช้เพิ่มเองในปฏิทินนี้ไม่มี mmApp → ไม่ถูกแตะ
   ตั้งค่า       drive-config.js: calendar (true = แสดงการ์ด) + clientId · ต้องเปิด Google Calendar API ในโปรเจกต์ Google Cloud ก่อน
   ทดสอบ       tests.html กลุ่ม "ปฏิทิน Google (จำลอง)" ใช้ transport และตัวขอสิทธิ์ปลอม — ของจริงต้องให้ผู้ใช้กดอนุญาตเอง
*/
(function () {
  if (window.CalendarSync) return;

  const CFG = Object.assign({ calendar: false, clientId: '' }, window.AIA_DRIVE || {});
  const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created';
  const API = 'https://www.googleapis.com/calendar/v3';
  const TOKEN_KEY = 'aia_cal_token';          /* sessionStorage: { uid, token, exp } */
  const STATE_PREFIX = 'aia_cal_state_';      /* localStorage ต่อผู้ใช้ (เฉพาะเครื่องนี้): ผลการอัปเดตล่าสุด */
  const MIRROR_PREFIX = 'aia_cal_set_';       /* localStorage ต่อผู้ใช้: สำเนาการตั้งค่า */
  const HINT_KEY = 'aia_drive_hint';          /* อีเมล Google ที่ผู้ใช้ใช้กับ Drive (drive-sync.js) — ใช้เป็นบัญชีตั้งต้นในหน้าต่างของ Google */
  const CAL_NAME = 'Money Match – แจ้งเตือน';
  const CAL_DESC = 'สร้างโดยแอป Money Match — แจ้งเตือนงวดชำระเบี้ย ครบสัญญา และวันเกิดลูกค้า · ยกเลิกได้ที่หน้าแรกของแอป (หรือลบปฏิทินนี้ได้ทุกเมื่อ)';
  const TZ = 'Asia/Bangkok', TZ_OFFSET = '+07:00';
  const LEADS = [1, 3, 7];                    /* เตือนล่วงหน้ากี่วัน (เวลา 09:00 น.) */
  const AGE_WARN_DAYS = 30;                   /* ไม่ได้อัปเดตนานเท่านี้ (รายการในปฏิทินเหลือราว 30 วัน) → การ์ดชวนให้กดอัปเดต */
  const CHANGE_MS = 8000, RENDER_MS = 1200, LOAD_MS = 3000;
  const FOOT = 'จากแอป Money Match — แก้ข้อมูลในแอป แล้วกด “อัปเดตปฏิทิน” ที่หน้าแรก (แก้ในปฏิทินโดยตรงจะถูกเขียนทับ)';
  const DIGEST_FOOT = 'จากแอป Money Match — รายการตามข้อมูล ณ วันที่อัปเดตปฏิทินครั้งล่าสุด';
  const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  /* ═══════════════ ผู้ใช้ / การตั้งค่า / สถานะของเครื่องนี้ ═══════════════ */
  const uidNow = () => localStorage.getItem('aia_currentUser') || '';
  const nowIso = () => new Date().toISOString();
  function todayIso() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function readUsers() { try { return JSON.parse(localStorage.getItem('aia_users') || '[]'); } catch (e) { return []; } }
  function currentUser() { return readUsers().find(u => u && u.id === uidNow()) || null; }
  function enabled() { return !!CFG.calendar && !!CFG.clientId; }

  function clean(o) {
    o = o || {};
    const k = o.kinds || {};
    return {
      on: !!o.on, calendarId: String(o.calendarId || ''), account: String(o.account || ''),
      kinds: { premium: k.premium !== false, end: k.end !== false, birthday: k.birthday !== false },
      lead: LEADS.indexOf(Number(o.lead)) >= 0 ? Number(o.lead) : 1,
      digest: !!o.digest, at: String(o.at || ''),
    };
  }
  function readMirror() { try { return JSON.parse(localStorage.getItem(MIRROR_PREFIX + uidNow()) || 'null'); } catch (e) { return null; } }
  function readStored() { const u = currentUser(); return (u && u.data && u.data.calendarSync) || null; }
  /* การตั้งค่าที่ใช้จริง = ฝั่งที่แก้ล่าสุดระหว่าง ข้อมูลของผู้ใช้ (ไปกับ Drive/Export) กับ สำเนาในเครื่องนี้ */
  function settings() {
    const a = readStored(), b = readMirror();
    return clean(!a ? b : !b ? a : (String(b.at || '') > String(a.at || '') ? b : a));
  }
  let _writing = false;
  function writeMirror(s) { if (uidNow()) localStorage.setItem(MIRROR_PREFIX + uidNow(), JSON.stringify(s)); }
  function writeStored(s) {
    const all = readUsers(), i = all.findIndex(u => u && u.id === uidNow());
    if (i < 0) return;
    if (!all[i].data) all[i].data = {};
    all[i].data.calendarSync = s;
    _writing = true;
    try { localStorage.setItem('aia_users', JSON.stringify(all)); } finally { _writing = false; }
  }
  function saveSettings(patch) {
    const s = clean(Object.assign(settings(), patch || {}));
    s.at = nowIso();
    if (uidNow()) { writeMirror(s); writeStored(s); }
    return s;
  }
  /* สองฝั่งไม่ตรงกัน → ปรับเฉพาะฝั่งที่เก่ากว่าให้ตรง (ข้อมูลผู้ใช้ถูกเขียนทับด้วยสำเนาเก่า หรือ มีการตั้งค่าใหม่มาจากเครื่องอื่น) */
  function healSettings() {
    if (!uidNow() || !currentUser()) return;
    const a = readStored(), b = readMirror();
    if (!a && !b) return;
    const s = settings(), want = JSON.stringify(s);
    if (!b || JSON.stringify(clean(b)) !== want) writeMirror(s);
    if (!a || JSON.stringify(clean(a)) !== want) writeStored(s);
  }

  const STATE0 = { lastSyncAt: '', count: 0, sig: '', day: '' };
  function loadState() { try { return Object.assign({}, STATE0, JSON.parse(localStorage.getItem(STATE_PREFIX + uidNow()) || '{}')); } catch (e) { return Object.assign({}, STATE0); } }
  function saveState(s) { if (uidNow()) localStorage.setItem(STATE_PREFIX + uidNow(), JSON.stringify(s)); }
  function clearState() { localStorage.removeItem(STATE_PREFIX + uidNow()); }

  /* ═══════════════ รายการที่ควรอยู่ในปฏิทิน (ฟังก์ชันล้วน — ทดสอบได้) ═══════════════ */
  function hash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0; return h.toString(36) + ':' + str.length; }
  /* กิจกรรมทั้งวันนับการเตือนถอยจาก 00:00 น. ของวันนั้น: ก่อน 1 วัน เวลา 09:00 น. = 15 ชั่วโมง = 900 นาที (ค่าเดียวกับแอปสรุปกรมธรรม์ของสำนักงาน) */
  function leadMinutes(days) { return days * 1440 - 540; }
  function wrap(kind, key, body) {
    const sig = hash(JSON.stringify(body));
    body.extendedProperties = { private: { mmApp: '1', mmKey: key, mmSig: sig } };
    return { kind: kind, key: key, sig: sig, body: body };
  }
  /* คืน [{ kind, key, sig, body }] — body = กิจกรรมของ Google Calendar พร้อมส่ง · kind: premium | end | birthday | digest | renew */
  function buildDesired(s, today) {
    const C = window.CALC;
    const u = currentUser();
    const clients = (u && u.data && Array.isArray(u.data.clients)) ? u.data.clients : [];
    const days = C.REMIND_DAYS || 60;
    const opts = { today: today, days: days, kinds: s.kinds };
    const popup = { useDefault: false, overrides: [{ method: 'popup', minutes: leadMinutes(s.lead) }] };
    const out = C.reminderItems(clients, opts).map(it => wrap(it.kind, it.key, {
      summary: it.title,
      description: (it.policy ? 'กรมธรรม์: ' + it.policy + '\n' : '') + FOOT,
      start: { date: it.date }, end: { date: C.sumAddDays(it.date, 1) },
      transparency: 'transparent', reminders: popup,
    }));
    /* อีเมลสรุปรายสัปดาห์: กิจกรรมเช้าวันจันทร์ 07:00 น. ที่ตั้งการเตือนแบบอีเมลไว้ → Google เป็นผู้ส่งอีเมลเอง */
    if (s.digest) C.reminderDigests(clients, opts).forEach(d => out.push(wrap('digest', d.key, {
      summary: 'Money Match · ' + d.title,
      description: d.lines.join('\n') + '\n\n' + DIGEST_FOOT,
      start: { dateTime: d.date + 'T07:00:00' + TZ_OFFSET, timeZone: TZ }, end: { dateTime: d.date + 'T07:15:00' + TZ_OFFSET, timeZone: TZ },
      transparency: 'transparent',
      reminders: { useDefault: false, overrides: [{ method: 'email', minutes: 0 }, { method: 'popup', minutes: 0 }] },
    })));
    /* กันรายการหมดเงียบ ๆ: วันจันทร์ของสัปดาห์ที่ 7 นับจากวันนี้ มีรายการชวนเปิดแอปมาอัปเดต (ขยับสัปดาห์ละครั้ง — อัปเดตสม่ำเสมอจะไม่มีวันถึง) */
    const far = C.sumAddDays(today, days - 10);
    const wd = new Date(Number(far.slice(0, 4)), Number(far.slice(5, 7)) - 1, Number(far.slice(8, 10))).getDay();
    const nudge = C.sumAddDays(far, -((wd + 6) % 7));
    out.push(wrap('renew', 'renew:' + nudge, {
      summary: '[Money Match] เปิดแอปเพื่ออัปเดตรายการแจ้งเตือน',
      description: 'รายการแจ้งเตือนในปฏิทินนี้ถูกเตรียมไว้ล่วงหน้าประมาณ ' + days + ' วันนับจากครั้งที่อัปเดตล่าสุด — เปิดแอป Money Match แล้วกด “อัปเดตปฏิทิน” ที่หน้าแรก เพื่อเพิ่มรายการของช่วงถัดไป',
      start: { date: nudge }, end: { date: C.sumAddDays(nudge, 1) },
      transparency: 'transparent', reminders: popup,
    }));
    return out;
  }
  function sigOf(desired, calId) { return hash(String(calId || '') + '|' + desired.map(d => d.key + '=' + d.sig).join('|')); }
  function reminderCount(desired) { return desired.filter(d => d.kind !== 'digest' && d.kind !== 'renew').length; }
  /* ข้อมูลหรือการตั้งค่าในแอปต่างจากที่เขียนลงปฏิทินครั้งล่าสุดหรือไม่ (เทียบในเครื่อง ไม่ติดต่อ Google)
     เทียบรายการ "ของวันที่อัปเดตครั้งล่าสุด" กับที่คำนวณได้ตอนนี้สำหรับวันเดียวกันนั้น → วันผ่านไปเฉย ๆ ไม่นับว่าเปลี่ยน (ไม่เตือนให้กดอัปเดตโดยไม่จำเป็น)
     ยังไม่เคยเขียนจากเครื่องนี้ = true · บอกไม่ได้ (หน้านี้ไม่มี calc.js) = false */
  function isStale() {
    const C = window.CALC;
    if (!C || !C.reminderItems || !currentUser()) return false;
    const s = settings(), st = loadState();
    if (!s.on) return false;
    if (!st.lastSyncAt) return true;
    return st.sig !== sigOf(buildDesired(s, st.day || todayIso()), s.calendarId);
  }
  /* ควรเขียนปฏิทินเองตอนนี้ไหม (ใช้เมื่อมีสิทธิ์ค้างอยู่): ข้อมูลเปลี่ยน หรือ ขึ้นวันใหม่ — ช่วง 60 วันเลื่อน มีรายการท้ายช่วงเข้ามา */
  function needsSync() {
    const C = window.CALC;
    if (!C || !C.reminderItems || !currentUser() || !settings().on) return false;
    return isStale() || loadState().day !== todayIso();
  }

  /* ═══════════════ สิทธิ์ปฏิทิน (token) ═══════════════ */
  class CalError extends Error { constructor(code, detail) { super(code); this.code = code; this.detail = detail || ''; } }
  /* สิทธิ์ผูกกับผู้ใช้ที่กดอนุญาต (uid) และมีวันหมดอายุ · ของจริงอยู่ใน sessionStorage ของแท็บ
     _memToken = สิทธิ์ปลอมของชุดทดสอบ เก็บในหน่วยความจำของหน้านี้เท่านั้น — หน้าอื่นที่เปิดค้างอยู่ (iframe) จะไม่หยิบไปใช้ติดต่อ Google จริง */
  let _memToken = null;
  const tokenOk = t => !!(t && t.token && t.uid === uidNow() && t.exp > Date.now() + 30000);
  function readToken() {
    if (_memToken) return tokenOk(_memToken) ? _memToken : null;
    try { const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null'); return tokenOk(t) ? t : null; }
    catch (e) { return null; }
  }
  function saveToken(token, ttlSec) {
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ uid: uidNow(), token: token, exp: Date.now() + Math.max(120, (ttlSec || 3500) - 60) * 1000 }));
  }
  function clearToken() { _memToken = null; sessionStorage.removeItem(TOKEN_KEY); }
  const gisReady = () => !!(window.google && google.accounts && google.accounts.oauth2);
  const GIS_URL = 'https://accounts.google.com/gsi/client';
  let _gisSrc = GIS_URL, _gisLoading = null;
  function loadGis() {
    if (gisReady()) return Promise.resolve();
    if (_gisLoading) return _gisLoading;
    _gisLoading = new Promise((res, rej) => {
      const add = () => {
        const s = document.createElement('script');
        /* โหลดไม่สำเร็จ (เช่น เน็ตหลุดตอนเปิดหน้า) → เอาแท็กออก ครั้งถัดไปที่ผู้ใช้กดปุ่มจะได้ลองโหลดใหม่ ไม่ค้างรอแท็กที่เสียไปแล้ว */
        const fail = () => { s.remove(); _gisLoading = null; rej(new CalError('gis_load_failed')); };
        s.src = _gisSrc; s.async = true;
        s.onload = () => (gisReady() ? res() : fail()); s.onerror = fail;
        document.head.appendChild(s);
      };
      const other = Array.from(document.scripts).some(x => (x.getAttribute('src') || '').indexOf(_gisSrc) === 0);
      if (!other) return add();
      /* มีแท็กของสคริปต์ตัวเดียวกันอยู่แล้ว (drive-sync.js กำลังโหลด) → รอ 2 วินาที · ยังไม่พร้อม (แท็กนั้นโหลดไม่สำเร็จ) จึงโหลดเอง */
      let n = 0;
      const t = setInterval(() => { if (gisReady()) { clearInterval(t); res(); } else if (++n >= 20) { clearInterval(t); add(); } }, 100);
    });
    return _gisLoading;
  }
  /* เปิดหน้าต่างของ Google (ต้องมาจากการกดของผู้ใช้) — ครั้งแรกถามสิทธิ์ปฏิทิน ครั้งต่อไปหน้าต่างเปิดแล้วปิดเอง
     include_granted_scopes: false → token นี้ใช้ได้กับปฏิทินของแอปเท่านั้น (ไม่พ่วงสิทธิ์ Drive ที่เคยให้ไว้) */
  function gisToken() {
    if (!CFG.clientId) return Promise.reject(new CalError('no_client_id'));
    return loadGis().then(() => new Promise((resolve, reject) => {
      const hint = settings().account || localStorage.getItem(HINT_KEY) || '';
      const client = google.accounts.oauth2.initTokenClient({
        client_id: CFG.clientId, scope: SCOPE, prompt: '', include_granted_scopes: false,
        callback: resp => {
          if (!resp || !resp.access_token) return reject(new CalError('gis_' + ((resp && resp.error) || 'unknown'), resp && resp.error_description));
          if (resp.scope && String(resp.scope).split(/\s+/).indexOf(SCOPE) < 0) return reject(new CalError('scope_denied'));
          saveToken(resp.access_token, Number(resp.expires_in) || 3500);
          resolve(resp.access_token);
        },
        error_callback: err => reject(new CalError('gis_' + ((err && err.type) || 'error'), err && err.message)),
      });
      const req = { prompt: '' };
      if (hint) req.login_hint = hint;
      client.requestAccessToken(req);
    }));
  }
  let _tokenProvider = gisToken;

  /* ═══════════════ Google Calendar REST (เปลี่ยนเป็นของปลอมได้ตอนทดสอบ) ═══════════════ */
  let _sleep = ms => new Promise(r => setTimeout(r, ms));
  const isGone = e => !!e && (e.code === 'http_404' || e.code === 'http_410');
  const isRate = e => !!e && (e.code === 'http_429' || /^http_5\d\d$/.test(e.code || '') ||
    (e.code === 'http_403' && /rateLimitExceeded|userRateLimitExceeded/i.test(e.detail || '')));
  async function api(path, opts) {
    const t = readToken();
    if (!t) throw new CalError('no_token');
    const o = Object.assign({}, opts || {});
    o.headers = Object.assign({ Authorization: 'Bearer ' + t.token }, o.body ? { 'Content-Type': 'application/json; charset=UTF-8' } : {}, o.headers || {});
    const res = await fetch(API + path, o);
    if (res.status === 401) { clearToken(); throw new CalError('unauthorized'); }
    if (!res.ok) { let txt = ''; try { txt = await res.text(); } catch (e) {} throw new CalError('http_' + res.status, txt.slice(0, 400)); }
    return res;
  }
  /* Google จำกัดความถี่ (403 rateLimitExceeded / 429) หรือขัดข้องชั่วคราว (5xx) → รอแล้วลองใหม่ 1 · 2 · 4 · 8 วินาที */
  async function retrying(fn) {
    for (let i = 0; ; i++) {
      try { return await fn(); }
      catch (e) {
        if (!isRate(e) || i >= 4) throw e;
        await _sleep(1000 * Math.pow(2, i) + Math.floor(Math.random() * 300));
      }
    }
  }
  const enc = encodeURIComponent;
  const realTransport = {
    /* กิจกรรมของแอป (mmApp=1) ที่ยังไม่จบก่อน timeMin → [{ id, key, sig }] · ปฏิทินไม่อยู่แล้ว = โยน http_404/410 */
    listEvents: async (calId, timeMin) => {
      const out = [];
      let page = '';
      do {
        const q = 'privateExtendedProperty=' + enc('mmApp=1') + '&timeMin=' + enc(timeMin) + '&maxResults=2500&showDeleted=false' +
          '&fields=' + enc('nextPageToken,items(id,extendedProperties/private)') + (page ? '&pageToken=' + enc(page) : '');
        const j = await (await api('/calendars/' + enc(calId) + '/events?' + q)).json();
        (j.items || []).forEach(ev => {
          const p = (ev.extendedProperties && ev.extendedProperties.private) || {};
          out.push({ id: ev.id, key: p.mmKey || '', sig: p.mmSig || '' });
        });
        page = j.nextPageToken || '';
      } while (page);
      return out;
    },
    createCalendar: async (name, description) =>
      (await api('/calendars', { method: 'POST', body: JSON.stringify({ summary: name, description: description, timeZone: TZ }) })).json(),
    showCalendar: async calId => {
      await api('/users/me/calendarList/' + enc(calId) + '?fields=id', { method: 'PATCH', body: JSON.stringify({ selected: true }) });
    },
    /* คืน true = ลบแล้ว · false = ไม่พบปฏิทินนี้ในบัญชีที่ใช้ (ถูกลบไปก่อนแล้ว หรือเป็นของบัญชี Google อื่น) */
    deleteCalendar: async calId => {
      try { await api('/calendars/' + enc(calId), { method: 'DELETE' }); return true; }
      catch (e) { if (isGone(e)) return false; throw e; }
    },
    insertEvent: async (calId, body) =>
      (await api('/calendars/' + enc(calId) + '/events?fields=' + enc('id,creator/email'), { method: 'POST', body: JSON.stringify(body) })).json(),
    patchEvent: async (calId, id, body) => {
      await api('/calendars/' + enc(calId) + '/events/' + enc(id) + '?fields=id', { method: 'PATCH', body: JSON.stringify(body) });
    },
    deleteEvent: async (calId, id) => {
      try { await api('/calendars/' + enc(calId) + '/events/' + enc(id), { method: 'DELETE' }); }
      catch (e) { if (!isGone(e)) throw e; }
    },
  };
  let transport = realTransport;

  /* ═══════════════ สถานะ ═══════════════ */
  let _status = { state: 'idle', msg: '' };       /* idle | syncing | error — เปิด/ปิดอ่านจาก settings().on */
  let _busy = false, _progress = null, _open = false, _confirm = false, _changeTimer = null, _renderTimer = null, _setTimer = null, _suspended = false;
  const listeners = [];
  function setStatus(state, extra) {
    _status = Object.assign({ state: state, msg: '' }, extra || {});
    listeners.forEach(fn => { try { fn(_status); } catch (e) {} });
    render();
  }
  function errorText(e) {
    const code = (e && e.code) || '';
    const detail = (e && e.detail) || '';
    if (code === 'no_client_id') return 'ยังไม่ได้ตั้งค่า Client ID ใน drive-config.js';
    if (code === 'no_calc') return 'หน้านี้คำนวณรายการแจ้งเตือนไม่ได้ — เปิดจากหน้าแรก';
    if (code === 'unauthorized' || code === 'no_token') return 'สิทธิ์ปฏิทินหมดอายุ — กดปุ่มอีกครั้งเพื่อขอสิทธิ์ใหม่';
    if (code === 'calendar_missing') return 'ไม่พบปฏิทินของแอปในบัญชี Google นี้ — กด “อัปเดตปฏิทิน” เพื่อสร้างใหม่';
    if (code === 'scope_denied' || code === 'gis_access_denied') return 'ยังไม่ได้อนุญาตสิทธิ์ปฏิทิน';
    if (/^gis_popup/.test(code)) return 'หน้าต่างของ Google ถูกบล็อกหรือถูกปิดไปก่อน — อนุญาต popup แล้วกดใหม่';
    if (code === 'gis_load_failed') return 'โหลดสคริปต์ของ Google ไม่ได้ (ไม่มีเน็ต?)';
    if (/accessNotConfigured|has not been used|is disabled/i.test(detail)) return 'ยังไม่ได้เปิด Google Calendar API ในโปรเจกต์ Google Cloud ของแอป';
    if (/insufficient|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(detail)) return 'สิทธิ์ที่ได้ไม่ครอบคลุมปฏิทิน — กดอนุญาตใหม่อีกครั้ง';
    if (isRate(e)) return 'Google จำกัดความถี่ชั่วคราว — รอสักครู่แล้วกดปุ่มอีกครั้ง';
    if (/^http_/.test(code)) return 'Google Calendar ตอบกลับ ' + code.replace(/^http_/, '') + (detail ? ' · ' + detail.slice(0, 120) : '');
    if (e && e.message && /fetch|network/i.test(e.message)) return 'ติดต่อ Google Calendar ไม่ได้ (ตรวจอินเทอร์เน็ต)';
    return (e && (e.message || String(e))) || 'ไม่ทราบสาเหตุ';
  }

  /* ═══════════════ เขียนปฏิทินให้ตรงกับข้อมูล ═══════════════ */
  async function runSync(opts) {
    const C = window.CALC;
    if (!C || !C.reminderItems) throw new CalError('no_calc');
    const today = todayIso();
    let s = settings();
    const desired = buildDesired(s, today);
    let calId = s.calendarId, existing = null, recreated = false;
    setStatus('syncing', { msg: 'กำลังอ่านปฏิทิน…' });
    if (calId) {
      try { existing = await retrying(() => transport.listEvents(calId, today + 'T00:00:00' + TZ_OFFSET)); }
      catch (e) {
        if (!isGone(e)) throw e;
        /* ปฏิทินหาย (ผู้ใช้ลบเองใน Google หรือกำลังใช้บัญชี Google อื่น) → สร้างใหม่เฉพาะเมื่อผู้ใช้กดเอง */
        if (!opts.interactive) throw new CalError('calendar_missing');
        recreated = true; calId = '';
      }
    }
    if (!calId) {
      setStatus('syncing', { msg: 'กำลังสร้างปฏิทิน “' + CAL_NAME + '”…' });
      const cal = await retrying(() => transport.createCalendar(CAL_NAME, CAL_DESC));
      if (!cal || !cal.id) throw new CalError('bad_response');
      calId = cal.id; existing = [];
      s = saveSettings({ calendarId: calId, account: recreated ? '' : s.account });   /* จำรหัสทันที — ถ้าขั้นถัดไปสะดุด ครั้งหน้าใช้ปฏิทินเดิม */
      /* ให้ปฏิทินใหม่ถูกติ๊กแสดงในรายชื่อปฏิทินของผู้ใช้ (ปฏิทินที่ไม่ถูกเลือกแสดงจะไม่เห็นรายการ) — ทำไม่สำเร็จก็ไปต่อ ผู้ใช้ติ๊กเองได้ */
      try { if (transport.showCalendar) await transport.showCalendar(calId); } catch (e) {}
    }
    const have = {}, extra = [], wanted = {};
    existing.forEach(ev => { if (!ev.key) return; if (have[ev.key]) extra.push(ev); else have[ev.key] = ev; });
    desired.forEach(d => { wanted[d.key] = 1; });
    const del = existing.filter(ev => ev.key && !wanted[ev.key]).concat(extra);
    const upd = desired.filter(d => have[d.key] && have[d.key].sig !== d.sig);
    const add = desired.filter(d => !have[d.key]);
    const total = del.length + upd.length + add.length;
    let done = 0, account = s.account;
    const step = () => { done++; _progress = { done: done, total: total }; render(); };
    _progress = { done: 0, total: total };
    setStatus('syncing');
    for (const ev of del) { await retrying(() => transport.deleteEvent(calId, ev.id)); step(); }
    for (const d of upd) { await retrying(() => transport.patchEvent(calId, have[d.key].id, d.body)); step(); }
    for (const d of add) {
      const r = await retrying(() => transport.insertEvent(calId, d.body));
      if (!account && r && r.creator && r.creator.email) account = String(r.creator.email);
      step();
    }
    if (account && account !== s.account) saveSettings({ account: account });
    const count = reminderCount(desired);
    saveState({ lastSyncAt: nowIso(), count: count, sig: sigOf(desired, calId), day: today });
    return { added: add.length, updated: upd.length, removed: del.length, total: desired.length, count: count, recreated: recreated, calendarId: calId };
  }
  /* อัปเดตปฏิทิน — opts.interactive = มาจากการกดของผู้ใช้ (ขอสิทธิ์ใหม่ได้ · ปฏิทินหายสร้างใหม่ได้ · เทียบกับปฏิทินจริงเสมอ)
     ไม่ใช่ interactive = ทำเมื่อมีสิทธิ์ค้างอยู่ และ (ข้อมูลต่างจากครั้งล่าสุด หรือ ขึ้นวันใหม่) เท่านั้น · คืนผล หรือ null เมื่อไม่ได้ทำ/ไม่สำเร็จ */
  async function sync(opts) {
    opts = opts || {};
    if (!enabled() || _busy || !uidNow()) return null;
    if (!settings().on) return null;
    if (!opts.interactive && (!readToken() || !needsSync())) return null;
    _busy = true;
    try {
      if (!readToken()) { setStatus('syncing', { msg: 'รอการอนุญาตจาก Google…' }); await _tokenProvider(); }
      const r = await runSync(opts);
      _busy = false; _progress = null;
      setStatus('idle', { result: r });
      if (opts.interactive) {
        const n = r.added + r.updated + r.removed;
        toast(r.recreated ? 'สร้างปฏิทิน “' + CAL_NAME + '” ใหม่ในบัญชี Google นี้ และเขียน ' + r.count + ' รายการแล้ว — ถ้าเคยเปิดไว้กับบัญชี Google อื่น ปฏิทินเดิมยังอยู่ในบัญชีนั้น ลบเองได้ใน Google Calendar'
          : n ? 'อัปเดตปฏิทินแล้ว — เพิ่ม ' + r.added + ' · แก้ ' + r.updated + ' · ลบ ' + r.removed + ' รายการ'
          : 'ปฏิทินตรงกับข้อมูลในแอปอยู่แล้ว');
      }
      return r;
    } catch (e) {
      _busy = false; _progress = null;
      setStatus('error', { msg: errorText(e) + (isRate(e) ? ' (รายการที่เขียนไปแล้วไม่หาย)' : ''), code: e && e.code });
      return null;
    }
  }
  /* ปุ่ม "อนุญาตและเปิดการแจ้งเตือน" */
  async function enable() {
    if (!enabled() || _busy || !uidNow()) return null;
    _busy = true; _confirm = false;
    try {
      if (!window.CALC || !CALC.reminderItems) throw new CalError('no_calc');
      if (!readToken()) { setStatus('syncing', { msg: 'รอการอนุญาตจาก Google…' }); await _tokenProvider(); }
      saveSettings({ on: true });
      const r = await runSync({ interactive: true });
      _busy = false; _progress = null;
      setStatus('idle', { result: r });
      toast('เปิดการแจ้งเตือนแล้ว — เขียน ' + r.count + ' รายการลงปฏิทิน “' + CAL_NAME + '” ใน Google Calendar ของคุณ');
      return r;
    } catch (e) {
      _busy = false; _progress = null;
      setStatus('error', { msg: (settings().on ? 'เปิดแล้ว แต่ยังเขียนปฏิทินไม่ครบ: ' : 'ยังไม่ได้เปิดการแจ้งเตือน: ') + errorText(e), code: e && e.code });
      return null;
    }
  }
  /* ปุ่ม "ยกเลิกการแจ้งเตือน" — ปิดทันที (หยุดเขียน) แล้วลบปฏิทินของแอปออกจาก Google · ลบไม่สำเร็จ = จำรหัสปฏิทินไว้ให้กดลบอีกครั้ง */
  async function disable() {
    if (!enabled() || _busy || !uidNow()) return null;
    _busy = true; _confirm = false; _open = false;
    clearTimeout(_changeTimer); clearTimeout(_setTimer);
    try {
      const s = saveSettings({ on: false });
      let found = true;
      if (s.calendarId) {
        setStatus('syncing', { msg: 'กำลังลบปฏิทินออกจาก Google…' });
        if (!readToken()) await _tokenProvider();
        found = await retrying(() => transport.deleteCalendar(s.calendarId));
      }
      saveSettings({ calendarId: '', account: '' });
      clearState(); clearToken();
      _busy = false; _progress = null;
      setStatus('idle');
      toast(found ? 'ยกเลิกการแจ้งเตือนแล้ว — ลบปฏิทิน “' + CAL_NAME + '” ออกจาก Google Calendar ของคุณแล้ว'
        : 'ยกเลิกการแจ้งเตือนแล้ว — ไม่พบปฏิทินของแอปในบัญชี Google ที่เลือก (ถ้าเคยเปิดไว้กับบัญชีอื่น ให้ลบปฏิทิน “' + CAL_NAME + '” ในบัญชีนั้นเอง)');
      return { removed: found };
    } catch (e) {
      _busy = false; _progress = null;
      setStatus('error', { msg: 'ปิดการแจ้งเตือนแล้ว แต่ยังลบปฏิทินออกจาก Google ไม่สำเร็จ: ' + errorText(e), code: e && e.code });
      return null;
    }
  }
  function updateNow() { return sync({ interactive: true, reason: 'manual' }); }

  /* ข้อมูลลูกค้าถูกเขียน (ครอบ setItem ต่อจาก storage-safe.js / drive-sync.js) → ปรับการ์ด + อัปเดตปฏิทินเองถ้าสิทธิ์ยังไม่หมดอายุ */
  function onDataChanged() {
    if (_writing || _suspended) return;
    clearTimeout(_renderTimer);
    _renderTimer = setTimeout(() => { if (!_busy) render(); }, RENDER_MS);
    clearTimeout(_changeTimer);
    /* กำลังเขียนปฏิทินอยู่ → รอรอบถัดไป (การแก้ไขระหว่างที่กำลังเขียนจะไม่ตกหล่น) */
    const run = () => { if (_busy) { _changeTimer = setTimeout(run, CHANGE_MS); return; } sync({ reason: 'change' }); };
    _changeTimer = setTimeout(run, CHANGE_MS);
  }
  let _hooked = false;
  function installHook() {
    if (_hooked) return;
    _hooked = true;
    const prev = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      const r = prev.call(this, k, v);
      if (k === 'aia_users' && this === window.localStorage) { try { onDataChanged(); } catch (e) {} }
      return r;
    };
  }

  /* ═══════════════ หน้าจอ: การ์ดในหน้าแรก (#calendar-sync-card) ═══════════════ */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function fmtWhen(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.getDate() + ' ' + TH_MONTHS[d.getMonth()] + ' ' + (d.getFullYear() + 543) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ' น.';
  }
  const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  function fmtDay(iso) { const m = DAY_RE.exec(iso || ''); return m ? Number(m[3]) + ' ' + TH_MONTHS[Number(m[2]) - 1] + ' ' + (Number(m[1]) + 543) : ''; }
  /* จำนวนวันจากวันที่ iso ถึงวันนี้ (ตามวันที่ของเครื่อง) */
  function daysSince(iso) {
    const m = DAY_RE.exec(iso || '');
    if (!m) return 0;
    const now = new Date();
    return Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) / 86400000);
  }
  function toast(msg) {
    if (typeof window.showToast === 'function') { try { window.showToast(msg); return; } catch (e) {} }
    const t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;background:#1B2A5E;color:#fff;padding:10px 18px;border-radius:999px;font:600 .85rem "IBM Plex Sans Thai",sans-serif;box-shadow:0 8px 24px rgba(16,26,61,.3);max-width:calc(100vw - 32px);text-align:center';
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 6000);
  }
  function injectStyles() {
    if (document.getElementById('cal-sync-styles')) return;
    const s = document.createElement('style');
    s.id = 'cal-sync-styles';
    s.textContent = `
      .cal-sync{background:#fff;border-radius:var(--radius,16px);box-shadow:var(--shadow-sm,0 1px 3px rgba(16,26,61,.08));padding:16px 20px;margin-bottom:22px;color:#101A3D;font-family:inherit}
      .cal-sync .cs-row{display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap}
      .cal-sync .cs-ic{font-size:1.15rem;line-height:1.5;flex:none}
      .cal-sync .cs-main{flex:1;min-width:220px}
      .cal-sync .cs-title{font-weight:700;font-size:.97rem;color:#101A3D;display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .cal-sync .cs-pill{font-size:.72rem;font-weight:700;padding:2px 10px;border-radius:999px;background:#EEF1FA;color:#6C7490;white-space:nowrap}
      .cal-sync .cs-pill.on{background:#EAF3EE;color:#1F7A55}
      .cal-sync .cs-sub{font-size:.82rem;color:#6C7490;line-height:1.6;margin-top:3px}
      .cal-sync .cs-sub b{color:#39436B;font-weight:600}
      .cal-sync .cs-nb{white-space:nowrap}
      .cal-sync .cs-btns{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
      .cal-sync button{font-family:inherit;font-weight:600;font-size:.82rem;border-radius:10px;padding:8px 14px;cursor:pointer;border:1px solid #E4E7F0;background:#fff;color:#1B2A5E;line-height:1.3}
      .cal-sync button:hover:not(:disabled){border-color:#2E4CA6;color:#2E4CA6}
      .cal-sync button.primary{background:#1B2A5E;border-color:#1B2A5E;color:#fff}
      .cal-sync button.primary:hover:not(:disabled){background:#101A3D;border-color:#101A3D;color:#fff}
      .cal-sync button.danger{color:#B3261E;border-color:#EBC7C4}
      .cal-sync button.danger:hover:not(:disabled){border-color:#B3261E;color:#B3261E}
      .cal-sync button.danger-fill{background:#B3261E;border-color:#B3261E;color:#fff}
      .cal-sync button.danger-fill:hover:not(:disabled){background:#8E1E18;border-color:#8E1E18;color:#fff}
      .cal-sync button:disabled{opacity:.55;cursor:default}
      .cal-sync button:focus-visible,.cal-sync input:focus-visible,.cal-sync select:focus-visible{outline:2px solid #2E4CA6;outline-offset:2px}
      .cal-sync .cs-box{margin-top:12px;padding:10px 12px;border-radius:10px;font-size:.82rem;line-height:1.6;border:1px solid #E4E7F0;background:#F6F7FB;color:#39436B}
      .cal-sync .cs-box.warn{background:#FBF2E4;border-color:#EBD9B8;color:#8A5A12}
      .cal-sync .cs-box.err{background:#FBEAE8;border-color:#EBC7C4;color:#B3261E}
      .cal-sync .cs-box .cs-btns{margin-top:8px}
      .cal-sync .cs-note{font-size:.76rem;color:#6C7490;line-height:1.6;margin-top:10px}
      .cal-sync .cs-set{margin-top:12px;padding:12px 14px;border-radius:10px;border:1px solid #E4E7F0;background:#F6F7FB;font-size:.84rem;color:#101A3D}
      .cal-sync .cs-set-row{display:flex;gap:6px 16px;flex-wrap:wrap;align-items:center;padding:4px 0}
      .cal-sync .cs-set-row>b{font-weight:600;color:#39436B;min-width:104px}
      .cal-sync .cs-set label{display:inline-flex;gap:6px;align-items:flex-start;cursor:pointer;line-height:1.5}
      .cal-sync .cs-set input[type=checkbox]{width:16px;height:16px;margin:3px 0 0;accent-color:#1B2A5E;flex:none}
      .cal-sync .cs-set select{font:inherit;font-size:.84rem;padding:5px 8px;border-radius:6px;border:1px solid #E4E7F0;background:#fff;color:#101A3D}
      @media (max-width:600px){.cal-sync{padding:14px 14px}.cal-sync .cs-set-row>b{min-width:100%}}
      @media (pointer:coarse){.cal-sync button{min-height:38px}.cal-sync .cs-set label{padding:4px 0}.cal-sync .cs-set select{min-height:38px}}
    `;
    document.head.appendChild(s);
  }
  function cardHtml() {
    const s = settings(), st = loadState(), busy = _status.state === 'syncing';
    const dis = busy ? ' disabled' : '';
    const err = _status.state === 'error' && _status.msg ? '<div class="cs-box err" role="alert">⚠ ' + esc(_status.msg) + '</div>' : '';
    if (!s.on) {
      /* ปิดอยู่ — ถ้ายังมีรหัสปฏิทินค้าง = ยกเลิกแล้วแต่ลบปฏิทินไม่สำเร็จ */
      const left = s.calendarId && !busy ? '<div class="cs-box warn">ปิดการแจ้งเตือนแล้ว แต่ปฏิทิน “' + esc(CAL_NAME) + '” ยังอยู่ใน Google Calendar รายการเดิมจึงยังเตือนอยู่' +
        '<div class="cs-btns"><button type="button" class="danger" data-cal="off-yes">ลองลบปฏิทินอีกครั้ง</button></div></div>' : '';
      return '<div class="cs-row"><div class="cs-ic">🔔</div>' +
        '<div class="cs-main"><div class="cs-title">แจ้งเตือนในปฏิทิน Google <span class="cs-pill">ปิดอยู่</span></div>' +
        '<div class="cs-sub">' + (busy ? esc(_status.msg || 'กำลังทำงาน…')
          : 'ให้ Google Calendar เตือนคุณล่วงหน้า (บนมือถือด้วย แม้ไม่ได้เปิดแอป): งวดชำระเบี้ย · ครบสัญญา · วันเกิดลูกค้า ในอีก 60 วันข้างหน้า — เปิดหรือยกเลิกเองได้ทุกเมื่อ') + '</div></div>' +
        '<div class="cs-btns"><button type="button" class="primary" data-cal="enable"' + dis + '>อนุญาตและเปิดการแจ้งเตือน</button></div></div>' +
        err + left +
        '<div class="cs-note">กดแล้ว Google จะถามสิทธิ์ปฏิทิน 1 ครั้ง · แอปสร้างปฏิทินแยกชื่อ “' + esc(CAL_NAME) + '” และแตะได้เฉพาะปฏิทินนั้น มองไม่เห็นนัดหมายอื่นของคุณ · ชื่อลูกค้าและยอดเบี้ยจะอยู่ในปฏิทิน Google ของคุณเอง</div>';
    }
    const stale = !busy && isStale();
    const prog = _progress && _progress.total ? 'กำลังเขียนปฏิทิน ' + _progress.done + '/' + _progress.total + ' รายการ…' : 'กำลังทำงาน…';
    /* รายการถูกเขียนไว้ถึงวันไหน = วันที่อัปเดตครั้งล่าสุด + 60 วัน */
    const C = window.CALC;
    const until = (st.lastSyncAt && st.day && C && C.sumAddDays) ? fmtDay(C.sumAddDays(st.day, C.REMIND_DAYS || 60)) : '';
    const age = st.lastSyncAt ? daysSince(st.day) : 0;
    const sub = busy ? esc(_status.msg || prog)
      : 'ปฏิทิน “' + esc(CAL_NAME) + '”' + (s.account ? ' · บัญชี <b>' + esc(s.account) + '</b>' : '') +
        (st.lastSyncAt ? ' · <span class="cs-nb">อัปเดตล่าสุด <b>' + esc(fmtWhen(st.lastSyncAt)) + '</b></span> · เขียนไว้ ' + st.count + ' รายการ' + (until ? ' <span class="cs-nb">(ถึงวันที่ ' + esc(until) + ')</span>' : '') : ' · ยังไม่ได้เขียนรายการจากเครื่องนี้');
    /* เตือนให้กดอัปเดตเฉพาะเมื่อจำเป็น: ข้อมูล/การตั้งค่าเปลี่ยนหลังอัปเดตครั้งล่าสุด · เครื่องนี้ยังไม่เคยเขียน · หรือไม่ได้อัปเดตมานาน (รายการใกล้หมด) */
    const warn = busy ? ''
      : stale ? '<div class="cs-box warn">' + (st.lastSyncAt ? 'มีข้อมูลที่เปลี่ยนหลังอัปเดตครั้งล่าสุด ยังไม่ได้ส่งเข้าปฏิทิน' : 'เครื่องนี้ยังไม่ได้เขียนรายการลงปฏิทิน') +
        ' — กด “อัปเดตปฏิทิน” (Google ให้แอปเขียนปฏิทินได้ราว 1 ชั่วโมงหลังกดแต่ละครั้ง ระหว่างนั้นแอปอัปเดตให้เอง)</div>'
      : age >= AGE_WARN_DAYS ? '<div class="cs-box warn">อัปเดตครั้งล่าสุดผ่านมา ' + age + ' วันแล้ว' + (until ? ' รายการในปฏิทินมีถึงวันที่ ' + esc(until) : '') +
        ' — กด “อัปเดตปฏิทิน” เพื่อเพิ่มรายการของช่วงถัดไป</div>' : '';
    const kind = (k, label) => '<label><input type="checkbox" data-kind="' + k + '"' + (s.kinds[k] ? ' checked' : '') + dis + '> ' + label + '</label>';
    const set = _open ? '<div class="cs-set">' +
      '<div class="cs-set-row"><b>เรื่องที่ให้เตือน</b>' + kind('premium', 'ครบกำหนดชำระเบี้ย') + kind('end', 'ครบสัญญา / ต่ออายุ') + kind('birthday', 'วันเกิดลูกค้า') + '</div>' +
      '<div class="cs-set-row"><b>เตือนล่วงหน้า</b><select data-lead aria-label="เตือนล่วงหน้ากี่วัน"' + dis + '>' +
        LEADS.map(n => '<option value="' + n + '"' + (s.lead === n ? ' selected' : '') + '>' + n + ' วัน (เวลา 09:00 น.)</option>').join('') + '</select></div>' +
      '<div class="cs-set-row"><label><input type="checkbox" data-digest' + (s.digest ? ' checked' : '') + dis + '> ส่งอีเมลสรุปรายการของสัปดาห์ ทุกเช้าวันจันทร์ 07:00 น. (Google เป็นผู้ส่ง ไปที่อีเมลของบัญชีที่เปิดปฏิทิน)</label></div>' +
      '<div class="cs-note" style="margin-top:6px">เปลี่ยนแล้วมีผลเมื่ออัปเดตปฏิทินครั้งถัดไป · ดูรายการได้ในแอป Google Calendar — ถ้าไม่เห็น ให้ติ๊กแสดงปฏิทิน “' + esc(CAL_NAME) + '” ในรายชื่อปฏิทินของแอปนั้น</div>' +
      '</div>' : '';
    const confirm = _confirm ? '<div class="cs-box warn" role="group" aria-label="ยืนยันยกเลิกการแจ้งเตือน"><span id="cs-off-msg">ยกเลิกการแจ้งเตือน? แอปจะหยุดเขียนปฏิทิน และลบปฏิทิน “' + esc(CAL_NAME) + '” พร้อมรายการทั้งหมดออกจาก Google Calendar ของคุณ (ข้อมูลในแอปไม่ถูกลบ · เปิดใหม่ได้ทุกเมื่อ)</span>' +
      '<div class="cs-btns"><button type="button" class="danger-fill" data-cal="off-yes" aria-describedby="cs-off-msg"' + dis + '>ยืนยันยกเลิก</button><button type="button" data-cal="off-no" aria-describedby="cs-off-msg"' + dis + '>ไม่ยกเลิก</button></div></div>' : '';
    return '<div class="cs-row"><div class="cs-ic">🔔</div>' +
      '<div class="cs-main"><div class="cs-title">แจ้งเตือนในปฏิทิน Google <span class="cs-pill on">เปิดอยู่</span></div>' +
      '<div class="cs-sub">' + sub + '</div></div>' +
      '<div class="cs-btns"><button type="button" class="primary" data-cal="update"' + dis + '>อัปเดตปฏิทิน</button>' +
      '<button type="button" data-cal="settings" aria-expanded="' + (_open ? 'true' : 'false') + '"' + dis + '>ตั้งค่า</button>' +
      '<button type="button" class="danger" data-cal="off"' + dis + '>ยกเลิกการแจ้งเตือน</button></div></div>' +
      err + warn + confirm + set;
  }
  function onCardClick(e) {
    const b = e.target.closest('button[data-cal]');
    if (!b || b.disabled) return;
    const act = b.dataset.cal;
    if (act === 'enable') enable();
    else if (act === 'update') updateNow();
    else if (act === 'settings') { _open = !_open; _confirm = false; render(); }
    /* ถามยืนยัน: ย้ายโฟกัสไปที่ "ไม่ยกเลิก" (ตัวเลือกที่ไม่ลบอะไร) — ผู้ใช้คีย์บอร์ด/โปรแกรมอ่านจอได้ยินคำถามทันที */
    else if (act === 'off') { _confirm = true; render(); focusIn(e.currentTarget, '[data-cal="off-no"]'); }
    else if (act === 'off-no') { _confirm = false; render(); focusIn(e.currentTarget, '[data-cal="off"]'); }
    else if (act === 'off-yes') disable();
  }
  function focusIn(box, sel) { const el = box && box.querySelector(sel); if (el && !el.disabled) { try { el.focus({ preventScroll: true }); } catch (err) {} } }
  function onCardChange(e) {
    const box = e.currentTarget;
    if (!e.target.matches('input[data-kind],select[data-lead],input[data-digest]')) return;
    const kinds = {};
    box.querySelectorAll('input[data-kind]').forEach(i => { kinds[i.dataset.kind] = i.checked; });
    const sel = box.querySelector('select[data-lead]'), dg = box.querySelector('input[data-digest]');
    saveSettings({ kinds: kinds, lead: sel ? Number(sel.value) : 1, digest: !!(dg && dg.checked) });
    /* สิทธิ์ยังไม่หมดอายุ → เขียนปฏิทินให้เลย · หมดแล้ว → การ์ดขึ้นบรรทัดให้กด "อัปเดตปฏิทิน" (ไม่เปิดหน้าต่าง Google จากการติ๊ก) */
    clearTimeout(_setTimer);
    _setTimer = setTimeout(() => { if (readToken()) sync({ reason: 'settings' }).then(r => { if (!r) render(); }); else render(); }, 700);
  }
  function render() {
    const box = document.getElementById('calendar-sync-card');
    if (!box) return;
    if (!enabled() || !uidNow()) { box.style.display = 'none'; box.innerHTML = ''; return; }
    injectStyles();
    if (!box._calBound) { box._calBound = true; box.addEventListener('click', onCardClick); box.addEventListener('change', onCardChange); }
    /* วาดใหม่แล้วคืนโฟกัสให้ปุ่ม/ช่องเดิม (ผู้ใช้คีย์บอร์ดไม่หลุดตำแหน่ง) */
    const act = document.activeElement, inside = act && box.contains(act);
    const mark = !inside ? '' : act.dataset.cal ? '[data-cal="' + act.dataset.cal + '"]' : act.dataset.kind ? '[data-kind="' + act.dataset.kind + '"]'
      : act.hasAttribute('data-lead') ? '[data-lead]' : act.hasAttribute('data-digest') ? '[data-digest]' : '';
    box.style.display = '';
    box.className = 'cal-sync';
    box.innerHTML = cardHtml();
    if (mark) { const el = box.querySelector(mark); if (el && !el.disabled) { try { el.focus({ preventScroll: true }); } catch (e) {} } }
  }

  /* ═══════════════ เริ่มทำงาน ═══════════════ */
  function onReady(fn) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true }); else fn(); }
  function init() {
    if (!enabled()) return;   /* ปิดใช้ใน drive-config.js → เงียบทั้งหมด (ไม่ครอบ setItem ไม่แสดงการ์ด) */
    installHook();
    onReady(() => {
      try { healSettings(); } catch (e) {}
      render();
      /* หน้าที่มีการ์ด: โหลดสคริปต์ของ Google ไว้ก่อน — ตอนกดปุ่ม หน้าต่างของ Google จะเปิดได้ทันทีในจังหวะเดียวกับการกด (ไม่ถูกบล็อก) */
      if (document.getElementById('calendar-sync-card')) setTimeout(() => { loadGis().catch(() => {}); }, 1500);
      setTimeout(() => { sync({ reason: 'load' }); }, LOAD_MS);
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || _suspended) return;
      if (!_busy) render();
      sync({ reason: 'visible' });
    });
  }

  window.CalendarSync = {
    enable, disable, sync, updateNow, render, enabled, settings, errorText,
    status: () => _status, state: loadState, isStale, needsSync, onStatus: fn => listeners.push(fn),
    SCOPE: SCOPE, CAL_NAME: CAL_NAME,
    _test: {
      buildDesired, sigOf, leadMinutes, hash, saveSettings, healSettings, readMirror, cardHtml, realTransport, api,
      setTransport(t) { transport = t || realTransport; },
      setTokenProvider(fn) { _tokenProvider = fn || gisToken; },
      /* setToken = สิทธิ์ปลอมในหน่วยความจำ (ไม่ลง sessionStorage) · storeToken = เก็บแบบของจริง ใช้ตรวจการผูกกับผู้ใช้ แล้วต้องลบทันที */
      setToken(tok) { if (tok) _memToken = { uid: uidNow(), token: tok, exp: Date.now() + 3600000 }; else clearToken(); },
      storeToken(tok) { _memToken = null; saveToken(tok, 3600); },
      /* ตรวจการโหลดสคริปต์ของ Google โดยไม่ติดต่อ Google: ชี้ไปที่ไฟล์ทดสอบแทน (ไม่ส่งค่า = กลับไปใช้ของจริง) */
      loadGis, setGisSrc(src) { _gisSrc = src || GIS_URL; _gisLoading = null; },
      hasToken() { return !!readToken(); },
      setSleep(fn) { _sleep = fn || (ms => new Promise(r => setTimeout(r, ms))); },
      setConfig(c) { Object.assign(CFG, c || {}); },
      /* ชุดทดสอบ: พักการอัปเดตเองตามการเขียนข้อมูล / การกลับมาเปิดแท็บ (การเรียก sync · enable · disable ตรง ๆ ยังทำงาน) */
      suspend(on) { _suspended = !!on; clearTimeout(_changeTimer); clearTimeout(_renderTimer); clearTimeout(_setTimer); },
      ui(o) { o = o || {}; if ('open' in o) _open = !!o.open; if ('confirm' in o) _confirm = !!o.confirm; render(); },
      setStatus(state, extra) { setStatus(state, extra); },
      reset() { clearState(); clearToken(); localStorage.removeItem(MIRROR_PREFIX + uidNow()); _status = { state: 'idle', msg: '' }; _busy = false; _progress = null; _open = false; _confirm = false; },
    },
  };
  init();
})();
