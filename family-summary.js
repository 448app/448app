/* family-summary.js — "สรุปทั้งครอบครัว" + PDF ครอบครัว (ปุ่มในหน้ารายชื่อลูกค้า และหน้าสรุปกรมธรรม์)
   ─────────────────────────────────────────────────────────────────
   ที่มา     แอป "สรุปกรมธรรม์" ของสำนักงานมีหน้าครอบครัว: ตารางสรุปของสมาชิกทุกคนต่อกันเป็นเอกสารเดียว + สรุปเบี้ยทั้งครอบครัว + PDF แนวนอน
   เนื้อหา   1) ตัวเลขสรุป (สมาชิก · กรมธรรม์ที่มีผลบังคับ · เบี้ยรวมต่อปี)
            2) แถบครอบครัว → ตารางของสมาชิกทีละคน (ลูกค้า › หัวคอลัมน์ › กรมธรรม์ › รวม) — คอลัมน์ชุดเดียวกันทุกคน
            3) สรุปเบี้ยประกันภัยทั้งครอบครัว (สมาชิกละ 1 แถว + รวม)
            4) กราฟความคุ้มครองเทียบกับระดับที่แนะนำ รายคน (เลือกไม่แสดงได้ — จำไว้เฉพาะระหว่างที่เปิดหน้านี้อยู่)
            5) หมายเหตุ · ผู้จัดทำ · ข้อควรทราบ
   ตัวเลข   ทั้งหมดมาจากสูตรกลาง calc.js หมวด 7 (CALC.familySummary): ตารางของแต่ละคน = CALC.policySummary ของคนนั้น
            กราฟ = CALC.coverageAxes ชุดเดียวกับกราฟใยแมงมุมของหน้าสรุปกรมธรรม์ · ไฟล์นี้วาดอย่างเดียว ไม่มีสูตร
            ช่องของตาราง (cellHTML) ใช้กติกาเดียวกับตารางในไฟล์สรุปแผน (_pfPolicyTableHTML ใน plan_summary.html) — tests.html เทียบสองที่นี้ให้ตรงกัน
   หน้าจอ    หน้าต่างเต็มจอ (ตาราง 16–20 คอลัมน์ต้องใช้ความกว้างทั้งจอ) · จอแคบแสดงกรมธรรม์เป็นการ์ด
   PDF      เอกสารแยก มี HTML/CSS ของตัวเอง (ไม่พึ่ง style ของหน้า) กระดาษ A4 แนวนอนทั้งฉบับ → เปิดหน้าต่างพิมพ์ ผู้ใช้เลือก "บันทึกเป็น PDF"
            หน้าต่างใหม่ถูกบล็อก → พิมพ์ผ่าน iframe ในหน้าเดิม (วิธีเดียวกับไฟล์สรุปแผน)
   ข้อมูล    อ่านอย่างเดียว ไม่บันทึกอะไรลงเครื่อง ไม่ส่งข้อมูลออกไปที่ใด
   ทดสอบ   tests.html กลุ่ม "สรุปทั้งครอบครัว"
*/
(function () {
  'use strict';
  if (window.FamilySummary) return;

  const E = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const F = n => CALC.sumFmt(n);
  const R0 = n => F(Math.round(Number(n) || 0));
  const FONT_LINK = '<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@300;400;500;600;700&family=Prompt:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">';
  const TITLE_RE = /^(คุณ|นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง|ดร\.|mr\.?|mrs\.?|ms\.?|miss)\s*/i;

  /* ═══════════════ 1. ข้อมูล ═══════════════ */
  /** สมาชิกของครอบครัว (เรียงตามรายชื่อลูกค้า) → CALC.familySummary · todayIso ไม่ส่ง = วันนี้ */
  function model(user, familyId, todayIso) {
    const data = (user && user.data) || {};
    const fam = (data.families || []).find(f => f && f.id === familyId) || null;
    const members = familyId ? (data.clients || []).filter(c => c && c.familyId === familyId) : [];
    const fm = CALC.familySummary(members, { today: todayIso, familyName: fam ? fam.name : '' });
    fm.familyId = familyId;
    return fm;
  }

  /* ═══════════════ 2. สไตล์ ═══════════════
     DOC_CSS = เอกสาร (ใช้ทั้งในหน้าต่างและในไฟล์พิมพ์ — ใช้หน่วย px และสีตรง ๆ ไม่พึ่งตัวแปรของหน้า)
     สี Money Match Design System: Navy Deep #101A3D (แถบครอบครัว) · Brand Navy #1B2A5E (หัวคอลัมน์) · น้ำเงินอ่อน #EEF1FA + เส้นทอง #C79A3F (แถบลูกค้า)
     · ทองอ่อน #FBF2E4 + เส้นทอง (แถวรวม) · เส้นตาราง #E4E7F0 — ทองใช้เป็นเส้น/จุดเน้นเท่านั้น
     ตัวอักษรของตาราง = ความกว้างที่มี ÷ --fs-em (ความกว้างรวมของคอลัมน์เป็น em) → พอดีจอโน้ตบุ๊กและพอดีหน้า A4 แนวนอนโดยไม่ต้องเลื่อนข้าง
     เส้นตารางเป็นของแต่ละช่อง (border-collapse: separate) — ตารางที่ยาวข้ามหน้าไม่มีเส้นคอลัมน์ลากต่อในที่ว่างท้ายหน้า */
  const DISPLAY = "'Prompt','IBM Plex Sans Thai',sans-serif";
  const DOC_CSS = `
.fs-doc{font-family:'IBM Plex Sans Thai','Sarabun',sans-serif;color:#101A3D;line-height:1.5;font-size:14px;container-type:inline-size;container-name:fsdoc;}
.fs-doc,.fs-doc *{box-sizing:border-box;}
.fs-doc p{margin:0;font-size:inherit;line-height:inherit;}
.fs-doc table{border-collapse:separate;border-spacing:0;}
.fs-num{font-variant-numeric:tabular-nums;white-space:nowrap;font-weight:500;}
.fs-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:0 0 14px;}
.fs-kpi{border:1px solid #E4E7F0;border-radius:12px;padding:10px 14px;background:#fff;min-width:0;}
.fs-kpi-lbl{font-size:12px;color:#6C7490;}
.fs-kpi-val{font-family:${DISPLAY};font-weight:600;font-size:21px;color:#1B2A5E;line-height:1.3;font-variant-numeric:tabular-nums;}
.fs-kpi-val small{font-family:'IBM Plex Sans Thai',sans-serif;font-size:13px;font-weight:500;color:#6C7490;}
.fs-kpi-sub{font-size:12px;color:#6C7490;min-height:18px;}
.fs-scroll{overflow-x:auto;container-type:inline-size;}
.fs-sheet{min-width:calc(var(--fs-em,90) * 10px);font-size:11px;font-size:clamp(10px,calc(100cqi / var(--fs-em,90)),13px);line-height:1.45;}
.fs-family{background:#101A3D;color:#fff;font-family:${DISPLAY};font-weight:600;font-size:1.35em;text-align:center;padding:.5em;border-radius:10px 10px 0 0;break-after:avoid;page-break-after:avoid;}
.fs-member{margin-bottom:.9em;}
.fs-table{width:100%;table-layout:auto;}
.fs-table th,.fs-table td{border:0 solid #E4E7F0;border-right-width:1px;border-bottom-width:1px;padding:.5em .25em;text-align:center;vertical-align:middle;overflow-wrap:anywhere;font-weight:400;}
.fs-table tr>:first-child{border-left-width:1px;}
.fs-person td{background:#EEF1FA;color:#1B2A5E;font-family:${DISPLAY};font-weight:600;font-size:1.25em;padding:.45em;border-top-width:1px;border-bottom:2px solid #C79A3F;}
.fs-person small{font-family:'IBM Plex Sans Thai',sans-serif;font-size:.78em;font-weight:500;color:#4A5473;margin-left:.7em;white-space:nowrap;}
.fs-head th{background:#1B2A5E;color:#fff;font-weight:600;white-space:pre-line;overflow-wrap:normal;border-color:rgba(255,255,255,.2);border-bottom-color:#1B2A5E;}
.fs-head th:first-child{border-left-color:#1B2A5E;}
.fs-head th:last-child{border-right-color:#1B2A5E;}
.fs-row td{background:#fff;}
.fs-row.inactive td{color:#8B93AB;}
.fs-none td{color:#6C7490;padding:.9em;}
.fs-plan{font-weight:600;color:#1B2A5E;}
.fs-pill{display:inline-block;margin-top:2px;padding:0 6px;border-radius:999px;background:#EEF1FA;color:#4A5473;font-size:.88em;font-weight:500;white-space:nowrap;}
.fs-unit{font-size:.9em;color:#6C7490;font-weight:400;white-space:nowrap;}
.fs-note{display:block;font-size:.9em;color:#6C7490;font-weight:400;line-height:1.3;}
.fs-flag{display:block;font-size:.9em;font-weight:600;line-height:1.3;}
.fs-flag.warn{color:#B4690E;}
.fs-flag.danger{color:#B3261E;}
.fs-flag.off{color:#6C7490;}
.fs-off,.fs-off .fs-note,.fs-off .fs-unit,.fs-off b{color:#8B93AB;}
.fs-entry + .fs-entry{margin-top:3px;padding-top:3px;border-top:1px dashed #E4E7F0;}
.fs-dash{color:#C3CADD;}
.fs-total td{background:#FBF2E4;border-top:2px solid #C79A3F;font-weight:700;color:#101A3D;}
.fs-total .fs-num{font-weight:600;}
.fs-total-label{text-align:right !important;padding-right:10px !important;font-family:${DISPLAY};}
.fs-over{margin:16px 0 0 auto;max-width:640px;}
.fs-over-table{width:100%;font-size:13px;line-height:1.45;}
.fs-over-table th,.fs-over-table td{border:0 solid #E4E7F0;border-right-width:1px;border-bottom-width:1px;padding:7px 10px;vertical-align:middle;text-align:center;font-weight:400;}
.fs-over-table tr>:first-child{border-left-width:1px;text-align:left;}
.fs-over-table tr>:last-child{text-align:right;}
.fs-over-table .fs-band td{background:#101A3D;color:#fff;font-family:${DISPLAY};font-weight:600;font-size:14px;text-align:center;padding:8px 10px;border-color:#101A3D;border-radius:10px 10px 0 0;}
.fs-over-table .fs-head th{white-space:normal;font-weight:600;border-color:rgba(255,255,255,.2);border-bottom-color:#1B2A5E;}
.fs-over-table .fs-head th:first-child{border-left-color:#1B2A5E;}
.fs-over-table .fs-head th:last-child{border-right-color:#1B2A5E;}
.fs-over-table .fs-total td{border-top:2px solid #C79A3F;font-weight:700;}
.fs-over-name{font-weight:600;color:#1B2A5E;}
.fs-link{background:none;border:0;padding:0;margin:0;font:inherit;font-weight:600;color:#1B2A5E;cursor:pointer;text-align:left;text-decoration:underline;text-decoration-color:#C3CADD;text-underline-offset:3px;}
.fs-link:hover{text-decoration-color:#1B2A5E;}
.fs-over-sub{display:block;font-size:11.5px;color:#6C7490;font-weight:400;line-height:1.4;}
.fs-sec-title{font-family:${DISPLAY};font-weight:600;font-size:15px;color:#101A3D;margin:22px 0 2px;break-after:avoid;page-break-after:avoid;}
.fs-legend{display:flex;gap:6px 16px;flex-wrap:wrap;font-size:11.5px;color:#6C7490;margin:0 0 10px;break-after:avoid;page-break-after:avoid;}
.fs-legend i{display:inline-block;vertical-align:middle;margin-right:5px;}
.fs-lg-have{width:12px;height:12px;border:2px solid #1B2A5E;background:rgba(27,42,94,.14);border-radius:2px;}
.fs-lg-rec{width:18px;height:0;border-top:2px dashed #C79A3F;}
.fs-chart-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}
.fs-chart{border:1px solid #E4E7F0;border-radius:12px;background:#fff;padding:12px 14px;min-width:0;break-inside:avoid;page-break-inside:avoid;}
.fs-chart-name{font-family:${DISPLAY};font-weight:600;font-size:14px;color:#1B2A5E;border-bottom:2px solid #C79A3F;padding-bottom:6px;margin-bottom:8px;}
.fs-chart-name small{font-family:'IBM Plex Sans Thai',sans-serif;font-size:12px;font-weight:500;color:#4A5473;margin-left:8px;white-space:nowrap;}
.fs-chart-body{display:grid;grid-template-columns:minmax(0,260px) minmax(0,1fr);gap:8px 14px;align-items:center;}
.fs-radar{width:100%;height:auto;display:block;font-family:'IBM Plex Sans Thai','Sarabun',sans-serif;}
.fs-axes{width:100%;font-size:12px;line-height:1.4;}
.fs-axes th{font-weight:600;color:#6C7490;font-size:11px;text-align:right;padding:3px 4px;border-bottom:1px solid #E4E7F0;}
.fs-axes td{padding:4px;text-align:right;border-bottom:1px solid #EDEFF5;vertical-align:top;}
.fs-axes th:first-child,.fs-axes td:first-child{text-align:left;}
.fs-axes tr:last-child td{border-bottom:0;}
.fs-axes .fs-pct{font-weight:600;font-variant-numeric:tabular-nums;}
.fs-st{display:block;font-size:10.5px;font-weight:500;white-space:nowrap;}
.fs-lv-danger .fs-pct,.fs-lv-danger .fs-st{color:#B3261E;}
.fs-lv-warn .fs-pct,.fs-lv-warn .fs-st{color:#B4761A;}
.fs-lv-ok .fs-pct,.fs-lv-ok .fs-st{color:#1F7A55;}
.fs-lv-none .fs-pct,.fs-lv-none .fs-st{color:#6C7490;}
.fs-foot{font-size:11.5px;color:#6C7490;margin-top:12px;line-height:1.6;}
.fs-end{margin-top:16px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.7fr);gap:12px;align-items:start;break-inside:avoid;page-break-inside:avoid;}
.fs-end.one{grid-template-columns:minmax(0,1fr);}
.fs-agent{border:1px solid #E4E7F0;border-radius:12px;background:#fff;padding:10px 14px;font-size:12px;line-height:1.55;color:#4A5473;overflow-wrap:anywhere;}
.fs-agent-lbl{font-family:'IBM Plex Mono','IBM Plex Sans Thai',monospace;font-size:10.5px;letter-spacing:.06em;color:#6C7490;}
.fs-agent-name{font-family:${DISPLAY};font-weight:600;font-size:14px;color:#101A3D;}
.fs-disc{border:1px solid #E4E7F0;border-radius:12px;background:#F6F7FB;padding:10px 14px;font-size:11px;line-height:1.55;color:#4A5473;}
.fs-disc p + p{margin-top:2px;}
.fs-disc-title{font-weight:700;color:#1B2A5E;font-size:11.5px;margin-bottom:2px;}
.fs-disc b{color:#101A3D;}
.fs-empty{border:1px dashed #C3CADD;border-radius:12px;background:#fff;padding:28px 16px;text-align:center;color:#6C7490;font-size:14px;}
.fs-hint{font-size:11.5px;color:#6C7490;text-align:right;margin-top:4px;}
.fs-cards{display:none;}
.fs-card-band{text-align:center;font-family:${DISPLAY};font-weight:600;padding:8px 10px;}
.fs-card-band.family{background:#101A3D;color:#fff;border-radius:12px 12px 0 0;font-size:15px;}
.fs-card-band.person{background:#EEF1FA;color:#1B2A5E;border-bottom:2px solid #C79A3F;font-size:14px;margin-bottom:10px;}
.fs-card-band.person small{font-family:'IBM Plex Sans Thai',sans-serif;font-size:12px;font-weight:500;color:#4A5473;margin-left:8px;white-space:nowrap;}
.fs-card-list{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-items:start;}
.fs-card{border:1px solid #E4E7F0;border-radius:12px;padding:12px 14px;background:#fff;font-size:13.5px;color:#101A3D;}
.fs-card.inactive{color:#8B93AB;}
.fs-card-top{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;}
.fs-card-co{color:#6C7490;font-size:12.5px;}
.fs-card .fs-pill{margin-top:0;font-size:11.5px;}
.fs-card-plan{margin-top:4px;font-weight:600;color:#1B2A5E;overflow-wrap:anywhere;}
.fs-card-meta{margin-top:3px;font-size:12.5px;color:#6C7490;line-height:1.5;}
.fs-card-meta .fs-flag{display:inline;font-size:inherit;}
.fs-card-lines{margin-top:10px;border-top:1px solid #E4E7F0;}
.fs-card-lines>div{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:6px 0;border-bottom:1px solid #E4E7F0;}
.fs-card-lines>div>span:first-child{font-weight:600;flex-shrink:0;}
.fs-card-lines>div>span:last-child{text-align:right;}
.fs-card-foot{margin-top:10px;line-height:1.5;}
.fs-card-total{margin:10px 0 18px;background:#FBF2E4;border:1px solid #EBD9B8;border-top:2px solid #C79A3F;border-radius:0 0 12px 12px;padding:10px 14px;font-size:13.5px;color:#101A3D;}
.fs-card-total-head{font-family:${DISPLAY};font-weight:600;}
.fs-card-total .fs-card-lines{margin-top:8px;border-top-color:#EBD9B8;}
.fs-card-total .fs-card-lines>div{border-bottom-color:#EBD9B8;}
.fs-card-total-prem{margin-top:8px;display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-weight:700;}
.fs-card-total-sub{text-align:right;font-size:12px;color:#6C7490;}
.fs-card-none{border:1px dashed #C3CADD;border-radius:12px;padding:14px;text-align:center;color:#6C7490;font-size:13px;margin-bottom:18px;background:#fff;}
@media (max-width:760px){
  .fs-scroll{display:none;} .fs-cards{display:block;}
  .fs-kpis{grid-template-columns:repeat(2,minmax(0,1fr));} .fs-kpi:last-child{grid-column:1 / -1;}
  .fs-chart-grid{grid-template-columns:minmax(0,1fr);} .fs-end{grid-template-columns:minmax(0,1fr);} .fs-over{max-width:none;}
}
@container fsdoc (max-width:700px){
  .fs-scroll{display:none;} .fs-cards{display:block;}
  .fs-kpis{grid-template-columns:repeat(2,minmax(0,1fr));} .fs-kpi:last-child{grid-column:1 / -1;}
  .fs-end{grid-template-columns:minmax(0,1fr);} .fs-over{max-width:none;}
}
@container fsdoc (max-width:900px){ .fs-chart-grid{grid-template-columns:minmax(0,1fr);} }
@container fsdoc (max-width:440px){ .fs-chart-body{grid-template-columns:minmax(0,1fr);} .fs-radar{max-width:260px;margin:0 auto;} }
`;

  /* ส่วนของไฟล์พิมพ์เท่านั้น (.fs-print) — บังคับแบบตารางเสมอ ไม่ว่าหน้าต่างที่ใช้พิมพ์จะกว้างเท่าไร
     ตารางของสมาชิกต่อกันไปจนเต็มหน้า (ไม่เว้นที่ว่างท้ายหน้าเพื่อขึ้นหน้าใหม่ทั้งตาราง): ตัดหน้าได้เฉพาะระหว่างแถว ไม่ตัดกลางแถว
     · ตารางที่ข้ามหน้า แถบลูกค้า + หัวคอลัมน์ (<thead>) พิมพ์ซ้ำเองในหน้าถัดไป · หัวตารางไม่ค้างท้ายหน้าตามลำพัง · แถวรวมไม่ขึ้นหน้าใหม่ตามลำพัง */
  const PRINT_CSS = `
@page{size:A4 landscape;margin:10mm;}
html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
*{-webkit-print-color-adjust:exact !important;print-color-adjust:exact !important;}
.fs-print{font-size:12px;}
.fs-print .fs-scroll{display:block !important;overflow:visible;}
.fs-print .fs-cards{display:none !important;}
.fs-print .fs-sheet{min-width:0;font-size:10px;font-size:clamp(8px,calc(100cqi / var(--fs-em,90)),12.5px);}
.fs-print .fs-table tr{break-inside:avoid;page-break-inside:avoid;}
.fs-print .fs-table thead{break-after:avoid;page-break-after:avoid;}
.fs-print .fs-total{break-before:avoid;page-break-before:avoid;}
.fs-print .fs-over{break-inside:avoid;page-break-inside:avoid;max-width:640px !important;}
.fs-print .fs-kpis{grid-template-columns:repeat(3,minmax(0,1fr)) !important;margin-bottom:10px;}
.fs-print .fs-kpi{padding:7px 12px;grid-column:auto !important;}
.fs-print .fs-kpi-val{font-size:18px;}
.fs-print .fs-chart-grid{grid-template-columns:repeat(2,minmax(0,1fr)) !important;}
.fs-print .fs-chart-body{grid-template-columns:minmax(0,205px) minmax(0,1fr) !important;}
.fs-print .fs-chart{padding:9px 12px;}
.fs-print .fs-axes{font-size:10px;}
.fs-print .fs-axes th{font-size:9.5px;}
.fs-print .fs-st{font-size:9px;}
.fs-print .fs-end{grid-template-columns:minmax(0,1fr) minmax(0,1.7fr) !important;}
.fs-print .fs-end.one{grid-template-columns:minmax(0,1fr) !important;}
.fs-print .fs-disc{font-size:9.5px;}
.fs-print .fs-agent{font-size:10.5px;}
.fs-print .fs-foot{font-size:10px;}
.fs-print-head{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #E4E7F0;}
.fs-logo{width:42mm;height:auto;display:block;}
.fs-doc-title{font-family:${DISPLAY};font-weight:600;font-size:17px;color:#101A3D;text-align:right;line-height:1.3;}
.fs-doc-sub{font-size:11.5px;color:#6C7490;text-align:right;}
`;

  /* หน้าต่าง (เฉพาะบนจอ) — z-index 9500: อยู่เหนือปุ่มเมนูลอยมุมขวาล่างของแอป (sidebar-scroll.js · 9000) ซึ่งไม่อย่างนั้นจะทับคอลัมน์เบี้ยฯ ที่ขอบขวา
     · ต่ำกว่าข้อความแจ้งเตือนของหน้า (9999) */
  const UI_CSS = `
.fs-overlay{position:fixed;top:0;right:0;bottom:0;left:0;z-index:9500;background:#F6F7FB;display:flex;flex-direction:column;font-family:'IBM Plex Sans Thai','Sarabun',sans-serif;color:#101A3D;}
.fs-bar{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;padding:10px 20px;background:#fff;border-bottom:1px solid #E4E7F0;}
.fs-bar-title{flex:1 1 200px;min-width:0;}
.fs-eyebrow{font-family:'IBM Plex Mono','IBM Plex Sans Thai',monospace;font-size:11px;letter-spacing:.08em;color:#6C7490;}
.fs-bar h3{font-family:${DISPLAY};font-size:18px;font-weight:600;margin:0;line-height:1.3;color:#101A3D;overflow-wrap:anywhere;}
.fs-bar-sub{font-size:12px;color:#6C7490;line-height:1.4;}
.fs-opt{display:inline-flex;align-items:center;gap:6px;font-size:13.5px;color:#101A3D;cursor:pointer;white-space:nowrap;}
.fs-opt input{width:16px;height:16px;accent-color:#1B2A5E;margin:0;}
.fs-btn{padding:9px 16px;border-radius:10px;font-family:inherit;font-size:14px;font-weight:600;cursor:pointer;border:1.5px solid #1B2A5E;background:#1B2A5E;color:#fff;white-space:nowrap;line-height:1.3;}
.fs-btn:hover{background:#101A3D;}
.fs-btn:disabled{opacity:.45;cursor:not-allowed;}
.fs-x{border:none;background:transparent;font-size:24px;line-height:1;color:#6C7490;cursor:pointer;padding:4px 10px;border-radius:8px;font-family:inherit;}
.fs-x:hover{background:#EEF1FA;color:#101A3D;}
.fs-btn:focus-visible,.fs-x:focus-visible,.fs-link:focus-visible,.fs-opt input:focus-visible{outline:2px solid #2E4CA6;outline-offset:2px;}
.fs-msg{flex:1 1 100%;font-size:12.5px;color:#B4761A;}
.fs-msg:empty{display:none;}
.fs-body{flex:1;min-height:0;overflow:auto;padding:16px 20px 32px;overscroll-behavior:contain;}
.fs-body>.fs-doc,.fs-body>.fs-empty{max-width:1500px;margin:0 auto;}
/* จอแคบ: แถวบน = ชื่อครอบครัว + ปุ่มปิด · แถวล่าง = ตัวเลือกกราฟ + ปุ่ม PDF · บรรทัดสรุปซ่อน (ตัวเลขเดียวกันอยู่ในกล่องด้านล่างแล้ว) */
@media (max-width:600px){
  .fs-bar{padding:10px 12px;gap:8px 10px;}
  .fs-bar-title{order:1;flex:1 1 calc(100% - 60px);}
  .fs-x{order:2;}
  .fs-opt{order:3;flex:1 1 auto;}
  .fs-btn{order:4;padding:8px 12px;font-size:13px;}
  .fs-msg{order:5;}
  .fs-bar-sub{display:none;}
  .fs-body{padding:12px 12px 28px;}
}
`;

  /* ═══════════════ 3. วาดเอกสาร ═══════════════ */
  const dash = '<span class="fs-dash">-</span>';
  const num = v => '<span class="fs-num">' + F(v) + '</span>';
  const txt = t => '<span class="fs-num">' + E(t) + '</span>';
  const unitOf = col => col.unit ? ' <span class="fs-unit">' + E(col.unit) + '</span>' : '';
  const entry = e => '<div class="fs-entry">' + num(e.amount) + (e.unit ? ' <span class="fs-unit">' + E(e.unit) + '</span>' : '') +
    (e.note ? '<span class="fs-note">' + E(e.note) + '</span>' : '') + '</div>';
  /* แถวที่สัญญาหลักชำระเบี้ยครบแล้ว (CALC หมวด 4a) — ชุดเดียวกับหน้าสรุปกรมธรรม์และไฟล์สรุปแผน:
     allOff = ไม่มีเบี้ยที่นับเหลือ → เบี้ยเดิมสีจาง + “ไม่นับ” · partOff = ยังมีเบี้ยสัญญาเพิ่มเติมที่นับ → แสดงยอดที่นับ + บรรทัดสีจางบอกยอดที่ชำระครบแล้ว */
  const allOff = r => r.paidUp && r.premCount <= 0;
  const partOff = r => r.premOff > 0 && r.premCount > 0;
  const shownYear = r => partOff(r) ? r.premCount : r.premYear;
  const shownInst = r => partOff(r) ? r.premCountInst : r.premInst;
  const mute = (r, html) => allOff(r) ? '<span class="fs-off">' + html + '</span>' : html;

  function cellHTML(r, col) {
    switch (col.key) {
      case 'no':      return String(r.no);
      case 'company': return r.company ? E(r.company) : dash;
      case 'number':  return r.number ? E(r.number) : dash;
      case 'plan':    return '<span class="fs-plan">' + (E(r.name) || '-') + '</span>' + (r.type ? '<br><span class="fs-pill">' + E(r.type) + '</span>' : '');
      case 'agent':   return r.agent ? E(r.agent) : dash;
      case 'start':   return r.start ? txt(r.start) : dash;
      case 'end':     return (r.end ? txt(r.end) : dash) + (r.expiring ? '<span class="fs-flag warn">อีก ' + r.daysLeft + ' วัน</span>' : '');
      /* ครบกำหนดชำระเบี้ยฯ: วันที่ · สถานะ (ไม่มีผลบังคับ = สีจาง · หยุดพักชำระเบี้ย = สีเตือน) · ครบสัญญาแล้ว · ชำระครบแล้ว */
      case 'due':     return r.inactive ? '<span class="fs-flag off">' + E(r.due) + '</span>'
                           : /^\d/.test(r.due) ? txt(r.due)
                           : r.expired ? '<span class="fs-flag danger">' + E(r.due) + '</span>'
                           : r.holiday ? '<span class="fs-flag warn">' + E(r.due) + '</span>'
                           : (r.due === '-' ? dash : E(r.due));
      case 'premMonth': return r.premYear > 0 ? mute(r, num(Math.round(shownYear(r) / 12))) : dash;
      case 'premInst':  return r.premInst > 0 ? mute(r, num(shownInst(r)) + '<span class="fs-note">' + E(r.premMode) + '</span>') : dash;
      case 'premYear':  return r.premYear <= 0 ? dash
                             : allOff(r) ? mute(r, num(r.premYear) + '<span class="fs-note">ไม่นับ</span>')
                             : num(shownYear(r)) + (partOff(r) ? '<span class="fs-off"><span class="fs-note">ชำระครบ ' + F(r.premOff) + ' <span style="white-space:nowrap;">ไม่นับ</span></span></span>' : '');
      default:        return r.cov[col.key].length ? r.cov[col.key].map(entry).join('') : dash;
    }
  }

  /* แถบลูกค้า: ชื่อ (ชื่อเล่น) + อายุ */
  function bandHTML(sec) {
    return E(sec.personName) + (sec.nickname ? ' (' + E(sec.nickname) + ')' : '') + (sec.age != null ? '<small>อายุ ' + sec.age + ' ปี</small>' : '');
  }
  const totalLabel = m => 'รวม ' + m.activeCount + ' กรมธรรม์' + (m.inactiveCount ? 'ที่มีผลบังคับ' : '');

  /* ตารางของสมาชิก 1 คน — แถบลูกค้า + หัวคอลัมน์อยู่ใน <thead> (พิมพ์ซ้ำเองเมื่อยาวข้ามหน้า) · แถวรวมอยู่ท้าย <tbody> ไม่ใช้ <tfoot>
     (<tfoot> ถูกพิมพ์ซ้ำท้ายทุกหน้า — "รวม N กรมธรรม์" จะไปโผล่ใต้หน้าที่ยังไม่ครบ) */
  function memberTableHTML(sec, cols, wSum) {
    const m = sec.m, N = cols.length;
    const colgroup = '<colgroup>' + cols.map(c => '<col style="width:' + (c.w / wSum * 100).toFixed(2) + '%">').join('') + '</colgroup>';
    const band = '<tr class="fs-person"><td colspan="' + N + '">' + bandHTML(sec) + '</td></tr>';
    const open = '<div class="fs-member" data-fs-member="' + E(sec.id) + '"><table class="fs-table" aria-label="สรุปความคุ้มครองประกันภัย ' + E(sec.personName) + '">' + colgroup;
    if (!m.rows.length) {
      return open + '<thead>' + band + '</thead><tbody><tr class="fs-row fs-none"><td colspan="' + N + '">ยังไม่มีกรมธรรม์</td></tr></tbody></table></div>';
    }
    const head = '<tr class="fs-head">' + cols.map(c => '<th scope="col">' + E(c.title) + '</th>').join('') + '</tr>';
    const body = m.rows.map(r => '<tr class="fs-row' + (r.expired || r.inactive ? ' inactive' : '') + '">' +
      cols.map(c => '<td>' + cellHTML(r, c) + '</td>').join('') + '</tr>').join('');
    const firstCov = cols.findIndex(c => c.cov);
    /* ยอดรวม "รายงวด" แยกตามงวดชำระ (ไม่บวกรายเดือนกับราย 3 เดือนเข้าด้วยกัน) */
    const instTotal = m.total.premInst.map(g => '<div class="fs-entry">' + num(g.amount) + '<span class="fs-note">' + E(g.mode) + '</span></div>').join('');
    const totalCells = cols.slice(firstCov).map(c => {
      if (c.cov) return '<td>' + (!c.noTotal && m.total.cov[c.key] > 0 ? num(m.total.cov[c.key]) + unitOf(c) : '') + '</td>';
      if (c.key === 'premMonth') return '<td>' + (m.total.premYear > 0 ? num(Math.round(m.total.premMonth)) : '') + '</td>';
      if (c.key === 'premInst') return '<td>' + instTotal + '</td>';
      if (c.key === 'premYear') return '<td>' + (m.total.premYear > 0 ? num(m.total.premYear) : '') + '</td>';
      return '<td></td>';
    }).join('');
    return open + '<thead>' + band + head + '</thead><tbody>' + body +
      '<tr class="fs-total"><td colspan="' + firstCov + '" class="fs-total-label">' + totalLabel(m) + '</td>' + totalCells + '</tr>' +
      '</tbody></table></div>';
  }

  /* การ์ด (จอแคบ) — กรมธรรม์ละ 1 การ์ด แสดงเฉพาะคอลัมน์ที่มีข้อมูล (แบบเดียวกับหน้าสรุปกรมธรรม์ ไม่มีปุ่ม) */
  function cardsHTML(fm) {
    const covCols = fm.cols.filter(c => c.cov);
    const cardLabel = c => E(c.card || c.title.replace(/\n/g, ''));
    const one = sec => {
      const m = sec.m;
      const band = '<div class="fs-card-band person">' + bandHTML(sec) + '</div>';
      if (!m.rows.length) return band + '<div class="fs-card-none">ยังไม่มีกรมธรรม์</div>';
      const cards = m.rows.map(r => {
        const lines = covCols.filter(c => r.cov[c.key].length).map(c =>
          '<div><span>' + cardLabel(c) + '</span><span>' + r.cov[c.key].map(e =>
            num(e.amount) + (e.unit ? ' <span class="fs-unit">' + E(e.unit) + '</span>' : '') + (e.note ? ' <span class="fs-unit">' + E(e.note) + '</span>' : '')).join('<br>') + '</span></div>').join('');
        const meta = [
          r.inactive ? '<span class="fs-flag off">' + E(r.status) + '</span>' : r.holiday ? '<span class="fs-flag warn">' + E(r.status) + '</span>' : '',
          r.start ? 'เริ่ม ' + E(r.start) : '',
          !r.end ? '' : r.expired && !r.inactive ? '<span class="fs-flag danger">ครบสัญญาแล้ว ' + E(r.end) + '</span>'
            : 'ครบสัญญา ' + E(r.end) + (r.expiring ? ' <span class="fs-flag warn">(อีก ' + r.daysLeft + ' วัน)</span>' : ''),
          r.expired || r.inactive || r.holiday || r.due === '-' ? '' : /^\d/.test(r.due) ? 'ครบกำหนดชำระเบี้ย ' + E(r.due) : E(r.due),
          r.agent ? 'ตัวแทน ' + E(r.agent) : '',
        ].filter(Boolean).join(' · ');
        const py = shownYear(r), pi = shownInst(r);
        const premText = r.inactive && r.premYear > 0
            ? 'เบี้ย <b class="fs-num">' + F(r.premYear) + '</b> /ปี <span class="fs-unit">ไม่นับในยอดรวม</span>'
          : allOff(r) && r.premYear > 0
            ? '<span class="fs-off">เบี้ย <b class="fs-num">' + F(r.premYear) + '</b> /ปี <span class="fs-unit">ชำระครบแล้ว · ไม่นับในยอดรวม</span></span>'
          : (r.premInst > 0 && r.premYear > 0
            ? 'เบี้ย <b class="fs-num">' + F(pi) + '</b> /งวด <span class="fs-unit">' + E(r.premMode) + ' · ' + F(py) + ' /ปี</span>'
          : r.premInst > 0
            ? 'เบี้ย <b class="fs-num">' + F(r.premInst) + '</b> <span class="fs-unit">' + E(r.premMode) + '</span>'
          : r.premYear > 0
            ? 'เบี้ย <b class="fs-num">' + F(py) + '</b> /ปี <span class="fs-unit">เฉลี่ย ' + F(Math.round(py / 12)) + ' /เดือน</span>'
            : 'ยังไม่ได้กรอกเบี้ย') +
            (partOff(r) ? '<br><span class="fs-off"><span class="fs-unit">ชำระครบแล้ว ' + F(r.premOff) + ' /ปี · ไม่นับในยอดรวม</span></span>' : '');
        return '<div class="fs-card' + (r.expired || r.inactive ? ' inactive' : '') + '">' +
          '<div class="fs-card-top"><b>' + r.no + '.</b> <span class="fs-num">' + (E(r.number) || '-') + '</span>' +
            (r.company ? ' <span class="fs-card-co">' + E(r.company) + '</span>' : '') + (r.type ? ' <span class="fs-pill">' + E(r.type) + '</span>' : '') + '</div>' +
          '<div class="fs-card-plan">' + (E(r.name) || '-') + '</div>' +
          (meta ? '<div class="fs-card-meta">' + meta + '</div>' : '') +
          (lines ? '<div class="fs-card-lines">' + lines + '</div>' : '') +
          '<div class="fs-card-foot">' + premText + '</div>' +
        '</div>';
      }).join('');
      const totalLines = covCols.filter(c => !c.noTotal && m.total.cov[c.key] > 0).map(c =>
        '<div><span>' + cardLabel(c) + '</span><span>' + num(m.total.cov[c.key]) + unitOf(c) + '</span></div>').join('');
      return band + '<div class="fs-card-list">' + cards + '</div>' +
        '<div class="fs-card-total">' +
          '<div class="fs-card-total-head">' + totalLabel(m) + '</div>' +
          (totalLines ? '<div class="fs-card-lines">' + totalLines + '</div>' : '') +
          (m.total.premYear > 0
            ? '<div class="fs-card-total-prem"><span>เบี้ยรวมต่อปี</span><span class="fs-num">' + F(m.total.premYear) + '</span></div>' +
              '<div class="fs-card-total-sub">เฉลี่ย ' + F(Math.round(m.total.premMonth)) + ' /เดือน</div>' +
              (m.total.premInst.length ? '<div class="fs-card-total-sub">รายงวด: ' + m.total.premInst.map(g => F(g.amount) + ' ' + E(g.mode)).join(' · ') + '</div>' : '')
            : '') +
        '</div>';
    };
    return '<div class="fs-cards"><div class="fs-card-band family">' + E(fm.familyName) + '</div>' + fm.sections.map(one).join('') + '</div>';
  }

  function kpisHTML(fm) {
    const kpi = (label, value, unit, sub) => '<div class="fs-kpi"><div class="fs-kpi-lbl">' + label + '</div>' +
      '<div class="fs-kpi-val">' + value + ' <small>' + unit + '</small></div><div class="fs-kpi-sub">' + sub + '</div></div>';
    return '<div class="fs-kpis">' +
      kpi('สมาชิก', fm.memberCount, 'คน', '') +
      kpi('กรมธรรม์ที่มีผลบังคับ', fm.activeCount, 'ฉบับ',
        [fm.totalCount !== fm.activeCount ? 'จากทั้งหมด ' + fm.totalCount + ' ฉบับ' : '', fm.singleCompany ? 'บริษัท ' + E(fm.singleCompany) : ''].filter(Boolean).join(' · ')) +
      kpi('เบี้ยรวมต่อปีทั้งครอบครัว', F(fm.total.premYear), 'บาท', fm.total.premYear > 0 ? 'เฉลี่ยเดือนละ ' + R0(fm.total.premMonth) + ' บาท' : '') +
    '</div>';
  }

  /* สรุปเบี้ยประกันภัยทั้งครอบครัว — สมาชิกละ 1 แถว + รวม · บนจอ ชื่อสมาชิกกดได้ (เปิดข้อมูลของคนนั้น) */
  function overviewHTML(fm, print) {
    const instLines = list => list.map(g => '<span class="fs-over-sub">' + E(g.mode) + ' <span style="white-space:nowrap;">งวดละ ' + F(g.amount) + '</span></span>').join('');
    const rows = fm.overview.map(o => {
      const label = E(o.personName) + (o.nickname ? ' (' + E(o.nickname) + ')' : '');
      const name = print ? '<span class="fs-over-name">' + label + '</span>'
        : '<button type="button" class="fs-link" data-fs-open="' + E(o.id) + '" title="เปิดข้อมูลของ' + E(o.personName) + '">' + label + '</button>';
      return '<tr class="fs-row" data-fs-over="' + E(o.id) + '"><td>' + name + (o.age != null ? '<span class="fs-over-sub">อายุ ' + o.age + ' ปี</span>' : '') + '</td>' +
        '<td>' + (o.totalCount
          ? '<span class="fs-num">' + o.activeCount + '</span> ฉบับ' + (o.totalCount !== o.activeCount ? '<span class="fs-over-sub">จากทั้งหมด ' + o.totalCount + ' ฉบับ</span>' : '')
          : '<span class="fs-over-sub">ยังไม่มีกรมธรรม์</span>') + '</td>' +
        '<td>' + (o.premYear > 0 ? num(o.premYear) : dash) + instLines(o.premInst) + '</td></tr>';
    }).join('');
    return '<div class="fs-over"><table class="fs-over-table" aria-label="สรุปเบี้ยประกันภัยทั้งครอบครัว">' +
      '<colgroup><col><col style="width:27%"><col style="width:30%"></colgroup>' +
      '<thead><tr class="fs-band"><td colspan="3">สรุปเบี้ยประกันภัยทั้งครอบครัว</td></tr>' +
      '<tr class="fs-head"><th scope="col">สมาชิก</th><th scope="col">กรมธรรม์ที่มีผลบังคับ</th><th scope="col">เบี้ยฯ ต่อปี</th></tr></thead>' +
      '<tbody>' + rows +
      '<tr class="fs-total"><td>รวมเบี้ยประกันภัยต่อปีทั้งครอบครัว</td><td><span class="fs-num">' + fm.activeCount + '</span> ฉบับ</td>' +
        '<td>' + (fm.total.premYear > 0 ? num(fm.total.premYear) : dash) + instLines(fm.total.premInst) + '</td></tr>' +
      '</tbody></table>' +
      (print ? '' : '<div class="fs-hint">กดชื่อสมาชิกเพื่อเปิดข้อมูลของคนนั้น</div>') +
    '</div>';
  }

  /* สถานะของแต่ละแกน — คำเดียวกับกราฟใยแมงมุมของหน้าสรุปกรมธรรม์ */
  const statusOf = a => a.noTarget ? 'ไม่ตั้งเป้า' : a.pct === 0 ? 'ยังไม่มี' : a.pct < 50 ? 'น้อยเกินไป' : a.pct < 100 ? 'ยังไม่เพียงพอ' : 'เพียงพอ';
  const LEVEL_COLOR = { danger: '#B3261E', warn: '#B4761A', ok: '#1F7A55', none: '#6C7490' };
  const AXIS_SHORT = { life: 'ชีวิต', health: 'สุขภาพ', ci: 'โรคร้ายแรง', pa: 'อุบัติเหตุ', incomeRep: 'ค่าชดเชย', disability: 'ทุพพลภาพ' };

  /* กราฟใยแมงมุมเป็น SVG (คมชัดตอนพิมพ์ ไม่ต้องใช้ไลบรารี) — แกน = % ของระดับที่แนะนำ · วงนอกสุด 120% (สเกลเดียวกับกราฟของหน้าสรุปกรมธรรม์)
     เส้นประทอง = ระดับที่แนะนำ (100%) · พื้นที่น้ำเงิน = ที่มีอยู่ (เกิน 120% วาดที่วงนอกสุด ตัวเลขใต้ชื่อแกนบอกค่าจริง) */
  function radarSVG(axes, label) {
    const cx = 150, cy = 116, R = 80, MAX = 120, n = axes.length;
    const ang = i => (-90 + i * 360 / n) * Math.PI / 180;
    const at = (i, pct) => { const r = R * Math.min(Math.max(Number(pct) || 0, 0), MAX) / MAX; return [cx + r * Math.cos(ang(i)), cy + r * Math.sin(ang(i))]; };
    const pts = f => axes.map((a, i) => at(i, f(a)).map(v => v.toFixed(1)).join(',')).join(' ');
    const rings = [30, 60, 90, 120].map(p => '<polygon points="' + pts(() => p) + '" fill="none" stroke="#E4E7F0" stroke-width="1"/>').join('');
    const spokes = axes.map((a, i) => { const e = at(i, MAX); return '<line x1="' + cx + '" y1="' + cy + '" x2="' + e[0].toFixed(1) + '" y2="' + e[1].toFixed(1) + '" stroke="#E4E7F0" stroke-width="1"/>'; }).join('');
    const dots = axes.map((a, i) => { const p = at(i, a.pct); return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="#1B2A5E" stroke="#fff" stroke-width="1.2"/>'; }).join('');
    const labels = axes.map((a, i) => {
      const c = Math.cos(ang(i)), s = Math.sin(ang(i));
      const x = cx + (R + 9) * c, y = cy + (R + 9) * s;
      const anchor = Math.abs(c) < 0.3 ? 'middle' : c > 0 ? 'start' : 'end';
      const y1 = s < -0.3 ? y - 15 : s > 0.3 ? y + 11 : y - 2;
      return '<text x="' + x.toFixed(1) + '" y="' + y1.toFixed(1) + '" text-anchor="' + anchor + '" font-size="13" font-weight="600" fill="#101A3D">' + E(AXIS_SHORT[a.key] || a.label) +
        '<tspan x="' + x.toFixed(1) + '" dy="14" font-weight="600" fill="' + LEVEL_COLOR[a.level] + '">' + (a.noTarget ? '—' : a.pct + '%') + '</tspan></text>';
    }).join('');
    const alt = (label ? label + ': ' : '') + axes.map(a => (AXIS_SHORT[a.key] || a.label) + ' ' + (a.noTarget ? 'ไม่ตั้งเป้า' : a.pct + '%')).join(' · ');
    return '<svg class="fs-radar" viewBox="0 0 300 236" role="img" aria-label="' + E(alt) + '">' +
      rings + spokes +
      '<polygon points="' + pts(() => 100) + '" fill="none" stroke="#C79A3F" stroke-width="1.5" stroke-dasharray="5 3"/>' +
      '<polygon points="' + pts(a => a.pct) + '" fill="rgba(27,42,94,.14)" stroke="#1B2A5E" stroke-width="2" stroke-linejoin="round"/>' +
      dots + labels + '</svg>';
  }

  /* กราฟรายคน — เฉพาะสมาชิกที่มีกรมธรรม์ (หน้าสรุปกรมธรรม์ก็ซ่อนกราฟเมื่อยังไม่มีกรมธรรม์) */
  function chartsHTML(fm) {
    const secs = fm.sections.filter(s => s.hasChart);
    if (!secs.length) return '';
    const card = sec => '<div class="fs-chart" data-fs-chart="' + E(sec.id) + '">' +
      '<div class="fs-chart-name">' + bandHTML(sec) + '</div>' +
      '<div class="fs-chart-body">' + radarSVG(sec.axes, sec.personName) +
        '<table class="fs-axes"><thead><tr><th scope="col">ความคุ้มครอง</th><th scope="col">มีอยู่</th><th scope="col">แนะนำ</th><th scope="col">คิดเป็น</th></tr></thead><tbody>' +
        sec.axes.map(a => '<tr class="fs-lv-' + a.level + '" data-fs-axis="' + a.key + '"><td>' + E(a.label) + '</td>' +
          '<td>' + (a.have > 0 ? num(a.have) + (a.unit ? ' <span class="fs-unit">' + E(a.unit) + '</span>' : '') : dash) + '</td>' +
          '<td>' + (a.noTarget ? dash : num(a.recommend) + (a.unit ? ' <span class="fs-unit">' + E(a.unit) + '</span>' : '')) + '</td>' +
          '<td><span class="fs-pct">' + (a.noTarget ? '—' : a.pct + '%') + '</span><span class="fs-st">' + statusOf(a) + '</span></td></tr>').join('') +
        '</tbody></table>' +
      '</div></div>';
    return '<div class="fs-charts">' +
      '<div class="fs-sec-title">ความคุ้มครองที่มีอยู่เทียบกับระดับที่แนะนำ — รายคน</div>' +
      '<div class="fs-legend"><span><i class="fs-lg-have"></i>ที่มีอยู่ (คิดเป็น % ของระดับที่แนะนำ)</span><span><i class="fs-lg-rec"></i>ระดับที่แนะนำ (100%)</span></div>' +
      '<div class="fs-chart-grid">' + secs.map(card).join('') + '</div>' +
      '<div class="fs-foot">ระดับที่แนะนำคิดจากรายได้ ภาระ และอายุที่บันทึกไว้ หรือค่าที่ตัวแทนกำหนดให้เฉพาะราย เป็นแนวทางเบื้องต้น ควรทบทวนร่วมกับตัวแทนตามรายได้ ภาระ และงบประมาณของแต่ละคน' +
        ' · นับเฉพาะกรมธรรม์ที่มีผลบังคับ · การรับประกันภัยขึ้นอยู่กับการพิจารณาของบริษัทประกันภัย' +
        (secs.length < fm.sections.length ? ' · สมาชิกที่ยังไม่มีกรมธรรม์ไม่แสดงกราฟ' : '') + '</div>' +
    '</div>';
  }

  function footHTML(fm) {
    return '<div class="fs-foot">ข้อมูล ณ วันที่ ' + E(CALC.sumLongDate(fm.today)) + ' · หน่วยเป็นบาท · วันที่เป็น วัน/เดือน/ปี พ.ศ.' +
      ' · “ครบกำหนดชำระเบี้ยฯ” คือวันครบกำหนดชำระงวดถัดไปตามงวดชำระของกรมธรรม์ (ไม่ได้ระบุ = รายปี) · เบี้ยฯ (รายปี) รวมสัญญาเพิ่มเติมแล้ว' +
      ' · ความคุ้มครองแสดงแยกรายคน ยอดรวมของทั้งครอบครัวมีเฉพาะเบี้ยและจำนวนกรมธรรม์' +
      (fm.inactiveCount ? ' · รายการสีจางที่ระบุสถานะ คือกรมธรรม์ที่ไม่มีผลบังคับ ไม่นับในแถวรวม' : '') +
      (fm.paidUpCount ? ' · เบี้ยสัญญาหลักที่ชำระครบแล้วแสดงเป็นสีจาง ไม่นับในเบี้ยรวม (เบี้ยสัญญาเพิ่มเติมยังนับจนถึงอายุที่ชำระเบี้ยของแต่ละสัญญา)' : '') +
    '</div>';
  }

  /* ผู้จัดทำ — เอกสารที่ส่งให้ลูกค้าต้องมีชื่อและช่องทางติดต่อของตัวแทนอยู่ในตัวเอกสาร */
  function agentHTML(user) {
    const u = user || {}, p = u.profile || {};
    const full = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
    if (!full) return '';
    const lines = [
      'ตัวแทนประกันชีวิต AIA' + (p.unit ? ' · ' + p.unit : ''),
      [p.aiaCode ? 'รหัสตัวแทน ' + p.aiaCode : '', p.licLife ? 'ใบอนุญาตตัวแทนประกันชีวิตเลขที่ ' + p.licLife : ''].filter(Boolean).join(' · '),
      [p.phone ? 'โทร ' + p.phone : '', p.lineId ? 'LINE ' + p.lineId : '', p.email || ''].filter(Boolean).join(' · '),
    ].filter(Boolean);
    return '<div class="fs-agent"><div class="fs-agent-lbl">จัดทำโดย</div><div class="fs-agent-name">' + E(TITLE_RE.test(full) ? full : 'คุณ' + full) + '</div>' +
      lines.map(l => '<div>' + E(l) + '</div>').join('') + '</div>';
  }

  /* ข้อควรทราบ — ต้องมีทุกครั้งที่ส่งเอกสารที่มีตัวเลขให้ลูกค้า
     บรรทัด "ไม่ใช่เอกสารทางการของบริษัท เอไอเอ จำกัด" และคำเตือนผู้ซื้อ (คปภ.) ห้ามตัดออก และห้ามแก้ถ้อยคำ */
  function disclaimerHTML(withCharts) {
    return '<div class="fs-disc"><div class="fs-disc-title">ข้อควรทราบ</div>' +
      '<p>เอกสารนี้จัดทำโดยตัวแทนในหน่วย MONEY MATCH ภายใต้ 448 Wealth Group เพื่อสรุปกรมธรรม์ของครอบครัวประกอบการวางแผนความคุ้มครอง <b>ไม่ใช่เอกสารทางการของบริษัท เอไอเอ จำกัด</b></p>' +
      '<p>ตัวเลขสรุปจากข้อมูลกรมธรรม์ที่บันทึกไว้ ณ วันที่จัดทำ ความคุ้มครอง ผลประโยชน์ และเงื่อนไขที่มีผลจริงเป็นไปตามที่ระบุในกรมธรรม์แต่ละฉบับของบริษัทผู้รับประกันภัย' +
        (withCharts ? ' · ระดับความคุ้มครองที่แนะนำเป็นแนวทางเบื้องต้นจากข้อมูลที่ได้รับ ควรทบทวนร่วมกับตัวแทน และการรับประกันภัยขึ้นอยู่กับการพิจารณาของบริษัทประกันภัย' : '') + '</p>' +
      '<p><b>ผู้ซื้อควรทำความเข้าใจรายละเอียดความคุ้มครองและเงื่อนไขก่อนตัดสินใจทำประกันภัยทุกครั้ง</b></p></div>';
  }

  /** เอกสารทั้งฉบับ · opts.print = ฉบับพิมพ์ (มีหัวเอกสาร + โลโก้ · ไม่มีการ์ด/ปุ่ม) · opts.charts = false ไม่แสดงกราฟรายคน · opts.logo = URL โลโก้ (ฉบับพิมพ์) */
  function docHTML(fm, user, opts) {
    opts = opts || {};
    const print = !!opts.print;
    const cols = fm.cols, wSum = cols.reduce((s, c) => s + c.w, 0);
    const head = !print ? '' : '<div class="fs-print-head">' +
      (opts.logo ? '<img class="fs-logo" src="' + E(opts.logo) + '" alt="MONEY MATCH">' : '<span></span>') +
      '<div><div class="fs-doc-title">สรุปความคุ้มครองประกันภัยของครอบครัว</div>' +
      '<div class="fs-doc-sub">ข้อมูล ณ วันที่ ' + E(CALC.sumLongDate(fm.today)) + '</div></div></div>';
    const sheet = '<div class="fs-scroll" style="--fs-em:' + (wSum / 11).toFixed(1) + ';"><div class="fs-sheet">' +
      '<div class="fs-family">' + E(fm.familyName) + '</div>' +
      fm.sections.map(s => memberTableHTML(s, cols, wSum)).join('') + '</div></div>';
    const charts = opts.charts === false ? '' : chartsHTML(fm);
    const agent = agentHTML(user);
    return '<div class="fs-doc' + (print ? ' fs-print' : '') + '">' + head + kpisHTML(fm) + sheet + (print ? '' : cardsHTML(fm)) +
      overviewHTML(fm, print) + charts + footHTML(fm) +
      '<div class="fs-end' + (agent ? '' : ' one') + '">' + agent + disclaimerHTML(!!charts) + '</div></div>';
  }

  /* ═══════════════ 4. ไฟล์พิมพ์ (PDF) ═══════════════ */
  function logoURL() {
    try { return new URL('assets/logo-h.png', document.baseURI).href; } catch (e) { return 'assets/logo-h.png'; }
  }
  /* สั่งพิมพ์เองเมื่อฟอนต์และโลโก้โหลดเสร็จ · ปิดหน้าต่างหลังพิมพ์ (กรณีพิมพ์ผ่าน iframe คำสั่งปิดไม่มีผล) */
  const AUTO_PRINT = '(async function () {\n' +
    '  try {\n' +
    '    if (document.fonts && document.fonts.ready) await document.fonts.ready;\n' +
    '    await Promise.all(Array.from(document.images).map(function (im) { return im.complete ? null : new Promise(function (r) { im.onload = im.onerror = r; }); }));\n' +
    '    await new Promise(function (r) { setTimeout(r, 400); });\n' +
    '  } catch (e) {}\n' +
    '  window.addEventListener("afterprint", function () { setTimeout(function () { window.close(); }, 200); });\n' +
    '  window.print();\n' +
    '})();';

  /** หน้าพิมพ์แบบ standalone (ทั้งฉบับ A4 แนวนอน) · opts.charts · opts.autoPrint = false ไม่ใส่คำสั่งพิมพ์ (ทดสอบ / พิมพ์ด้วยเครื่องมืออื่น) · opts.logo */
  function printHTML(fm, user, opts) {
    opts = opts || {};
    const doc = docHTML(fm, user, { print: true, charts: opts.charts, logo: opts.logo === undefined ? logoURL() : opts.logo });
    return '<!DOCTYPE html>\n<html lang="th">\n<head>\n<meta charset="UTF-8">\n' +
      '<title>สรุปกรมธรรม์ ' + E(fm.familyName) + ' (' + E(CALC.sumShortDate(fm.today).replace(/\//g, '-')) + ')</title>\n' +
      FONT_LINK + '\n<style>' + DOC_CSS + PRINT_CSS + '</style>\n</head>\n<body>\n' + doc + '\n' +
      (opts.autoPrint === false ? '' : '<script>' + AUTO_PRINT + '<' + '/script>\n') + '</body>\n</html>';
  }

  /** เปิดหน้าต่างพิมพ์ — คืน 'window' | 'frame' (หน้าต่างใหม่ถูกบล็อก → iframe ในหน้าเดิม) */
  function printDoc(html) {
    const w = window.open('', '_blank', 'width=1200,height=850');
    if (w) {
      w.document.open(); w.document.write(html); w.document.close();
      return 'window';
    }
    const old = document.getElementById('fs-print-frame');
    if (old) old.remove();
    const fr = document.createElement('iframe');
    fr.id = 'fs-print-frame';
    fr.setAttribute('title', 'พิมพ์สรุปครอบครัว');
    fr.setAttribute('aria-hidden', 'true');
    fr.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none;';
    document.body.appendChild(fr);
    fr.contentDocument.open(); fr.contentDocument.write(html); fr.contentDocument.close();
    return 'frame';
  }

  /* ═══════════════ 5. หน้าต่าง ═══════════════ */
  let ui = null;          /* สถานะของหน้าต่างที่เปิดอยู่ */
  let chartsOn = true;    /* แสดงกราฟรายคน — จำไว้ระหว่างที่หน้านี้เปิดอยู่ (ไม่บันทึกลงเครื่อง) */
  const $ = id => document.getElementById(id);

  function render() {
    if (!ui) return;
    const user = ui.host.getUser();
    const fm = model(user, ui.familyId, ui.host.today);
    ui.fm = fm; ui.user = user;
    $('fs-title').textContent = fm.familyName;
    $('fs-sub').textContent = fm.memberCount ? fm.statsLine : '';
    const body = $('fs-body'), top = body.scrollTop;
    body.innerHTML = fm.memberCount ? docHTML(fm, user, { charts: chartsOn }) : '<div class="fs-empty">ครอบครัวนี้ยังไม่มีสมาชิก</div>';
    body.scrollTop = top;
    const pdf = $('fs-pdf');
    pdf.disabled = !fm.hasRows;
    pdf.title = fm.hasRows ? 'เปิดหน้าต่างพิมพ์ กระดาษ A4 แนวนอน — เลือก “บันทึกเป็น PDF”' : 'สมาชิกในครอบครัวนี้ยังไม่มีกรมธรรม์';
    $('fs-msg').textContent = fm.memberCount && !fm.hasRows ? 'สมาชิกในครอบครัวนี้ยังไม่มีกรมธรรม์ — เพิ่มกรมธรรม์ก่อนจึงจะสร้าง PDF ได้' : '';
    const opt = $('fs-charts-wrap');
    opt.style.display = fm.sections.some(s => s.hasChart) ? '' : 'none';
    $('fs-charts-on').checked = chartsOn;
  }

  function close() {
    if (!ui) return;
    document.removeEventListener('keydown', ui.onKey, true);
    document.body.style.overflow = ui.prevOverflow;
    ui.root.remove();
    const back = ui.prevFocus;
    ui = null;
    if (back && typeof back.focus === 'function' && document.contains(back)) { try { back.focus(); } catch (e) {} }
  }

  function doPrint() {
    if (!ui || !ui.fm || !ui.fm.hasRows) return;
    const msg = $('fs-msg');
    try {
      const how = printDoc(printHTML(ui.fm, ui.user, { charts: chartsOn }));
      msg.textContent = how === 'frame' ? 'เบราว์เซอร์บล็อกหน้าต่างใหม่ — เปิดหน้าต่างพิมพ์ในหน้านี้แทน (รอสักครู่)' : '';
    } catch (err) {
      msg.textContent = 'สร้าง PDF ไม่สำเร็จ: ' + ((err && err.message) || err);
    }
  }

  /** host: { familyId, getUser(): ผู้ใช้ล่าสุด, onOpenClient(id)?: เรียกหลังปิดหน้าต่างเมื่อกดชื่อสมาชิก, today?: 'YYYY-MM-DD' (ใช้ทดสอบ) } */
  function open(host) {
    if (ui || !host || typeof host.getUser !== 'function') return;
    if (!document.getElementById('fs-css')) {
      const st = document.createElement('style');
      st.id = 'fs-css'; st.textContent = UI_CSS + DOC_CSS;
      document.head.appendChild(st);
    }
    const root = document.createElement('div');
    root.className = 'fs-overlay';
    root.id = 'fs-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-labelledby', 'fs-title');
    root.innerHTML = '<div class="fs-bar">' +
        '<div class="fs-bar-title"><div class="fs-eyebrow">สรุปทั้งครอบครัว</div><h3 id="fs-title"></h3><div class="fs-bar-sub" id="fs-sub"></div></div>' +
        '<label class="fs-opt" id="fs-charts-wrap"><input type="checkbox" id="fs-charts-on"> แสดงกราฟรายคน</label>' +
        '<button type="button" class="fs-btn" id="fs-pdf">สร้าง PDF ทั้งครอบครัว</button>' +
        '<button type="button" class="fs-x" id="fs-x" aria-label="ปิด" title="ปิด (Esc)">×</button>' +
        '<div class="fs-msg" id="fs-msg" role="status" aria-live="polite"></div>' +
      '</div><div class="fs-body" id="fs-body" tabindex="-1"></div>';
    ui = { root: root, host: host, familyId: host.familyId, prevFocus: document.activeElement, prevOverflow: document.body.style.overflow };
    document.body.appendChild(root);
    document.body.style.overflow = 'hidden';   /* หน้าด้านหลังไม่เลื่อนตาม */
    /* Esc = ปิด (ไม่ส่งต่อให้ตัวจับ Esc ของหน้า) · Tab วนอยู่ในหน้าต่าง */
    ui.onKey = e => {
      if (!ui) return;
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const list = Array.from(ui.root.querySelectorAll('button:not([disabled]), input:not([disabled]), [href]')).filter(el => el.offsetParent !== null);
      if (!list.length) return;
      const first = list[0], last = list[list.length - 1], act = document.activeElement;
      if (!ui.root.contains(act)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && act === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && act === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', ui.onKey, true);
    $('fs-x').onclick = close;
    $('fs-pdf').onclick = doPrint;
    $('fs-charts-on').onchange = e => { chartsOn = !!e.target.checked; render(); };
    $('fs-body').addEventListener('click', e => {
      const b = e.target.closest ? e.target.closest('[data-fs-open]') : null;
      if (!b || !ui) return;
      const id = b.getAttribute('data-fs-open'), cb = ui.host.onOpenClient;
      close();
      if (typeof cb === 'function') cb(id);
    });
    render();
    $('fs-x').focus();
  }

  window.FamilySummary = {
    open: open, close: close, isOpen: () => !!ui,
    model: model, docHTML: docHTML, printHTML: printHTML, radarSVG: radarSVG,
    print: doPrint, printDoc: printDoc,
    /* ใช้ทดสอบ: ตั้ง/อ่านตัวเลือก "แสดงกราฟรายคน" */
    charts: v => { if (typeof v === 'boolean') { chartsOn = v; render(); } return chartsOn; },
  };
})();
