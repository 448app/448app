/* office-import.js — นำเข้าข้อมูลจากแอป "สรุปกรมธรรม์" ของสำนักงาน เข้า Money Match (ปุ่มในหน้ารายชื่อลูกค้า)
   ─────────────────────────────────────────────────────────────────
   ที่มา     แอปเดิม (Google Apps Script) เก็บข้อมูลเป็น Google Sheet "ฐานข้อมูลกรมธรรม์ - <ชื่อตัวแทน>" ใน Drive ของตัวแทน
            ชีต "ลูกค้า" · "กรมธรรม์" · "ความคุ้มครอง" — หัวคอลัมน์ภาษาไทย (TABLES ใน Code.gs ของแอปเดิม)
   วิธีใช้   ดาวน์โหลดชีตนั้นเป็น .xlsx (ไฟล์ › ดาวน์โหลด › Microsoft Excel) แล้วเลือกไฟล์ในหน้าต่างนำเข้า
            ไฟล์ถูกอ่านในเบราว์เซอร์เท่านั้น ไม่ส่งออกไปที่ใด · ไม่ใช้ไลบรารีภายนอก (.xlsx = ZIP + XML)
   ขั้นตอน   readXlsx → parseBook (ตารางของแอปเดิม) → convert (ลูกค้า/กรมธรรม์แบบ Money Match)
            → plan (เทียบกับข้อมูลที่มีอยู่: ใหม่ / มีอยู่แล้ว) → ผู้ใช้ตรวจ → apply → undo ได้จนกว่าจะปิดหน้าต่าง
   หลักการ   1) เพิ่มอย่างเดียว — ไม่แก้ทับและไม่ลบข้อมูลที่มีอยู่ (ลูกค้าที่มีอยู่แล้ว: เติมเฉพาะช่องที่ยังว่าง + เพิ่มกรมธรรม์ที่ยังไม่มี)
            2) นำเข้าซ้ำได้ ไม่เกิดรายการซ้ำ: จำรหัสของแอปเดิมไว้ที่ srcId · ไม่มีรหัส เทียบชื่อลูกค้า / เลขกรมธรรม์
            3) ตัวเลขในตารางสรุปของ Money Match หลังนำเข้า = ตารางของแอปเดิม ทุกคอลัมน์ (tests.html เทียบกับสูตรของแอปเดิม)
               ยกเว้นกติกาที่ตั้งใจให้ต่าง: เบี้ยสัญญาหลักของฉบับที่ชำระครบแล้วไม่นับ (calc.js หมวด 4a)
   การแปลง  แอปเดิม 1 แถวกรมธรรม์ = เบี้ยต่องวด + รายการความคุ้มครองหลายหมวด · สัญญาเพิ่มเติมที่เพิ่มแยก = อีกแถว (รหัสสัญญาหลัก)
            · เบี้ย → ต่อปี (× จำนวนงวดต่อปี) · วันสิ้นสุด → ช่อง end (ตาราง/สูตรของ Money Match ใช้เป็นวันครบสัญญา)
            · หมวด "ทุนประกัน" → เงินเอาประกัน · "เจ็บป่วยระยะสุดท้าย" และ "ทุพพลภาพ" (ไม่มีรหัส) → ช่องของสัญญาหลัก
              หมวดอื่น → สัญญาเพิ่มเติมตามชนิด (CALC.riderFromCategory) · รายการรหัสเดียวกันรวมเป็นตัวเดียว (ค่าห้อง + เหมาจ่าย · CI + มรณ/มะเร็ง)
            · แถวสัญญาเพิ่มเติม → สัญญาเพิ่มเติมของกรมธรรม์หลัก พร้อมเบี้ยต่อปีของมัน (ที่สิ้นผลแล้วไม่นำเข้า จดไว้ในหมายเหตุ)
            · แอปเดิมไม่มี "ประเภท" → เดาจากชื่อแบบ (CALC.guessPolicyType) เดาไม่ได้ = ตลอดชีพ และบอกผู้ใช้ให้ตรวจ
              PA / โรคร้ายแรง / สุขภาพ ใช้เฉพาะเมื่อแถวนั้นไม่มีทุนประกันและมียอดในหมวดของมัน (ไม่งั้นตัวเลขจะย้ายคอลัมน์)
            · สิ่งที่ Money Match ไม่มีช่อง (รายละเอียดแบบ · ระยะเวลา · ช่องทางชำระ · หมายเหตุ · หมวดอื่น ๆ · ยอดที่เป็นข้อความ · ลิงก์ไฟล์แนบ)
              → ช่อง "หมายเหตุ" ของกรมธรรม์ (p.note)
   ทดสอบ   tests.html กลุ่ม "นำเข้าจากแอปสรุปกรมธรรม์"
*/
(function () {
  'use strict';
  if (window.OfficeImport) return;

  const APP_NAME = 'แอปสรุปกรมธรรม์';
  const MAX_FILE_BYTES = 30 * 1024 * 1024;

  /* ═══════════════ 1. อ่านไฟล์ .xlsx ═══════════════ */
  const SIG_EOCD = 0x06054b50, SIG_CDIR = 0x02014b50, SIG_LOCAL = 0x04034b50;
  const BAD_FILE = 'เปิดไฟล์นี้ไม่ได้ — ต้องเป็นไฟล์ .xlsx ที่ดาวน์โหลดจาก Google Sheet ของ' + APP_NAME;

  async function inflateRaw(bytes) {
    if (typeof DecompressionStream !== 'function') {
      throw new Error('เบราว์เซอร์นี้เปิดไฟล์ .xlsx ไม่ได้ — ใช้ Chrome, Edge หรือ Safari รุ่นปัจจุบัน');
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  /** สารบัญของไฟล์ ZIP → { names, read(name) } · อ่านขนาด/ตำแหน่งจากสารบัญท้ายไฟล์ (ใช้ได้แม้ตัวเขียนไม่ใส่ขนาดไว้หน้าข้อมูล) */
  function zipOpen(buf) {
    const dv = new DataView(buf), n = buf.byteLength;
    let eocd = -1;
    for (let i = n - 22, stop = Math.max(0, n - 22 - 65535); i >= stop; i--) {
      if (dv.getUint32(i, true) === SIG_EOCD) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error(BAD_FILE);
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    if (count === 0xFFFF || off === 0xFFFFFFFF) throw new Error(BAD_FILE + ' (ไฟล์ใหญ่เกินไป)');
    const dec = new TextDecoder('utf-8');
    const entries = {};
    for (let k = 0; k < count; k++) {
      if (off + 46 > n || dv.getUint32(off, true) !== SIG_CDIR) throw new Error(BAD_FILE);
      const method = dv.getUint16(off + 10, true);
      const nameLen = dv.getUint16(off + 28, true), extraLen = dv.getUint16(off + 30, true), commentLen = dv.getUint16(off + 32, true);
      let size = dv.getUint32(off + 20, true), full = dv.getUint32(off + 24, true), local = dv.getUint32(off + 42, true);
      const name = dec.decode(new Uint8Array(buf, off + 46, nameLen));
      /* ZIP64: ค่าที่เป็น FFFFFFFF อยู่ในช่องเสริมรหัส 1 เรียง ขนาดจริง · ขนาดบีบอัด · ตำแหน่ง */
      if (size === 0xFFFFFFFF || full === 0xFFFFFFFF || local === 0xFFFFFFFF) {
        let x = off + 46 + nameLen;
        const end = x + extraLen;
        while (x + 4 <= end) {
          const id = dv.getUint16(x, true), len = dv.getUint16(x + 2, true);
          if (id === 1) {
            let y = x + 4;
            if (full === 0xFFFFFFFF) { full = Number(dv.getBigUint64(y, true)); y += 8; }
            if (size === 0xFFFFFFFF) { size = Number(dv.getBigUint64(y, true)); y += 8; }
            if (local === 0xFFFFFFFF) { local = Number(dv.getBigUint64(y, true)); }
            break;
          }
          x += 4 + len;
        }
      }
      entries[name] = { method: method, size: size, local: local };
      off += 46 + nameLen + extraLen + commentLen;
    }
    return {
      names: Object.keys(entries),
      read: async function (name) {
        const e = entries[name];
        if (!e) return null;
        if (e.local + 30 > n || dv.getUint32(e.local, true) !== SIG_LOCAL) throw new Error(BAD_FILE);
        const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
        if (start + e.size > n) throw new Error(BAD_FILE);
        const data = new Uint8Array(buf, start, e.size);
        if (e.method === 0) return data;
        if (e.method === 8) return inflateRaw(data);
        throw new Error(BAD_FILE);
      },
    };
  }

  function xmlOf(bytes) {
    const doc = new DOMParser().parseFromString(new TextDecoder('utf-8').decode(bytes), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error(BAD_FILE);
    return doc;
  }
  const tags = (node, name) => Array.from(node.getElementsByTagNameNS('*', name));
  const kids = (node, name) => Array.from(node.childNodes).filter(c => c.nodeType === 1 && c.localName === name);
  /** ข้อความของ <si>/<is>: <t> ตรง ๆ และ <t> ใน <r> (ไม่เอาคำอ่าน <rPh>) */
  function richText(node) {
    return kids(node, 't').map(t => t.textContent).join('') +
      kids(node, 'r').map(r => kids(r, 't').map(t => t.textContent).join('')).join('');
  }
  function colIndex(ref) {
    let c = 0;
    for (let i = 0; i < ref.length; i++) {
      const code = ref.charCodeAt(i);
      if (code < 65 || code > 90) break;
      c = c * 26 + (code - 64);
    }
    return c - 1;
  }

  /** ArrayBuffer ของไฟล์ .xlsx → { sheets: [{ name, rows: [[ค่าในช่อง…]…] }] } · ช่องเป็น ข้อความ / ตัวเลข / true-false (ช่องว่าง = undefined) */
  async function readXlsx(buf) {
    const zip = zipOpen(buf);
    const wbBytes = await zip.read('xl/workbook.xml');
    if (!wbBytes) throw new Error(BAD_FILE);
    const wb = xmlOf(wbBytes);
    const relBytes = await zip.read('xl/_rels/workbook.xml.rels');
    const rel = {};
    if (relBytes) tags(xmlOf(relBytes), 'Relationship').forEach(r => { rel[r.getAttribute('Id')] = r.getAttribute('Target') || ''; });
    const path = t => (t.charAt(0) === '/' ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''));
    const ssName = zip.names.find(x => /^xl\/sharedstrings\.xml$/i.test(x));
    const shared = ssName ? kids(xmlOf(await zip.read(ssName)).documentElement, 'si').map(richText) : [];

    const sheets = [];
    const defs = tags(wb, 'sheet');
    for (let i = 0; i < defs.length; i++) {
      const s = defs[i];
      const ridAttr = Array.from(s.attributes).find(a => a.localName === 'id' && a.namespaceURI);
      const target = ridAttr && rel[ridAttr.value] ? path(rel[ridAttr.value]) : 'xl/worksheets/sheet' + (i + 1) + '.xml';
      const bytes = await zip.read(target);
      const rows = [];
      if (bytes) {
        tags(xmlOf(bytes), 'row').forEach((row, ri) => {
          const r = Number(row.getAttribute('r')) || (ri + 1);
          const out = [];
          let next = 0;
          kids(row, 'c').forEach(c => {
            const ref = c.getAttribute('r');
            const ci = ref ? colIndex(ref) : next;
            next = ci + 1;
            const t = c.getAttribute('t') || 'n';
            const vEl = kids(c, 'v')[0];
            const v = vEl ? vEl.textContent : '';
            let val;
            if (t === 's') val = shared[Number(v)];
            else if (t === 'inlineStr') { const is = kids(c, 'is')[0]; val = is ? richText(is) : ''; }
            else if (t === 'str' || t === 'd') val = v;
            else if (t === 'b') val = v === '1';
            else if (t === 'e') val = '';
            else val = v === '' ? undefined : Number(v);
            if (val !== undefined && val !== '' && ci >= 0) out[ci] = val;
          });
          rows[r - 1] = out;
        });
      }
      for (let k = 0; k < rows.length; k++) if (!rows[k]) rows[k] = [];
      sheets.push({ name: s.getAttribute('name') || '', rows: rows });
    }
    return { sheets: sheets };
  }

  /* ═══════════════ 2. ตารางของแอปเดิม ═══════════════ */
  /* [key, หัวคอลัมน์ในชีต, ชนิด] — ชนิด: date วันที่ · num ตัวเลข · amt ตัวเลขหรือข้อความ · bool TRUE/FALSE · ไม่ระบุ = ข้อความ */
  const SRC = {
    customers: { sheet: 'ลูกค้า', need: ['id', 'name'], fields: [
      ['id', 'รหัสลูกค้า'], ['name', 'ชื่อ-นามสกุล'], ['nickname', 'ชื่อเล่น'], ['family', 'ครอบครัว'], ['birthDate', 'วันเกิด', 'date'],
      ['phone', 'เบอร์โทร'], ['lineId', 'LINE ID'], ['email', 'อีเมล'], ['occupation', 'อาชีพ'], ['note', 'หมายเหตุ'],
      ['radarTargets', 'ระดับแนะนำของกราฟ'], ['hideAdvice', 'ซ่อนคำแนะนำ', 'bool'],
    ] },
    policies: { sheet: 'กรมธรรม์', need: ['id', 'customerId'], fields: [
      ['id', 'รหัสกรมธรรม์'], ['customerId', 'รหัสลูกค้า'], ['parentId', 'รหัสสัญญาหลัก'], ['company', 'บริษัท'], ['policyNo', 'เลขที่กรมธรรม์'],
      ['planName', 'แบบประกัน'], ['planDetail', 'รายละเอียดแบบประกัน'], ['agentName', 'ตัวแทนที่ดูแล'],
      ['startDate', 'วันเริ่มต้น', 'date'], ['endDate', 'วันสิ้นสุด', 'date'], ['term', 'ระยะเวลา'], ['payYears', 'ชำระเบี้ย (ปี)', 'num'],
      ['premium', 'เบี้ยประกัน', 'num'], ['premiumMode', 'งวดชำระ'], ['paymentChannel', 'ช่องทางชำระ'], ['status', 'สถานะ'],
      ['inSummary', 'แสดงในสรุป', 'bool'], ['sortOrder', 'ลำดับ', 'num'], ['note', 'หมายเหตุ'], ['files', 'ไฟล์แนบ'],
    ] },
    coverages: { sheet: 'ความคุ้มครอง', need: ['policyId'], fields: [
      ['id', 'รหัสรายการ'], ['policyId', 'รหัสกรมธรรม์'], ['customerId', 'รหัสลูกค้า'], ['category', 'หมวด'],
      ['detail', 'รายละเอียดความคุ้มครอง'], ['amount', 'จำนวนเงิน', 'amt'], ['unit', 'หน่วย'], ['order', 'ลำดับ', 'num'],
    ] },
  };
  const TH_MONTH_KEYS = ['มค', 'กพ', 'มีค', 'เมย', 'พค', 'มิย', 'กค', 'สค', 'กย', 'ตค', 'พย', 'ธค'];
  const TH_MONTH_FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const TH_MONTH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

  const clean = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const pad2 = n => (n < 10 ? '0' : '') + n;
  function ymd(y, m, d) {
    if (y > 2400) y -= 543;   /* พ.ศ. → ค.ศ. */
    const t = new Date(Date.UTC(y, m - 1, d));
    if (y < 1900 || y > 2200 || t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return '';
    return y + '-' + pad2(m) + '-' + pad2(d);
  }
  /** ค่าในช่องวันที่ → 'YYYY-MM-DD' (ค.ศ.) · รับ yyyy-m-d · d/m/yyyy · "4 ธ.ค. 2562" (ปี พ.ศ. หรือ ค.ศ.) · เลขวันที่ของ Excel · อ่านไม่ได้ = '' */
  function toIso(v) {
    if (typeof v === 'number') {
      /* เลขวันที่ของ Excel / Google Sheets (ช่องที่ถูกแปลงเป็นวันที่เอง) — ปีที่เกิน 2400 คือพิมพ์เป็น พ.ศ. → ymd แปลงให้ */
      if (!(v > 366 && v < 330000)) return '';
      const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
      return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
    }
    const s = clean(v);
    let m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?:[T ].*)?$/.exec(s);
    if (m) return ymd(Number(m[1]), Number(m[2]), Number(m[3]));
    m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/.exec(s);
    if (m) {
      let y = Number(m[3]);
      if (m[3].length <= 2) y += 2500;   /* ปี พ.ศ. 2 หลักแบบตารางของสำนักงาน (11/9/61) */
      return ymd(y, Number(m[2]), Number(m[1]));
    }
    m = /^(\d{1,2})\s*([ก-๙.\s]+?)\s*(\d{4})$/.exec(s);
    if (m) {
      const key = m[2].replace(/[.\s]/g, '');
      let mo = TH_MONTH_KEYS.indexOf(key) + 1;
      if (!mo) mo = TH_MONTH_FULL.indexOf(key) + 1;
      if (mo) return ymd(Number(m[3]), mo, Number(m[1]));
    }
    return '';
  }
  function toNum(v) {
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const s = String(v == null ? '' : v).replace(/[,\s]/g, '').replace(/บาท$/, '');
    return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
  }
  const toBool = v => v === true || String(v == null ? '' : v).trim().toUpperCase() === 'TRUE';
  function thDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    return m ? Number(m[3]) + ' ' + TH_MONTH_SHORT[Number(m[2]) - 1] + ' ' + (Number(m[1]) + 543) : '';
  }
  const fmt = n => Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 });

  /** สมุดงานที่อ่านได้ → { customers, policies, coverages, missing: { ชื่อตาราง: [หัวคอลัมน์ที่ไม่มี] }, badDates } (แต่ละแถว = object ตาม key ของ SRC) */
  function parseBook(book) {
    const sheets = (book && book.sheets) || [];
    const find = name => sheets.find(s => clean(s.name) === name);
    if (!find(SRC.customers.sheet) || !find(SRC.policies.sheet)) {
      const names = sheets.map(s => '“' + clean(s.name) + '”').join(' ');
      throw new Error('ไม่พบชีต “ลูกค้า” และ “กรมธรรม์” ในไฟล์นี้ — ต้องเป็นไฟล์ที่ดาวน์โหลดจาก Google Sheet “ฐานข้อมูลกรมธรรม์ - …” ของ' + APP_NAME +
        (names ? ' (ไฟล์นี้มีชีต ' + names + ')' : ''));
    }
    const out = { missing: {}, badDates: 0 };
    Object.keys(SRC).forEach(key => {
      const def = SRC[key], sh = find(def.sheet);
      out[key] = [];
      if (!sh) { out.missing[key] = def.fields.map(f => f[1]); return; }
      /* แถวหัวตาราง: แถวแรกที่มีหัวคอลัมน์ของรหัสหลัก (ปกติคือแถวที่ 1) */
      const keyLabel = def.fields.find(f => f[0] === def.need[0])[1];
      const hi = sh.rows.slice(0, 10).findIndex(r => r.some(c => clean(c) === keyLabel));
      if (hi < 0) throw new Error('ชีต “' + def.sheet + '” ไม่มีคอลัมน์ “' + keyLabel + '” — ไฟล์นี้ไม่ใช่ฐานข้อมูลของ' + APP_NAME + ' หรือหัวตารางถูกแก้');
      const header = sh.rows[hi].map(clean);
      const col = {};
      def.fields.forEach(f => { col[f[0]] = header.indexOf(f[1]); });
      const miss = def.fields.filter(f => col[f[0]] < 0).map(f => f[1]);
      if (miss.length) out.missing[key] = miss;
      def.need.forEach(k => {
        if (col[k] < 0) throw new Error('ชีต “' + def.sheet + '” ไม่มีคอลัมน์ “' + def.fields.find(f => f[0] === k)[1] + '”');
      });
      for (let i = hi + 1; i < sh.rows.length; i++) {
        const r = sh.rows[i], o = { _row: i + 1 };
        def.fields.forEach(f => {
          const raw = col[f[0]] < 0 ? undefined : r[col[f[0]]];
          if (f[2] === 'bool') o[f[0]] = col[f[0]] < 0 ? null : toBool(raw);   /* null = ชีตนี้ไม่มีคอลัมน์นั้น */
          else if (f[2] === 'date') {
            o[f[0]] = raw === undefined ? '' : toIso(raw);
            if (raw !== undefined && clean(raw) && !o[f[0]]) out.badDates++;
          }
          else if (f[2] === 'num') { const n = raw === undefined ? null : toNum(raw); o[f[0]] = n === null ? '' : n; }
          else if (f[2] === 'amt') { const n = raw === undefined ? null : toNum(raw); o[f[0]] = n !== null ? n : clean(raw); }
          else o[f[0]] = raw === undefined ? '' : String(raw).trim();
        });
        if (clean(o[def.need[0]])) out[key].push(o);
      }
    });
    return out;
  }

  /* ═══════════════ 3. แปลงเป็นลูกค้า / กรมธรรม์ของ Money Match ═══════════════ */
  const TITLES = 'นางสาว|นาง|นาย|น\\.ส\\.|ด\\.ช\\.|ด\\.ญ\\.|เด็กชาย|เด็กหญิง|ดร\\.|mrs?\\.?|ms\\.?|miss';
  const TITLE_SPACED_RE = new RegExp('^(' + TITLES + ')\\s+(?=\\S)', 'i');
  const TITLE_ANY_RE = new RegExp('^(?:คุณ|' + TITLES + ')\\s*', 'i');
  const TONE_RE = /[็-๎]/g;
  /** "ชื่อ นามสกุล" ของแอปเดิม → ชื่อ / นามสกุล · "คุณ " ที่เว้นวรรคตัดออก (Money Match เติมให้ตอนแสดง) · คำนำหน้าอื่นที่เว้นวรรคติดกับชื่อ
      (ไม่ตัด "คุณ" ที่ติดกับชื่อ — ชื่อจริงที่ขึ้นต้นด้วยคุณ เช่น คุณากร คุณภัทร มีอยู่จริง) */
  function splitName(full) {
    let s = clean(full).replace(/^คุณ\s+(?=\S)/, '');
    const m = TITLE_SPACED_RE.exec(s);
    if (m) s = m[1] + s.slice(m[0].length);
    const i = s.indexOf(' ');
    return i < 0 ? { firstName: s, lastName: '' } : { firstName: s.slice(0, i), lastName: s.slice(i + 1) };
  }
  /** กุญแจเทียบชื่อลูกค้า: ไม่สนคำนำหน้า ช่องว่าง วรรณยุกต์ ตัวพิมพ์ */
  function nameKey(s) {
    return clean(s).replace(TITLE_ANY_RE, '').replace(/\s+/g, '').replace(TONE_RE, '').toLowerCase();
  }
  /** กุญแจเทียบชื่อครอบครัว: "ครอบครัววิเศษ" = "วิเศษ" */
  function familyKey(s) { return clean(s).replace(/\s+/g, '').replace(/^ครอบครัว/, '').toLowerCase(); }
  const normNo = s => String(s == null ? '' : s).replace(/[\s\-\/]/g, '').toUpperCase();
  const policySig = p => clean(p.name).toLowerCase() + '|' + (p.start || '');

  let _seq = 0;
  const uid = prefix => prefix + Date.now().toString(36) + (_seq++).toString(36) + Math.random().toString(36).slice(2, 5);

  /* กรมธรรม์หลักที่ทุนหลักไม่ได้อยู่คอลัมน์ "ทุนประกัน" (ดู CALC.summaryCoverage) → หมวดของตารางที่ต้องมียอด */
  const TYPE_MAIN_CAT = { 'PA': 'AI', 'โรคร้ายแรง': 'CI/ECIR', 'สุขภาพ': 'ค่ารักษาเหมาจ่าย' };
  /* ชนิดสัญญาเพิ่มเติมจากชื่อ — ใช้เฉพาะแถวสัญญาเพิ่มเติมที่มีเบี้ยแต่ไม่มีรายการความคุ้มครองให้ดูหมวด */
  const RIDER_NAME_RULES = [
    [/HSHP|H&S|HEALTH|\bHS\b|\bOPD\b|เหมาจ่าย|สุขภาพ|ค่ารักษา|ค่าห้อง/i, 'medical'],
    [/HBPG|\bHB\b|ชดเชย|รายได้/i, 'income'],
    [/ECIR|\bCI\d*\b|โรคร้ายแรง|มะเร็ง/i, 'critical'],
    [/\bAI\b|\bADD\b|\bADB\b|\bRCC\b|\bPA\b|อุบัติเหตุ/i, 'accident'],
    [/\bTPD\b|ทุพพลภาพ/i, 'disability'],
  ];
  const UNIT_OK = { 'ค่าห้อง': /วัน/, 'HB': /วัน/, 'ค่ารักษาเหมาจ่าย': /ปี|ครั้ง/ };
  /* ชื่อสัญญาเพิ่มเติมเมื่อรายการในแอปเดิมไม่มีรหัส/รายละเอียด */
  const RIDER_DEFAULT_NAME = { 'ค่ารักษาเหมาจ่าย': 'ค่ารักษาเหมาจ่าย', 'ค่าห้อง': 'ค่าห้อง', 'HB': 'ชดเชยรายวัน (HB)', 'CI/ECIR': 'โรคร้ายแรง (CI)',
    'มรณ/มะเร็ง': 'มรณ/มะเร็ง', 'AI': 'อุบัติเหตุ (AI)', 'ทุพพลภาพ': 'ทุพพลภาพ' };
  const localIso = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());

  /** เรียงกรมธรรม์แบบแอปเดิม: ลำดับ > มีผลบังคับก่อน > บริษัท > วันเริ่ม */
  function orderRows(list) {
    const C = window.CALC;
    const rank = p => (p.sortOrder === '' || p.sortOrder == null ? Infinity : Number(p.sortOrder));
    return list.slice().sort((a, b) => {
      const ra = rank(a), rb = rank(b);
      if (ra !== rb) return ra < rb ? -1 : 1;
      const aa = C.policyActive(a) ? 0 : 1, ab = C.policyActive(b) ? 0 : 1;
      if (aa !== ab) return aa - ab;
      const byCo = String(a.company).localeCompare(String(b.company), 'en');
      if (byCo) return byCo;
      const sa = a.startDate || '9999', sb = b.startDate || '9999';
      return sa < sb ? -1 : sa > sb ? 1 : 0;
    });
  }

  /** กรมธรรม์หลัก 1 แถว (+ แถวสัญญาเพิ่มเติมของมัน) → { policy, hidden, flags } · covOf(policyId) = รายการความคุ้มครองเรียงตามลำดับ */
  function convertPolicy(row, riderRows, covOf, stampText) {
    const C = window.CALC;
    const flags = {};
    const bump = k => { flags[k] = (flags[k] || 0) + 1; };
    const notes = [];
    const mode = C.payMode(row.premiumMode);
    const yearOf = (v, m) => Math.round(Number(v) * (m.perYear || 1) * 100) / 100;
    const name = clean(row.planName);
    const items = covOf(row.id);
    const amt = it => (typeof it.amount === 'number' && it.amount > 0 ? it.amount : 0);
    const sumCat = (list, cat) => list.filter(it => clean(it.category) === cat).reduce((s, it) => s + amt(it), 0);
    const liveRiderItems = riderRows.filter(rr => C.policyActive(rr)).reduce((a, rr) => a.concat(covOf(rr.id)), []);

    /* ประเภท — PA / โรคร้ายแรง / สุขภาพ ใช้ได้เมื่อไม่มี "ทุนประกัน" ทั้งฉบับ และแถวหลักมียอดในหมวดของประเภทนั้น
       (ทุนหลักของ 3 ประเภทนี้ลงคอลัมน์ AI / CI / ค่ารักษา — ถ้ามีทุนประกันด้วย ตัวเลขจะย้ายคอลัมน์) */
    let type = C.guessPolicyType(name) || C.guessPolicyType(clean(row.planDetail));
    let mainCat = '';
    if (TYPE_MAIN_CAT[type]) {
      if (sumCat(items.concat(liveRiderItems), 'ทุนประกัน') === 0 && sumCat(items, TYPE_MAIN_CAT[type]) > 0) mainCat = TYPE_MAIN_CAT[type];
      else type = '';
    }
    if (!type) { type = 'ตลอดชีพ'; bump('typeDefault'); }
    let mainTaken = false;   /* PA: รายการ AI แรกของแถวหลัก = ทุนหลัก ที่เหลือเป็นสัญญาเพิ่มเติม · โรคร้ายแรง/สุขภาพ: รวมทุกรายการเป็นทุนหลัก
                                (ตารางไม่อ่านยอด CI / ค่ารักษา จากสัญญาเพิ่มเติมของกรมธรรม์ 2 ประเภทนี้) */

    /* สถานะที่ไม่อยู่ในรายการ (พิมพ์เองในชีต) เก็บตามเดิม: แอปเดิมและ Money Match ถือเหมือนกันว่า "ไม่มีผลบังคับ" (ไม่นับในยอดรวม) */
    const status = clean(row.status) || C.POLICY_ACTIVE;
    if (C.POLICY_STATUSES.indexOf(status) < 0) {
      notes.push('สถานะในแอปเดิม “' + status + '” ไม่อยู่ในรายการสถานะ — ถือว่าไม่มีผลบังคับเหมือนแอปเดิม เลือกสถานะที่ถูกต้องได้ในฟอร์มแก้ไข');
      bump('statusUnknown');
    }
    const prem = toNum(row.premium);
    const p = {
      id: uid('p'), srcId: clean(row.id),
      name: name || 'ไม่ระบุแบบประกัน', company: clean(row.company), type: type,
      premium: prem > 0 ? yearOf(prem, mode) : 0,
      number: clean(row.policyNo), start: row.startDate || '', end: row.endDate || '',
      lifeCoverage: 0, coverage: 0, disabilityAmount: 0, covUpToAge: 0,
      payMode: mode.key, status: status, agent: clean(row.agentName), terminalAmount: 0,
      riders: [], taxAnnuity: false, taxCertHealth: 0,
      payYearsMain: Number(row.payYears) > 0 ? Math.round(Number(row.payYears)) : 0,
      endorsements: [],
    };
    if (!(prem > 0)) bump('noPremium');

    /* รายการความคุ้มครอง → ช่องของสัญญาหลัก / สัญญาเพิ่มเติม / หมายเหตุ */
    const riders = [];
    function takeItems(list, src) {   /* src = { id, name (ชื่อแถวสัญญาเพิ่มเติม), rider } */
      list.forEach(it => {
        const a = amt(it), detail = clean(it.detail), unit = clean(it.unit), cat = clean(it.category) || 'อื่น ๆ';
        const label = [detail, a ? fmt(a) : clean(it.amount), unit].filter(Boolean).join(' ');
        const who = src.rider ? ' (สัญญาเพิ่มเติม ' + src.name + ')' : '';
        if (!a) { if (label) { notes.push(cat + ': ' + label + who); bump('textItems'); } return; }
        const asMain = cat === mainCat && (type !== 'PA' || (!src.rider && !mainTaken));
        if (cat === 'ทุนประกัน' || asMain) {
          p.lifeCoverage += a;
          if (asMain) mainTaken = true;
          if (detail || src.rider || (asMain && unit)) notes.push(cat + ': ' + label + who);
          return;
        }
        if (cat === 'เจ็บป่วยระยะสุดท้าย') { p.terminalAmount += a; if (detail || src.rider) notes.push(cat + ': ' + label + who); return; }
        if (cat === 'ทุพพลภาพ' && !detail && !src.rider) { p.disabilityAmount += a; return; }
        let part = C.riderFromCategory(cat, a);
        if (!part) { notes.push(cat + ': ' + label + who); bump('otherItems'); return; }
        /* วงเงินต่อครั้ง (ไม่ใช่เหมาจ่ายต่อปี) → ช่อง "ต่อครั้ง" ของแผนตามตาราง — ตารางอ่านช่องนี้เมื่อไม่ใช่เหมาจ่าย */
        if (cat === 'ค่ารักษาเหมาจ่าย' && /ครั้ง/.test(unit)) part = { type: 'medical', treatmentType: 'ตามตาราง', perVisit: a };
        const odd = unit && !(UNIT_OK[cat] && UNIT_OK[cat].test(unit)) ? ' (' + unit.replace(/\s+/g, '') + ')' : '';
        const key = (detail + odd).toLowerCase();
        const fields = Object.keys(part).filter(k => k !== 'type' && k !== 'treatmentType');
        let r = riders.find(x => x.type === part.type && x._key === key && x._row === src.id && fields.every(f => !(Number(x[f]) > 0)));
        if (!r) {
          const rName = src.rider ? src.name + (detail && src.name.toLowerCase().indexOf(detail.toLowerCase()) < 0 ? ' (' + detail + ')' : '')
            : (detail || RIDER_DEFAULT_NAME[cat] || cat);
          r = { id: uid('rd'), type: part.type, name: rName + odd, payToAge: '', coverToAge: '', premium: '', _key: key, _row: src.id };
          riders.push(r);
        }
        const lump = r.treatmentType === 'เหมาจ่าย';
        Object.assign(r, part);
        if (lump) r.treatmentType = 'เหมาจ่าย';   /* รวมค่าห้องเข้ากับแผนเหมาจ่าย — ยังเป็นเหมาจ่าย */
      });
    }
    takeItems(items, { id: row.id, name: name, rider: false });
    const ownRiders = riders.length;
    if (ownRiders && prem > 0) {
      bump('premiumUnsplit');
      notes.push('เบี้ยที่นำเข้าเป็นเบี้ยรวมทั้งฉบับ (สัญญาหลัก + สัญญาเพิ่มเติมในรายการเดียวกัน) — ถ้าจะแยกเพื่อคำนวณลดหย่อนภาษี ให้แบ่งเบี้ยในฟอร์มแก้ไข');
    }

    /* แถวสัญญาเพิ่มเติม (เพิ่มแยกในแอปเดิม มีเบี้ยของตัวเอง) */
    riderRows.forEach(rr => {
      const rName = clean(rr.planName) || 'สัญญาเพิ่มเติม';
      const rMode = C.payMode(rr.premiumMode);
      const rRaw = toNum(rr.premium);
      const rPrem = rRaw > 0 && rMode.perYear ? yearOf(rRaw, rMode) : 0;
      const extra = [rr.policyNo ? 'เลขที่ ' + clean(rr.policyNo) : '',
        rr.startDate && rr.startDate !== row.startDate ? 'เริ่ม ' + thDate(rr.startDate) : '',
        rr.endDate && rr.endDate !== row.endDate ? 'สิ้นสุด ' + thDate(rr.endDate) : '',
        clean(rr.planDetail), clean(rr.note)].filter(Boolean).join(' · ');
      if (!C.policyActive(rr)) {
        notes.push('สัญญาเพิ่มเติม ' + rName + ' สถานะ “' + clean(rr.status) + '” — ไม่ได้นำเข้า' + (rPrem ? ' (เบี้ย ' + fmt(rPrem) + '/ปี)' : '') + (extra ? ' · ' + extra : ''));
        bump('riderInactive');
        return;
      }
      if (rr.inSummary === false && row.inSummary !== false) {
        notes.push('สัญญาเพิ่มเติม ' + rName + ': แอปเดิมตั้งไว้ “ไม่แสดงในสรุป” — ที่นี่แสดงและนับรวมกับกรมธรรม์หลัก');
        bump('riderHidden');
      }
      takeItems(covOf(rr.id), { id: rr.id, name: rName, rider: true });
      const mine = riders.filter(r => r._row === rr.id);
      if (rRaw > 0 && !rMode.perYear) notes.push('สัญญาเพิ่มเติม ' + rName + ': ชำระครั้งเดียว ' + fmt(rRaw) + ' (ไม่นับเป็นเบี้ยต่อปี)');
      if (mine.length) { if (rPrem) mine[0].premium = rPrem; }
      else {
        const rule = RIDER_NAME_RULES.find(x => x[0].test(rName + ' ' + clean(rr.planDetail)));
        if (rule) riders.push({ id: uid('rd'), type: rule[1], name: rName, payToAge: '', coverToAge: '', premium: rPrem || '', _row: rr.id });
        else if (rPrem) {
          p.premium = Math.round((p.premium + rPrem) * 100) / 100;
          notes.push('สัญญาเพิ่มเติม ' + rName + ': จัดประเภทไม่ได้ — เบี้ย ' + fmt(rPrem) + '/ปี รวมไว้ในเบี้ยสัญญาหลัก');
          bump('riderUnknown');
        }
        else notes.push('สัญญาเพิ่มเติม ' + rName + ' (ไม่มีรายการความคุ้มครองและเบี้ย)');
      }
      if (extra) notes.push('สัญญาเพิ่มเติม ' + rName + ': ' + extra);
    });
    p.riders = riders.map(r => { const o = Object.assign({}, r); delete o._key; delete o._row; return o; });
    if (type === 'PA') p.pa = { accidentLifeCoverage: p.lifeCoverage, medicalCoverage: 0 };

    /* ช่องที่ Money Match ไม่มี → หมายเหตุ */
    const term = clean(row.term);
    const age = /อายุ\s*(\d{2,3})/.exec(term) || /\bA\s?(\d{2,3})\b/i.exec(term);
    if (age && Number(age[1]) >= 1 && Number(age[1]) <= 120) p.covUpToAge = Number(age[1]);
    const head = [];
    if (flags.typeDefault) head.push('ประเภทตั้งเป็น “ตลอดชีพ” ไว้ก่อน (แอปเดิมไม่มีช่องประเภท) — ตรวจและแก้ได้ในฟอร์มแก้ไข');
    if (clean(row.planDetail)) head.push('รายละเอียดแบบ: ' + clean(row.planDetail));
    if (term) head.push('ระยะเวลา: ' + term);
    if (clean(row.paymentChannel)) head.push('ช่องทางชำระ: ' + clean(row.paymentChannel));
    if (clean(row.note)) head.push('หมายเหตุ: ' + String(row.note).trim());
    let files = [];
    try { const arr = JSON.parse(row.files || '[]'); if (Array.isArray(arr)) files = arr.filter(f => f && /^[A-Za-z0-9_-]{10,}$/.test(String(f.id || ''))); } catch (e) { /* ช่องไฟล์แนบอ่านไม่ได้ — ข้าม */ }
    files.forEach(f => { notes.push('ไฟล์แนบในแอปเดิม: ' + clean(f.name || 'ไฟล์') + ' — https://drive.google.com/file/d/' + f.id + '/view'); });
    if (files.length) flags.files = files.length;
    p.note = [stampText].concat(head, notes).join('\n');
    p.addedAt = new Date().toISOString();
    return { policy: p, hidden: row.inSummary === false, flags: flags, riderRows: riderRows.length };
  }

  /** ตารางของแอปเดิม → { people: [{ srcId, key, name, firstName, lastName, nickname, dob, phone, email, job, lineId, note, family, policies:[{policy,hidden,flags}] }], stats } */
  function convert(src) {
    const stampText = 'นำเข้าจาก' + APP_NAME + ' เมื่อ ' + thDate(localIso(new Date()));
    const covBy = {};
    src.coverages.forEach(v => { (covBy[v.policyId] = covBy[v.policyId] || []).push(v); });
    Object.keys(covBy).forEach(k => covBy[k].sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)));
    const covOf = id => covBy[id] || [];
    const custIds = {};
    src.customers.forEach(c => { custIds[c.id] = true; });
    const stats = {
      customers: src.customers.length, policies: 0, riderRows: 0, hidden: 0, typeDefault: 0, premiumUnsplit: 0, noPremium: 0,
      textItems: 0, otherItems: 0, riderInactive: 0, riderUnknown: 0, riderHidden: 0, statusUnknown: 0, files: 0,
      orphans: src.policies.filter(p => !custIds[p.customerId]).length,
      radar: src.customers.filter(c => clean(c.radarTargets) || c.hideAdvice === true).length,
      badDates: src.badDates || 0, noName: 0,
    };
    const people = [];
    src.customers.forEach(c => {
      const full = clean(c.name);
      if (!full) { stats.noName++; return; }
      const mine = src.policies.filter(p => p.customerId === c.id);
      const byId = {};
      mine.forEach(p => { byId[p.id] = p; });
      /* กรมธรรม์หลักของแต่ละแถว: ไล่รหัสสัญญาหลักขึ้นไปจนสุด · ไม่พบสัญญาหลัก (ถูกลบ) หรือชี้วนกลับมา = เป็นกรมธรรม์หลักเอง (แบบแอปเดิม) */
      const rootOf = p => {
        const seen = {};
        let cur = p;
        while (clean(cur.parentId) && byId[cur.parentId] && cur.parentId !== cur.id) {
          if (seen[cur.id]) return p;
          seen[cur.id] = true;
          cur = byId[cur.parentId];
        }
        return cur;
      };
      const roots = mine.map(rootOf);
      const tops = orderRows(mine.filter((p, i) => roots[i] === p));
      const policies = tops.map(top => {
        const riderRows = orderRows(mine.filter((p, i) => roots[i] === top && p !== top));
        const out = convertPolicy(top, riderRows, covOf, stampText);
        stats.policies++;
        stats.riderRows += riderRows.length;
        if (out.hidden) stats.hidden++;
        Object.keys(out.flags).forEach(k => { stats[k] = (stats[k] || 0) + out.flags[k]; });
        return out;
      });
      const nm = splitName(full);
      people.push({
        srcId: clean(c.id), key: nameKey(full), name: [nm.firstName, nm.lastName].filter(Boolean).join(' '),
        firstName: nm.firstName, lastName: nm.lastName, nickname: clean(c.nickname), dob: c.birthDate || '',
        phone: clean(c.phone), email: clean(c.email), job: clean(c.occupation), lineId: clean(c.lineId),
        note: String(c.note || '').trim(), family: clean(c.family), policies: policies,
      });
    });
    return { people: people, stats: stats };
  }

  /* ═══════════════ 4. เทียบกับข้อมูลที่มีอยู่ → แผนนำเข้า ═══════════════ */
  const FILL_FIELDS = [['nickname', 'ชื่อเล่น'], ['dob', 'วันเกิด'], ['phone', 'เบอร์โทร'], ['email', 'อีเมล'], ['job', 'อาชีพ']];
  const fullNameOf = c => clean([c && c.firstName, c && c.lastName].filter(Boolean).join(' '));

  /** conv (จาก convert) + data ของตัวแทน → แถวแผนต่อลูกค้า 1 คน
      { person, match (ลูกค้าที่มีอยู่ หรือ null), by ('src' | 'name' | ''), add[], skip[], fills[], family: { name, id (ที่มีอยู่) }, todo (มีอะไรให้ทำ) } */
  function plan(conv, data, opts) {
    opts = opts || {};
    const includeHidden = opts.includeHidden !== false;
    const clients = (data && data.clients) || [], families = (data && data.families) || [];
    const bySrc = {}, byName = {};
    clients.forEach(c => {
      if (c.srcId) bySrc[c.srcId] = c;
      const k = nameKey(fullNameOf(c));
      if (k && !byName[k]) byName[k] = c;
    });
    return conv.people.map(person => {
      const match = bySrc[person.srcId] || byName[person.key] || null;
      const have = { src: {}, no: {}, sig: {} };
      ((match && match.policies) || []).forEach(x => {
        if (x.srcId) have.src[x.srcId] = true;
        if (normNo(x.number)) have.no[normNo(x.number)] = true; else have.sig[policySig(x)] = true;
      });
      const add = [], skip = [];
      person.policies.forEach(item => {
        if (item.hidden && !includeHidden) return;
        const p = item.policy;
        const dup = !!match && (have.src[p.srcId] || (normNo(p.number) ? have.no[normNo(p.number)] : have.sig[policySig(p)]));
        (dup ? skip : add).push(item);
      });
      const fills = match ? FILL_FIELDS.filter(f => person[f[0]] && !clean(match[f[0]])).map(f => ({ field: f[0], label: f[1], value: person[f[0]] })) : [];
      const fam = person.family ? families.find(f => f && familyKey(f.name) === familyKey(person.family)) : null;
      const joinFamily = !!person.family && (!match || !match.familyId);
      return {
        person: person, match: match, by: !match ? '' : bySrc[person.srcId] === match ? 'src' : 'name',
        add: add, skip: skip, fills: fills,
        family: joinFamily ? { name: person.family, id: fam ? fam.id : '' } : null,
        todo: !match || add.length > 0 || fills.length > 0 || (joinFamily && !!match),
      };
    });
  }

  /** ทำตามแผน (เฉพาะแถวที่ส่งมา) บน object ผู้ใช้ u — ผู้เรียกเป็นคนบันทึก · คืนบันทึกสิ่งที่ทำไว้ให้ undo ใช้ */
  function apply(rows, u) {
    if (!u.data) u.data = {};
    if (!Array.isArray(u.data.clients)) u.data.clients = [];
    if (!Array.isArray(u.data.families)) u.data.families = [];
    const res = { clients: [], policies: [], families: [], fills: [], notes: [], links: [], famJoins: [], made: [] };
    const base = Date.now();
    const famId = fam => {
      if (!fam) return null;
      const hit = u.data.families.find(f => f && familyKey(f.name) === familyKey(fam.name));
      if (hit) return hit.id;
      const id = 'f' + base + String(res.families.length).padStart(3, '0');
      u.data.families.push({ id: id, name: fam.name });
      res.families.push(id);
      return id;
    };
    const noteOf = person => {
      const lines = [];
      if (person.note) lines.push(person.note);
      if (person.lineId) lines.push('LINE: ' + person.lineId);
      return lines.length ? { id: uid('n'), type: 'other', text: 'จาก' + APP_NAME + ' — ' + lines.join(' · '), createdAt: new Date().toISOString() } : null;
    };
    rows.forEach((row, i) => {
      const person = row.person;
      const copies = row.add.map(item => JSON.parse(JSON.stringify(item.policy)));
      /* ลูกค้าในแผนอาจถูกลบ/เปลี่ยนไปแล้วระหว่างที่หน้าต่างเปิดอยู่ — หาใหม่จากข้อมูลล่าสุดด้วย id */
      let c = row.match ? u.data.clients.find(x => x.id === row.match.id) : null;
      if (!c) {
        c = { id: 'c' + base + String(i).padStart(4, '0'), srcId: person.srcId, firstName: person.firstName, lastName: person.lastName,
              familyId: famId(row.family || (person.family ? { name: person.family } : null)), policies: copies, financialGoals: [], notes: [] };
        FILL_FIELDS.forEach(f => { if (person[f[0]]) c[f[0]] = person[f[0]]; });
        const n = noteOf(person);
        if (n) c.notes.push(n);
        u.data.clients.push(c);
        res.clients.push(c.id);
        res.policies.push.apply(res.policies, copies.map(p => ({ clientId: c.id, policyId: p.id, fresh: true })));
        return;
      }
      /* ค่าเดิมของทุกช่องที่แตะ จดไว้ใน res ให้ undo คืนได้ตรงตามเดิม (had = เดิมมีช่องนี้อยู่หรือไม่) */
      const keep = field => ({ clientId: c.id, field: field, had: Object.prototype.hasOwnProperty.call(c, field), prev: c[field] });
      if (!Array.isArray(c.policies)) { res.made.push(keep('policies')); c.policies = []; }
      copies.forEach(p => { c.policies.push(p); res.policies.push({ clientId: c.id, policyId: p.id }); });
      row.fills.forEach(f => { if (!clean(c[f.field])) { res.fills.push(Object.assign(keep(f.field), { value: f.value })); c[f.field] = f.value; } });
      if (row.family && !c.familyId) { const k = keep('familyId'); c.familyId = famId(row.family); res.famJoins.push(Object.assign(k, { value: c.familyId })); }
      if (!c.srcId) {
        /* จับคู่ด้วยชื่อครั้งแรก: จำรหัสของแอปเดิมไว้ (ครั้งต่อไปจับคู่ได้แม้ชื่อถูกแก้) และยกหมายเหตุ/LINE มาเป็นบันทึก 1 รายการ */
        res.links.push(keep('srcId'));
        c.srcId = person.srcId;
        const n = noteOf(person);
        if (n) {
          if (!Array.isArray(c.notes)) { res.made.push(keep('notes')); c.notes = []; }
          c.notes.push(n);
          res.notes.push({ clientId: c.id, noteId: n.id });
        }
      }
    });
    res.counts = { clients: res.clients.length, policies: res.policies.length, families: res.families.length,
                   matched: rows.filter(r => r.match).length, fills: res.fills.length };
    if (Array.isArray(u.data.activities) && (res.counts.clients || res.counts.policies)) {
      res.activity = 'นำเข้าจาก' + APP_NAME + ' (ลูกค้าใหม่ ' + res.counts.clients + ' คน · กรมธรรม์ ' + res.counts.policies + ' ฉบับ)';
      u.data.activities.push({ icon: '📥', title: res.activity,
        time: 'วันนี้ เวลา ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) });
    }
    return res;
  }

  /** ย้อนสิ่งที่ apply ทำ: ลบลูกค้า/กรมธรรม์/ครอบครัว/บันทึกที่เพิ่ม และคืนช่องที่เติม (เฉพาะที่ยังเป็นค่าที่เติมไว้) */
  function undo(res, u) {
    if (!res || !u || !u.data) return;
    const gone = {};
    res.clients.forEach(id => { gone[id] = true; });
    u.data.clients = (u.data.clients || []).filter(c => !gone[c.id]);
    const byId = {};
    u.data.clients.forEach(c => { byId[c.id] = c; });
    const back = x => { const c = byId[x.clientId]; if (!c) return; if (x.had) c[x.field] = x.prev; else delete c[x.field]; };
    res.policies.forEach(x => { const c = byId[x.clientId]; if (c && Array.isArray(c.policies)) c.policies = c.policies.filter(p => p.id !== x.policyId); });
    res.notes.forEach(x => { const c = byId[x.clientId]; if (c && Array.isArray(c.notes)) c.notes = c.notes.filter(n => n.id !== x.noteId); });
    /* ช่องที่เติม / ครอบครัวที่ใส่: คืนเฉพาะเมื่อยังเป็นค่าที่นำเข้าใส่ไว้ (ผู้ใช้แก้เองหลังจากนั้น = ไม่แตะ) */
    res.fills.concat(res.famJoins).forEach(x => { const c = byId[x.clientId]; if (c && c[x.field] === x.value) back(x); });
    res.links.forEach(back);
    /* รายการที่ apply สร้างให้เพราะเดิมไม่มี (policies / notes): ลบคืนเมื่อว่างแล้ว */
    (res.made || []).forEach(x => { const c = byId[x.clientId]; if (c && Array.isArray(c[x.field]) && !c[x.field].length) back(x); });
    const used = {};
    u.data.clients.forEach(c => { if (c.familyId) used[c.familyId] = true; });
    u.data.families = (u.data.families || []).filter(f => !(res.families.indexOf(f.id) >= 0 && !used[f.id]));
    if (res.activity && Array.isArray(u.data.activities)) {
      const at = u.data.activities.map(a => a && a.title).lastIndexOf(res.activity);
      if (at >= 0) u.data.activities.splice(at, 1);
    }
  }

  /* ═══════════════ 5. หน้าต่างนำเข้า ═══════════════ */
  const E = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const CSS = `
.oi-overlay{position:fixed;inset:0;background:rgba(16,26,61,.55);display:flex;align-items:center;justify-content:center;z-index:3000;padding:16px;}
.oi-modal{background:#fff;border-radius:16px;width:100%;max-width:720px;max-height:92vh;display:flex;flex-direction:column;box-shadow:0 12px 32px rgba(16,26,61,.25);font-family:var(--font,'IBM Plex Sans Thai',sans-serif);color:#101A3D;}
.oi-head{padding:18px 22px 12px;border-bottom:1px solid #E4E7F0;display:flex;align-items:flex-start;gap:12px;}
.oi-head h3{font-family:var(--font-display,'Prompt',sans-serif);font-size:1.12rem;font-weight:600;margin:0;flex:1;line-height:1.35;}
.oi-step{font-family:var(--font-mono,'IBM Plex Mono','IBM Plex Sans Thai',monospace);font-size:.72rem;color:#6C7490;letter-spacing:.04em;margin-top:3px;}
.oi-x{border:none;background:transparent;font-size:1.3rem;line-height:1;color:#6C7490;cursor:pointer;padding:2px 6px;border-radius:6px;}
.oi-x:hover{background:#EEF1FA;color:#101A3D;}
.oi-body{padding:16px 22px;overflow-y:auto;font-size:.92rem;line-height:1.6;}
.oi-foot{padding:12px 22px 16px;border-top:1px solid #E4E7F0;display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;}
.oi-btn{padding:9px 18px;border-radius:10px;font-family:inherit;font-size:.88rem;font-weight:600;cursor:pointer;border:1.5px solid #1B2A5E;background:#fff;color:#1B2A5E;}
.oi-btn:hover{background:#EEF1FA;}
.oi-btn.primary{background:#1B2A5E;color:#fff;}
.oi-btn.primary:hover{background:#101A3D;}
.oi-btn:disabled{opacity:.45;cursor:not-allowed;}
.oi-btn.plain{border-color:transparent;color:#6C7490;}
.oi-steps{margin:0 0 14px;padding:0;list-style:none;counter-reset:oi;}
.oi-steps li{counter-increment:oi;position:relative;padding:0 0 10px 34px;}
.oi-steps li::before{content:counter(oi);position:absolute;left:0;top:1px;width:22px;height:22px;border-radius:50%;background:#EEF1FA;border:1px solid #C3CADD;color:#1B2A5E;font-family:var(--font-mono,monospace);font-size:.74rem;font-weight:600;display:flex;align-items:center;justify-content:center;}
.oi-drop{border:1.5px dashed #C3CADD;border-radius:16px;padding:22px 16px;text-align:center;background:#F6F7FB;}
.oi-drop.over{border-color:#C79A3F;background:#FBF2E4;}
.oi-muted{color:#6C7490;font-size:.82rem;}
.oi-err{margin-top:12px;padding:10px 14px;border-radius:10px;background:#FBEAE9;border:1px solid #F0C4C1;color:#B3261E;font-size:.86rem;}
.oi-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px;}
.oi-kpi{border:1px solid #E4E7F0;border-radius:12px;padding:9px 10px;text-align:center;}
.oi-kpi b{display:block;font-family:var(--font-mono,monospace);font-size:1.15rem;font-weight:600;color:#1B2A5E;}
.oi-kpi span{font-size:.74rem;color:#6C7490;}
.oi-kpi.gold b{color:#9C7A2F;}
.oi-notes{border:1px solid #EBD9B8;background:#FBF2E4;border-radius:12px;padding:10px 14px 10px 30px;margin:0 0 12px;font-size:.84rem;}
.oi-notes li{margin:2px 0;}
.oi-opt{display:flex;gap:8px;align-items:flex-start;font-size:.86rem;margin:0 0 12px;}
.oi-opt input{margin-top:5px;}
.oi-listhead{display:flex;justify-content:space-between;align-items:center;font-size:.8rem;color:#6C7490;margin-bottom:6px;gap:8px;flex-wrap:wrap;}
.oi-link{border:none;background:none;color:#2E4CA6;font-family:inherit;font-size:.8rem;cursor:pointer;padding:0;text-decoration:underline;}
.oi-list{border:1px solid #E4E7F0;border-radius:12px;overflow:hidden;}
.oi-row{padding:9px 12px;border-top:1px solid #EDEFF5;display:grid;grid-template-columns:22px 1fr auto;gap:8px;align-items:start;}
.oi-row:first-child{border-top:none;}
.oi-row.off{background:#F6F7FB;color:#8B93AB;}
.oi-row input{margin-top:5px;}
.oi-name{font-weight:600;}
.oi-fam{display:inline-block;font-size:.72rem;font-weight:500;color:#6C7490;border:1px solid #E4E7F0;border-radius:999px;padding:0 8px;margin-left:6px;vertical-align:1px;}
.oi-sub{font-size:.8rem;color:#6C7490;}
.oi-tag{font-size:.72rem;font-weight:600;border-radius:999px;padding:1px 9px;white-space:nowrap;border:1px solid #C9E0D4;background:#EAF3EE;color:#1F7A55;}
.oi-tag.have{border-color:#E3E9FA;background:#EEF1FA;color:#1B2A5E;}
.oi-tag.none{border-color:#E4E7F0;background:#fff;color:#8B93AB;}
.oi-pols{grid-column:2 / 4;margin:4px 0 2px;padding:0;list-style:none;font-size:.8rem;border-left:2px solid #E4E7F0;padding-left:10px;}
.oi-pols li{margin:3px 0;}
.oi-pols .skip{color:#8B93AB;}
.oi-pols .flag{color:#B4761A;}
.oi-done{text-align:center;padding:12px 0 4px;}
.oi-done .big{font-family:var(--font-display,'Prompt',sans-serif);font-size:1.15rem;font-weight:600;margin-bottom:6px;}
@media (max-width:560px){.oi-kpis{grid-template-columns:repeat(2,1fr);}.oi-row{grid-template-columns:22px 1fr;}.oi-row .oi-tag{grid-column:2;justify-self:start;}.oi-pols{grid-column:1 / 3;}.oi-head,.oi-body,.oi-foot{padding-left:16px;padding-right:16px;}}
`;

  /** ข้อสังเกตของไฟล์ (สิ่งที่ผู้ใช้ควรรู้ก่อนกดนำเข้า) */
  function noticeLines(s) {
    const out = [];
    const add = (n, text) => { if (n > 0) out.push(text.replace('{n}', n)); };
    add(s.typeDefault, 'กรมธรรม์ {n} ฉบับ ตั้งประเภทเป็น “ตลอดชีพ” ไว้ก่อน เพราะแอปเดิมไม่มีช่องประเภท และเดาจากชื่อแบบไม่ได้ — ประเภทมีผลกับการลดหย่อนภาษีและกราฟ แก้ได้ในฟอร์มแก้ไขกรมธรรม์');
    add(s.premiumUnsplit, 'กรมธรรม์ {n} ฉบับ มีสัญญาเพิ่มเติมอยู่ในรายการเดียวกับสัญญาหลัก เบี้ยจึงเข้ามาเป็นเบี้ยรวมทั้งฉบับ (ยอดรวมถูกต้อง แต่ยังไม่ได้แยกเบี้ยสัญญาเพิ่มเติม — มีผลกับการคำนวณลดหย่อนภาษี)');
    add(s.hidden, 'กรมธรรม์ {n} ฉบับ ในแอปเดิมตั้งไว้ “ไม่แสดงในสรุป” — Money Match ไม่มีการซ่อน ถ้านำเข้าจะแสดงและนับรวมทุกฉบับ (เลือกได้ด้านล่าง)');
    add(s.noPremium, 'กรมธรรม์ {n} ฉบับ ไม่มีเบี้ยในแอปเดิม — นำเข้าเป็นเบี้ย 0');
    add(s.riderHidden, 'สัญญาเพิ่มเติม {n} รายการ ในแอปเดิมตั้งไว้ “ไม่แสดงในสรุป” — ที่นี่รวมอยู่ในกรมธรรม์หลัก (จดไว้ในหมายเหตุ)');
    add(s.riderInactive, 'สัญญาเพิ่มเติม {n} รายการ มีสถานะสิ้นผลแล้ว — ไม่นำเข้า จดไว้ในหมายเหตุของกรมธรรม์');
    add(s.riderUnknown, 'สัญญาเพิ่มเติม {n} รายการ จัดประเภทไม่ได้ — เบี้ยรวมไว้ในเบี้ยสัญญาหลัก และจดไว้ในหมายเหตุ');
    add(s.textItems + s.otherItems, 'ความคุ้มครอง {n} รายการ เป็นข้อความหรือหมวด “อื่น ๆ” — เก็บไว้ในหมายเหตุของกรมธรรม์ ไม่อยู่ในตาราง');
    add(s.statusUnknown, 'กรมธรรม์ {n} ฉบับ มีสถานะที่ไม่อยู่ในรายการ — นำเข้าตามเดิม ซึ่งถือว่าไม่มีผลบังคับ (ไม่นับในยอดรวม) เหมือนแอปเดิม');
    add(s.badDates, 'วันที่ {n} ช่อง อ่านไม่ได้ — เว้นว่างไว้');
    add(s.files, 'ไฟล์แนบ {n} ไฟล์ ยังอยู่ใน Google Drive ของแอปเดิม — จดลิงก์ไว้ในหมายเหตุของกรมธรรม์');
    add(s.radar, 'ลูกค้า {n} คน มีการปรับกราฟใยแมงมุมเฉพาะรายในแอปเดิม — ไม่ได้นำเข้า (Money Match ใช้สูตรแนะนำของตัวเอง ปรับได้ที่หน้าสรุปกรมธรรม์)');
    add(s.orphans, 'กรมธรรม์ {n} แถว ไม่มีลูกค้าเจ้าของในชีต — ข้าม');
    add(s.noName, 'ลูกค้า {n} แถว ไม่มีชื่อ — ข้าม');
    return out;
  }

  let ui = null;   /* สถานะของหน้าต่างที่เปิดอยู่ */

  function close() {
    if (!ui) return;
    const done = ui.onDone, changed = ui.changed;
    document.removeEventListener('keydown', ui.onKey);
    ui.root.remove();
    ui = null;
    if (changed && typeof done === 'function') done();
  }

  /** host: { getUser(): object ผู้ใช้ล่าสุด, update(fn): แก้และบันทึก, onDone(): เรียกหลังปิดถ้ามีการเปลี่ยนข้อมูล } */
  function open(host) {
    if (ui) return;
    if (!document.getElementById('oi-css')) {
      const st = document.createElement('style');
      st.id = 'oi-css'; st.textContent = CSS;
      document.head.appendChild(st);
    }
    const root = document.createElement('div');
    root.className = 'oi-overlay';
    root.id = 'oi-overlay';
    root.innerHTML = '<div class="oi-modal" role="dialog" aria-modal="true" aria-labelledby="oi-title">' +
      '<div class="oi-head"><div style="flex:1;"><h3 id="oi-title">นำเข้าจาก' + APP_NAME + '</h3><div class="oi-step" id="oi-step"></div></div>' +
      '<button type="button" class="oi-x" id="oi-x" aria-label="ปิด">×</button></div>' +
      '<div class="oi-body" id="oi-body"></div><div class="oi-foot" id="oi-foot"></div></div>';
    document.body.appendChild(root);
    ui = { root: root, host: host, onDone: host.onDone, changed: false, includeHidden: true, open: {}, off: {} };
    ui.onKey = e => { if (e.key === 'Escape' && !ui.busy) close(); };
    document.addEventListener('keydown', ui.onKey);
    root.querySelector('#oi-x').onclick = () => { if (!ui.busy) close(); };
    showPick();
  }

  const $ = id => document.getElementById(id);
  function setStep(n, text) { $('oi-step').textContent = 'ขั้นที่ ' + n + ' / 3 · ' + text; }

  function showPick(error) {
    setStep(1, 'เลือกไฟล์');
    $('oi-body').innerHTML =
      '<ol class="oi-steps">' +
      '<li>เปิด Google Drive › โฟลเดอร์ <b>สรุปกรมธรรม์ - ชื่อของคุณ</b> › เปิดไฟล์ <b>ฐานข้อมูลกรมธรรม์ - ชื่อของคุณ</b></li>' +
      '<li>ที่เมนู <b>ไฟล์ › ดาวน์โหลด › Microsoft Excel (.xlsx)</b></li>' +
      '<li>เลือกไฟล์ที่ดาวน์โหลดมาที่นี่</li></ol>' +
      '<div class="oi-drop" id="oi-drop"><button type="button" class="oi-btn primary" id="oi-pick">เลือกไฟล์ .xlsx</button>' +
      '<input type="file" id="oi-file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="display:none;">' +
      '<div class="oi-muted" style="margin-top:8px;">หรือลากไฟล์มาวางในกรอบนี้</div></div>' +
      '<div class="oi-muted" style="margin-top:12px;">ไฟล์ถูกอ่านในเครื่องนี้เท่านั้น ไม่ได้ส่งไปที่ใด · ขั้นถัดไปแสดงรายการให้ตรวจก่อน ยังไม่บันทึกอะไรจนกว่าจะกดนำเข้า · ' +
      'ข้อมูลที่มีอยู่ในแอปนี้ไม่ถูกแก้ทับหรือลบ</div>' +
      (error ? '<div class="oi-err" id="oi-err">' + E(error) + '</div>' : '');
    $('oi-foot').innerHTML = '<button type="button" class="oi-btn plain" id="oi-cancel">ยกเลิก</button>';
    $('oi-cancel').onclick = close;
    const input = $('oi-file'), drop = $('oi-drop');
    $('oi-pick').onclick = () => input.click();
    input.onchange = () => { if (input.files && input.files[0]) loadFile(input.files[0]); };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) loadFile(f); };
  }

  async function loadFile(file) {
    if (!ui || ui.busy) return;
    ui.busy = true;
    $('oi-body').innerHTML = '<div class="oi-done"><div class="big">กำลังอ่านไฟล์…</div><div class="oi-muted">' + E(file.name) + '</div></div>';
    $('oi-foot').innerHTML = '';
    try {
      if (file.size > MAX_FILE_BYTES) throw new Error('ไฟล์ใหญ่เกิน 30 MB — ตรวจว่าเลือกไฟล์ฐานข้อมูลของ' + APP_NAME + 'ถูกไฟล์');
      const conv = convert(parseBook(await readXlsx(await file.arrayBuffer())));
      if (!ui) return;
      ui.busy = false;
      ui.fileName = file.name;
      ui.conv = conv;
      ui.open = {}; ui.off = {};
      if (!conv.people.length) return showPick('ไฟล์นี้ไม่มีลูกค้าในชีต “ลูกค้า”');
      showReview();
    } catch (e) {
      if (!ui) return;
      ui.busy = false;
      showPick((e && e.message) || BAD_FILE);
    }
  }

  function policyLine(item, skipped) {
    const p = item.policy, C = window.CALC;
    const bits = [p.number || 'ไม่มีเลขกรมธรรม์', p.name];
    if (p.lifeCoverage) bits.push('ทุน ' + fmt(p.lifeCoverage));
    if (p.premium) bits.push('เบี้ย ' + fmt(p.premium) + (C.payMode(p).perYear ? '/ปี' : ' ครั้งเดียว'));
    if (p.riders.length) bits.push('สัญญาเพิ่มเติม ' + p.riders.length);
    const flag = [];
    if (!C.policyActive(p)) flag.push(p.status);
    if (item.hidden) flag.push('ซ่อนจากสรุปในแอปเดิม');
    if (item.flags.typeDefault) flag.push('ประเภท: ตลอดชีพ (ตรวจ)'); else flag.push('ประเภท: ' + p.type);
    return '<li class="' + (skipped ? 'skip' : '') + '">' + E(bits.join(' · ')) +
      ' <span class="flag">' + E(flag.join(' · ')) + '</span>' + (skipped ? ' — มีอยู่แล้ว ข้าม' : '') + '</li>';
  }

  function showReview() {
    setStep(2, 'ตรวจก่อนนำเข้า');
    const user = ui.host.getUser();
    const rows = plan(ui.conv, (user && user.data) || {}, { includeHidden: ui.includeHidden });
    ui.rows = rows;
    const s = ui.conv.stats;
    const picked = rows.filter((r, i) => r.todo && !ui.off[i]);
    const nNew = picked.filter(r => !r.match).length, nPol = picked.reduce((a, r) => a + r.add.length, 0);
    const nHave = rows.filter(r => r.match).length, nSkip = rows.reduce((a, r) => a + r.skip.length, 0);
    const notes = noticeLines(s);
    const list = rows.map((r, i) => {
      const p = r.person;
      const tag = !r.match ? '<span class="oi-tag">ลูกค้าใหม่</span>'
        : r.todo ? '<span class="oi-tag have">มีอยู่แล้ว · เพิ่มรายการ</span>' : '<span class="oi-tag none">มีอยู่แล้ว · ไม่มีรายการใหม่</span>';
      const sub = [];
      if (r.match) sub.push(r.by === 'src' ? 'เคยนำเข้าแล้ว' : 'ชื่อตรงกับ “' + fullNameOf(r.match) + '”');
      sub.push(r.add.length ? 'เพิ่มกรมธรรม์ ' + r.add.length + ' ฉบับ' : 'ไม่มีกรมธรรม์ใหม่');
      if (r.skip.length) sub.push('ข้าม ' + r.skip.length + ' ฉบับที่มีอยู่แล้ว');
      if (r.fills.length) sub.push('เติมช่องที่ว่าง: ' + r.fills.map(f => f.label).join(' '));
      if (r.match && r.family) sub.push('ใส่ครอบครัว');
      const n = r.add.length + r.skip.length;
      const details = ui.open[i] ? '<ul class="oi-pols">' + r.add.map(x => policyLine(x, false)).join('') + r.skip.map(x => policyLine(x, true)).join('') + '</ul>' : '';
      return '<div class="oi-row' + (r.todo && !ui.off[i] ? '' : ' off') + '">' +
        '<input type="checkbox" data-i="' + i + '" aria-label="นำเข้า ' + E(p.name) + '"' + (r.todo ? (ui.off[i] ? '' : ' checked') : ' disabled') + '>' +
        '<div><span class="oi-name">' + E(p.name) + '</span>' + (p.nickname ? ' <span class="oi-sub">(' + E(p.nickname) + ')</span>' : '') +
        (p.family ? '<span class="oi-fam">' + E(p.family) + '</span>' : '') +
        '<div class="oi-sub">' + E(sub.join(' · ')) + (n ? ' · <button type="button" class="oi-link" data-open="' + i + '">' + (ui.open[i] ? 'ซ่อนรายการ' : 'ดูรายการ') + '</button>' : '') + '</div></div>' +
        tag + details + '</div>';
    }).join('');
    $('oi-body').innerHTML =
      '<div class="oi-muted" style="margin-bottom:10px;">ไฟล์ ' + E(ui.fileName) + ' · ลูกค้า ' + s.customers + ' คน · กรมธรรม์ ' + s.policies + ' ฉบับ' +
      (s.riderRows ? ' · สัญญาเพิ่มเติมที่เพิ่มแยก ' + s.riderRows + ' รายการ' : '') + '</div>' +
      '<div class="oi-kpis">' +
      '<div class="oi-kpi gold"><b id="oi-n-new">' + nNew + '</b><span>ลูกค้าใหม่</span></div>' +
      '<div class="oi-kpi gold"><b id="oi-n-pol">' + nPol + '</b><span>กรมธรรม์ที่จะเพิ่ม</span></div>' +
      '<div class="oi-kpi"><b id="oi-n-have">' + nHave + '</b><span>ลูกค้าที่มีอยู่แล้ว</span></div>' +
      '<div class="oi-kpi"><b id="oi-n-skip">' + nSkip + '</b><span>กรมธรรม์ที่ข้าม</span></div></div>' +
      (notes.length ? '<ul class="oi-notes" id="oi-notes">' + notes.map(t => '<li>' + E(t) + '</li>').join('') + '</ul>' : '') +
      (s.hidden ? '<label class="oi-opt"><input type="checkbox" id="oi-hidden"' + (ui.includeHidden ? ' checked' : '') + '><span>นำเข้ากรมธรรม์ที่แอปเดิมตั้งไว้ “ไม่แสดงในสรุป” ด้วย (' + s.hidden + ' ฉบับ)</span></label>' : '') +
      '<div class="oi-listhead"><span>เลือกลูกค้าที่จะนำเข้า</span><span><button type="button" class="oi-link" id="oi-all">เลือกทั้งหมด</button> · ' +
      '<button type="button" class="oi-link" id="oi-none">ไม่เลือกเลย</button></span></div>' +
      '<div class="oi-list" id="oi-list">' + list + '</div>';
    $('oi-foot').innerHTML = '<button type="button" class="oi-btn plain" id="oi-back">เลือกไฟล์อื่น</button>' +
      '<button type="button" class="oi-btn primary" id="oi-go"' + (picked.length ? '' : ' disabled') + '>' +
      (picked.length ? 'นำเข้า' + (nNew ? ' ลูกค้าใหม่ ' + nNew + ' คน' : '') + (nNew && nPol ? ' ·' : '') + (nPol ? ' กรมธรรม์ ' + nPol + ' ฉบับ' : '') +
        (!nNew && !nPol ? ' (เติมข้อมูลลูกค้า ' + picked.length + ' คน)' : '') : 'ไม่มีรายการใหม่ให้นำเข้า') + '</button>';
    $('oi-back').onclick = () => showPick();
    $('oi-go').onclick = runImport;
    const keep = () => { const b = $('oi-body'); const y = b.scrollTop; showReview(); $('oi-body').scrollTop = y; };
    $('oi-list').onclick = e => {
      const t = e.target;
      if (t.dataset && t.dataset.open != null) { ui.open[t.dataset.open] = !ui.open[t.dataset.open]; keep(); }
    };
    $('oi-list').onchange = e => {
      const t = e.target;
      if (t.dataset && t.dataset.i != null) { ui.off[t.dataset.i] = !t.checked; keep(); }
    };
    $('oi-all').onclick = () => { ui.off = {}; keep(); };
    $('oi-none').onclick = () => { rows.forEach((r, i) => { ui.off[i] = true; }); keep(); };
    if ($('oi-hidden')) $('oi-hidden').onchange = e => { ui.includeHidden = e.target.checked; keep(); };
  }

  function runImport() {
    if (!ui || ui.busy) return;
    const rows = ui.rows.filter((r, i) => r.todo && !ui.off[i]);
    if (!rows.length) return;
    let res = null, error = '';
    try { ui.host.update(u => { res = apply(rows, u); }); }
    catch (e) { error = (e && e.message) || 'ไม่ทราบสาเหตุ'; }
    /* ตรวจว่าบันทึกลงเครื่องจริง (พื้นที่เก็บข้อมูลเต็มจะบันทึกไม่ได้) */
    const user = ui.host.getUser();
    const clients = (user && user.data && user.data.clients) || [];
    const saved = res && res.clients.every(id => clients.some(c => c.id === id)) &&
      res.policies.every(x => { const c = clients.find(k => k.id === x.clientId); return !!c && (c.policies || []).some(p => p.id === x.policyId); });
    if (!res || !saved) {
      $('oi-body').insertAdjacentHTML('afterbegin', '<div class="oi-err" id="oi-err" style="margin:0 0 12px;">บันทึกไม่สำเร็จ — ข้อมูลยังไม่ถูกนำเข้า' +
        (error ? ' (' + E(error) + ')' : ' (พื้นที่เก็บข้อมูลของเบราว์เซอร์อาจเต็ม)') + '</div>');
      $('oi-body').scrollTop = 0;
      return;
    }
    ui.changed = true;
    ui.result = res;
    showDone();
  }

  function showDone(undone) {
    setStep(3, undone ? 'เลิกทำแล้ว' : 'เสร็จ');
    const c = ui.result.counts;
    const parts = ['ลูกค้าใหม่ ' + c.clients + ' คน', 'กรมธรรม์ ' + c.policies + ' ฉบับ'];
    if (c.families) parts.push('ครอบครัวใหม่ ' + c.families);
    if (c.fills) parts.push('เติมช่องที่ว่าง ' + c.fills + ' ช่อง');
    $('oi-body').innerHTML = undone
      ? '<div class="oi-done"><div class="big">เลิกทำการนำเข้าแล้ว</div><div class="oi-muted">ข้อมูลกลับเป็นเหมือนก่อนนำเข้า</div></div>'
      : '<div class="oi-done"><div class="big">นำเข้าแล้ว</div><div id="oi-result">' + E(parts.join(' · ')) + '</div>' +
        '<div class="oi-muted" style="margin-top:10px;">เปิดดูได้ที่รายชื่อลูกค้า และหน้าสรุปกรมธรรม์ของแต่ละคน · กรมธรรม์ที่นำเข้ามีหมายเหตุบอกสิ่งที่ควรตรวจ<br>' +
        'ถ้าผลไม่ถูกต้อง กด “เลิกทำการนำเข้านี้” ก่อนปิดหน้าต่าง</div></div>';
    $('oi-foot').innerHTML = (undone ? '' : '<button type="button" class="oi-btn plain" id="oi-undo">เลิกทำการนำเข้านี้</button>') +
      '<button type="button" class="oi-btn primary" id="oi-close">' + (undone ? 'ปิด' : 'เสร็จ') + '</button>';
    $('oi-close').onclick = close;
    if ($('oi-undo')) $('oi-undo').onclick = () => {
      try { ui.host.update(u => undo(ui.result, u)); } catch (e) { return; }
      showDone(true);
    };
  }

  window.OfficeImport = {
    open, close, readXlsx, parseBook, convert, plan, apply, undo, APP_NAME,
    _test: { zipOpen, toIso, toNum, splitName, nameKey, familyKey, normNo, orderRows, convertPolicy, noticeLines, SRC },
  };
})();
