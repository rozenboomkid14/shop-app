'use strict';
{
// Must match <meta name="app-version"> in index.html and the ?v= on its scripts. tests/version.py bump sets all three.
const APP_VERSION = '2026-12-14.2';
const CFG = window.SHOP_CONFIG;
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
const EMAIL_DOMAIN = 'staff.shop.invalid';
const app = document.getElementById('app');
const main = document.getElementById('main');
const dlg = document.getElementById('dlg');

/* ---------- small helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${window.ICONS[n] || ''}</svg>`;
const money = n => (n === null || n === undefined || n === '') ? '' : Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const qf = n => Number(n ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 });
const num = v => {
  if (v === null || v === undefined) return null;
  let s = String(v).replace(/[$,\s]/g, '');
  if (/^\(.*\)$/.test(s)) s = '-' + s.slice(1, -1);
  if (s === '' || s === '-' || s === '.') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const r2 = n => Math.round(n * 100) / 100;
const pct = n => (n === null || n === undefined || !Number.isFinite(n)) ? '' : `${n.toFixed(1)}%`;
const words = s => String(s ?? '').replace(/["\\]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6);
const store = {
  get(k, d) { try { const v = localStorage.getItem('shop.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('shop.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const fd = form => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
const blank = v => (v === undefined || v === null || String(v).trim() === '') ? null : String(v).trim();
const finePointer = () => window.matchMedia('(pointer:fine)').matches;

/* dates are local YYYY-MM-DD strings */
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const pdate = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = pdate(s); d.setDate(d.getDate() + n); return ymd(d); };
const todayStr = () => ymd(new Date());
const mondayOf = s => { const d = pdate(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return ymd(d); };
const isoDow = s => { const g = pdate(s).getDay(); return g === 0 ? 7 : g; };
const fmtDay = (s, o) => pdate(s).toLocaleDateString('en-US', o);
const fmtDate = s => s ? fmtDay(s, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const fmtWhen = s => s ? new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const fmtTime = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }); };
const woEnd = w => addDays(w.scheduled_date, (w.sched_days || 1) - 1);
const onDay = (w, d) => w.scheduled_date && w.scheduled_date <= d && woEnd(w) >= d;
const evOnDay = (e, d) => e.event_date <= d && (e.end_date || e.event_date) >= d;

const STATUS = { open: 'Open', in_progress: 'In progress', waiting_parts: 'Waiting on parts', complete: 'Complete', invoiced: 'Invoiced' };
const OPEN = ['open', 'in_progress', 'waiting_parts'];
const ROLE = { admin: 'Admin', office: 'Office', tech: 'Tech' };
const TXN = { receive: 'Received', use: 'Used on work order', return: 'Returned', adjust: 'Count adjustment', import: 'Import' };
const EVK = { appointment: 'Appointment', time_off: 'Time off', note: 'Note' };
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WO_SEL = 'id, status, scheduled_date, sched_days, est_hours, assigned_to, complaint, customers(name), units(unit_number, year, make, model)';
const INV_ST = { unpaid: 'Unpaid', overdue: 'Overdue', paid: 'Paid', void: 'Void' };
const SO_ST = { to_order: 'Needs ordering', ordered: 'Ordered', arrived: 'Arrived', on_wo: 'On work order', cancelled: 'Cancelled' };
const PO_ST = { draft: 'Draft', ordered: 'Ordered', received: 'Received', cancelled: 'Cancelled' };
const PAY = { cash: 'Cash', check: 'Check', card: 'Card', other: 'Other' };
const KIND = { estimate: 'Estimate', declined: 'Declined estimate' };

const state = { me: null, people: [], vendors: [], settings: { shop_name: CFG.shopName, day_hours: 8, work_days: [1, 2, 3, 4, 5] }, pendingScan: null, pendingBarcode: null, scanHandler: null, channel: null, dragging: false, week: null, newWo: null, clock: { shift: null, job: null }, running: new Set(), sheetWeek: null, sheetEmp: null };
const isStaff = () => !!state.me && ['admin', 'office'].includes(state.me.role);
const isAdmin = () => state.me?.role === 'admin';
const personName = id => state.people.find(p => p.id === id)?.full_name || '';
const unitLabel = u => u ? [u.unit_number ? `Unit ${u.unit_number}` : '', [u.year, u.make, u.model].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '';
const st = s => `<span class="st st-${esc(s)}"><i></i>${esc(STATUS[s] || s)}</span>`;
const badge = (k, label) => `<span class="st st-${esc(k)}"><i></i>${esc(label)}</span>`;
const invKey = i => i.status === 'open' ? (i.due_date && i.due_date < todayStr() && Number(i.balance) > 0 ? 'overdue' : 'unpaid') : i.status;
const invBadge = i => badge(invKey(i), INV_ST[invKey(i)]);
const soBadge = o => badge(o.status, o.status === 'on_wo' && o.work_order_id ? `On #${o.work_order_id}` : SO_ST[o.status]);
const woBadge = w => w.kind && w.kind !== 'job' ? badge(w.kind, KIND[w.kind]) : st(w.status);
const woWord = w => w.kind === 'estimate' || w.kind === 'declined' ? 'Estimate' : w.counter_sale ? 'Counter sale' : 'Work order';
// Sales tax the way the invoice will figure it
function taxOf(parts, labor, exempt) {
  const rate = Number(state.settings.tax_rate) || 0;
  if (!rate || exempt) return { rate, taxable: 0, tax: 0 };
  const taxable = parts.filter(p => p.taxable).reduce((a, p) => a + r2(p.qty * p.unit_price), 0) + labor.filter(l => l.taxable).reduce((a, l) => a + r2(l.hours * l.rate), 0);
  return { rate, taxable, tax: r2(taxable * rate / 100) };
}
const hrs = n => n ? `${qf(n)} h` : '';
const fmtDur = ms => { const m = Math.max(0, Math.floor(ms / 60000)); const h = Math.floor(m / 60); return h ? `${h} h ${pad(m % 60)} m` : `${m} m`; };
const fmtClock = s => s ? new Date(s).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';
const since = s => `<span data-since="${esc(s)}">${fmtDur(Date.now() - new Date(s))}</span>`;
const skel = (n = 4) => `<div class="skel" aria-hidden="true">${'<i></i>'.repeat(n)}</div>`;
const h2 = n => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2);
const isoStart = day => pdate(day).toISOString();
const localInput = s => { if (!s) return ''; const d = new Date(s); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const weekStartOf = day => addDays(day, -((isoDow(day) - (Number(state.settings.week_start) || 1) + 7) % 7));
const woTotal = w => (w.wo_parts || []).reduce((s, p) => s + p.qty * p.unit_price, 0) + (w.wo_labor || []).reduce((s, l) => s + l.hours * l.rate, 0);
setInterval(() => { for (const el of document.querySelectorAll('[data-since]')) el.textContent = fmtDur(Date.now() - new Date(el.dataset.since)); }, 20000);

function friendly(err) {
  const m = err?.message || String(err);
  if (/Invalid login credentials/i.test(m)) return 'Wrong username or password.';
  if (/items_part_number_key/i.test(m)) return 'A part with that part number already exists.';
  if (/item_barcodes_pkey/i.test(m)) return 'That barcode is already linked to a part.';
  if (/vendors_name_key/i.test(m)) return 'That vendor already exists.';
  if (/vendor_bills_one_number/i.test(m)) return 'That invoice number is already entered for this vendor.';
  if (/row-level security|permission denied/i.test(m)) return 'Your login doesn’t have permission to do that.';
  if (/Failed to fetch|NetworkError|Load failed|FunctionsFetchError/i.test(m)) return 'Can’t reach the server. Check the internet connection.';
  if (/banned/i.test(m)) return 'This login is turned off. Ask the shop admin.';
  if (/time_punches_one_open/i.test(m)) return 'This person already has an open shift. Give it a clock-out time first.';
  if (/time_punches_check|job_time_check/i.test(m)) return 'Clock out has to be after clock in.';
  return m;
}
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6000 : 2600);
}
const ok = msg => toast(msg, 'ok');
const fail = err => { console.error(err); toast(friendly(err), 'err'); };
async function q(builder) { const { data, error } = await builder; if (error) throw error; return data; }
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { fail(e); } };
async function busy(btn, fn) {
  if (btn) btn.disabled = true;
  try { return await fn(); } catch (e) { fail(e); return undefined; } finally { if (btn) btn.disabled = false; }
}
function searchItems(query, text) {
  for (const w of words(text)) query = query.or(`part_number.ilike."%${w}%",description.ilike."%${w}%"`);
  return query;
}
const ph = (title, sub = '', acts = '') => `<div class="ph"><div><h1>${title}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;

// On phones, tables with class "stack" show each cell with its column name.
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c;
    while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document.body, { childList: true, subtree: true });

/* ---------- dialogs ---------- */
let dlgClose = null;
function openDialog(title, body, { wide = false, onClose = null } = {}) {
  if (dlg.open) closeDialog();
  dlg.className = wide ? 'wide' : '';
  dlg.innerHTML = `<div class="dlg-h"><h2>${esc(title)}</h2><button class="quiet icon-only" data-x aria-label="Close">${icon('close')}</button></div><div class="dlg-b">${body}</div>`;
  dlgClose = onClose;
  $('[data-x]', dlg).onclick = closeDialog;
  dlg.showModal();
  return dlg;
}
function closeDialog() {
  const f = dlgClose;
  dlgClose = null;
  if (dlg.open) dlg.close();
  if (f) f();
}
dlg.addEventListener('cancel', e => { e.preventDefault(); closeDialog(); });
function confirmBox(title, msg, okLabel = 'OK', danger = false) {
  return new Promise(res => {
    let answered = false;
    openDialog(title, `<p>${esc(msg)}</p><div class="row" style="margin-top:14px"><button class="${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button><button data-no>Cancel</button></div>`,
      { onClose: () => { if (!answered) res(false); } });
    $('[data-ok]', dlg).onclick = () => { answered = true; closeDialog(); res(true); };
    $('[data-no]', dlg).onclick = closeDialog;
  });
}

/* ---------- libraries loaded only when needed (camera scanner, barcodes, CSV, galaxy) ---------- */
const scriptLoads = new Map();
function loadScript(src, what = 'this part of the app') {
  if (!scriptLoads.has(src)) {
    scriptLoads.set(src, new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => res();
      s.onerror = () => { s.remove(); scriptLoads.delete(src); rej(new Error(`Couldn’t load ${what}. Check the connection and try again.`)); };
      document.head.append(s);
    }));
  }
  return scriptLoads.get(src);
}
const LIB = { scanner: 'vendor/html5-qrcode-2.3.8.min.js', barcode: 'vendor/jsbarcode-3.12.3.min.js', csv: 'vendor/papaparse-5.7.1.min.js' };

/* ---------- camera and hardware scanners ---------- */
function cameraScan() {
  return new Promise(resolve => {
    let scanner = null, startP = null, done = false;
    const finish = code => {
      if (done) return;
      done = true;
      const s = scanner;
      scanner = null;
      if (s) (startP || Promise.resolve()).then(() => s.stop()).then(() => s.clear()).catch(() => {});
      if (dlg.open) { dlgClose = null; dlg.close(); }
      resolve(code);
    };
    openDialog('Scan with camera', `<div id="cam" class="cam"></div><p class="muted small" id="camhelp" style="margin-top:10px">Hold the barcode about 6 inches from the camera.</p>`,
      { onClose: () => finish(null) });
    (async () => {
    try { await loadScript(LIB.scanner, 'the camera scanner'); }
    catch (e) { const help = $('#camhelp'); if (help) help.textContent = e.message; return; }
    if (done || !$('#cam')) return;
    try {
      const F = window.Html5QrcodeSupportedFormats;
      scanner = new window.Html5Qrcode('cam', {
        verbose: false,
        useBarCodeDetectorIfSupported: true,
        formatsToSupport: [F.CODE_128, F.CODE_39, F.CODE_93, F.UPC_A, F.UPC_E, F.EAN_13, F.EAN_8, F.ITF, F.QR_CODE],
      });
      startP = scanner.start(
        { facingMode: 'environment' },
        { fps: 12, qrbox: (w, h) => ({ width: Math.max(120, Math.floor(Math.min(w * 0.9, 420))), height: Math.max(80, Math.floor(Math.min(h * 0.45, 180))) }) },
        text => { try { navigator.vibrate?.(50); } catch { /* no vibration */ } finish(String(text).trim()); },
        () => {},
      );
      startP.catch(err => {
        const help = $('#camhelp');
        if (help) help.textContent = `The camera didn’t start (${err?.message || err}). Allow camera access for this site in Settings, or type the code.`;
      });
    } catch {
      const help = $('#camhelp');
      if (help) help.textContent = 'This device can’t scan with its camera. Type the code instead.';
    }
    })();
  });
}
// Bluetooth/USB scanners type fast and finish with Enter. Catch that anywhere a text box isn't focused.
{
  let buf = '', last = 0;
  document.addEventListener('keydown', e => {
    const t = e.target;
    if (!state.me || dlg.open) return;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (e.key === '/' && !buf) { const s = $('main [data-search]'); if (s) { e.preventDefault(); s.focus(); s.select(); return; } }
    const now = performance.now();
    if (now - last > 100) buf = '';
    last = now;
    if (e.key === 'Enter') {
      const code = buf.trim();
      buf = '';
      if (code.length >= 3) { e.preventDefault(); globalScan(code); }
      return;
    }
    if (e.key.length === 1) buf += e.key;
  });
}
function globalScan(code) {
  if (state.scanHandler) { state.scanHandler(code); return; }
  state.pendingScan = code;
  if (location.hash === '#scan') route(); else location.hash = 'scan';
}

/* ---------- labels ---------- */
const LABELS = {
  '2.25x1.25': { name: 'Label printer, 2.25 × 1.25 in', w: 2.25, h: 1.25 },
  '2x1': { name: 'Label printer, 2 × 1 in', w: 2, h: 1 },
  '3x2': { name: 'Label printer, 3 × 2 in', w: 3, h: 2 },
  avery5160: { name: 'Letter sheet, 30 per page (Avery 5160)', sheet: true, w: 2.625, h: 1 },
};
function barcodeSvg(code) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  try { window.JsBarcode(svg, code, { format: 'CODE128', displayValue: false, margin: 0, height: 50, width: 2 }); }
  catch { return `<div>${esc(code)}</div>`; }
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.removeAttribute('width');
  svg.removeAttribute('height');
  svg.setAttribute('class', 'bc');
  return svg.outerHTML;
}
function labelHtml(l, showPrice) {
  return `<div class="lbl"><div class="l-top"><b class="l-pn">${esc(l.part_number)}</b>${showPrice ? `<b class="l-pr">${money(l.retail)}</b>` : ''}</div>
    <div class="l-desc">${esc(l.description || '')}</div>${barcodeSvg(l.code)}
    <div class="l-bot"><span>${esc(l.code)}</span><span>${l.bin ? 'Bin ' + esc(l.bin) : ''}</span></div></div>`;
}
async function printLabels(list, showPrice) {
  await loadScript(LIB.barcode, 'the barcode maker');
  const size = LABELS[store.get('labelSize', '2.25x1.25')] || LABELS['2.25x1.25'];
  const page = size.sheet
    ? '@page{size:letter;margin:0.5in 0.19in}#print-area .sheet{display:grid;grid-template-columns:repeat(3,2.625in);column-gap:0.125in;grid-auto-rows:1in}'
    : `@page{size:${size.w}in ${size.h}in;margin:0}#print-area .lbl{page-break-after:always;break-after:page}`;
  const labels = list.flatMap(l => Array.from({ length: Math.max(1, l.copies || 1) }, () => labelHtml(l, showPrice))).join('');
  $('#print-area').innerHTML = `<style>${page}
    #print-area .lbl{width:${size.w}in;height:${size.h}in;padding:0.06in 0.09in;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;font-family:Inter,Arial,sans-serif;color:#000}
    #print-area .l-top{display:flex;justify-content:space-between;gap:6px;font-size:${size.h >= 1.25 ? 12 : 10}pt;line-height:1.1}
    #print-area .l-pn{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    #print-area .l-desc{font-size:${size.h >= 1.25 ? 8 : 7}pt;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #print-area .bc{width:100%;height:${size.h >= 2 ? 0.8 : size.h >= 1.25 ? 0.45 : 0.36}in;display:block}
    #print-area .l-bot{display:flex;justify-content:space-between;font-size:7pt;line-height:1}
  </style><div class="${size.sheet ? 'sheet' : ''}">${labels}</div>`;
  setTimeout(() => window.print(), 150);
}
async function labelDialog(item) {
  loadScript(LIB.barcode, 'the barcode maker').catch(() => {}); // ready before Print is pressed
  const codes = (item.item_barcodes && item.item_barcodes.length)
    ? [...item.item_barcodes]
    : await q(sb.from('item_barcodes').select('barcode, kind').eq('item_id', item.id));
  codes.sort((a, b) => (a.kind === 'shop' ? -1 : 1) - (b.kind === 'shop' ? -1 : 1));
  const size = store.get('labelSize', '2.25x1.25');
  openDialog('Print labels', `<form id="lf">
    <div class="field"><label for="lcode">Barcode</label><select id="lcode" name="code">${codes.map(c => `<option value="${esc(c.barcode)}">${esc(c.barcode)} (${c.kind === 'shop' ? 'shop code' : 'factory'})</option>`).join('')}</select></div>
    <div class="grid2"><div class="field"><label for="lcopies">Copies</label><input id="lcopies" name="copies" type="number" min="1" max="500" value="${Math.max(1, Math.min(50, Math.round(Number(item.qty_on_hand) || 1)))}" inputmode="numeric"></div>
    <div class="field"><label for="lsize">Label size</label><select id="lsize" name="size">${Object.entries(LABELS).map(([k, v]) => `<option value="${k}" ${k === size ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div></div>
    <label class="check"><input type="checkbox" name="price" ${store.get('labelPrice', true) ? 'checked' : ''}> Show retail price</label>
    <div class="row" style="margin-top:14px"><button class="primary">${icon('print')}Print</button></div></form>`);
  $('#lf', dlg).onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    store.set('labelSize', f.size.value);
    store.set('labelPrice', f.price.checked);
    const copies = Math.max(1, Math.min(500, Number(f.copies.value) || 1));
    closeDialog();
    printLabels([{ code: f.code.value, part_number: item.part_number, description: item.description, bin: item.bin, retail: item.retail, copies }], f.price.checked).catch(fail);
  };
}

/* ---------- pickers ---------- */
function pickItem(title = 'Find a part') {
  return new Promise(res => {
    let done = false, t = 0;
    openDialog(title, `<input id="pq" placeholder="Part number or description" autocomplete="off" spellcheck="false"><div id="pr" style="margin-top:8px"></div>`,
      { onClose: () => { if (!done) res(null); } });
    const inp = $('#pq', dlg), out = $('#pr', dlg);
    const run = async () => {
      const text = inp.value.trim();
      if (!text) { out.innerHTML = ''; return; }
      const rows = await q(searchItems(sb.from('items').select('id, part_number, description, qty_on_hand, retail, bin, active, taxable'), text).eq('active', true).order('part_number').limit(40));
      out.innerHTML = rows.length ? rows.map((r, i) => `<div class="list-item" data-i="${i}"><div class="grow"><b>${esc(r.part_number)}</b><div class="muted small">${esc(r.description)}</div></div><div class="num nowrap">${money(r.retail)}<div class="muted small">${qf(r.qty_on_hand)} on hand</div></div></div>`).join('') : '<p class="empty">No parts match.</p>';
      $$('[data-i]', out).forEach(el => { el.onclick = () => { done = true; closeDialog(); res(rows[Number(el.dataset.i)]); }; });
    };
    inp.oninput = () => { clearTimeout(t); t = setTimeout(() => run().catch(fail), 250); };
    setTimeout(() => inp.focus(), 60);
  });
}
function chooseItem(items, title = 'Pick the part') {
  return new Promise(res => {
    let done = false;
    openDialog(title, items.map((r, i) => `<div class="list-item" data-i="${i}"><div class="grow"><b>${esc(r.part_number)}</b><div class="muted small">${esc(r.description)}</div></div><div class="nowrap">${money(r.retail)}</div></div>`).join(''),
      { onClose: () => { if (!done) res(null); } });
    $$('[data-i]', dlg).forEach(el => { el.onclick = () => { done = true; closeDialog(); res(items[Number(el.dataset.i)]); }; });
  });
}
function pickCustomer() {
  return new Promise(res => {
    let done = false, t = 0;
    openDialog('Choose a customer', `<input id="cq" placeholder="Search customers" autocomplete="off"><div id="cr" style="margin-top:8px"></div>
      <details style="margin-top:12px"><summary class="btn quiet">${icon('plus')}New customer</summary><form id="cnew" style="margin-top:10px">
        <div class="grid2"><div class="field"><label for="cn1">Name</label><input id="cn1" name="name" required></div><div class="field"><label for="cn2">Phone</label><input id="cn2" name="phone" type="tel"></div>
        <div class="field"><label for="cn3">Email</label><input id="cn3" name="email" type="email"></div><div class="field"><label for="cn4">Terms</label><input id="cn4" name="terms" list="termlist2" placeholder="Due on receipt"><datalist id="termlist2"><option value="Due on receipt"><option value="Net 15"><option value="Net 30"><option value="COD"></datalist></div></div>
        ${billingFields()}<button class="primary">Add customer</button></form></details>`,
      { onClose: () => { if (!done) res(null); }, wide: true });
    const inp = $('#cq', dlg), out = $('#cr', dlg);
    const run = async () => {
      let qb = sb.from('customers').select('id, name, phone, city').eq('active', true).order('name').limit(40);
      for (const w of words(inp.value)) qb = qb.ilike('name', `%${w}%`);
      const rows = await q(qb);
      out.innerHTML = rows.length ? rows.map((r, i) => `<div class="list-item" data-i="${i}"><div class="grow"><b>${esc(r.name)}</b></div><div class="muted small">${esc(r.phone || r.city || '')}</div></div>`).join('') : '<p class="empty">No customers match.</p>';
      $$('[data-i]', out).forEach(el => { el.onclick = () => { done = true; closeDialog(); res(rows[Number(el.dataset.i)]); }; });
    };
    inp.oninput = () => { clearTimeout(t); t = setTimeout(() => run().catch(fail), 250); };
    $('#cnew', dlg).onsubmit = guard(async e => {
      e.preventDefault();
      const v = fd(e.target);
      const c = await q(sb.from('customers').insert({ name: v.name, phone: blank(v.phone), email: blank(v.email), terms: blank(v.terms), address: blank(v.address), city: blank(v.city), state: blank(v.state), zip: blank(v.zip) }).select('id, name, phone').single());
      done = true; closeDialog(); res(c);
    });
    run().catch(fail);
    setTimeout(() => inp.focus(), 60);
  });
}
async function pickOpenWO() {
  const wos = await q(sb.from('work_orders').select('id, status, customers(name), units(unit_number, year, make, model)').eq('kind', 'job').in('status', OPEN).order('id', { ascending: false }).limit(200));
  return new Promise(res => {
    let done = false;
    openDialog('Add to which work order?', wos.length ? wos.map((w, i) => `<div class="list-item" data-i="${i}"><div class="grow"><b>#${w.id} ${esc(w.customers?.name)}</b><div class="muted small">${esc(unitLabel(w.units))}</div></div>${st(w.status)}</div>`).join('') : '<p class="empty">No open work orders.</p>',
      { onClose: () => { if (!done) res(null); } });
    $$('[data-i]', dlg).forEach(el => { el.onclick = () => { done = true; closeDialog(); res(wos[Number(el.dataset.i)]); }; });
  });
}

/* ---------- shared stock actions ---------- */
async function addItemToWO(woId, item, qty = 1) {
  const ex = await q(sb.from('wo_parts').select('id, qty').eq('work_order_id', woId).eq('item_id', item.id).limit(1));
  if (ex.length) await q(sb.from('wo_parts').update({ qty: Number(ex[0].qty) + qty }).eq('id', ex[0].id));
  else await q(sb.from('wo_parts').insert({ work_order_id: woId, item_id: item.id, qty }));
}
async function receiveDialog(item, after) {
  let cost = null;
  if (isStaff()) cost = (await q(sb.from('item_costs').select('cost').eq('item_id', item.id).maybeSingle()))?.cost ?? null;
  openDialog(`Receive ${item.part_number}`, `<form id="rf"><p class="muted">On hand: <b>${qf(item.qty_on_hand)}</b></p>
    <div class="grid2"><div class="field"><label for="rq">Quantity received</label><input id="rq" name="qty" type="number" step="any" min="0" required inputmode="decimal"></div>
    ${isStaff() ? `<div class="field"><label for="rc">Cost each</label><input id="rc" name="cost" inputmode="decimal" value="${cost ?? ''}"></div>` : ''}</div>
    <div class="field"><label for="rn">PO or invoice number</label><input id="rn" name="note"></div>
    <button class="primary">Receive</button></form>`);
  setTimeout(() => $('#rq', dlg)?.focus(), 60);
  $('#rf', dlg).onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    await busy(e.submitter, async () => {
      const n = await q(sb.rpc('receive_stock', { p_item_id: item.id, p_qty: num(v.qty), p_unit_cost: isStaff() ? num(v.cost) : null, p_note: blank(v.note) }));
      closeDialog();
      ok(`Received. ${qf(n)} on hand.`);
      if (after) after();
    });
  };
}
function countDialog(item, after) {
  openDialog(`Count ${item.part_number}`, `<form id="kf"><p class="muted">On hand in the system: <b>${qf(item.qty_on_hand)}</b></p>
    <div class="field"><label for="kq">Counted on the shelf</label><input id="kq" name="qty" type="number" step="any" required inputmode="decimal" value="${Number(item.qty_on_hand)}"></div>
    <div class="field"><label for="kn">Reason</label><input id="kn" name="note" placeholder="Count, damaged, lost"></div>
    <button class="primary">Save count</button></form>`);
  $('#kf', dlg).onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    await busy(e.submitter, async () => {
      await q(sb.rpc('set_stock_count', { p_item_id: item.id, p_counted: num(v.qty), p_note: blank(v.note) }));
      closeDialog();
      ok('Count saved');
      if (after) after();
    });
  };
}
async function vendorIdFor(name) {
  const n = blank(name);
  if (!n) return null;
  const hit = state.vendors.find(v => v.name.toLowerCase() === n.toLowerCase());
  if (hit) return hit.id;
  const v = await q(sb.from('vendors').insert({ name: n }).select('id, name, terms').single());
  state.vendors.push(v);
  state.vendors.sort((a, b) => a.name.localeCompare(b.name));
  return v.id;
}
const vendorList = () => `<datalist id="vendors">${state.vendors.map(v => `<option value="${esc(v.name)}"></option>`).join('')}</datalist>`;

/* ---------- pricing calculator (cost / markup / retail / margin) ---------- */
// The markup chart: tiers of { up_to, markup }, the last with up_to null for everything above.
const matrix = () => (Array.isArray(state.settings?.price_matrix) ? state.settings.price_matrix : []);
const sortTiers = tiers => [...tiers].sort((a, b) => ((a.up_to === null) - (b.up_to === null)) || (Number(a.up_to) - Number(b.up_to)));
function chartTier(cost) {
  if (!(cost > 0)) return null;
  return sortTiers(matrix()).find(t => t.up_to === null || cost <= Number(t.up_to)) || null;
}
const chartPrice = cost => { const t = chartTier(cost); return t ? r2(cost * (1 + Number(t.markup) / 100)) : null; };
function tierText(cost) {
  const tiers = sortTiers(matrix()), t = chartTier(cost);
  if (!t) return 'Enter the cost and the chart sets the price.';
  const i = tiers.indexOf(t), lo = i > 0 ? Number(tiers[i - 1].up_to) : 0;
  return t.up_to === null ? `Parts costing over ${money(lo)} get ${qf(t.markup)}% markup.` : `Parts costing ${lo ? `${money(lo + 0.01)} to ` : 'up to '}${money(t.up_to)} get ${qf(t.markup)}% markup.`;
}
function bindPricing(root) {
  const f = n => $(`[name=${n}]`, root);
  const cost = f('cost'), mk = f('markup'), rt = f('retail'), mg = f('margin'), auto = f('auto_price'), hint = $('.tierhint', root);
  if (!cost || !rt) return;
  const fill = from => {
    if (auto?.checked) {
      const c = num(cost.value), t = chartTier(c);
      if (t) { mk.value = qf(t.markup); rt.value = chartPrice(c).toFixed(2); }
      if (hint) hint.textContent = tierText(c);
      from = 'retail';
    }
    const c = num(cost.value), m = num(mk.value), g = num(mg.value);
    if (from === 'cost' || from === 'markup') { if (c !== null && m !== null) rt.value = r2(c * (1 + m / 100)).toFixed(2); }
    else if (from === 'margin') { if (c !== null && g !== null && g < 100) rt.value = r2(c / (1 - g / 100)).toFixed(2); }
    const c2 = num(cost.value), r3 = num(rt.value);
    if (c2 !== null && r3 !== null) {
      if (from !== 'markup' && !auto?.checked) mk.value = c2 > 0 ? ((r3 - c2) / c2 * 100).toFixed(1) : '';
      if (from !== 'margin') mg.value = r3 > 0 ? ((r3 - c2) / r3 * 100).toFixed(1) : '';
    }
  };
  const lock = () => {
    const on = !!auto?.checked;
    for (const el of [mk, rt, mg]) el.readOnly = on;
    if (hint) hint.hidden = !on;
    fill(on ? 'cost' : 'retail');
  };
  cost.oninput = () => fill('cost');
  mk.oninput = () => fill('markup');
  mg.oninput = () => fill('margin');
  rt.oninput = () => fill('retail');
  if (auto) auto.onchange = lock;
  lock();
}
const pricingFields = (cost, retail, markup, auto = null) => {
  const chart = matrix().length > 0, on = chart && (auto === null ? true : !!auto);
  return `${chart ? `<label class="check" style="margin-bottom:10px"><input type="checkbox" name="auto_price" ${on ? 'checked' : ''}>Price from the markup chart</label>` : ''}
  <div class="grid2">
  <div class="field"><label for="pc">Cost</label><input id="pc" name="cost" inputmode="decimal" value="${cost ?? ''}" placeholder="0.00"></div>
  <div class="field"><label for="pm">Markup %</label><input id="pm" name="markup" inputmode="decimal" value="${markup ?? ''}"></div>
  <div class="field"><label for="pr2">Retail</label><input id="pr2" name="retail" inputmode="decimal" value="${retail ?? ''}" placeholder="0.00"></div>
  <div class="field"><label for="pg">Margin %</label><input id="pg" name="margin" inputmode="decimal"></div></div>
  ${chart ? '<p class="small tierhint" style="margin:0 0 6px"></p>' : ''}
  <p class="muted small" style="margin:0">${chart ? 'With the chart on, the price follows the cost, including when you receive parts at a new cost. Turn it off to set a price by hand.' : 'Change any one and the others follow. Markup is figured on cost, margin on the selling price.'}</p>`;
};

/* ---------- time clock ---------- */
async function loadClock() {
  if (!state.me) return;
  const [s, j] = await Promise.all([
    q(sb.from('time_punches').select('id, clock_in').eq('employee_id', state.me.id).is('clock_out', null).maybeSingle()),
    q(sb.from('job_time').select('id, started_at, work_order_id, work_orders(id, customers(name), units(unit_number, year, make, model))').eq('employee_id', state.me.id).is('ended_at', null).maybeSingle()),
  ]);
  state.clock = { shift: s, job: j };
  renderChip();
}
function renderChip() {
  const s = state.clock.shift;
  const html = s ? `<a class="chip on" href="#time"><i></i><span>On the clock</span> ${since(s.clock_in)}</a>` : '<a class="chip" href="#time"><i></i><span>Off the clock</span></a>';
  $('#clockchip').innerHTML = html;
  $('#clock2').innerHTML = html;
}
async function clockDo(kind, woId) {
  const fn = { in: 'clock_in', out: 'clock_out', start: 'start_job', stop: 'stop_job' }[kind];
  await q(sb.rpc(fn, kind === 'start' ? { p_work_order_id: woId } : {}));
  await loadClock();
  ok({ in: 'Clocked in', out: 'Clocked out', start: `Job clock running on #${woId}`, stop: 'Job clock stopped' }[kind]);
}
async function startOptions() {
  const wos = await q(sb.from('work_orders').select('id, scheduled_date, assigned_to, customers(name), units(unit_number, year, make, model)').eq('kind', 'job').in('status', OPEN).order('id', { ascending: false }).limit(150));
  const t = todayStr(), cur = state.clock.job?.work_order_id;
  const mine = w => w.assigned_to === state.me.id && w.scheduled_date && w.scheduled_date <= t;
  return wos.filter(w => w.id !== cur).sort((a, b) => Number(mine(b)) - Number(mine(a)))
    .map(w => ({ id: w.id, label: `#${w.id} ${w.customers?.name || ''}${w.units ? ', ' + unitLabel(w.units) : ''}${mine(w) ? ' (yours today)' : ''}` }));
}
function clockCard(jobs = []) {
  const { shift, job } = state.clock;
  return `<section class="panel clock"><div class="state">
    ${shift ? `<div class="big"><i class="dot"></i>On the clock ${since(shift.clock_in)}</div><p class="muted">Clocked in at ${fmtClock(shift.clock_in)}</p>` : '<div class="big"><i class="dot off"></i>Off the clock</div><p class="muted">Clock in when you start your day. Starting a job clock clocks you in too.</p>'}
    ${job ? `<p class="onjob">${icon('wrench')}<span>On <a href="#wo-${job.work_order_id}">#${job.work_order_id} ${esc(job.work_orders?.customers?.name || '')}</a> for ${since(job.started_at)}</span></p>` : ''}</div>
    <div class="cacts">${shift ? `${job ? '<button class="btn-stop" data-c="stop">Stop job clock</button>' : ''}<button data-c="out">${icon('clock')}Clock out</button>` : `<button class="btn-go" data-c="in">${icon('clock')}Clock in</button>`}</div>
    ${jobs.length ? `<form class="startjob" data-c-form><label for="sj">${job ? 'Switch to another job' : 'Start a job clock'}</label><div class="row" style="flex-wrap:nowrap"><select id="sj">${jobs.map(o => `<option value="${o.id}">${esc(o.label)}</option>`).join('')}</select><button class="primary">Start</button></div></form>` : ''}</section>`;
}
function bindClock(root, after) {
  $$('[data-c]', root).forEach(b => { b.onclick = guard(async () => { b.disabled = true; try { await clockDo(b.dataset.c); await after(); } finally { b.disabled = false; } }); });
  const f = $('[data-c-form]', root);
  if (f) f.onsubmit = guard(async e => { e.preventDefault(); await clockDo('start', Number($('#sj', f).value)); await after(); });
}
async function loadRunning() {
  const rows = await q(sb.rpc('shop_status'));
  state.running = new Set(rows.filter(r => r.work_order_id).map(r => r.work_order_id));
  return rows;
}

/* ---------- sign in ---------- */
async function showLogin(msg = '') {
  state.me = null;
  state.scanHandler = null;
  dropChannel();
  app.classList.add('out');
  $('#side').hidden = $('#topbar').hidden = $('#tabbar').hidden = true;
  let setup = false;
  try { setup = await q(sb.rpc('setup_needed')); } catch { /* offline or blocked */ }
  main.innerHTML = `<div class="login"><div class="tape" aria-hidden="true"></div><div class="login-photo" role="img" aria-label="Vanderbeek trucks"></div>
    <div class="login-form"><img class="login-logo" src="brand/logo.webp" alt="Vanderbeek Truck Accessories" width="900" height="396">
    ${msg ? `<p class="login-msg">${esc(msg)}</p>` : ''}
    <div id="lg" ${setup ? 'hidden' : ''}><h1>Sign in</h1><form id="lf2">
      <div class="field"><label for="lu">Username</label><input id="lu" name="u" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
      <div class="field"><label for="lp">Password</label><input id="lp" name="p" type="password" autocomplete="current-password" required></div>
      <button class="primary wide">Sign in</button></form>
      ${setup ? '<p style="margin-top:14px"><button class="quiet" id="tosetup">First-time setup</button></p>' : ''}</div>
    <div id="su" ${setup ? '' : 'hidden'}><h1>First-time setup</h1><p class="muted">Create the owner’s admin login with the setup code.</p><form id="sf">
      <div class="field"><label for="sc">Setup code</label><input id="sc" name="code" autocapitalize="characters" spellcheck="false" required></div>
      <div class="field"><label for="sn">Your name</label><input id="sn" name="name" required></div>
      <div class="field"><label for="sun">Username</label><input id="sun" name="u" autocapitalize="none" spellcheck="false" required></div>
      <div class="field"><label for="sp">Password, 8 or more characters</label><input id="sp" name="p" type="password" autocomplete="new-password" minlength="8" required></div>
      <button class="primary wide">Create admin login</button></form>
      <p style="margin-top:14px"><button class="quiet" id="tologin">I already have a login</button></p></div></div></div>`;
  const tos = $('#tosetup'); if (tos) tos.onclick = () => { $('#lg').hidden = true; $('#su').hidden = false; };
  $('#tologin').onclick = () => { $('#su').hidden = true; $('#lg').hidden = false; };
  $('#lf2').onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    const u = v.u.toLowerCase();
    await busy(e.submitter, async () => {
      const { data, error } = await sb.auth.signInWithPassword({ email: u.includes('@') ? u : `${u}@${EMAIL_DOMAIN}`, password: v.p });
      if (error) throw error;
      await enter(data.session);
    });
  };
  $('#sf').onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    const u = v.u.toLowerCase();
    await busy(e.submitter, async () => {
      await employeesFn({ action: 'bootstrap', setup_code: v.code, username: u, full_name: v.name, password: v.p });
      const { data, error } = await sb.auth.signInWithPassword({ email: `${u}@${EMAIL_DOMAIN}`, password: v.p });
      if (error) throw error;
      ok('Admin login created');
      await enter(data.session);
    });
  };
}
async function employeesFn(body) {
  const { data, error } = await sb.functions.invoke('employees', { body });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}
async function enter(session) {
  const me = await q(sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle());
  if (!me || !me.active) {
    await sb.auth.signOut();
    return showLogin('This login isn’t set up as an active employee. Ask the shop admin.');
  }
  state.me = me;
  try {
    await Promise.all([loadLookups(), loadClock()]);
    renderShell();
  } catch (e) {
    state.me = null;
    throw e;
  }
  route();
}
async function loadLookups() {
  const [people, vendors, settings] = await Promise.all([
    q(sb.from('profiles').select('id, full_name, username, role, active, on_schedule').order('full_name')),
    q(sb.from('vendors').select('id, name, terms').order('name')),
    q(sb.from('shop_settings').select('*').maybeSingle()),
  ]);
  state.people = people;
  state.vendors = vendors;
  if (settings) state.settings = settings;
}
const NAV = () => [
  ['home', 'Dashboard', 'dashboard'], ['schedule', 'Schedule', 'schedule'], ['workorders', 'Work orders', 'workorders'], ['needs', 'Needs done', 'needs'], ['notes', 'My notes', 'note'], ['vault', 'Vault', 'brain'],
  ...(isStaff() ? [['invoices', 'Invoices', 'invoices'], ['bills', 'Bills', 'bills'], ['orders', 'Parts orders', 'orders'], ['receiving', 'Receiving', 'receive']] : []),
  ['time', 'Time clock', 'clock'], ['inventory', 'Inventory', 'inventory'], ['scan', 'Scan', 'scan'], ...(isStaff() ? [['customers', 'Customers', 'customers']] : []),
  null,
  ...(isStaff() ? [['sales', 'Sales', 'trend'], ['reports', 'Reports', 'reports']] : []),
  ...(isAdmin() ? [['employees', 'Employees', 'employees']] : []),
  ...(isStaff() ? [['import', 'Import', 'import']] : []),
  ['account', 'Account', 'account'],
];
function renderShell() {
  const nav = NAV();
  $('#nav').innerHTML = nav.map(n => n ? `<a href="#${n[0]}" data-r="${n[0]}">${icon(n[2])}<span>${n[1]}</span></a>` : '<hr>').join('');
  // Menu rows shrink to fit the screen height (see the frame CSS); a divider counts as half a row.
  $('#nav').style.setProperty('--items', nav.filter(Boolean).length + nav.filter(n => !n).length * 0.5);
  $('#me').innerHTML = `<b>${esc(state.me.full_name)}</b><span>${esc(ROLE[state.me.role])}</span>`;
  $('#who2').textContent = state.me.full_name;
  renderChip();
  $('#tabbar').innerHTML = [['home', 'Dashboard', 'dashboard'], ['schedule', 'Schedule', 'schedule'], ['workorders', 'Jobs', 'workorders'], ['scan', 'Scan', 'scan']]
    .map(n => `<a href="#${n[0]}" data-r="${n[0]}">${icon(n[2])}${n[1]}</a>`).join('') + `<button id="more">${icon('menu')}More</button>`;
  $('#more').onclick = () => app.classList.toggle('drawer');
  $('#scrim').onclick = () => app.classList.remove('drawer');
  app.classList.remove('out', 'drawer');
  for (const id of ['#side', '#topbar', '#tabbar']) { const el = $(id); if (el) el.hidden = false; }
}

/* ---------- router ---------- */
let routeToken = 0, tokenSeq = 0;
const navGroup = n => ({ item: 'inventory', 'new-item': 'inventory', wo: 'workorders', 'new-wo': 'workorders', 'new-est': 'workorders', jobs: 'workorders', job: 'workorders', customer: 'customers', invoice: 'invoices', po: 'orders', receive: 'receiving', note: 'notes', vitem: 'vault', vedit: 'vault', vnew: 'vault', vcheck: 'vault', vgalaxy: 'vault' }[n] || n);
const STAFF_ONLY = ['import', 'new-item', 'invoices', 'invoice', 'bills', 'orders', 'po', 'reports', 'jobs', 'job', 'customers', 'customer', 'receiving', 'receive', 'sales'];
const live = t => t === routeToken;
function dropChannel() { if (state.channel) { sb.removeChannel(state.channel); state.channel = null; } }
// route(true) is the quiet 30-second refresh: no progress bar, scroll left alone, and if it fails the old page stays.
async function route(quiet) {
  if (!state.me) return;
  quiet = quiet === true; // hashchange and buttons pass an event here
  const prev = quiet ? { token: routeToken, scan: state.scanHandler, nodes: [...main.childNodes] } : null;
  state.scanHandler = null;
  state.refresh = null;
  if (document.body.classList.contains('tv') && !/^#?schedule$/.test(location.hash)) {
    document.body.classList.remove('tv');
    try { if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {}); } catch { /* ignore */ }
  }
  dropChannel();
  app.classList.remove('drawer');
  if (dlg.open) closeDialog();
  const h = decodeURIComponent(location.hash.slice(1)) || 'home';
  const m = h.match(/^(.*?)(?:-(\d+))?$/);
  let name = m[1], id = m[2] ? Number(m[2]) : null;
  if (!ROUTES[name] || (name === 'employees' && !isAdmin()) || (STAFF_ONLY.includes(name) && !isStaff())) { name = 'home'; id = null; }
  $$('#nav a, #tabbar a').forEach(a => a.classList.toggle('on', a.dataset.r === navGroup(name)));
  state.page = name;
  const token = routeToken = ++tokenSeq;
  if (!quiet) { document.body.classList.add('busy'); lastFresh = Date.now(); }
  if (name !== 'home' && name !== 'time') loadClock().catch(() => {});
  try { await ROUTES[name](id, token); if (live(token)) { state.drawnAt = Date.now(); if (!quiet) window.scrollTo(0, 0); } }
  catch (e) {
    console.error(e);
    if (quiet) {
      // Bad connection for a moment: put the page back the way it was and try again next time.
      if (live(token)) { routeToken = prev.token; state.scanHandler = prev.scan; main.replaceChildren(...prev.nodes); }
      return;
    }
    if (live(token)) main.innerHTML = `<div class="panel"><div class="bd"><h2>This page didn’t load</h2><p>${esc(friendly(e))}</p><button id="rl">Try again</button></div></div>`;
    const rl = $('#rl'); if (rl) rl.onclick = route;
  } finally { if (live(token)) document.body.classList.remove('busy'); }
}
window.addEventListener('hashchange', route);

/* ---------- keep every screen current ---------- */
// Caleb asked 2026-12-14 for every computer and iPad to update itself every 30 seconds. The page on screen is
// drawn again from the database in place: same tab, same scroll spot, and no flash where the browser can hold
// the old picture while the new one loads (view transitions; older iPads just skip the gray loading bars).
// It waits while someone is using the screen: a box open, a drag, the phone menu out, a field changed and not
// saved, or a tap or key in the last 10 seconds. Pages where work is built up in the browser before it's saved
// are never redrawn on their own. Every 5 minutes it also checks for a new version of the app and loads it the same way.
const FRESH_MS = 30000, IDLE_MS = 10000, VERSION_MS = 300000;
const HOLD_STILL = ['new-wo', 'new-est', 'new-item', 'note', 'import', 'scan', 'receive', 'vnew', 'vedit', 'vgalaxy'];
let lastTouch = 0, lastFresh = Date.now(), lastVersionCheck = Date.now(), freshening = false;
for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchmove', 'input']) window.addEventListener(ev, () => { lastTouch = Date.now(); }, { capture: true, passive: true });
const typingIn = el => !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'
  || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|file|range|color|hidden)$/.test(el.type)));
// The cursor in a text box counts as someone typing only if they've touched the screen since the page was drawn
// (the Vault puts the cursor in its search box on its own).
const typing = () => typingIn(document.activeElement) && lastTouch > (state.drawnAt || 0);
// A field that no longer matches what the page drew means someone is partway through something.
function changedField() {
  for (const el of main.querySelectorAll('input, textarea, select')) {
    if (el.tagName === 'SELECT') {
      const opts = [...el.options];
      if (el.multiple || el.size > 1) { if (opts.some(o => o.selected !== o.defaultSelected)) return el; continue; }
      if (!opts.length) continue;
      let d = opts.findIndex(o => o.defaultSelected);
      if (d < 0) d = opts.findIndex(o => !o.disabled);
      if (el.selectedIndex !== d) return el;
    } else if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked !== el.defaultChecked) return el; }
    else if (el.type === 'file') { if (el.files?.length) return el; }
    else if (el.value !== el.defaultValue) return el;
  }
  return null;
}
function canFreshen() {
  return !!state.me && !freshening && !document.hidden && !dlg.open && !state.dragging
    && !document.body.classList.contains('busy') && !app.classList.contains('drawer') && !app.classList.contains('out')
    && !HOLD_STILL.includes(state.page) && Date.now() - lastTouch >= IDLE_MS
    && !typing() && !changedField();
}
async function freshen() {
  freshening = true;
  lastFresh = Date.now();
  try {
    if (state.refresh) { await state.refresh(); return; } // the schedule and Needs done reload their own data in place
    const x = window.scrollX, y = window.scrollY;
    const boxes = [...main.querySelectorAll('[id]')].filter(el => el.scrollTop || el.scrollLeft).map(el => [el.id, el.scrollTop, el.scrollLeft]);
    const redraw = async () => {
      const before = routeToken, mine = tokenSeq + 1;
      main.style.minHeight = main.offsetHeight + 'px'; // the page doesn't shrink and jump while it redraws
      try { await route(true); }
      finally {
        main.style.minHeight = '';
        if (routeToken !== mine && routeToken !== before) return; // someone went to another page meanwhile
        for (const [bid, t, l] of boxes) { const el = document.getElementById(bid); if (el && main.contains(el)) { el.scrollTop = t; el.scrollLeft = l; } }
        window.scrollTo(x, y);
      }
    };
    const root = document.documentElement;
    root.classList.add('quiet');
    try {
      if (document.startViewTransition) {
        const vt = document.startViewTransition(redraw);
        vt.ready.catch(() => {}); vt.updateCallbackDone.catch(() => {});
        await vt.finished.catch(() => {});
      } else await redraw();
    } finally { root.classList.remove('quiet'); }
  } catch (e) { console.warn('Refresh skipped:', e); }
  finally { freshening = false; }
}
async function newerVersion() {
  try {
    const r = await fetch('index.html', { cache: 'no-store' });
    if (!r.ok) return false;
    const v = (await r.text()).match(/<meta name="app-version" content="([^"]+)"/)?.[1];
    return !!v && v !== APP_VERSION;
  } catch { return false; }
}
setInterval(async () => {
  if (!canFreshen()) return;
  if (Date.now() - lastVersionCheck >= VERSION_MS) {
    lastVersionCheck = Date.now();
    if (await newerVersion() && canFreshen()) { hardReload(); return; }
  }
  if (Date.now() - lastFresh >= FRESH_MS) freshen();
}, 5000);

/* ---------- tickets (job cards) ---------- */
function ticket(w, day = null, drag = false) {
  const idx = day && w.scheduled_date ? Math.round((pdate(day) - pdate(w.scheduled_date)) / 864e5) : 0;
  const multi = (w.sched_days || 1) > 1;
  const unit = unitLabel(w.units);
  return `<div class="tk st-${esc(w.status)}${w.status === 'complete' || w.status === 'invoiced' ? ' done' : ''}" data-wo="${w.id}" data-off="${idx}"${drag ? ' data-drag' : ''} title="${esc(STATUS[w.status])}">
    <div class="l1"><span class="n">#${w.id}</span>${state.running.has(w.id) ? '<span class="live" title="On the job clock now"></span>' : ''}<span class="h">${multi ? `Day ${idx + 1} of ${w.sched_days}` : hrs(w.est_hours)}</span></div>
    <div class="c">${esc(w.customers?.name || '')}</div>${unit ? `<div class="u">${esc(unit)}</div>` : ''}${w.complaint ? `<div class="x">${esc(w.complaint)}</div>` : ''}</div>`;
}
/* L&J Transport vans, read-only, from L&J's own app (a separate business with its own database).
   L&J's van-schedule function checks this employee's sign-in with our project and sends back only the
   van number and when it goes out and comes back. Nothing here can change L&J's data. */
let ljLast = null; // last good answer, so the 30-second refresh asks L&J at most every 2 minutes
async function loadLjVans(from, to, maxAge = 0) {
  const cfg = CFG.ljVans;
  if (!cfg) return null;
  if (maxAge && ljLast && ljLast.key === from + to && Date.now() - ljLast.at < maxAge) return ljLast.trips;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) return null;
    const r = await fetch(cfg.url, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ from, to }) });
    if (!r.ok) return null;
    const j = await r.json();
    if (!Array.isArray(j.trips)) return null;
    ljLast = { key: from + to, at: Date.now(), trips: j.trips };
    return j.trips;
  } catch { return null; }
}
const ljOnDay = (t, d) => ymd(new Date(t.out)) <= d && ymd(new Date(t.back)) >= d;
function ljChip(t, d) {
  const outD = ymd(new Date(t.out)), backD = ymd(new Date(t.back));
  const tm = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const what = outD === d && backD === d ? `Out ${tm(t.out)}, back ${tm(t.back)}` : outD === d ? `Goes out ${tm(t.out)}` : backD === d ? `Back ${tm(t.back)}` : 'Out all day';
  return `<div class="ev ev-lj" title="L&amp;J van ${esc(t.van)}: out ${esc(fmtWhen(t.out))}, back ${esc(fmtWhen(t.back))}"><b>Van ${esc(t.van)}</b>${esc(what)}</div>`;
}
function evChip(e) {
  const who = e.kind === 'time_off' ? (e.tech_id ? 'Off' : 'Closed') : e.kind === 'appointment' && e.start_time ? fmtTime(e.start_time) : '';
  return `<div class="ev ev-${esc(e.kind)}" data-ev="${e.id}">${who ? `<b>${esc(who)}</b>` : ''}${esc(e.title)}${e.customers?.name ? `<span class="muted"> for ${esc(e.customers.name)}</span>` : ''}</div>`;
}

/* ---------- Dashboard ---------- */
async function viewHome(_, token) {
  const t = todayStr();
  const [statuses, recent, events, unsched, low, status, jobs, office, chores] = await Promise.all([
    q(sb.from('work_orders').select('status').eq('kind', 'job').neq('status', 'invoiced').limit(5000)),
    q(sb.from('work_orders').select(WO_SEL).eq('kind', 'job').lte('scheduled_date', t).gte('scheduled_date', addDays(t, -13))),
    q(sb.from('schedule_events').select('*, customers(name)').lte('event_date', t).or(`end_date.gte.${t},and(end_date.is.null,event_date.eq.${t})`)),
    q(sb.from('work_orders').select(WO_SEL).eq('kind', 'job').is('scheduled_date', null).in('status', OPEN).order('id').limit(8)),
    isStaff() ? q(sb.from('items').select('id, part_number, description, qty_on_hand, reorder_point').eq('active', true).eq('low_stock', true).order('qty_on_hand').limit(8)) : Promise.resolve([]),
    loadRunning(),
    loadClock().then(startOptions),
    isStaff() ? officeNumbers() : Promise.resolve(null),
    q(sb.from('shop_tasks').select('*').eq('status', 'open').limit(300)),
  ]);
  if (!live(token)) return;
  chores.sort(taskSort);
  const todays = recent.filter(w => onDay(w, t));
  const counts = { open: 0, in_progress: 0, waiting_parts: 0, complete: 0 };
  for (const x of statuses) if (x.status in counts) counts[x.status]++;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const shopEv = events.filter(e => !e.tech_id);
  const stat = id => status.find(r => r.employee_id === id);
  const people = state.people.filter(p => p.active && (p.on_schedule || todays.some(w => w.assigned_to === p.id) || stat(p.id)));
  const rows = [...people.map(p => ({ id: p.id, name: p.full_name })), { id: null, name: 'Unassigned' }]
    .map(r => ({ ...r, wos: todays.filter(w => (w.assigned_to || null) === r.id), evs: events.filter(e => e.tech_id && e.tech_id === r.id), s: r.id ? stat(r.id) : null }))
    .filter(r => r.id || r.wos.length);
  const myCount = todays.filter(w => w.assigned_to === state.me.id).length;
  const onClock = status.filter(r => r.shift_since).length;
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const todo = office ? [
    office.ready && ['ready', '#workorders', `<span>${office.ready === 1 ? 'Work order' : 'Work orders'} ready to invoice</span><b>${office.ready}</b>`],
    office.owed > 0.004 && ['unpaid', '#invoices', `<span>Owed to the shop</span><b>${money(office.owed)}</b>`],
    office.arrived && ['arrived', '#orders', `<span>Special-order ${office.arrived === 1 ? 'part' : 'parts'} arrived</span><b>${office.arrived}</b>`],
    office.toOrder && ['waiting', '#orders', `<span>Special-order ${office.toOrder === 1 ? 'part' : 'parts'} to order</span><b>${office.toOrder}</b>`],
    office.billsDue > 0.004 && ['bills', '#bills', `<span>Vendor bills due this week</span><b>${money(office.billsDue)}</b>`],
  ].filter(Boolean) : null;
  main.innerHTML = `<section class="dash-top"><img src="brand/trucks-band.webp" alt="Vanderbeek service trucks lined up outside the shop" width="1400" height="653"><div class="in">
      <div class="when"><h1>${esc(fmtDay(t, { weekday: 'long', month: 'long', day: 'numeric' }))}</h1>
      <p>${plural(todays.length, 'job', 'jobs')} on the board${myCount ? `, ${myCount} yours` : ''}.${isStaff() ? ` ${plural(onClock, 'person', 'people')} on the clock.` : ''}</p></div>
      <form id="hscan" class="scanbox"><input id="hcode" placeholder="Scan or type a barcode or part number" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" aria-label="Barcode or part number" data-search><button class="primary">Look up</button><button type="button" id="hcam" class="icon-only" aria-label="Scan with camera">${icon('camera')}</button></form></div></section>
    <div id="clockbox">${clockCard(jobs)}</div>
    <div class="cols">
      <section class="panel"><div class="hd"><h2>Today</h2><a class="btn quiet" href="#schedule">${icon('schedule')}Schedule</a></div>
        ${shopEv.length ? `<div class="bd" style="padding-bottom:4px">${shopEv.map(evChip).join('')}</div>` : ''}
        ${rows.length ? rows.map(r => `<div class="line"><div class="who">${esc(r.name)}${r.id === state.me.id ? ' <span class="tag">You</span>' : ''}${r.s?.shift_since ? `<span class="who-status"><i></i>${r.s.work_order_id ? `On #${r.s.work_order_id}` : 'Clocked in'} since ${fmtClock(r.s.job_since || r.s.shift_since)}</span>` : ''}</div><div class="tks">${r.evs.map(evChip).join('')}${r.wos.map(w => ticket(w, t)).join('') || (r.evs.length ? '' : '<span class="muted">Nothing scheduled</span>')}</div></div>`).join('') : `<div class="empty">${icon('schedule')}<b>No one on the board yet</b>Turn on “Show on the schedule board” under Employees.</div>`}</section>
      <div>
        ${todo ? `<section class="panel"><div class="hd"><h2>Office to-do</h2></div>${todo.length ? `<div class="todo">${todo.map(([g, h, txt]) => `<a href="${h}" data-go="${g}">${txt}</a>`).join('')}</div>` : '<p class="bd muted" style="margin:0">All caught up. No work orders to invoice, money to collect, special orders to handle or bills due this week.</p>'}</section>` : ''}
        <section class="panel"><div class="hd"><h2>Needs done</h2><span class="muted">${chores.length || ''}</span><a class="btn quiet" href="#needs">${chores.length > 5 ? 'See all' : 'Open list'}</a></div>
          ${chores.length ? `<div class="tasks" id="hchores">${chores.slice(0, 5).map(taskRow).join('')}</div>` : '<p class="bd muted" style="margin:0">Nothing on the list. Add chores and fixes on the Needs done page.</p>'}</section>
        <section class="panel"><div class="hd"><h2>Work orders</h2><a class="btn quiet" href="#new-wo">${icon('plus')}New</a></div><div class="bd">
          <div class="sbar" role="img" aria-label="Open work orders by status">${total ? Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `<span class="bar-seg st-${k}" style="flex:${n}"></span>`).join('') : ''}</div>
          <div class="legend">${Object.entries(counts).map(([k, n]) => `<a href="#workorders" data-status="${k}"><b>${n}</b>${st(k)}</a>`).join('')}</div></div></section>
        <section class="panel"><div class="hd"><h2>Not scheduled</h2><a class="btn quiet" href="#schedule">Plan the week</a></div><div class="bd">${unsched.length ? unsched.map(w => ticket(w)).join('') : '<p class="muted" style="margin:0">Every open work order has a day.</p>'}</div></section>
        ${isStaff() ? `<section class="panel"><div class="hd"><h2>Low stock</h2><a class="btn quiet" href="#inventory" id="lowlink">See all</a></div>
          ${low.length ? `<table><thead><tr><th>Part</th><th class="num">On hand</th><th class="num">Reorder at</th></tr></thead><tbody>${low.map(i => `<tr class="click" data-item="${i.id}"><td><b>${esc(i.part_number)}</b><div class="muted small">${esc(i.description)}</div></td><td class="num ${i.qty_on_hand < 0 ? 'neg' : 'low'}">${qf(i.qty_on_hand)}</td><td class="num">${qf(i.reorder_point)}</td></tr>`).join('')}</tbody></table>` : '<div class="bd muted">Nothing is at or below its reorder point.</div>'}</section>` : ''}
      </div></div>`;
  bindClock($('#clockbox'), route);
  $('#hscan').onsubmit = e => { e.preventDefault(); const c = $('#hcode').value.trim(); if (c) { state.pendingScan = c; location.hash = 'scan'; } };
  $('#hcam').onclick = async () => { const c = await cameraScan(); if (c) { state.pendingScan = c; location.hash = 'scan'; } };
  $$('.legend a').forEach(a => { a.onclick = () => store.set('woFilter', { tab: a.dataset.status === 'complete' ? 'complete' : 'active', status: a.dataset.status === 'complete' ? '' : a.dataset.status, q: '', mine: false }); });
  const ll = $('#lowlink'); if (ll) ll.onclick = () => store.set('invFilter', { q: '', low: true, inactive: false });
  $$('[data-go]', main).forEach(a => {
    a.onclick = () => {
      const g = a.dataset.go;
      if (g === 'ready') store.set('woFilter', { tab: 'complete', status: '', q: '', mine: false });
      if (g === 'unpaid') store.set('invTab', 'unpaid');
      if (g === 'bills') store.set('billsTab', 'topay');
      if (g === 'arrived' || g === 'waiting') { store.set('ordersTab', 'special'); store.set('soFilter', { f: g, vendor: '', q: '' }); }
    };
  });
  $$('.tk', main).forEach(el => { el.onclick = () => { location.hash = 'wo-' + el.dataset.wo; }; });
  $$('tr[data-item]').forEach(tr => { tr.onclick = () => { location.hash = 'item-' + tr.dataset.item; }; });
  $$('.ev', main).forEach(el => { el.onclick = guard(async () => { const e = events.find(x => String(x.id) === el.dataset.ev); if (e) await eventDialog(e, route); }); });
  const hc = $('#hchores'); if (hc) bindTasks(hc, chores, route);
}

/* ---------- Needs done: chores and fixes around the shop ---------- */
const REPEAT = { none: 'Doesn’t repeat', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' };
const dueKey = tk => tk.due_date || '9999-12-31';
const taskSort = (a, b) => (Number(b.urgent) - Number(a.urgent)) || dueKey(a).localeCompare(dueKey(b)) || a.id - b.id;
function taskRow(tk) {
  const t = todayStr(), done = tk.status === 'done';
  const late = !done && tk.due_date && tk.due_date < t;
  const meta = done
    ? [`Done by ${esc(personName(tk.done_by) || 'someone')}${tk.done_at ? `, ${esc(fmtWhen(tk.done_at))}` : ''}`]
    : [tk.urgent ? '<span class="tag urgent">Urgent</span>' : '',
       tk.assigned_to ? `${icon('user')}${esc(personName(tk.assigned_to) || 'Former employee')}` : '',
       tk.due_date ? `<span class="${late ? 'late' : ''}">${late ? 'Was due' : 'Due'} ${tk.due_date === t ? 'today' : esc(fmtDate(tk.due_date))}</span>` : '',
       tk.repeat !== 'none' ? `${icon('repeat')}${REPEAT[tk.repeat]}` : ''].filter(Boolean);
  return `<div class="task${done ? ' is-done' : ''}${tk.urgent && !done ? ' is-urgent' : ''}" data-task="${tk.id}">
    <button class="tick" data-tick="${tk.id}" aria-label="${done ? 'Put back on the list' : 'Check off'}: ${esc(tk.title)}">${done ? icon('check') : ''}</button>
    <button class="tb" data-open="${tk.id}"><b>${esc(tk.title)}</b>${tk.notes ? `<span class="tn">${esc(tk.notes)}</span>` : ''}${meta.length ? `<span class="tm">${meta.map(m => `<span>${m}</span>`).join('')}</span>` : ''}</button></div>`;
}
function bindTasks(box, list, after) {
  $$('[data-tick]', box).forEach(b => {
    b.onclick = guard(async () => {
      const tk = list.find(x => x.id === Number(b.dataset.tick));
      if (!tk || b.disabled) return;
      b.disabled = true;
      const done = tk.status !== 'done';
      b.closest('.task').classList.toggle('is-done', done);
      await q(sb.from('shop_tasks').update({ status: done ? 'done' : 'open' }).eq('id', tk.id));
      ok(done ? (tk.repeat !== 'none' ? `Checked off. It’s back on the list for ${{ daily: 'tomorrow', weekly: 'next week', monthly: 'next month' }[tk.repeat]}.` : 'Checked off') : 'Back on the list');
      await after();
    });
  });
  $$('[data-open]', box).forEach(b => { b.onclick = () => { const tk = list.find(x => x.id === Number(b.dataset.open)); if (tk) taskDialog(tk, after); }; });
}
function taskDialog(tk, after) {
  const isNew = !tk.id;
  const cur = { title: '', notes: '', urgent: false, assigned_to: null, due_date: null, repeat: 'none', ...tk };
  const canDelete = !isNew && (isStaff() || cur.created_by === state.me.id);
  const people = state.people.filter(p => p.active || p.id === cur.assigned_to);
  openDialog(isNew ? 'Add to Needs done' : 'Needs done', `<form id="tkf">
    <div class="field"><label for="tk1">What needs done</label><input id="tk1" name="title" required value="${esc(cur.title)}" placeholder="Fix the bay 2 door" autocomplete="off"></div>
    <div class="field"><label for="tk2">Details</label><textarea id="tk2" name="notes" placeholder="Where it is, what parts it needs, who to call">${esc(cur.notes || '')}</textarea></div>
    <div class="grid3"><div class="field"><label for="tk3">Who</label><select id="tk3" name="assigned_to"><option value="">Anyone</option>${people.map(p => `<option value="${p.id}" ${p.id === cur.assigned_to ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div>
      <div class="field"><label for="tk4">Due</label><input id="tk4" name="due_date" type="date" value="${esc(cur.due_date || '')}"></div>
      <div class="field"><label for="tk5">Repeats</label><select id="tk5" name="repeat">${Object.entries(REPEAT).map(([k, v]) => `<option value="${k}" ${k === cur.repeat ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
    <label class="check"><input type="checkbox" name="urgent" ${cur.urgent ? 'checked' : ''}>Urgent</label>
    ${!isNew ? `<p class="muted small" style="margin:10px 0 0">Added by ${esc(personName(cur.created_by) || 'someone')}, ${esc(fmtWhen(cur.created_at))}${cur.status === 'done' ? `. Done by ${esc(personName(cur.done_by) || 'someone')}, ${esc(fmtWhen(cur.done_at))}` : ''}.</p>` : ''}
    <div class="row" style="margin-top:14px"><button class="primary">${isNew ? 'Add to the list' : 'Save'}</button>
      ${isNew ? '' : `<button type="button" id="tkdone">${cur.status === 'done' ? `${icon('undo')}Put back on the list` : `${icon('check')}Check off`}</button>`}
      ${canDelete ? '<button type="button" class="quiet danger" id="tkdel">Delete</button>' : ''}</div></form>`);
  $('#tkf', dlg).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = fd(f);
    if (!v.title.trim()) return;
    const row = { title: v.title.trim(), notes: blank(v.notes), assigned_to: blank(v.assigned_to), due_date: blank(v.due_date), repeat: v.repeat, urgent: f.urgent.checked };
    if (row.repeat !== 'none' && !row.due_date) row.due_date = todayStr();
    await busy(e.submitter, async () => {
      if (isNew) await q(sb.from('shop_tasks').insert(row)); else await q(sb.from('shop_tasks').update(row).eq('id', cur.id));
      closeDialog(); ok(isNew ? 'Added to Needs done' : 'Saved'); await after();
    });
  };
  const db = $('#tkdone', dlg);
  if (db) db.onclick = guard(async () => { await q(sb.from('shop_tasks').update({ status: cur.status === 'done' ? 'open' : 'done' }).eq('id', cur.id)); closeDialog(); ok(cur.status === 'done' ? 'Back on the list' : 'Checked off'); await after(); });
  const dd = $('#tkdel', dlg);
  if (dd) dd.onclick = guard(async () => { if (!await confirmBox('Delete', `Delete “${cur.title}” from the list? To mark it finished, check it off instead.`, 'Delete', true)) return; await q(sb.from('shop_tasks').delete().eq('id', cur.id)); ok('Deleted'); await after(); });
  if (isNew && finePointer()) $('#tk1', dlg).focus();
}
async function viewNeeds(_, token) {
  let tab = store.get('needsTab', 'open');
  if (!['open', 'mine', 'done'].includes(tab)) tab = 'open';
  main.innerHTML = `${ph('Needs done', 'Chores and fixes around the shop. Anyone can add to the list and check things off.')}
    <form id="nqf" class="quickadd"><input id="nqt" placeholder="What needs done? Like “Fix the bay 2 door”" autocomplete="off" enterkeyhint="done" aria-label="What needs done">
      <label class="check"><input type="checkbox" id="nqu">Urgent</label><button class="primary">${icon('plus')}Add</button><button type="button" id="nqmore">More details</button></form>
    <div class="tabs" id="ntabs"></div>
    <section class="panel" id="nlist">${skel()}</section>`;
  let open = [], done = [];
  const draw = () => {
    const mine = open.filter(x => x.assigned_to === state.me.id);
    $('#ntabs').innerHTML = [['open', 'To do', open.length], ['mine', 'Mine', mine.length], ['done', 'Done', null]].map(([k, v, n]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}${n ? ` <b>${n}</b>` : ''}</button>`).join('');
    $$('#ntabs button').forEach(b => { b.onclick = () => { tab = b.dataset.t; store.set('needsTab', tab); draw(); }; });
    const list = tab === 'done' ? done : tab === 'mine' ? mine : open;
    const box = $('#nlist');
    box.innerHTML = list.length ? `<div class="tasks">${list.map(taskRow).join('')}</div>${tab === 'done' ? '<div class="ft">The last 100 things checked off. Tap the check to put one back on the list.</div>' : ''}`
      : `<div class="empty">${icon('needs')}<b>${tab === 'done' ? 'Nothing checked off yet' : tab === 'mine' ? 'Nothing on the list is yours' : 'Nothing needs done'}</b>${tab === 'open' ? 'Type a chore or a fix above and press Add.' : ''}</div>`;
    bindTasks(box, list, load);
  };
  const load = async () => {
    const [o, d] = await Promise.all([
      q(sb.from('shop_tasks').select('*').eq('status', 'open').limit(500)),
      q(sb.from('shop_tasks').select('*').eq('status', 'done').order('done_at', { ascending: false }).limit(100)),
    ]);
    if (!live(token)) return;
    open = o.sort(taskSort); done = d;
    draw();
  };
  $('#nqf').onsubmit = async e => {
    e.preventDefault();
    const inp = $('#nqt'), title = inp.value.trim();
    if (!title) { inp.focus(); return; }
    await busy(e.submitter, async () => {
      await q(sb.from('shop_tasks').insert({ title, urgent: $('#nqu').checked }));
      inp.value = ''; $('#nqu').checked = false;
      ok('Added to Needs done');
      if (tab === 'done') { tab = 'open'; store.set('needsTab', tab); }
      await load();
    });
  };
  $('#nqmore').onclick = () => { taskDialog({ title: $('#nqt').value.trim(), urgent: $('#nqu').checked }, async () => { $('#nqt').value = ''; $('#nqu').checked = false; await load(); }); };
  await load();
  let kick = 0;
  state.channel = sb.channel('needs-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'shop_tasks' }, () => { clearTimeout(kick); kick = setTimeout(() => { if (!dlg.open && live(token)) load().catch(() => {}); }, 500); })
    .subscribe();
  state.refresh = () => live(token) ? load() : null;
}

/* ---------- Schedule ---------- */
async function viewSchedule(_, token) {
  if (!state.week) state.week = mondayOf(todayStr());
  let data = null;
  const mode = () => store.get('schedMode', window.innerWidth < 760 ? 'list' : 'board');
  const who = () => store.get('schedWho', isStaff() ? 'all' : 'me');
  main.innerHTML = `<div class="tvbar"><img src="brand/logo-tv-1x.png" srcset="brand/logo-tv-1x.png 1x, brand/logo-tv-2x.png 2x, brand/logo-tv-3x.png 3x" alt="Vanderbeek Truck Accessories" width="200" height="88"></div><div class="shead">${ph('Schedule', '<span id="wk"></span>', `<button id="addev">${icon('plus')}Add to schedule</button><a class="btn primary" href="#new-wo">${icon('plus')}New work order</a>`)}
    <div class="toolbar" id="stool"><span class="tvclock" id="tvclock"></span>
      <span class="seg"><button class="icon-only" id="prev" aria-label="Previous week">${icon('left')}</button><button id="thisw">This week</button><button class="icon-only" id="next" aria-label="Next week">${icon('right')}</button></span>
      <span class="grow"></span>
      <span class="seg" id="swho"><button data-w="all">${icon('users')}Everyone</button><button data-w="me">${icon('user')}Just me</button></span>
      <span class="seg" id="smode"><button data-m="board">${icon('board')}Board</button><button data-m="list">${icon('list')}List</button></span>
      <button id="sfull" aria-label="Full screen">${icon('fullscreen')}<span>Full screen</span></button></div></div>
    <div id="sched">${skel(6)}</div>`;
  const load = async (quiet = false) => {
    const week = state.week, end = addDays(week, 6);
    const [wos, unsched, events, lj] = await Promise.all([
      loadRunning().then(() => q(sb.from('work_orders').select(WO_SEL).eq('kind', 'job').gte('scheduled_date', addDays(week, -13)).lte('scheduled_date', end).order('id'))),
      q(sb.from('work_orders').select(WO_SEL).eq('kind', 'job').is('scheduled_date', null).in('status', OPEN).order('id')),
      q(sb.from('schedule_events').select('*, customers(name)').lte('event_date', end).or(`end_date.gte.${week},and(end_date.is.null,event_date.gte.${week})`).order('start_time', { nullsFirst: true })),
      loadLjVans(week, end, quiet === true ? 120000 : 0),
    ]);
    if (!live(token)) return;
    data = { week, wos: wos.filter(w => woEnd(w) >= week), unsched, events, lj };
    render();
  };
  const days = () => {
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(data.week, i);
      if (state.settings.work_days.includes(isoDow(d)) || data.wos.some(w => onDay(w, d)) || data.events.some(e => evOnDay(e, d) && e.kind !== 'time_off') || (data.lj || []).some(x => ljOnDay(x, d))) out.push(d);
    }
    return out;
  };
  const rowsFor = () => {
    if (who() === 'me') return [{ key: state.me.id, name: state.me.full_name }];
    const ppl = state.people.filter(p => p.active && p.on_schedule);
    for (const w of data.wos) if (w.assigned_to && !ppl.some(p => p.id === w.assigned_to)) { const p = state.people.find(x => x.id === w.assigned_to); if (p) ppl.push(p); }
    return [...ppl.map(p => ({ key: p.id, name: p.full_name })), { key: '', name: 'Unassigned' }];
  };
  const loadOf = list => list.reduce((s, w) => s + (Number(w.est_hours) || 0) / (w.sched_days || 1), 0);
  const render = () => {
    const ds = days(), rows = rowsFor(), t = todayStr(), cap = Number(state.settings.day_hours) || 8;
    const openDays = ds.filter(d => state.settings.work_days.includes(isoDow(d))).length;
    $('#wk').textContent = `${fmtDay(data.week, { month: 'long', day: 'numeric' })} to ${fmtDay(addDays(data.week, 6), { month: 'long', day: 'numeric', year: 'numeric' })}`;
    $$('#smode button').forEach(b => b.classList.toggle('on', b.dataset.m === mode()));
    $$('#swho button').forEach(b => b.classList.toggle('on', b.dataset.w === who()));
    const solo = who() === 'me';
    const tray = solo ? '' : `<aside class="panel tray" data-drop data-tray="1"><div class="hd"><h2>Not scheduled</h2><span class="muted">${data.unsched.length}</span></div><div class="bd">${data.unsched.length ? data.unsched.map(w => ticket(w, null, true)).join('') : '<p class="muted small" style="margin:0">Drag a job here to take it off the schedule.</p>'}</div></aside>`;
    if (mode() === 'list') {
      $('#sched').innerHTML = `<div class="sched${solo ? ' solo' : ''}">${tray}<div>${ds.map(d => {
        const evs = data.events.filter(e => evOnDay(e, d));
        const shop = evs.filter(e => !e.tech_id);
        const ljs = (data.lj || []).filter(x => ljOnDay(x, d));
        const lines = rows.map(r => ({ r, wos: data.wos.filter(w => onDay(w, d) && (w.assigned_to || '') === r.key), evs: evs.filter(e => e.tech_id && e.tech_id === r.key) })).filter(x => x.wos.length || x.evs.length);
        return `<section class="panel day${d === t ? ' is-today' : ''}"><div class="hd"><h2>${esc(fmtDay(d, { weekday: 'long', month: 'short', day: 'numeric' }))}</h2><button class="quiet" data-addday="${d}">${icon('plus')}Add</button></div>
          ${shop.length || ljs.length ? `<div class="bd" style="padding-bottom:4px">${shop.map(evChip).join('')}${ljs.map(x => ljChip(x, d)).join('')}</div>` : ''}
          ${lines.length ? lines.map(x => `<div class="line"><div class="who">${esc(x.r.name)}</div><div class="tks">${x.evs.map(evChip).join('')}${x.wos.map(w => ticket(w, d)).join('')}</div></div>`).join('') : (shop.length || ljs.length ? '' : `<p class="empty" style="padding:16px">${solo ? 'Nothing scheduled for you' : 'Nothing scheduled'}</p>`)}</section>`;
      }).join('')}</div></div>`;
    } else {
      const head = `<div class="corner"></div>` + ds.map(d => {
        const dayLoad = loadOf(data.wos.filter(w => onDay(w, d)));
        return `<div class="dh${d === t ? ' today' : ''}">${fmtDay(d, { weekday: 'short' })}${dayLoad ? `<small>${qf(r2(dayLoad))} h</small>` : ''}<b>${fmtDay(d, { day: 'numeric' })}</b></div>`;
      }).join('');
      const shopRow = `<div class="rh">Shop<span>Closures, drop-offs</span></div>` + ds.map(d => `<div class="cell shop${d === t ? ' today' : ''}">${data.events.filter(e => !e.tech_id && evOnDay(e, d)).map(evChip).join('')}<button class="add" data-add data-date="${d}" data-tech="shop" aria-label="Add for the whole shop">+</button></div>`).join('');
      const ljRow = data.lj ? `<div class="rh">L&amp;J vans<span>Out and back</span></div>` + ds.map(d => `<div class="cell shop lj${d === t ? ' today' : ''}">${data.lj.filter(x => ljOnDay(x, d)).map(x => ljChip(x, d)).join('')}</div>`).join('') : '';
      const body = rows.map(r => {
        const weekLoad = ds.reduce((s, d) => s + loadOf(data.wos.filter(w => onDay(w, d) && (w.assigned_to || '') === r.key)), 0);
        return `<div class="rh">${esc(r.name)}${r.key ? `<span>${qf(r2(weekLoad))} of ${qf(cap * openDays)} h</span>` : ''}</div>` + ds.map(d => {
          const wos = data.wos.filter(w => onDay(w, d) && (w.assigned_to || '') === r.key);
          const evs = data.events.filter(e => e.tech_id && e.tech_id === r.key && evOnDay(e, d));
          const l = loadOf(wos);
          return `<div class="cell${d === t ? ' today' : ''}" data-drop data-date="${d}" data-tech="${esc(r.key)}">${evs.map(evChip).join('')}${wos.map(w => ticket(w, d, true)).join('')}
            <button class="add" data-add data-date="${d}" data-tech="${esc(r.key)}" aria-label="Add">+</button>
            ${r.key && l ? `<div class="load${l > cap ? ' over' : l >= cap * 0.85 ? ' full' : ''}" title="${qf(r2(l))} of ${qf(cap)} hours"><i style="width:${Math.min(100, l / cap * 100)}%"></i></div>` : ''}</div>`;
        }).join('');
      }).join('');
      $('#sched').innerHTML = `<div class="sched${solo ? ' solo' : ''}">${tray}<div class="board" id="board"><div class="bgrid" style="--n:${ds.length}">${head}${shopRow}${ljRow}${body}</div></div></div>`;
    }
    bind();
  };
  const bind = () => {
    const root = $('#sched');
    $$('[data-add]', root).forEach(b => { b.onclick = e => { e.stopPropagation(); addAt(b.dataset.date, b.dataset.tech); }; });
    $$('[data-addday]', root).forEach(b => { b.onclick = () => addAt(b.dataset.addday, ''); });
    $$('.ev', root).forEach(el => { el.onclick = guard(async () => { const e = data.events.find(x => String(x.id) === el.dataset.ev); if (e) await eventDialog(e, load); }); });
    enableDrag(root, dropWO, el => quickWO(Number(el.dataset.wo), load).catch(fail));
  };
  const dropWO = async (el, target) => {
    const id = Number(el.dataset.wo);
    const w = data.wos.find(x => x.id === id) || data.unsched.find(x => x.id === id);
    if (!w) return;
    let patch;
    if (target.dataset.tray) {
      if (!w.scheduled_date) return;
      patch = { scheduled_date: null };
    } else {
      const start = addDays(target.dataset.date, -Number(el.dataset.off || 0));
      const tech = target.dataset.tech || null;
      if (w.scheduled_date === start && (w.assigned_to || null) === tech) return;
      patch = { scheduled_date: start, assigned_to: tech };
    }
    Object.assign(w, patch);
    data.unsched = data.unsched.filter(x => x.id !== w.id);
    data.wos = data.wos.filter(x => x.id !== w.id);
    if (w.scheduled_date) data.wos.push(w); else if (OPEN.includes(w.status)) data.unsched.push(w);
    render();
    try { await q(sb.from('work_orders').update(patch).eq('id', w.id)); }
    catch (e) { fail(e); load().catch(fail); }
  };
  const addAt = (date, tech) => {
    const who = tech === 'shop' ? 'the whole shop' : tech ? personName(tech) : 'unassigned';
    openDialog(fmtDay(date, { weekday: 'long', month: 'long', day: 'numeric' }), `<p class="muted">For ${esc(who)}</p>
      ${tech !== 'shop' && data.unsched.length ? `<div class="field"><label for="pickwo">Schedule a work order</label><div class="row" style="flex-wrap:nowrap"><select id="pickwo">${data.unsched.map(w => `<option value="${w.id}">#${w.id} ${esc(w.customers?.name || '')}${w.units ? ', ' + esc(unitLabel(w.units)) : ''}</option>`).join('')}</select><button class="primary" id="dopick">Schedule</button></div></div>` : ''}
      <div class="row" style="margin-top:6px">${tech !== 'shop' ? `<button id="newwo">${icon('workorders')}New work order</button>` : ''}<button data-k="appointment">${icon('clock')}Appointment</button><button data-k="time_off">${icon('calendar')}${tech === 'shop' ? 'Shop closed' : 'Time off'}</button><button data-k="note">Note</button></div>`);
    const dp = $('#dopick', dlg);
    if (dp) dp.onclick = guard(async () => {
      const id = Number($('#pickwo', dlg).value);
      await q(sb.from('work_orders').update({ scheduled_date: date, assigned_to: tech || null }).eq('id', id));
      closeDialog(); ok(`Work order #${id} scheduled`); await load();
    });
    const nw = $('#newwo', dlg);
    if (nw) nw.onclick = () => { state.newWo = { date, tech: tech || '' }; closeDialog(); location.hash = 'new-wo'; };
    $$('[data-k]', dlg).forEach(b => { b.onclick = () => eventDialog({ kind: b.dataset.k, event_date: date, tech_id: tech && tech !== 'shop' ? tech : null }, load); });
  };
  $('#prev').onclick = () => { state.week = addDays(state.week, -7); load().catch(fail); };
  $('#next').onclick = () => { state.week = addDays(state.week, 7); load().catch(fail); };
  $('#thisw').onclick = () => { state.week = mondayOf(todayStr()); load().catch(fail); };
  $$('#smode button').forEach(b => { b.onclick = () => { store.set('schedMode', b.dataset.m); render(); }; });
  $$('#swho button').forEach(b => { b.onclick = () => { store.set('schedWho', b.dataset.w); render(); }; });
  // Full screen: just the board, big enough for a TV or an iPad on the wall
  const fullBtn = $('#sfull');
  const setFull = on => {
    document.body.classList.toggle('tv', on);
    fullBtn.innerHTML = on ? `${icon('exitfull')}<span>Exit full screen</span>` : `${icon('fullscreen')}<span>Full screen</span>`;
    fullBtn.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
    const el = document.documentElement, inFs = document.fullscreenElement || document.webkitFullscreenElement;
    try {
      if (on && !inFs) (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {});
      if (!on && inFs) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
    } catch { /* this browser can't go full screen; the board still fills the window */ }
    if (data) render();
  };
  fullBtn.onclick = () => setFull(!document.body.classList.contains('tv'));
  const fsOff = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement) && document.body.classList.contains('tv')) setFull(false); };
  document.onfullscreenchange = document.onwebkitfullscreenchange = fsOff;
  const tick = () => {
    if (!live(token)) { clearInterval(state.tvTimer); return; }
    $('#tvclock').textContent = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  };
  clearInterval(state.tvTimer);
  let lastLoad = Date.now();
  state.tvTimer = setInterval(() => {
    tick();
    // On a wall screen, roll over to the current week (checked every 5 minutes; the 30-second refresh keeps the data current)
    if (document.body.classList.contains('tv') && !state.dragging && !dlg.open && Date.now() - lastLoad > 300000) {
      lastLoad = Date.now();
      state.week = mondayOf(todayStr());
      load().catch(() => {});
    }
  }, 20000);
  tick();
  $('#addev').onclick = () => eventDialog({ kind: 'appointment', event_date: data && todayStr() < data.week ? data.week : todayStr() }, load);
  await load();
  // Live updates: when someone moves a job on another iPad, this board follows.
  let kick = 0;
  const later = () => { clearTimeout(kick); kick = setTimeout(() => { if (!state.dragging && !dlg.open && live(token)) load().catch(() => {}); }, 600); };
  state.channel = sb.channel('schedule-' + Math.random().toString(36).slice(2))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders' }, later)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'schedule_events' }, later)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'job_time' }, later)
    .subscribe();
  state.refresh = () => live(token) && !state.dragging ? load(true) : null;
}

// Drag tickets with a mouse right away, or with a finger after a short press so the board can still scroll.
function enableDrag(root, onDrop, onTap) {
  root.onpointerdown = e => {
    const tk = e.target.closest('.tk');
    if (!tk || e.button > 0) return;
    const draggable = tk.hasAttribute('data-drag');
    const touch = e.pointerType !== 'mouse';
    const sx = e.clientX, sy = e.clientY;
    let x = sx, y = sy, dragging = false, ghost = null, over = null, timer = 0, moved = false, ox = 0, oy = 0;
    const scroller = $('#board');
    const place = () => {
      ghost.style.transform = `translate(${x - ox}px, ${y - oy}px)`;
      const el = document.elementFromPoint(x, y);
      const cell = el && el.closest('[data-drop]');
      if (cell !== over) { over?.classList.remove('over'); over = cell; over?.classList.add('over'); }
      if (scroller) {
        const b = scroller.getBoundingClientRect();
        if (x > b.right - 40) scroller.scrollLeft += 14; else if (x < b.left + 40) scroller.scrollLeft -= 14;
        if (y > b.bottom - 40) scroller.scrollTop += 14; else if (y < b.top + 40) scroller.scrollTop -= 14;
      }
    };
    const begin = () => {
      if (!draggable) return;
      dragging = true; state.dragging = true;
      const r = tk.getBoundingClientRect();
      ox = sx - r.left; oy = sy - r.top;
      ghost = tk.cloneNode(true); ghost.classList.add('ghost'); ghost.style.width = r.width + 'px';
      document.body.append(ghost); tk.classList.add('lift');
      try { navigator.vibrate?.(15); } catch { /* ignore */ }
      place();
    };
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cleanup);
      ghost?.remove(); tk.classList.remove('lift'); over?.classList.remove('over');
      if (dragging) setTimeout(() => { state.dragging = false; }, 50);
      dragging = false;
    };
    const move = ev => {
      x = ev.clientX; y = ev.clientY;
      if (!dragging) {
        if (Math.hypot(x - sx, y - sy) > 8) {
          moved = true;
          if (touch || !draggable) { cleanup(); return; }
          begin();
        }
        return;
      }
      ev.preventDefault();
      place();
    };
    const up = () => {
      const wasDrag = dragging, target = over;
      cleanup();
      if (wasDrag) { if (target) onDrop(tk, target); }
      else if (!moved) onTap(tk);
    };
    if (touch && draggable) timer = setTimeout(begin, 280);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cleanup);
  };
}
document.addEventListener('touchmove', e => { if (state.dragging) e.preventDefault(); }, { passive: false });

async function quickWO(id, after) {
  const w = await q(sb.from('work_orders').select('*, customers(name), units(*)').eq('id', id).single());
  const techs = state.people.filter(p => p.active || p.id === w.assigned_to);
  openDialog(`Work order #${w.id}`, `<p style="margin:0"><b>${esc(w.customers?.name || '')}</b></p><p class="muted">${esc(unitLabel(w.units))}</p>
    ${w.complaint ? `<p>${esc(w.complaint)}</p>` : ''}
    <form id="qf"><div class="grid2">
      <div class="field"><label for="q1">Day</label><input id="q1" type="date" name="scheduled_date" value="${esc(w.scheduled_date || '')}"></div>
      <div class="field"><label for="q2">Tech</label><select id="q2" name="assigned_to"><option value="">Unassigned</option>${techs.map(p => `<option value="${p.id}" ${p.id === w.assigned_to ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div>
      <div class="field"><label for="q3">Estimated hours</label><input id="q3" name="est_hours" inputmode="decimal" value="${w.est_hours ?? ''}"></div>
      <div class="field"><label for="q4">Days it takes</label><input id="q4" name="sched_days" type="number" min="1" max="14" value="${w.sched_days || 1}" inputmode="numeric"></div>
      <div class="field"><label for="q5">Status</label><select id="q5" name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === w.status ? 'selected' : ''}>${v}</option>`).join('')}</select></div></div>
    <div class="row"><button class="primary">Save</button><a class="btn" href="#wo-${w.id}">Open work order</a>${w.scheduled_date ? '<button type="button" id="unsch" class="quiet">Take off schedule</button>' : ''}</div></form>`);
  $('#qf', dlg).onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    await busy(e.submitter, async () => {
      await q(sb.from('work_orders').update({ scheduled_date: blank(v.scheduled_date), assigned_to: blank(v.assigned_to), est_hours: num(v.est_hours), sched_days: Math.max(1, Math.min(14, num(v.sched_days) || 1)), status: v.status }).eq('id', w.id));
      closeDialog(); ok('Work order saved'); after();
    });
  };
  const un = $('#unsch', dlg);
  if (un) un.onclick = guard(async () => { await q(sb.from('work_orders').update({ scheduled_date: null }).eq('id', w.id)); closeDialog(); after(); });
}
async function eventDialog(e, after) {
  const isNew = !e.id;
  let customer = e.customers ? { id: e.customer_id, name: e.customers.name } : null;
  const ppl = state.people.filter(p => p.active || p.id === e.tech_id);
  openDialog(isNew ? 'Add to schedule' : EVK[e.kind], `<form id="evf">
    <div class="field"><span class="seg" id="evk" role="group" aria-label="Type">${Object.entries(EVK).map(([k, v]) => `<button type="button" data-k="${k}" class="${k === e.kind ? 'on' : ''}">${v}</button>`).join('')}</span></div>
    <div class="field"><label for="v1">What</label><input id="v1" name="title" value="${esc(e.title || '')}" required></div>
    <div class="grid2">
      <div class="field"><label for="v2">Date</label><input id="v2" type="date" name="event_date" value="${esc(e.event_date || todayStr())}" required></div>
      <div class="field" data-show="time_off note"><label for="v3">Through</label><input id="v3" type="date" name="end_date" value="${esc(e.end_date || '')}"></div>
      <div class="field" data-show="appointment"><label for="v4">Time</label><input id="v4" type="time" name="start_time" value="${esc((e.start_time || '').slice(0, 5))}"></div>
      <div class="field"><label for="v5">Who</label><select id="v5" name="tech_id"><option value="">Whole shop</option>${ppl.map(p => `<option value="${p.id}" ${p.id === e.tech_id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div></div>
    <div class="field" data-show="appointment"><label>Customer</label><div class="row"><b id="evc">${customer ? esc(customer.name) : 'None'}</b><button type="button" id="evcp">${customer ? 'Change' : 'Choose'}</button></div></div>
    <div class="field"><label for="v6">Notes</label><textarea id="v6" name="notes">${esc(e.notes || '')}</textarea></div>
    <div class="row"><button class="primary">${isNew ? 'Add' : 'Save'}</button>${isNew ? '' : '<button type="button" class="quiet danger" id="evdel">Delete</button>'}</div></form>`);
  let kind = e.kind;
  const hint = { appointment: 'Drop-off, estimate, pickup', time_off: 'Vacation, doctor, sick', note: 'Parts truck at 10' };
  const sync = () => {
    $$('#evk button', dlg).forEach(b => b.classList.toggle('on', b.dataset.k === kind));
    $$('[data-show]', dlg).forEach(el => { el.hidden = !el.dataset.show.split(' ').includes(kind); });
    $('#v1', dlg).placeholder = hint[kind];
  };
  $$('#evk button', dlg).forEach(b => { b.onclick = () => { kind = b.dataset.k; sync(); }; });
  sync();
  $('#evcp', dlg).onclick = async () => {
    const keep = fd($('#evf', dlg));
    const c = await pickCustomer();
    if (c) customer = c;
    await eventDialog({ ...e, ...keep, kind, end_date: blank(keep.end_date), start_time: blank(keep.start_time), tech_id: blank(keep.tech_id), customer_id: customer?.id, customers: customer ? { name: customer.name } : null }, after);
  };
  $('#evf', dlg).onsubmit = async ev => {
    ev.preventDefault();
    const v = fd(ev.target);
    const row = { kind, title: v.title, event_date: v.event_date, end_date: kind === 'appointment' ? null : blank(v.end_date), start_time: kind === 'appointment' ? blank(v.start_time) : null, tech_id: blank(v.tech_id), customer_id: kind === 'appointment' ? customer?.id ?? null : null, notes: blank(v.notes) };
    if (row.end_date && row.end_date < row.event_date) { toast('The end date is before the start date', 'err'); return; }
    await busy(ev.submitter, async () => {
      if (e.id) await q(sb.from('schedule_events').update(row).eq('id', e.id));
      else await q(sb.from('schedule_events').insert(row));
      closeDialog(); ok(isNew ? 'Added to schedule' : 'Saved'); after();
    });
  };
  const del = $('#evdel', dlg);
  if (del) del.onclick = guard(async () => {
    if (!await confirmBox('Delete', `Delete ${e.title} from the schedule?`, 'Delete', true)) return;
    await q(sb.from('schedule_events').delete().eq('id', e.id));
    ok('Deleted'); after();
  });
}

/* ---------- Scan ---------- */
async function viewScan(_, token) {
  const wos = await q(sb.from('work_orders').select('id, customers(name), units(unit_number)').eq('kind', 'job').in('status', OPEN).order('id', { ascending: false }).limit(200));
  if (!live(token)) return;
  const mode = store.get('scanMode', 'price');
  const woSel = store.get('scanWo', '');
  main.innerHTML = `${ph('Scan')}
  <section class="panel"><div class="bd">
    <div class="row" style="margin-bottom:14px"><span class="seg" id="modes"><button data-m="price" class="${mode === 'price' ? 'on' : ''}">Price check</button><button data-m="wo" class="${mode === 'wo' ? 'on' : ''}">Add to work order</button></span></div>
    <div id="wopick" class="field" ${mode === 'wo' ? '' : 'hidden'}><label for="wosel">Work order</label><select id="wosel"><option value="">Choose an open work order</option>
      ${wos.map(w => `<option value="${w.id}" ${String(w.id) === String(woSel) ? 'selected' : ''}>#${w.id} ${esc(w.customers?.name)}${w.units?.unit_number ? ', unit ' + esc(w.units.unit_number) : ''}</option>`).join('')}</select></div>
    <form id="scanf" class="scanbox"><input id="code" data-search placeholder="Scan or type a barcode or part number" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" aria-label="Barcode or part number"><button class="primary">Look up</button><button type="button" id="cambtn">${icon('camera')}Camera</button></form>
  </div><div class="ft">Bluetooth and USB scanners work on every screen. On a work order, a scan adds the part to it.</div></section><div id="result"></div>`;
  $$('#modes button').forEach(b => { b.onclick = () => { store.set('scanMode', b.dataset.m); $$('#modes button').forEach(x => x.classList.toggle('on', x === b)); $('#wopick').hidden = b.dataset.m !== 'wo'; }; });
  $('#wosel').onchange = e => store.set('scanWo', e.target.value);
  const go = code => { if (code) scanLookup(code).catch(fail); };
  $('#scanf').onsubmit = e => { e.preventDefault(); const c = $('#code').value.trim(); $('#code').value = ''; go(c); };
  $('#cambtn').onclick = async () => go(await cameraScan());
  state.scanHandler = go;
  if (finePointer()) $('#code').focus();
  if (state.pendingScan) { const c = state.pendingScan; state.pendingScan = null; go(c); }
}
async function scanLookup(code) {
  const box = $('#result');
  box.innerHTML = `<section class="panel">${skel(3)}</section>`;
  const items = await q(sb.rpc('find_item', { p_code: code }));
  if (!items.length) { renderMiss(box, code); return; }
  let item = items.length === 1 ? items[0] : await chooseItem(items);
  if (!item) { box.innerHTML = ''; return; }
  let note = '';
  if (store.get('scanMode', 'price') === 'wo') {
    const woId = Number($('#wosel')?.value);
    if (!woId) toast('Choose a work order first, then scan again', 'err');
    else {
      await addItemToWO(woId, item);
      note = `<div class="notice ok-n">${icon('check')}Added 1 to work order #${woId}</div>`;
      item = await q(sb.from('items').select('*').eq('id', item.id).single());
    }
  }
  await renderItemCard(box, item, note);
}
async function renderItemCard(box, item, note = '') {
  let cost = null;
  if (isStaff()) cost = (await q(sb.from('item_costs').select('cost').eq('item_id', item.id).maybeSingle()))?.cost ?? null;
  const margin = cost !== null && Number(item.retail) > 0 ? (item.retail - cost) / item.retail * 100 : null;
  box.innerHTML = `<section class="panel result">${note}<div class="bd">
    <div class="res-top"><div><h2 class="res-pn">${esc(item.part_number)}${item.active ? '' : ' <span class="tag">Inactive</span>'}</h2><p class="res-desc">${esc(item.description || '')}</p></div><div class="price">${money(item.retail)}</div></div>
    <dl class="facts"><dt>On hand</dt><dd class="${item.qty_on_hand < 0 ? 'neg' : item.low_stock ? 'low' : ''}">${qf(item.qty_on_hand)}</dd>${item.bin ? `<dt>Bin</dt><dd>${esc(item.bin)}</dd>` : ''}${Number(item.reorder_point) > 0 ? `<dt>Reorder at</dt><dd>${qf(item.reorder_point)}</dd>` : ''}${cost !== null ? `<dt>Cost</dt><dd>${money(cost)}</dd><dt>Margin</dt><dd>${pct(margin)}</dd>` : ''}</dl>
    <div class="row" style="margin-top:16px"><a class="btn" href="#item-${item.id}">Open part</a><button data-a="label">${icon('print')}Print label</button><button data-a="recv">Receive</button><button data-a="wo">${icon('workorders')}Add to work order</button></div></div></section>`;
  $('[data-a=label]', box).onclick = guard(() => labelDialog(item));
  $('[data-a=recv]', box).onclick = guard(() => receiveDialog(item, async () => renderItemCard(box, await q(sb.from('items').select('*').eq('id', item.id).single()))));
  $('[data-a=wo]', box).onclick = guard(async () => {
    const wo = await pickOpenWO();
    if (!wo) return;
    await addItemToWO(wo.id, item);
    ok(`Added to work order #${wo.id}`);
  });
}
function renderMiss(box, code, onLinked) {
  box.innerHTML = `<section class="panel"><div class="bd"><h2>No part has the code ${esc(code)}</h2><p class="muted">Link a factory barcode to its part once and it scans from then on.</p>
    <div class="row"><button class="primary" data-a="link">Link to a part</button>${isStaff() ? '<button data-a="new">Create a new part</button>' : ''}</div></div></section>`;
  $('[data-a=link]', box).onclick = guard(async () => {
    const item = await pickItem(`Link ${code} to a part`);
    if (!item) return;
    await q(sb.from('item_barcodes').insert({ barcode: code, item_id: item.id, kind: 'factory' }));
    ok(`Barcode linked to ${item.part_number}`);
    if (onLinked) await onLinked(item);
    else await renderItemCard(box, await q(sb.from('items').select('*').eq('id', item.id).single()));
  });
  const nb = $('[data-a=new]', box);
  if (nb) nb.onclick = () => { state.pendingBarcode = code; location.hash = 'new-item'; };
}

/* ---------- Inventory ---------- */
async function viewInventory(_, token) {
  const f = store.get('invFilter', { q: '', low: false, inactive: false });
  const [total, low, neg] = await Promise.all([
    sb.from('items').select('id', { count: 'exact', head: true }).eq('active', true),
    sb.from('items').select('id', { count: 'exact', head: true }).eq('active', true).eq('low_stock', true),
    sb.from('items').select('id', { count: 'exact', head: true }).eq('active', true).lt('qty_on_hand', 0),
  ]);
  if (!live(token)) return;
  const sub = `${qf(total.count)} active parts${low.count ? `, <span class="low">${qf(low.count)} at or below reorder point</span>` : ''}${neg.count ? `, <span class="neg">${qf(neg.count)} below zero</span>` : ''}`;
  main.innerHTML = `${ph('Inventory', sub, isStaff() ? `<a class="btn primary" href="#new-item">${icon('plus')}Add part</a>` : '')}
    <section class="panel"><div class="hd"><input id="iq" data-search placeholder="Search part number or description, or scan" value="${esc(f.q)}" autocomplete="off" spellcheck="false" style="flex:1 1 260px" aria-label="Search parts">
      <label class="check"><input type="checkbox" id="ilow" ${f.low ? 'checked' : ''}>Low stock</label>
      <label class="check"><input type="checkbox" id="iin" ${f.inactive ? 'checked' : ''}>Inactive</label></div><div id="ilist">${skel()}</div></section>`;
  let t = 0;
  const load = async () => {
    const text = $('#iq').value.trim();
    const filt = { q: text, low: $('#ilow').checked, inactive: $('#iin').checked };
    store.set('invFilter', filt);
    let qb = sb.from('items').select(`id, part_number, description, bin, qty_on_hand, retail, reorder_point, low_stock, active${isStaff() ? ', item_costs(cost)' : ''}`, { count: 'exact' });
    qb = searchItems(qb, text);
    if (filt.low) qb = qb.eq('low_stock', true);
    if (!filt.inactive) qb = qb.eq('active', true);
    const { data, count, error } = await qb.order('part_number').limit(200);
    if (error) throw error;
    let rows = data;
    if (text && !/\s/.test(text)) {
      const exact = await q(sb.rpc('find_item', { p_code: text }));
      const ids = new Set(rows.map(r => r.id));
      rows = exact.filter(r => !ids.has(r.id)).concat(rows);
    }
    if (!live(token)) return;
    const staff = isStaff();
    $('#ilist').innerHTML = rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Part number</th><th>Description</th><th>Bin</th><th class="num">On hand</th><th class="num">Retail</th>${staff ? '<th class="num">Cost</th><th class="num">Margin</th>' : ''}</tr></thead><tbody>
      ${rows.map(r => {
        const c = r.item_costs?.cost ?? null;
        const mg = c !== null && Number(r.retail) > 0 ? (r.retail - c) / r.retail * 100 : null;
        return `<tr class="click" data-id="${r.id}"><td><b>${esc(r.part_number)}</b>${r.active === false ? ' <span class="tag">Inactive</span>' : ''}</td><td>${esc(r.description)}</td><td>${esc(r.bin || '')}</td>
          <td class="num ${r.qty_on_hand < 0 ? 'neg' : r.low_stock ? 'low' : ''}">${qf(r.qty_on_hand)}</td><td class="num">${money(r.retail)}</td>
          ${staff ? `<td class="num">${c === null ? '' : money(c)}</td><td class="num">${pct(mg)}</td>` : ''}</tr>`;
      }).join('')}</tbody></table></div>
      <div class="ft">${count > rows.length ? `Showing ${rows.length} of ${qf(count)}. Search to narrow it down.` : `${rows.length} part${rows.length === 1 ? '' : 's'}`}</div>`
      : `<div class="empty">${icon('inventory')}${text || filt.low ? '<b>No parts match</b>Try a shorter search.' : `<b>No parts yet</b>${isStaff() ? 'Add one, or bring in your QuickBooks item list from Import.' : ''}`}</div>`;
    $$('#ilist tr[data-id]').forEach(tr => { tr.onclick = () => { location.hash = 'item-' + tr.dataset.id; }; });
  };
  $('#iq').oninput = () => { clearTimeout(t); t = setTimeout(() => load().catch(fail), 300); };
  $('#iq').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(t); load().catch(fail); } };
  $('#ilow').onchange = () => load().catch(fail);
  $('#iin').onchange = () => load().catch(fail);
  state.scanHandler = code => { $('#iq').value = code; load().catch(fail); };
  await load();
}

async function viewItem(id, token) {
  const staff = isStaff();
  const item = await q(sb.from('items').select(`*, vendors(name), item_barcodes(barcode, kind, created_at)${staff ? ', item_costs(cost)' : ''}`).eq('id', id).maybeSingle());
  if (!live(token)) return;
  if (!item) { main.innerHTML = '<div class="panel"><div class="empty"><b>That part wasn’t found</b><a href="#inventory">Back to inventory</a></div></div>'; return; }
  const cost = item.item_costs?.cost ?? null;
  const margin = cost !== null && Number(item.retail) > 0 ? (item.retail - cost) / item.retail * 100 : null;
  const tabs = [['details', 'Details'], ...(staff ? [['pricing', 'Cost and retail']] : []), ['barcodes', 'Barcodes'], ...(staff ? [['history', 'Stock history']] : []), ['used', 'Used on']];
  let tab = store.get('itemTab', 'details');
  if (!tabs.some(x => x[0] === tab)) tab = 'details';
  main.innerHTML = `${ph(esc(item.part_number) + (item.active ? '' : ' <span class="tag">Inactive</span>'), esc(item.description), `<button data-a="label">${icon('print')}Labels</button><button data-a="recv">Receive</button>${staff ? '<button data-a="count">Count</button>' : ''}<button data-a="wo">${icon('workorders')}Add to work order</button>`)}
    <div class="kv"><div><span>On hand</span><b class="${item.qty_on_hand < 0 ? 'neg' : item.low_stock ? 'low' : ''}">${qf(item.qty_on_hand)}</b></div><div><span>Retail</span><b>${money(item.retail)}</b></div>
      ${staff ? `<div><span>Cost</span><b>${cost === null ? 'Not set' : money(cost)}</b></div><div><span>Margin</span><b>${pct(margin) || 'Not set'}</b></div>` : ''}
      <div><span>Bin</span><b>${esc(item.bin || 'Not set')}</b></div></div>
    <div class="tabs" id="itabs">${tabs.map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div id="ipane"></div>`;
  const reload = () => { if (location.hash === '#item-' + id) route(); };
  $('[data-a=label]').onclick = guard(() => labelDialog(item));
  $('[data-a=recv]').onclick = guard(() => receiveDialog(item, reload));
  const cb = $('[data-a=count]'); if (cb) cb.onclick = () => countDialog(item, reload);
  $('[data-a=wo]').onclick = guard(async () => { const wo = await pickOpenWO(); if (!wo) return; await addItemToWO(wo.id, item); ok(`Added to work order #${wo.id}`); reload(); });
  const toScan = code => { state.pendingScan = code; location.hash = 'scan'; };
  const show = async k => {
    state.scanHandler = toScan;
    store.set('itemTab', k);
    $$('#itabs button').forEach(b => b.classList.toggle('on', b.dataset.t === k));
    const pane = $('#ipane');
    pane.innerHTML = skel();
    await ITEM_PANES[k](pane, item, reload);
  };
  $$('#itabs button').forEach(b => { b.onclick = () => show(b.dataset.t).catch(fail); });
  await show(tab);
}
const ITEM_PANES = {
  async details(pane, item, reload) {
    const staff = isStaff();
    const dis = staff ? '' : 'disabled';
    pane.innerHTML = `<form class="panel" id="idf"><div class="bd">${vendorList()}
      <div class="grid2"><div class="field"><label for="d1">Part number</label><input id="d1" name="part_number" value="${esc(item.part_number)}" required ${dis}></div>
      <div class="field"><label for="d2">Description</label><input id="d2" name="description" value="${esc(item.description)}" ${dis}></div>
      <div class="field"><label for="d3">Category</label><input id="d3" name="category" value="${esc(item.category || '')}" ${dis}></div>
      <div class="field"><label for="d4">Bin</label><input id="d4" name="bin" value="${esc(item.bin || '')}" ${dis}></div>
      <div class="field"><label for="d5">Vendor</label><input id="d5" name="vendor" list="vendors" value="${esc(item.vendors?.name || '')}" ${dis}></div>
      <div class="field"><label for="d6">Reorder at</label><input id="d6" name="reorder_point" inputmode="decimal" value="${Number(item.reorder_point) || ''}" ${dis}></div>
      <div class="field"><label for="d8">Stock up to</label><input id="d8" name="max_qty" inputmode="decimal" value="${Number(item.max_qty) || ''}" placeholder="Twice the reorder point" ${dis}></div></div>
      <div class="field"><label for="d7">Notes</label><textarea id="d7" name="notes" ${dis}>${esc(item.notes || '')}</textarea></div>
      <label class="check"><input type="checkbox" name="taxable" ${item.taxable ? 'checked' : ''} ${dis}>Taxable</label>
      <label class="check"><input type="checkbox" name="active" ${item.active ? 'checked' : ''} ${dis}>Active</label></div>
      ${staff ? '<div class="ft"><button class="primary">Save details</button></div>' : '<div class="ft">Only admin and office can edit parts.</div>'}</form>`;
    if (!staff) return;
    $('#idf').onsubmit = async e => {
      e.preventDefault();
      const f = e.target, v = fd(f);
      await busy(e.submitter, async () => {
        await q(sb.from('items').update({
          part_number: v.part_number, description: v.description, category: blank(v.category), bin: blank(v.bin),
          vendor_id: await vendorIdFor(v.vendor), reorder_point: num(v.reorder_point) ?? 0, max_qty: num(v.max_qty) ?? 0, notes: blank(v.notes),
          taxable: f.taxable.checked, active: f.active.checked,
        }).eq('id', item.id));
        ok('Details saved');
        reload();
      });
    };
  },
  async pricing(pane, item, reload) {
    const cost = item.item_costs?.cost ?? null;
    pane.innerHTML = `<form class="panel" id="ipf"><div class="bd">${pricingFields(cost !== null ? Number(cost).toFixed(2) : '', Number(item.retail).toFixed(2), '', item.auto_price)}</div>
      <div class="ft"><button class="primary">Save pricing</button></div></form>`;
    bindPricing($('#ipf'));
    $('#ipf').onsubmit = async e => {
      e.preventDefault();
      const f = e.target, v = fd(f);
      const c = num(v.cost), r = num(v.retail), auto = !!f.auto_price?.checked;
      if (auto && !(c > 0)) { toast('Enter the cost so the chart can set the price', 'err'); return; }
      if (r === null || r < 0) { toast('Enter a retail price', 'err'); return; }
      await busy(e.submitter, async () => {
        if (c !== null) await q(sb.from('item_costs').upsert({ item_id: item.id, cost: c }));
        await q(sb.from('items').update({ retail: r2(r), auto_price: auto }).eq('id', item.id));
        ok('Pricing saved');
        reload();
      });
    };
  },
  async barcodes(pane, item, reload) {
    const codes = await q(sb.from('item_barcodes').select('barcode, kind, created_at').eq('item_id', item.id).order('created_at'));
    pane.innerHTML = `<section class="panel"><table><thead><tr><th>Barcode</th><th>Kind</th><th></th></tr></thead><tbody>
      ${codes.map((c, i) => `<tr><td><b>${esc(c.barcode)}</b></td><td>${c.kind === 'shop' ? 'Shop code' : 'Factory'}</td><td class="num">${c.kind === 'factory' && isStaff() ? `<button class="quiet danger" data-del="${i}">Remove</button>` : ''}</td></tr>`).join('')}
      </tbody></table>
      <div class="ft"><form id="bf" class="scanbox"><input name="code" placeholder="Scan or type a factory barcode" autocomplete="off" spellcheck="false" aria-label="Factory barcode"><button class="primary">Add</button><button type="button" id="bcam">${icon('camera')}Camera</button></form></div></section>`;
    const add = async code => {
      if (!code) return;
      await q(sb.from('item_barcodes').insert({ barcode: code, item_id: item.id, kind: 'factory' }));
      ok('Barcode added');
      ITEM_PANES.barcodes(pane, item, reload).catch(fail);
    };
    $('#bf').onsubmit = e => { e.preventDefault(); add(e.target.code.value.trim()).catch(fail); };
    $('#bcam').onclick = async () => add(await cameraScan()).catch(fail);
    $$('[data-del]', pane).forEach(b => {
      b.onclick = guard(async () => {
        const c = codes[Number(b.dataset.del)];
        if (!await confirmBox('Remove barcode', `Remove ${c.barcode} from this part?`, 'Remove', true)) return;
        await q(sb.from('item_barcodes').delete().eq('barcode', c.barcode));
        ITEM_PANES.barcodes(pane, item, reload).catch(fail);
      });
    });
    state.scanHandler = code => add(code).catch(fail);
  },
  async history(pane, item) {
    const rows = await q(sb.from('inventory_txns').select('*').eq('item_id', item.id).order('created_at', { ascending: false }).limit(100));
    pane.innerHTML = `<section class="panel">${rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>When</th><th>What</th><th class="num">Qty</th><th class="num">Cost each</th><th>Work order</th><th>By</th><th>Note</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="nowrap">${fmtWhen(r.created_at)}</td><td>${TXN[r.kind] || r.kind}</td><td class="num ${r.qty < 0 ? 'neg' : ''}">${r.qty > 0 ? '+' : ''}${qf(r.qty)}</td><td class="num">${r.unit_cost === null ? '' : money(r.unit_cost)}</td>
        <td>${r.work_order_id ? `<a href="#wo-${r.work_order_id}">#${r.work_order_id}</a>` : ''}</td><td>${esc(personName(r.created_by))}</td><td>${esc(r.note || '')}</td></tr>`).join('')}
      </tbody></table></div><div class="ft">Last 100 changes to the quantity on hand.</div>` : '<div class="empty"><b>No stock movement yet</b></div>'}</section>`;
  },
  async used(pane, item) {
    const rows = await q(sb.from('wo_parts').select('qty, unit_price, created_at, work_orders(id, status, customers(name))').eq('item_id', item.id).order('created_at', { ascending: false }).limit(50));
    pane.innerHTML = `<section class="panel">${rows.length ? `<table class="stack"><thead><tr><th>Work order</th><th>Customer</th><th>Status</th><th class="num">Qty</th><th class="num">Price</th><th>Added</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="click" data-wo="${r.work_orders?.id}"><td><b>#${r.work_orders?.id}</b></td><td>${esc(r.work_orders?.customers?.name)}</td><td>${st(r.work_orders?.status)}</td><td class="num">${qf(r.qty)}</td><td class="num">${money(r.unit_price)}</td><td class="nowrap">${fmtDate((r.created_at || '').slice(0, 10))}</td></tr>`).join('')}
      </tbody></table>` : '<div class="empty"><b>Not used on any work orders yet</b></div>'}</section>`;
    $$('tr[data-wo]', pane).forEach(tr => { tr.onclick = () => { location.hash = 'wo-' + tr.dataset.wo; }; });
  },
};

async function viewNewItem(_, token) {
  if (!live(token)) return;
  const code = state.pendingBarcode;
  state.pendingBarcode = null;
  const mk = store.get('defaultMarkup', 40);
  main.innerHTML = `${ph('Add part')}<form id="nf">${vendorList()}
    <section class="panel"><div class="hd"><h2>Part</h2></div><div class="bd"><div class="grid2">
      <div class="field"><label for="n1">Part number</label><input id="n1" name="part_number" required autocapitalize="characters" spellcheck="false"></div>
      <div class="field"><label for="n2">Description</label><input id="n2" name="description"></div>
      <div class="field"><label for="n3">Category</label><input id="n3" name="category"></div>
      <div class="field"><label for="n4">Bin</label><input id="n4" name="bin"></div>
      <div class="field"><label for="n5">Vendor</label><input id="n5" name="vendor" list="vendors"></div>
      <div class="field"><label for="n6">Factory barcode</label><div class="row" style="flex-wrap:nowrap"><input id="n6" name="barcode" value="${esc(code || '')}" spellcheck="false"><button type="button" id="ncam" class="icon-only" aria-label="Scan with camera">${icon('camera')}</button></div></div></div>
      <label class="check"><input type="checkbox" name="taxable" checked>Taxable</label></div></section>
    <section class="panel"><div class="hd"><h2>Cost and retail</h2></div><div class="bd">${pricingFields('', '', mk)}</div></section>
    <section class="panel"><div class="hd"><h2>Stock</h2></div><div class="bd"><div class="grid2">
      <div class="field"><label for="n7">On hand now</label><input id="n7" name="qty" type="number" step="any" min="0" inputmode="decimal" placeholder="0"></div>
      <div class="field"><label for="n8">Reorder at</label><input id="n8" name="reorder_point" inputmode="decimal" placeholder="0"></div>
      <div class="field"><label for="n9">Stock up to</label><input id="n9" name="max_qty" inputmode="decimal" placeholder="Twice the reorder point"></div></div></div>
      <div class="ft">Every part gets its own shop barcode for labels. A factory barcode is extra; both scan.</div></section>
    <div class="row"><button class="primary" name="go" value="open">Save part</button><button name="go" value="label">${icon('print')}Save and print labels</button><button name="go" value="another">Save and add another</button></div></form>`;
  bindPricing($('#nf'));
  $('#ncam').onclick = async () => { const c = await cameraScan(); if (c) $('#n6').value = c; };
  state.scanHandler = c => { $('#n6').value = c; };
  if (finePointer()) $('#n1').focus();
  $('#nf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = fd(f), go = e.submitter?.value || 'open';
    const cost = num(v.cost), retail = num(v.retail) ?? 0, qty = num(v.qty), auto = !!f.auto_price?.checked;
    if (auto && !(cost > 0)) { toast('Enter the cost so the markup chart can set the price, or turn the chart off for this part', 'err'); return; }
    if (!auto && num(v.markup) !== null) store.set('defaultMarkup', num(v.markup));
    await busy(e.submitter, async () => {
      const item = await q(sb.from('items').insert({
        part_number: v.part_number, description: v.description || '', category: blank(v.category), bin: blank(v.bin),
        vendor_id: await vendorIdFor(v.vendor), retail: r2(retail), taxable: f.taxable.checked, reorder_point: num(v.reorder_point) ?? 0, max_qty: num(v.max_qty) ?? 0, auto_price: auto,
      }).select('*').single());
      if (cost !== null) await q(sb.from('item_costs').upsert({ item_id: item.id, cost }));
      if (blank(v.barcode)) {
        try { await q(sb.from('item_barcodes').insert({ barcode: v.barcode, item_id: item.id, kind: 'factory' })); }
        catch (err) { fail(err); }
      }
      if (qty && qty > 0) {
        await q(sb.rpc('receive_stock', { p_item_id: item.id, p_qty: qty, p_unit_cost: cost, p_note: 'Starting quantity' }));
        item.qty_on_hand = qty;
      }
      ok(`${item.part_number} added`);
      if (go === 'another') { f.reset(); $('#pm').value = store.get('defaultMarkup', 40); bindPricing(f); $('#n1').focus(); return; }
      location.hash = 'item-' + item.id;
      if (go === 'label') setTimeout(() => labelDialog(item).catch(fail), 400);
    });
  };
}

/* ---------- Work orders ---------- */
async function viewWorkOrders(_, token) {
  const f = { tab: 'active', status: '', q: '', mine: false, ...store.get('woFilter', {}) };
  if (!['active', 'estimates', 'complete', 'invoiced', 'all'].includes(f.tab)) f.tab = 'active';
  if (!live(token)) return;
  main.innerHTML = `${ph('Work orders', '', `${isStaff() ? `<a class="btn" href="#jobs">Saved jobs</a>` : ''}<a class="btn" href="#new-est">${icon('estimate')}New estimate</a>${isStaff() ? `<button id="wcounter">${icon('cart')}Counter sale</button>` : ''}<a class="btn primary" href="#new-wo">${icon('plus')}New work order</a>`)}
    <div class="tabs" id="wtabs">${[['active', 'Active'], ['estimates', 'Estimates'], ['complete', 'Complete'], ['invoiced', 'Invoiced'], ['all', 'All']].map(([k, v]) => `<button data-t="${k}" class="${k === f.tab ? 'on' : ''}">${v}</button>`).join('')}</div>
    <section class="panel"><div class="hd"><input id="wq" data-search placeholder="Work order number or customer" value="${esc(f.q)}" autocomplete="off" style="flex:1 1 240px" aria-label="Search work orders">
      <select id="wst" style="width:auto" aria-label="Status"><option value="">Any active status</option>${OPEN.map(s => `<option value="${s}" ${s === f.status ? 'selected' : ''}>${STATUS[s]}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" id="wmine" ${f.mine ? 'checked' : ''}>Mine</label></div><div id="wlist">${skel()}</div></section>`;
  let t = 0;
  const load = async () => {
    const tab = $('#wtabs .on').dataset.t, text = $('#wq').value.trim(), mine = $('#wmine').checked, status = $('#wst').value;
    $('#wst').hidden = tab !== 'active';
    $('#wmine').closest('label').hidden = tab === 'estimates';
    store.set('woFilter', { tab, q: text, mine, status });
    const byName = text && !/^\d+$/.test(text);
    let qb = sb.from('work_orders').select(`id, status, kind, counter_sale, scheduled_date, assigned_to, created_at, complaint, customers${byName ? '!inner' : ''}(name), units(unit_number, year, make, model), wo_parts(qty, unit_price), wo_labor(hours, rate)`);
    if (tab === 'estimates') qb = qb.in('kind', ['estimate', 'declined']);
    else if (tab !== 'all') qb = qb.eq('kind', 'job');
    if (tab === 'active') qb = status ? qb.eq('status', status) : qb.in('status', OPEN);
    else if (tab === 'complete' || tab === 'invoiced') qb = qb.eq('status', tab);
    if (/^\d+$/.test(text)) qb = qb.eq('id', Number(text));
    else for (const w of words(text)) qb = qb.ilike('customers.name', `%${w}%`);
    if (mine) qb = qb.eq('assigned_to', state.me.id);
    const rows = await q(qb.order('id', { ascending: false }).limit(200));
    if (!live(token)) return;
    $('#wlist').innerHTML = rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Number</th><th>Customer</th><th>Unit</th><th>Complaint</th><th>Status</th><th>Tech</th><th>Scheduled</th><th class="num">Total</th></tr></thead><tbody>
      ${rows.map(w => `<tr class="click" data-id="${w.id}"><td><b>#${w.id}</b></td><td>${esc(w.customers?.name)}</td><td>${esc(unitLabel(w.units))}</td><td>${esc((w.complaint || '').slice(0, 80))}</td><td>${woBadge(w)}</td><td>${esc(personName(w.assigned_to))}</td><td class="nowrap">${fmtDate(w.scheduled_date)}</td>
        <td class="num">${money(woTotal(w))}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon(tab === 'estimates' ? 'estimate' : 'workorders')}<b>${tab === 'estimates' ? 'No estimates here' : 'No work orders here'}</b>${tab === 'estimates' ? 'An estimate holds parts and labor without taking parts out of stock. Approve it and it becomes a work order.' : ''}</div>`;
    $$('#wlist tr[data-id]').forEach(tr => { tr.onclick = () => { location.hash = 'wo-' + tr.dataset.id; }; });
  };
  const wc = $('#wcounter'); if (wc) wc.onclick = guard(startCounterSale);
  $$('#wtabs button').forEach(b => { b.onclick = () => { $$('#wtabs button').forEach(x => x.classList.toggle('on', x === b)); load().catch(fail); }; });
  $('#wq').oninput = () => { clearTimeout(t); t = setTimeout(() => load().catch(fail), 300); };
  $('#wmine').onchange = () => load().catch(fail);
  $('#wst').onchange = () => load().catch(fail);
  await load();
}

async function viewNewWO(customerId, token, kind = 'job') {
  const est = kind === 'estimate';
  let customer = null;
  if (customerId) customer = await q(sb.from('customers').select('id, name').eq('id', customerId).maybeSingle());
  const jobs = isStaff() ? await q(sb.from('job_templates').select('id, name').eq('active', true).order('name')) : [];
  if (!live(token)) return;
  const pre = state.newWo || {};
  state.newWo = null;
  const techs = state.people.filter(p => p.active);
  main.innerHTML = `${ph(est ? 'New estimate' : 'New work order', est ? 'Parts on an estimate don’t come out of stock until the customer approves it.' : '')}<form id="wf">
    <section class="panel"><div class="hd"><h2>Customer and unit</h2></div><div class="bd">
      <div class="field"><label>Customer</label><div class="row"><b id="cname">${customer ? esc(customer.name) : 'None chosen'}</b><button type="button" id="cpick">${customer ? 'Change' : 'Choose customer'}</button></div></div>
      <div class="field"><label for="wunit">Unit</label><div class="row" style="flex-wrap:nowrap"><select id="wunit" name="unit_id"><option value="">No unit</option></select><button type="button" id="uadd">${icon('plus')}New unit</button></div></div>
      ${jobs.length ? `<div class="field"><label for="wj">Start from a saved job</label><select id="wj" name="job"><option value="">None</option>${jobs.map(j => `<option value="${j.id}">${esc(j.name)}</option>`).join('')}</select></div>` : ''}
      <div class="field"><label for="wc">Complaint</label><textarea id="wc" name="complaint" placeholder="What the customer says is wrong or wants done"></textarea></div>
      <div class="grid3"><div class="field"><label for="wp">PO number</label><input id="wp" name="po_number"></div>
        <div class="field"><label for="wm">Mileage</label><input id="wm" name="mileage" inputmode="numeric"></div>
        <div class="field"><label for="wh">Engine hours</label><input id="wh" name="engine_hours" inputmode="decimal"></div></div></div></section>
    <section class="panel" ${est ? 'hidden' : ''}><div class="hd"><h2>Schedule</h2></div><div class="bd"><div class="grid3">
      <div class="field"><label for="wd">Day</label><input id="wd" name="scheduled_date" type="date" value="${esc(pre.date || '')}"></div>
      <div class="field"><label for="wa">Tech</label><select id="wa" name="assigned_to"><option value="">Unassigned</option>${techs.map(p => `<option value="${p.id}" ${p.id === pre.tech ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div>
      <div class="field"><label for="we">Estimated hours</label><input id="we" name="est_hours" inputmode="decimal"></div>
      <div class="field"><label for="wn">Days it takes</label><input id="wn" name="sched_days" type="number" min="1" max="14" value="1" inputmode="numeric"></div></div></div></section>
    <button class="primary">${est ? 'Create estimate' : 'Create work order'}</button></form>`;
  const loadUnits = async () => {
    const sel = $('#wunit');
    if (!customer) { sel.innerHTML = '<option value="">Choose a customer first</option>'; return; }
    const units = await q(sb.from('units').select('*').eq('customer_id', customer.id).eq('active', true).order('unit_number'));
    sel.innerHTML = '<option value="">No unit</option>' + units.map(u => `<option value="${u.id}">${esc(unitLabel(u) || u.vin || 'Unit')}</option>`).join('');
    if (units.length === 1) sel.value = units[0].id;
  };
  $('#cpick').onclick = guard(async () => {
    const c = await pickCustomer();
    if (!c) return;
    customer = c;
    $('#cname').textContent = c.name;
    $('#cpick').textContent = 'Change';
    await loadUnits();
  });
  $('#uadd').onclick = guard(async () => {
    if (!customer) { toast('Choose a customer first', 'err'); return; }
    const u = await unitDialog(customer.id, null);
    if (u) { await loadUnits(); $('#wunit').value = u.id; }
  });
  await loadUnits();
  if (!live(token)) return;
  $('#wf').onsubmit = async e => {
    e.preventDefault();
    if (!customer) { toast('Choose a customer first', 'err'); return; }
    const v = fd(e.target);
    await busy(e.submitter, async () => {
      const wo = await q(sb.from('work_orders').insert({
        customer_id: customer.id, unit_id: num(v.unit_id), complaint: blank(v.complaint), assigned_to: blank(v.assigned_to),
        scheduled_date: blank(v.scheduled_date), po_number: blank(v.po_number), mileage: num(v.mileage), engine_hours: num(v.engine_hours),
        est_hours: num(v.est_hours), sched_days: Math.max(1, Math.min(14, num(v.sched_days) || 1)), kind,
      }).select('id').single());
      if (num(v.job)) {
        try { await q(sb.rpc('apply_job_template', { p_template_id: num(v.job), p_work_order_id: wo.id })); }
        catch (err) { fail(err); }
      }
      ok(`${est ? 'Estimate' : 'Work order'} #${wo.id} created`);
      location.hash = 'wo-' + wo.id;
    });
  };
}

async function viewWO(id, token) {
  const staff = isStaff();
  const [wo, parts, labor, wtime, invs] = await Promise.all([
    q(sb.from('work_orders').select('*, customers(id, name, phone, terms, tax_exempt, address, city, state, zip), units(*)').eq('id', id).maybeSingle()),
    q(sb.from('wo_parts').select('*').eq('work_order_id', id).order('id')),
    q(sb.from('wo_labor').select('*').eq('work_order_id', id).order('id')),
    q(sb.rpc('wo_time', { p_work_order_id: id })),
    staff ? q(sb.from('invoices').select('id, status, total, balance, due_date').eq('work_order_id', id).neq('status', 'void').limit(1)) : Promise.resolve([]),
  ]);
  if (!live(token)) return;
  if (!wo) { main.innerHTML = '<div class="panel"><div class="empty"><b>That work order wasn’t found</b><a href="#workorders">Back to work orders</a></div></div>'; return; }
  const inv = invs[0] || null;
  const cs = !!wo.counter_sale;
  const isEst = wo.kind === 'estimate' || wo.kind === 'declined';
  const locked = !!inv || (wo.status === 'invoiced' && !staff);
  const dis = locked ? 'disabled' : '';
  const noSched = isEst || wo.counter_sale;
  const techs = state.people.filter(p => p.active || p.id === wo.assigned_to);
  const statusOpts = Object.entries(STATUS).filter(([k]) => k !== 'invoiced' || wo.status === 'invoiced');
  const word = woWord(wo);
  const csHead = () => ph(`Counter sale #${wo.id}`, `Started ${fmtDate((wo.created_at || '').slice(0, 10))}`, `
      ${staff ? (inv ? `<a class="btn" href="#invoice-${inv.id}">${icon('invoices')}Sales receipt #${inv.id}</a><button id="wrcpt">${icon('print')}Print receipt</button>` : `<button class="primary" id="wcheckout">${icon('money')}Check out</button>`) : ''}
      ${staff && !inv ? `<button class="quiet danger" id="wdel">${icon('trash')}Delete</button>` : ''}`);
  main.innerHTML = `${cs ? csHead() : ph(`${word} #${wo.id}`, `Opened ${fmtDate((wo.created_at || '').slice(0, 10))}`, `
      ${isEst ? '' : `<select id="wst" style="width:auto" ${dis} aria-label="Status">${statusOpts.map(([k, v]) => `<option value="${k}" ${k === wo.status ? 'selected' : ''}>${v}</option>`).join('')}</select>`}
      ${staff && !isEst ? (inv ? `<a class="btn" href="#invoice-${inv.id}">${icon('invoices')}Invoice #${inv.id}</a>` : `<button class="primary" id="winv">${icon('invoices')}Create invoice</button>`) : ''}
      <button id="wprint">${icon('print')}Print</button>${staff && (parts.length || labor.length) ? `<button id="wsavejob">Save as saved job</button>` : ''}${staff && !inv ? `<button class="quiet danger" id="wdel">${icon('trash')}Delete</button>` : ''}`)}
    ${wo.kind === 'estimate' ? `<div class="notice info">${icon('estimate')}<span>This is an estimate. Parts on it stay in stock until the customer approves.</span><span class="acts"><button class="mini" id="edecl">Customer declined</button><button class="primary mini" id="eappr">${icon('check')}Approved, make it a work order</button></span></div>` : ''}
    ${wo.kind === 'declined' ? `<div class="notice">${icon('ban')}<span>The customer declined this estimate.</span><span class="acts"><button class="mini" id="ereopen">${icon('undo')}Reopen estimate</button></span></div>` : ''}
    ${inv && cs ? `<div class="notice info">${icon('invoices')}<span>Checked out on sales receipt #${inv.id}. ${Number(inv.balance) > 0 ? `${money(inv.balance)} still owed.` : 'Paid in full.'}</span><span class="acts"><a class="btn mini" href="#invoice-${inv.id}">Open receipt</a></span></div>`
      : inv ? `<div class="notice info">${icon('invoices')}<span>Billed on invoice #${inv.id}. ${Number(inv.balance) > 0 ? `${money(inv.balance)} still owed.` : 'Paid in full.'} To change parts or labor, void the invoice first.</span><span class="acts"><a class="btn mini" href="#invoice-${inv.id}">Open invoice</a></span></div>`
      : wo.status === 'invoiced' ? `<div class="notice">${staff ? 'Marked invoiced. Techs can no longer change this work order.' : 'Invoiced and locked. Ask the office to make changes.'}</div>` : ''}
    <div class="sheet"><div class="${cs ? 'one' : 'cols2'}">
      ${cs ? `<section class="panel"><div class="hd"><h2>Sold to</h2>${locked ? '' : `<button class="quiet" id="wcust">Change customer</button>`}<span class="saved" id="sv0"></span></div><div class="bd">
        <p style="margin:0 0 12px">${staff ? `<a href="#customer-${wo.customers.id}"><b>${esc(wo.customers.name)}</b></a>` : `<b>${esc(wo.customers.name)}</b>`}${custAddr(wo.customers) ? `<br>${custAddr(wo.customers)}` : ''}${wo.customers.phone ? `<br>${esc(wo.customers.phone)}` : ''}${wo.customers.tax_exempt ? '<br><span class="tag">Tax exempt</span>' : ''}</p>
        <div class="grid2" data-sv="sv0"><div class="field" style="margin:0"><label for="e3">P.O. number</label><input id="e3" name="po_number" value="${esc(wo.po_number || '')}" ${dis} placeholder="If they gave one"></div></div></div></section>` : `
      <section class="panel"><div class="hd"><h2>${staff ? `<a href="#customer-${wo.customers.id}">${esc(wo.customers.name)}</a>` : esc(wo.customers.name)}</h2><span class="saved" id="sv0"></span></div><div class="bd"><dl class="facts">
        ${wo.customers.phone ? `<dt>Phone</dt><dd>${esc(wo.customers.phone)}</dd>` : ''}${wo.customers.terms ? `<dt>Terms</dt><dd>${esc(wo.customers.terms)}</dd>` : ''}${wo.customers.tax_exempt ? '<dt>Tax</dt><dd>Exempt</dd>' : ''}
        <dt>Unit</dt><dd>${esc(unitLabel(wo.units) || 'None')}</dd>${wo.units?.vin ? `<dt>VIN</dt><dd>${esc(wo.units.vin)}</dd>` : ''}</dl>
        <div class="grid3" style="margin-top:14px" data-sv="sv0"><div class="field"><label for="e3">PO number</label><input id="e3" name="po_number" value="${esc(wo.po_number || '')}" ${dis}></div>
        <div class="field"><label for="e4">Mileage</label><input id="e4" name="mileage" inputmode="numeric" value="${wo.mileage ?? ''}" ${dis}></div>
        <div class="field"><label for="e5">Engine hours</label><input id="e5" name="engine_hours" inputmode="decimal" value="${wo.engine_hours ?? ''}" ${dis}></div></div></div></section>`}
      <section class="panel" ${noSched ? 'hidden' : ''}><div class="hd"><h2>Schedule</h2><span class="saved" id="sv1"></span></div><div class="bd"><div class="grid2" data-sv="sv1">
        <div class="field"><label for="e1">Tech</label><select id="e1" name="assigned_to" ${dis}><option value="">Unassigned</option>${techs.map(p => `<option value="${p.id}" ${p.id === wo.assigned_to ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div>
        <div class="field"><label for="e2">Day</label><input id="e2" type="date" name="scheduled_date" value="${esc(wo.scheduled_date || '')}" ${dis}></div>
        <div class="field"><label for="e6">Estimated hours</label><input id="e6" name="est_hours" inputmode="decimal" value="${wo.est_hours ?? ''}" ${dis}></div>
        <div class="field"><label for="e7">Days it takes</label><input id="e7" name="sched_days" type="number" min="1" max="14" inputmode="numeric" value="${wo.sched_days || 1}" ${dis}></div></div></div></section></div>
    <section class="panel"><div class="hd"><h2>${cs ? 'Items sold' : 'Parts'}</h2>${locked ? '' : `<button class="quiet" id="wpsearch">${icon('search')}Search parts</button><button class="quiet" id="wpns">${icon('plus')}${cs ? 'Item not in stock' : 'Non-stock part'}</button>${staff && !cs ? `<button class="quiet" id="wpjob">${icon('estimate')}Saved job</button>` : ''}`}</div>
      ${locked ? '' : `<div class="bd" style="padding-bottom:14px"><form id="wpf" class="scanbox"><input id="wpc" placeholder="Scan or type a barcode or part number" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-label="Barcode or part number"><button class="primary">Add</button><button type="button" id="wpcam">${icon('camera')}Camera</button></form></div>`}
      <div id="wparts"></div></section>
    ${staff && !isEst ? '<section class="panel" id="wso" hidden></section>' : ''}
    <section class="panel" id="wlabor" ${cs && !labor.length ? 'hidden' : ''}></section>
    <section class="panel wototal" id="wtotal"></section>
    <section class="panel" id="wphotos" ${cs ? 'hidden' : ''}></section>
    <section class="panel" ${cs ? 'hidden' : ''}><div class="hd"><h2>Complaint, cause, correction</h2><span class="saved" id="sv2"></span></div><div class="bd" data-sv="sv2">
      <div class="field"><label for="c1">Complaint</label><textarea id="c1" name="complaint" ${dis}>${esc(wo.complaint || '')}</textarea></div>
      <div class="field"><label for="c2">Cause</label><textarea id="c2" name="cause" ${dis}>${esc(wo.cause || '')}</textarea></div>
      <div class="field"><label for="c3">Correction</label><textarea id="c3" name="correction" ${dis}>${esc(wo.correction || '')}</textarea></div>
      <div class="field" style="margin:0"><label for="c4">Notes</label><textarea id="c4" name="notes" ${dis}>${esc(wo.notes || '')}</textarea></div></div></section></div>`;

  const flash = el => { if (!el) return; el.textContent = 'Saved'; clearTimeout(el._t); el._t = setTimeout(() => { el.textContent = ''; }, 1800); };
  const saveField = async (patch, el) => { await q(sb.from('work_orders').update(patch).eq('id', id)); Object.assign(wo, patch); if (el) flash(el); else toast('Saved'); };
  const wstSel = $('#wst');
  if (wstSel) wstSel.onchange = guard(async e => { await saveField({ status: e.target.value }); });
  const setKind = async (kind, msg) => { await q(sb.from('work_orders').update({ kind }).eq('id', id)); ok(msg); route(); };
  const ea = $('#eappr');
  if (ea) ea.onclick = guard(async () => {
    if (!await confirmBox('Approve estimate', `Turn estimate #${id} into a work order? Its parts come out of stock now, and it can go on the schedule.`, 'Make it a work order')) return;
    await setKind('job', `Estimate approved. Work order #${id} is open.`);
  });
  const ed = $('#edecl'); if (ed) ed.onclick = guard(() => setKind('declined', 'Marked declined'));
  const er = $('#ereopen'); if (er) er.onclick = guard(() => setKind('estimate', 'Estimate reopened'));
  const wi = $('#winv');
  if (wi) wi.onclick = guard(async () => {
    if (!parts.length && !labor.length) { toast('Add parts or labor before invoicing', 'err'); return; }
    const tx = taxOf(parts, labor, wo.customers.tax_exempt);
    const sub = parts.reduce((a, p) => a + r2(p.qty * p.unit_price), 0) + labor.reduce((a, l) => a + r2(l.hours * l.rate), 0);
    if (!await confirmBox('Create invoice', `Invoice ${wo.customers.name} ${money(sub + tx.tax)}${tx.tax ? `, including ${money(tx.tax)} tax` : ''}? The work order locks once it’s invoiced.`, 'Create invoice')) return;
    const invId = await q(sb.rpc('create_invoice', { p_work_order_id: id }));
    ok(`Invoice #${invId} created`);
    location.hash = 'invoice-' + invId;
  });
  $$('[data-sv] [name]', main).forEach(el => {
    el.onchange = guard(async () => {
      const n = el.name, raw = el.value;
      let val = ['mileage', 'engine_hours', 'est_hours'].includes(n) ? num(raw) : blank(raw);
      if (n === 'sched_days') val = Math.max(1, Math.min(14, num(raw) || 1));
      await saveField({ [n]: val }, $('#' + el.closest('[data-sv]').dataset.sv));
    });
  });
  const wpr = $('#wprint'); if (wpr) wpr.onclick = () => printWO(wo, parts, labor);
  const wsj = $('#wsavejob'); if (wsj) wsj.onclick = () => newJobDialog(id);
  if (!cs) photosPanel($('#wphotos'), id, true).catch(fail);
  const wco = $('#wcheckout');
  if (wco) wco.onclick = guard(async () => {
    if (!parts.length && !labor.length) { toast('Scan or add what they’re buying first', 'err'); return; }
    wco.disabled = true;
    try {
      const invId = await q(sb.rpc('create_invoice', { p_work_order_id: id }));
      state.payNow = invId;
      location.hash = 'invoice-' + invId;
    } finally { wco.disabled = false; }
  });
  const wrc = $('#wrcpt');
  if (wrc) wrc.onclick = guard(async () => {
    const [i2, l2, p2] = await Promise.all([
      q(sb.from('invoices').select('*, customers(*)').eq('id', inv.id).single()),
      q(sb.from('invoice_lines').select('*').eq('invoice_id', inv.id).order('sort')),
      q(sb.from('payments').select('*').eq('invoice_id', inv.id).order('paid_on').order('id')),
    ]);
    printReceipt(i2, l2, p2);
  });
  const wcu = $('#wcust');
  if (wcu) wcu.onclick = guard(async () => {
    const c2 = await pickCustomer();
    if (!c2 || c2.id === wo.customers.id) return;
    await q(sb.from('work_orders').update({ customer_id: c2.id, unit_id: null }).eq('id', id));
    ok(`Sold to ${c2.name}`);
    route();
  });
  const wdel = $('#wdel');
  if (wdel) wdel.onclick = guard(async () => {
    if (!await confirmBox('Delete work order', `Delete work order #${id}? Its parts go back into stock.`, 'Delete', true)) return;
    await q(sb.from('work_orders').delete().eq('id', id));
    ok(`Work order #${id} deleted`);
    location.hash = 'workorders';
  });

  const renderTotals = () => {
    const pt = parts.reduce((a, p) => a + r2(p.qty * p.unit_price), 0), lt = labor.reduce((a, l) => a + r2(l.hours * l.rate), 0);
    const tx = taxOf(parts, labor, wo.customers.tax_exempt);
    const showTax = tx.rate > 0;
    $('#wtotal').innerHTML = `<div class="sumbox">${cs && !lt ? `<div><span>Subtotal</span><span>${money(pt)}</span></div>` : `<div><span>Parts</span><span>${money(pt)}</span></div><div><span>Labor</span><span>${money(lt)}</span></div>`}
      ${showTax ? `<div><span>${wo.customers.tax_exempt ? 'Sales tax, exempt' : `Sales tax ${qf(tx.rate)}%`}</span><span>${money(tx.tax)}</span></div>` : ''}
      <div class="t"><span>${showTax ? 'Total' : 'Total before tax'}</span><span>${money(pt + lt + tx.tax)}</span></div></div>`;
  };
  const refreshLabor = async () => {
    const [l, w] = await Promise.all([q(sb.from('wo_labor').select('*').eq('work_order_id', id).order('id')), q(sb.rpc('wo_time', { p_work_order_id: id }))]);
    labor.splice(0, labor.length, ...l); wtime.splice(0, wtime.length, ...w); renderLabor();
  };
  const laborDialog = (l, pre = {}) => {
    const isNew = !l;
    const cur = { description: wo.correction || 'Labor', hours: '', rate: Number(state.settings.labor_rate) || '', employee_id: wo.assigned_to || '', taxable: !!state.settings.labor_taxable, ...pre, ...(l || {}) };
    openDialog(isNew ? 'Add labor' : 'Edit labor', `<form id="lbf"><div class="field"><label for="l1">Description</label><textarea id="l1" name="description" required>${esc(cur.description)}</textarea></div>
      <div class="grid3"><div class="field"><label for="l2">Hours</label><input id="l2" name="hours" inputmode="decimal" value="${cur.hours === '' ? '' : h2(cur.hours)}" required></div>
      <div class="field"><label for="l3">Rate</label><input id="l3" name="rate" inputmode="decimal" value="${cur.rate === '' ? '' : Number(cur.rate).toFixed(2)}" required></div>
      <div class="field"><label for="l4">Tech</label><select id="l4" name="employee_id"><option value="">None</option>${state.people.filter(p => p.active || p.id === cur.employee_id).map(p => `<option value="${p.id}" ${p.id === cur.employee_id ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div></div>
      <label class="check"><input type="checkbox" name="taxable" ${cur.taxable ? 'checked' : ''}>Taxable</label>
      <div class="row" style="margin-top:12px"><button class="primary">${isNew ? 'Add labor' : 'Save'}</button>${isNew ? '' : '<button type="button" class="quiet danger" id="ldel">Remove</button>'}</div></form>`);
    $('#lbf', dlg).onsubmit = async e => {
      e.preventDefault();
      const f = e.target, v = fd(f), hh = num(v.hours), rr = num(v.rate);
      if (!(hh > 0) || rr === null || rr < 0) { toast('Enter hours and a rate', 'err'); return; }
      const row = { description: v.description, hours: r2(hh), rate: r2(rr), employee_id: blank(v.employee_id), taxable: f.taxable.checked };
      await busy(e.submitter, async () => {
        if (isNew) await q(sb.from('wo_labor').insert({ ...row, work_order_id: id })); else await q(sb.from('wo_labor').update(row).eq('id', l.id));
        closeDialog(); ok(isNew ? 'Labor added' : 'Labor saved'); await refreshLabor();
      });
    };
    const ld = $('#ldel', dlg);
    if (ld) ld.onclick = guard(async () => { if (!await confirmBox('Remove labor', 'Remove this labor line?', 'Remove', true)) return; await q(sb.from('wo_labor').delete().eq('id', l.id)); await refreshLabor(); });
  };
  const renderLabor = () => {
    const box = $('#wlabor');
    const actual = wtime.reduce((a, r) => a + Number(r.hours), 0), billed = labor.reduce((a, l) => a + Number(l.hours), 0);
    const mineHere = state.clock.job?.work_order_id === id;
    box.innerHTML = `<div class="hd"><h2>Labor</h2>${staff && !locked ? `${isEst ? '' : `<button class="quiet" id="lbclock">${icon('clock')}Bill clock time</button>`}<button class="quiet" id="lbadd">${icon('plus')}Add labor</button>` : ''}</div>
      <div class="bd jobclock" ${isEst || wo.counter_sale ? 'hidden' : ''}><div class="jt"><b>${staff ? 'Time on the job clock' : 'Your time on this job'}</b>${wtime.length ? `<ul>${wtime.map(r => `<li><span>${esc(staff ? personName(r.employee_id) || 'Former employee' : 'You')}${r.running ? ' <span class="live" title="On the clock now"></span>' : ''}</span><span>${h2(r.hours)} h</span></li>`).join('')}${staff ? `<li class="tot"><span>Total</span><span>${h2(actual)} h</span></li>` : ''}</ul>` : `<p class="muted" style="margin:4px 0 0">${staff ? 'No time on this job yet.' : 'You haven’t clocked time on this job yet.'}</p>`}</div>
        ${locked ? '' : `<div class="cacts">${mineHere ? '<button class="btn-stop" id="jstop">Stop job clock</button>' : `<button class="btn-go" id="jstart">${icon('clock')}${state.clock.job ? 'Switch to this job' : 'Start job clock'}</button>`}</div>`}</div>
      ${labor.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Labor</th><th>Tech</th><th class="num">Hours</th><th class="num">Rate</th><th class="num">Total</th><th></th></tr></thead><tbody>
        ${labor.map((l, i) => `<tr><td>${esc(l.description)}</td><td>${esc(personName(l.employee_id))}</td><td class="num">${h2(l.hours)}</td><td class="num">${money(l.rate)}</td><td class="num">${money(l.hours * l.rate)}</td><td class="num">${staff && !locked ? `<button class="quiet" data-le="${i}">Edit</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="totals"><span class="muted">${h2(billed)} h billed</span><span>Labor <b>${money(labor.reduce((a, l) => a + l.hours * l.rate, 0))}</b></span></div>` : `<p class="empty" style="padding:14px 16px">${isEst ? 'No labor yet. Add the hours you expect the job to take.' : staff ? 'No labor billed yet. Add a line, or bill the hours from the job clock.' : 'No labor billed yet.'}</p>`}`;
    const js = $('#jstart', box); if (js) js.onclick = guard(async () => { js.disabled = true; await clockDo('start', id); if (wo.status === 'open') { wo.status = 'in_progress'; $('#wst').value = 'in_progress'; } await refreshLabor(); });
    const jp = $('#jstop', box); if (jp) jp.onclick = guard(async () => { jp.disabled = true; await clockDo('stop'); await refreshLabor(); });
    const la = $('#lbadd', box); if (la) la.onclick = () => laborDialog(null);
    const lc = $('#lbclock', box); if (lc) lc.onclick = () => laborDialog(null, { hours: Math.max(0, r2(actual - billed)) || '' });
    $$('[data-le]', box).forEach(b => { b.onclick = () => laborDialog(labor[+b.dataset.le]); });
    renderTotals();
  };
  const renderSpecial = async () => {
    const box = $('#wso');
    if (!box) return;
    const sos = await q(sb.from('special_orders').select('*, vendors(name)').eq('customer_id', wo.customers.id).in('status', ['to_order', 'ordered', 'arrived']).order('id'));
    if (!live(token)) return;
    const arrived = sos.filter(o => o.status === 'arrived'), waiting = cs ? [] : sos.filter(o => o.status !== 'arrived');
    box.hidden = !arrived.length && !waiting.length;
    if (box.hidden) return;
    box.innerHTML = `<div class="hd"><h2>Special orders for ${esc(wo.customers.name)}</h2><a class="btn quiet" href="#orders">${icon('orders')}Parts orders</a></div>
      ${arrived.length ? `<div class="notice ok-n">${icon('arrived')}${arrived.length} part${arrived.length === 1 ? ' has' : 's have'} arrived for this customer</div>
        <table class="stack"><thead><tr><th class="chk"></th><th>Part</th><th class="num">Qty</th><th>Vendor</th><th class="num">Price</th></tr></thead><tbody>
        ${arrived.map(o => `<tr><td class="chk"><input type="checkbox" data-so="${o.id}" checked aria-label="Add ${esc(o.description)}"></td><td><b>${esc(o.part_number || '')}</b> ${esc(o.description)}</td><td class="num">${qf(o.qty)}</td><td>${esc(o.vendors?.name || '')}</td><td class="num">${o.unit_price === null ? '' : money(o.unit_price)}</td></tr>`).join('')}</tbody></table>
        ${locked ? '' : `<div class="ft" style="display:flex;justify-content:flex-end"><button class="primary" id="soadd">${icon('plus')}Add checked parts to this work order</button></div>`}` : ''}
      ${waiting.length ? `<table class="stack"><thead><tr><th>Still coming</th><th class="num">Qty</th><th>Vendor</th><th>Status</th><th>Expected</th></tr></thead><tbody>
        ${waiting.map(o => `<tr><td><b>${esc(o.part_number || '')}</b> ${esc(o.description)}</td><td class="num">${qf(o.qty)}</td><td>${esc(o.vendors?.name || '')}</td><td>${soBadge(o)}</td><td class="nowrap">${fmtDate(o.expected_date)}</td></tr>`).join('')}</tbody></table>` : ''}`;
    const sa = $('#soadd', box);
    if (sa) sa.onclick = guard(async () => {
      const ids = $$('[data-so]', box).filter(c => c.checked).map(c => Number(c.dataset.so));
      if (!ids.length) { toast('Check the parts to add', 'err'); return; }
      sa.disabled = true;
      const n = await q(sb.rpc('special_to_wo', { p_ids: ids, p_work_order_id: id }));
      ok(`${n} part${n === 1 ? '' : 's'} added to work order #${id}`);
      await refreshParts();
      await renderSpecial();
    });
  };
  const renderParts = () => {
    const box = $('#wparts');
    const total = parts.reduce((s, p) => s + p.qty * p.unit_price, 0);
    const taxable = parts.filter(p => p.taxable).reduce((s, p) => s + p.qty * p.unit_price, 0);
    box.innerHTML = parts.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Part number</th><th>Description</th><th>Qty</th><th class="num">Price</th><th class="num">Total</th><th></th></tr></thead><tbody>
      ${parts.map((p, i) => `<tr><td><b>${esc(p.part_number || '')}</b>${p.item_id ? '' : ' <span class="tag">Non-stock</span>'}</td><td>${esc(p.description)}</td>
        <td><span class="qty"><button data-dec="${i}" ${dis} aria-label="One less">−</button><input data-q="${i}" value="${qf(p.qty)}" inputmode="decimal" ${dis} aria-label="Quantity"><button data-inc="${i}" ${dis} aria-label="One more">+</button></span></td>
        <td class="num">${staff && !locked ? `<input data-p="${i}" value="${Number(p.unit_price).toFixed(2)}" inputmode="decimal" style="width:104px;text-align:right" aria-label="Price">` : money(p.unit_price)}</td>
        <td class="num">${money(p.qty * p.unit_price)}</td><td class="num">${locked ? '' : `<button class="quiet danger icon-only" data-rm="${i}" aria-label="Remove">${icon('trash')}</button>`}</td></tr>`).join('')}</tbody></table></div>
      <div class="totals"><span class="muted">Taxable ${money(taxable)}</span><span>${cs ? 'Items' : 'Parts'} <b>${money(total)}</b></span></div>` : `<p class="empty">${cs ? 'Nothing rung up yet. Scan a barcode or search for a part.' : 'No parts yet. Scan a barcode to add one.'}</p>`;
    renderTotals();
    const setQty = async (i, n) => {
      const p = parts[i];
      if (!(n > 0)) { toast('Quantity has to be more than zero. Use the trash can to remove a part.', 'err'); renderParts(); return; }
      await q(sb.from('wo_parts').update({ qty: n }).eq('id', p.id));
      p.qty = n;
      renderParts();
    };
    $$('[data-inc]', box).forEach(b => { b.onclick = guard(() => setQty(+b.dataset.inc, Number(parts[+b.dataset.inc].qty) + 1)); });
    $$('[data-dec]', box).forEach(b => { b.onclick = guard(() => setQty(+b.dataset.dec, Number(parts[+b.dataset.dec].qty) - 1)); });
    $$('[data-q]', box).forEach(inp => { inp.onchange = guard(() => setQty(+inp.dataset.q, num(inp.value))); });
    $$('[data-p]', box).forEach(inp => {
      inp.onchange = guard(async () => {
        const p = parts[+inp.dataset.p], n = num(inp.value);
        if (n === null || n < 0) { renderParts(); return; }
        await q(sb.from('wo_parts').update({ unit_price: r2(n) }).eq('id', p.id));
        p.unit_price = r2(n);
        renderParts();
      });
    });
    $$('[data-rm]', box).forEach(b => {
      b.onclick = guard(async () => {
        const p = parts[+b.dataset.rm];
        if (!await confirmBox('Remove part', `Remove ${p.part_number || p.description} from this work order?${p.item_id ? ' It goes back into stock.' : ''}`, 'Remove', true)) return;
        await q(sb.from('wo_parts').delete().eq('id', p.id));
        parts.splice(+b.dataset.rm, 1);
        renderParts();
      });
    });
  };
  const refreshParts = async () => { parts.splice(0, parts.length, ...(await q(sb.from('wo_parts').select('*').eq('work_order_id', id).order('id')))); renderParts(); };
  const addItem = async item => { await addItemToWO(id, item); ok(`Added ${item.part_number}`); await refreshParts(); };
  const addCode = async code => {
    if (!code || locked) return;
    const items = await q(sb.rpc('find_item', { p_code: code }));
    if (items.length === 1) return addItem(items[0]);
    if (items.length > 1) { const it = await chooseItem(items); if (it) await addItem(it); return; }
    openDialog('Not found', '<div id="missbox"></div>');
    renderMiss($('#missbox', dlg), code, async item => { closeDialog(); await addItem(item); });
    const nb = $('#missbox [data-a=new]', dlg);
    if (nb) nb.onclick = () => { closeDialog(); state.pendingBarcode = code; location.hash = 'new-item'; };
  };
  if (!locked) {
    $('#wpf').onsubmit = e => { e.preventDefault(); const c = $('#wpc').value.trim(); $('#wpc').value = ''; addCode(c).catch(fail); };
    $('#wpcam').onclick = async () => addCode(await cameraScan()).catch(fail);
    $('#wpsearch').onclick = guard(async () => { const it = await pickItem('Add a part'); if (it) await addItem(it); });
    $('#wpns').onclick = () => nonStockDialog(id, refreshParts);
    const wj = $('#wpjob');
    if (wj) wj.onclick = guard(() => applyJobDialog(id, async () => {
      const w2 = await q(sb.from('work_orders').select('complaint, correction').eq('id', id).single());
      for (const k of ['complaint', 'correction']) { if (w2[k] && !wo[k]) { wo[k] = w2[k]; const ta = $(`[data-sv] [name=${k}]`); if (ta) ta.value = w2[k]; } }
      await refreshParts(); await refreshLabor();
    }));
    state.scanHandler = code => addCode(code).catch(fail);
  }
  renderParts();
  renderLabor();
  renderSpecial().catch(fail);
}
function nonStockDialog(woId, after) {
  openDialog('Non-stock part', `<form id="nsf"><p class="muted">A special-order or one-off part that isn’t in inventory.</p>
    <div class="grid2"><div class="field"><label for="s1">Part number</label><input id="s1" name="part_number"></div><div class="field"><label for="s2">Description</label><input id="s2" name="description" required></div>
    <div class="field"><label for="s3">Quantity</label><input id="s3" name="qty" inputmode="decimal" value="1" required></div><div class="field"><label for="s4">Price each</label><input id="s4" name="price" inputmode="decimal" required></div></div>
    <label class="check"><input type="checkbox" name="taxable" checked>Taxable</label><div class="row" style="margin-top:12px"><button class="primary">Add to work order</button></div></form>`);
  $('#nsf', dlg).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = fd(f), qn = num(v.qty), pr = num(v.price);
    if (!(qn > 0) || pr === null || pr < 0) { toast('Enter a quantity and a price', 'err'); return; }
    await busy(e.submitter, async () => {
      await q(sb.from('wo_parts').insert({ work_order_id: woId, part_number: blank(v.part_number), description: v.description, qty: qn, unit_price: r2(pr), taxable: f.taxable.checked }));
      closeDialog();
      ok('Added to work order');
      after();
    });
  };
}
function printWO(wo, parts, labor = []) {
  const total = parts.reduce((s, p) => s + r2(p.qty * p.unit_price), 0);
  const ltotal = labor.reduce((s, l) => s + r2(l.hours * l.rate), 0);
  const tx = taxOf(parts, labor, wo.customers.tax_exempt);
  const isEst = wo.kind === 'estimate' || wo.kind === 'declined';
  printDoc(`<style>#print-area{font:11pt/1.4 Inter,Arial,sans-serif;color:#000}#print-area table{width:100%;border-collapse:collapse;margin-top:12px}#print-area th,#print-area td{border-bottom:1px solid #999;padding:4px 6px;text-align:left;background:none}#print-area .r{text-align:right}#print-area h1{font:700 20pt/1.1 Inter,Arial,sans-serif;margin:0}#print-area .hdr{display:flex;justify-content:space-between;align-items:flex-start}#print-area img{width:2.4in;height:auto}</style>
    <div class="hdr"><img src="brand/logo.png" alt="${esc(state.settings.shop_name)}"><div style="text-align:right"><h1>${woWord(wo)} #${wo.id}</h1>${isEst ? '' : esc(STATUS[wo.status]) + '<br>'}${fmtDate((wo.created_at || '').slice(0, 10))}${state.settings.shop_phone ? `<br>${esc(state.settings.shop_phone)}` : ''}</div></div>
    <p><b>${esc(wo.customers.name)}</b><br>${esc(wo.customers.phone || '')}</p>
    <p>${esc(unitLabel(wo.units))}${wo.units?.vin ? `<br>VIN ${esc(wo.units.vin)}` : ''}${wo.mileage ? `<br>${qf(wo.mileage)} miles` : ''}${wo.engine_hours ? `<br>${qf(wo.engine_hours)} engine hours` : ''}${wo.po_number ? `<br>PO ${esc(wo.po_number)}` : ''}</p>
    <p><b>Complaint:</b> ${esc(wo.complaint || '')}<br><b>Cause:</b> ${esc(wo.cause || '')}<br><b>Correction:</b> ${esc(wo.correction || '')}</p>
    <table><thead><tr><th>Part number</th><th>Description</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Total</th></tr></thead><tbody>
    ${parts.map(p => `<tr><td>${esc(p.part_number || '')}</td><td>${esc(p.description)}</td><td class="r">${qf(p.qty)}</td><td class="r">${money(p.unit_price)}</td><td class="r">${money(p.qty * p.unit_price)}</td></tr>`).join('')}
    <tr><td colspan="4" class="r"><b>Parts</b></td><td class="r"><b>${money(total)}</b></td></tr></tbody></table>
    ${labor.length ? `<table><thead><tr><th>Labor</th><th class="r">Hours</th><th class="r">Rate</th><th class="r">Total</th></tr></thead><tbody>${labor.map(l => `<tr><td>${esc(l.description)}</td><td class="r">${h2(l.hours)}</td><td class="r">${money(l.rate)}</td><td class="r">${money(l.hours * l.rate)}</td></tr>`).join('')}
    <tr><td colspan="3" class="r"><b>Labor</b></td><td class="r"><b>${money(ltotal)}</b></td></tr></tbody></table>` : ''}
    ${tx.rate > 0 ? `<p style="text-align:right;margin:14px 0 0">Tax ${wo.customers.tax_exempt ? '(exempt)' : `${qf(tx.rate)}%`} ${money(tx.tax)}</p>` : ''}
    <p style="text-align:right;font-size:14pt;margin-top:6px"><b>${tx.rate > 0 ? 'Total' : 'Total before tax'} ${money(total + ltotal + tx.tax)}</b></p>`, `${woWord(wo)} ${wo.id}`);
}

/* ---------- My notes: private notes with typing, a sketch pad and photos ---------- */
const PENS = [['#1C2127', 'Black'], ['#262B5C', 'Navy'], ['#C5090E', 'Red'], ['#1E7A46', 'Green'], ['#C98A00', 'Yellow']];
const SW = 1000, SH = 660; // sketch coordinates; the pad scales to fit the screen
function drawStroke(ctx, s, k) {
  const p = s.p;
  if (!p || p.length < 2) return;
  ctx.save();
  ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
  ctx.strokeStyle = ctx.fillStyle = s.c || '#1C2127';
  ctx.lineWidth = s.w * k; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  if (p.length === 2) { ctx.arc(p[0] * k, p[1] * k, (s.w * k) / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
  ctx.moveTo(p[0] * k, p[1] * k);
  for (let i = 2; i < p.length - 2; i += 2) ctx.quadraticCurveTo(p[i] * k, p[i + 1] * k, ((p[i] + p[i + 2]) / 2) * k, ((p[i + 1] + p[i + 3]) / 2) * k);
  ctx.lineTo(p[p.length - 2] * k, p[p.length - 1] * k);
  ctx.stroke();
  ctx.restore();
}
function paintSketch(cv, strokes) {
  const w = cv.clientWidth || cv.parentElement.clientWidth, h = Math.round(w * SH / SW), dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const ctx = cv.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  for (const st of strokes) drawStroke(ctx, st, w / SW);
  return ctx;
}
function sketchPad(box, strokes, onChange) {
  box.innerHTML = `<div class="padbar"><span class="seg" id="pcol">${PENS.map(([c, n], i) => `<button type="button" class="swatch${i === 0 ? ' on' : ''}" data-c="${c}" aria-label="${n} pen" title="${n}"><i style="background:${c}"></i></button>`).join('')}<button type="button" data-c="erase" aria-label="Eraser" title="Eraser">${icon('eraser')}</button></span>
      <span class="seg" id="psz"><button type="button" data-w="3" class="on">Fine</button><button type="button" data-w="7">Medium</button><button type="button" data-w="16">Marker</button></span>
      <span class="grow"></span><button type="button" class="quiet" id="pundo">${icon('undo')}Undo</button><button type="button" class="quiet danger" id="pclear">Clear</button></div>
    <div class="pad"><canvas aria-label="Sketch pad. Draw with a finger, a stylus or the mouse."></canvas></div>`;
  const cv = $('canvas', box);
  let ctx = null, k = 1, color = PENS[0][0], width = 3, erase = false, cur = null, penSeen = false;
  const redraw = () => { ctx = paintSketch(cv, strokes); k = cv.clientWidth / SW; };
  const pt = e => { const r = cv.getBoundingClientRect(); return [Math.round(((e.clientX - r.left) / k) * 10) / 10, Math.round(((e.clientY - r.top) / k) * 10) / 10]; };
  const seg = (s, x1, y1, x2, y2) => {
    ctx.save(); ctx.globalCompositeOperation = s.e ? 'destination-out' : 'source-over';
    ctx.strokeStyle = s.c; ctx.lineWidth = s.w * k; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x1 * k, y1 * k); ctx.lineTo(x2 * k, y2 * k); ctx.stroke(); ctx.restore();
  };
  cv.onpointerdown = e => {
    if (e.pointerType === 'pen') penSeen = true;
    if (cur || (penSeen && e.pointerType === 'touch')) return; // ignore a resting hand while using a pencil
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
    const s = { c: erase ? '#000' : color, w: erase ? Math.max(28, width * 3) : width, p: pt(e) };
    if (erase) s.e = 1;
    cur = { id: e.pointerId, s };
    strokes.push(s);
    drawStroke(ctx, s, k);
  };
  cv.onpointermove = e => {
    if (!cur || e.pointerId !== cur.id) return;
    e.preventDefault();
    for (const ev of (e.getCoalescedEvents ? e.getCoalescedEvents() : [e])) {
      const [x, y] = pt(ev), p = cur.s.p, lx = p[p.length - 2], ly = p[p.length - 1];
      if (Math.hypot(x - lx, y - ly) < 1.5) continue;
      p.push(x, y);
      seg(cur.s, lx, ly, x, y);
    }
  };
  const end = e => { if (!cur || e.pointerId !== cur.id) return; cur = null; redraw(); onChange(strokes); };
  cv.onpointerup = cv.onpointercancel = end;
  $$('#pcol button', box).forEach(b => { b.onclick = () => { $$('#pcol button', box).forEach(x => x.classList.toggle('on', x === b)); erase = b.dataset.c === 'erase'; if (!erase) color = b.dataset.c; }; });
  $$('#psz button', box).forEach(b => { b.onclick = () => { $$('#psz button', box).forEach(x => x.classList.toggle('on', x === b)); width = Number(b.dataset.w); }; });
  $('#pundo', box).onclick = () => { if (!strokes.length) return; strokes.pop(); redraw(); onChange(strokes); };
  $('#pclear', box).onclick = guard(async () => { if (!strokes.length) return; if (!await confirmBox('Clear sketch', 'Erase the whole sketch?', 'Clear', true)) return; strokes.length = 0; redraw(); onChange(strokes); });
  const onResize = () => { if (!box.isConnected) { window.removeEventListener('resize', onResize); return; } redraw(); };
  window.addEventListener('resize', onResize);
  redraw();
}
const noteEmpty = n => !n.title.trim() && !n.body.trim() && !(n.drawing || []).length && !(n.photos || []).length;
async function addNotePhotos(note, files) {
  const paths = [];
  for (const f of files) {
    const small = await shrinkPhoto(f);
    const up = small || { blob: f, ext: (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg', type: f.type || 'image/jpeg' };
    const path = `${state.me.id}/${note.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${up.ext}`;
    const { error } = await sb.storage.from('notes').upload(path, up.blob, { contentType: up.type, upsert: false });
    if (error) throw error;
    paths.push(path);
  }
  note.photos = [...(note.photos || []), ...paths];
  await q(sb.from('notes').update({ photos: note.photos }).eq('id', note.id));
}
async function viewNotes(_, token) {
  const rows = await q(sb.from('notes').select('id, title, body, drawing, photos, pinned, updated_at').order('pinned', { ascending: false }).order('updated_at', { ascending: false }).limit(300));
  if (!live(token)) return;
  const stale = rows.filter(n => noteEmpty(n) && Date.now() - new Date(n.updated_at) > 120000);
  if (stale.length) sb.from('notes').delete().in('id', stale.map(n => n.id)).then(() => {}, () => {});
  const list = rows.filter(n => !stale.includes(n));
  const firstPhotos = list.filter(n => !(n.drawing || []).length && (n.photos || []).length).map(n => n.photos[0]);
  const urls = {};
  if (firstPhotos.length) { const { data } = await sb.storage.from('notes').createSignedUrls(firstPhotos, 3600); for (const d of data || []) if (d.signedUrl) urls[d.path] = d.signedUrl; }
  if (!live(token)) return;
  const nameOf = n => n.title.trim() || n.body.trim().split('\n')[0].slice(0, 60) || ((n.drawing || []).length ? 'Sketch' : (n.photos || []).length ? 'Photo' : 'Untitled');
  main.innerHTML = `${ph('My notes', 'Only you can see these. Type, sketch with a finger or pencil, or snap a picture.', `<label class="btn" for="nsnap">${icon('camera')}Snap a photo</label><input type="file" id="nsnap" accept="image/*" multiple hidden><button class="primary" id="nnew">${icon('plus')}New note</button>`)}
    ${list.length > 6 ? `<input id="nq" data-search placeholder="Search your notes" autocomplete="off" aria-label="Search notes" style="margin:0 0 14px">` : ''}
    <div class="notes-grid" id="ngrid">${list.length ? list.map(n => `<a class="ncard" href="#note-${n.id}" data-text="${esc((n.title + ' ' + n.body).toLowerCase())}">
        <div class="nthumb">${(n.drawing || []).length ? `<canvas data-n="${n.id}"></canvas>` : (n.photos || []).length && urls[n.photos[0]] ? `<img src="${esc(urls[n.photos[0]])}" alt="">` : `<p>${esc((n.title.trim() ? n.body : n.body.trim().split('\n').slice(1).join('\n')).slice(0, 260))}</p>`}</div>
        <div class="nmeta"><b>${n.pinned ? icon('pin') : ''}${esc(nameOf(n))}</b><span class="muted small">${esc(fmtWhen(n.updated_at))}${(n.photos || []).length ? `, ${n.photos.length} photo${n.photos.length === 1 ? '' : 's'}` : ''}</span></div></a>`).join('')
      : `<div class="panel" style="grid-column:1/-1"><div class="empty">${icon('note')}<b>No notes yet</b>Jot down a measurement, sketch a bracket, or take a picture of a wiring diagram to look at later.</div></div>`}</div>`;
  for (const cv of $$('canvas[data-n]', main)) paintSketch(cv, list.find(n => n.id === Number(cv.dataset.n)).drawing);
  $('#nnew').onclick = guard(async () => { const n = await q(sb.from('notes').insert({}).select('id').single()); location.hash = 'note-' + n.id; });
  $('#nsnap').onchange = guard(async e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    const n = await q(sb.from('notes').insert({ title: `Photo ${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` }).select('*').single());
    toast('Saving the photo…');
    await addNotePhotos(n, files);
    location.hash = 'note-' + n.id;
  });
  const nq = $('#nq');
  if (nq) nq.oninput = () => { const ws = words(nq.value.toLowerCase()); $$('.ncard', main).forEach(c => { c.hidden = !ws.every(w => c.dataset.text.includes(w)); }); };
}
async function viewNote(id, token) {
  const n = await q(sb.from('notes').select('*').eq('id', id).maybeSingle());
  if (!live(token)) return;
  if (!n) { main.innerHTML = '<div class="panel"><div class="empty"><b>That note wasn’t found</b><a href="#notes">Back to my notes</a></div></div>'; return; }
  main.innerHTML = `<div class="ph"><div style="flex:1 1 320px"><input class="ntitle" id="nt" value="${esc(n.title)}" placeholder="Title" aria-label="Title"><p class="sub" id="nsv">Only you can see this note.</p></div>
      <div class="acts"><a class="btn" href="#notes">${icon('note')}All notes</a><button id="npin">${n.pinned ? `${icon('pinoff')}Unpin` : `${icon('pin')}Pin to top`}</button><button class="quiet danger" id="ndel">${icon('trash')}Delete</button></div></div>
    <section class="panel"><textarea id="nb" class="nbody" placeholder="Type your note here">${esc(n.body)}</textarea></section>
    <section class="panel"><div class="hd"><h2>Sketch</h2><span class="muted small">Draw with a finger, Apple Pencil or mouse</span></div><div class="bd" id="npad"></div></section>
    <section class="panel"><div class="hd"><h2>Photos</h2><label class="btn quiet" for="nfile">${icon('camera2')}Take or add a photo</label><input type="file" id="nfile" accept="image/*" multiple hidden></div><div id="nphotos"></div></section>`;
  const sv = $('#nsv');
  const status = txt => { sv.textContent = txt; };
  let timer = 0, pending = {};
  const flush = async () => {
    clearTimeout(timer);
    const patch = pending; pending = {};
    if (!Object.keys(patch).length) return;
    try { await q(sb.from('notes').update(patch).eq('id', n.id)); if (sv.isConnected) status(`Saved ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. Only you can see this note.`); }
    catch (e) { pending = { ...patch, ...pending }; fail(e); }
  };
  const later = patch => { Object.assign(pending, patch); status('Saving…'); clearTimeout(timer); timer = setTimeout(flush, 700); };
  window.addEventListener('pagehide', flush, { once: true });
  $('#nt').oninput = e => { n.title = e.target.value; later({ title: n.title }); };
  const nb = $('#nb');
  const grow = () => { nb.style.height = 'auto'; nb.style.height = Math.max(160, nb.scrollHeight + 2) + 'px'; };
  nb.oninput = () => { n.body = nb.value; grow(); later({ body: n.body }); };
  grow();
  sketchPad($('#npad'), n.drawing, strokes => later({ drawing: strokes }));
  $('#npin').onclick = guard(async () => { await flush(); await q(sb.from('notes').update({ pinned: !n.pinned }).eq('id', n.id)); n.pinned = !n.pinned; $('#npin').innerHTML = n.pinned ? `${icon('pinoff')}Unpin` : `${icon('pin')}Pin to top`; ok(n.pinned ? 'Pinned to the top of your notes' : 'Unpinned'); });
  $('#ndel').onclick = guard(async () => {
    if (!noteEmpty(n) && !await confirmBox('Delete note', 'Delete this note, its sketch and its photos for good?', 'Delete', true)) return;
    pending = {}; clearTimeout(timer);
    if ((n.photos || []).length) await sb.storage.from('notes').remove(n.photos);
    await q(sb.from('notes').delete().eq('id', n.id));
    ok('Note deleted');
    location.hash = 'notes';
  });
  const drawPhotos = async () => {
    const box = $('#nphotos');
    const urls = {};
    if ((n.photos || []).length) { const { data } = await sb.storage.from('notes').createSignedUrls(n.photos, 3600); for (const d of data || []) if (d.signedUrl) urls[d.path] = d.signedUrl; }
    if (!box.isConnected) return;
    box.innerHTML = (n.photos || []).length ? `<div class="photos">${n.photos.map((p, i) => `<button class="ph-t" data-np="${i}" aria-label="Open photo ${i + 1}">${urls[p] ? `<img src="${esc(urls[p])}" alt="">` : ''}</button>`).join('')}</div>`
      : '<p class="empty" style="padding:16px">No photos. On an iPad or phone, the button above opens the camera.</p>';
    $$('[data-np]', box).forEach(b => {
      b.onclick = () => {
        const path = n.photos[+b.dataset.np], url = urls[path];
        openDialog('Photo', `<div class="lightbox">${url ? `<img src="${esc(url)}" alt="">` : '<p class="muted">This photo couldn’t be loaded.</p>'}</div>
          <div class="row" style="margin-top:12px">${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${icon('download')}Full size</a>` : ''}<button class="quiet danger" id="npdel">${icon('trash')}Delete photo</button></div>`, { wide: true });
        $('#npdel', dlg).onclick = guard(async () => {
          if (!await confirmBox('Delete photo', 'Delete this photo for good?', 'Delete', true)) return;
          n.photos = n.photos.filter(x => x !== path);
          await q(sb.from('notes').update({ photos: n.photos }).eq('id', n.id));
          await sb.storage.from('notes').remove([path]);
          ok('Photo deleted');
          drawPhotos().catch(fail);
        });
      };
    });
  };
  $('#nfile').onchange = guard(async e => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    status(`Uploading ${files.length} photo${files.length === 1 ? '' : 's'}…`);
    await addNotePhotos(n, files);
    status('Saved. Only you can see this note.');
    await drawPhotos();
  });
  await drawPhotos();
  if (live(token) && noteEmpty(n) && finePointer()) $('#nt')?.focus();
}

/* ---------- Receiving: deliveries from vendors ---------- */
async function viewReceiving(_, token) {
  const f = { vendor: '', ...store.get('recvFilter', {}) };
  let qb = sb.from('receipts').select('*, vendors(name), receipt_lines(qty, unit_cost)').order('received_on', { ascending: false }).order('id', { ascending: false }).limit(200);
  if (f.vendor) qb = qb.eq('vendor_id', Number(f.vendor));
  const rows = await q(qb);
  if (!live(token)) return;
  const draft = store.get('recvDraft', null);
  const cost = r => r.receipt_lines.reduce((a, l) => a + r2(Number(l.qty) * Number(l.unit_cost || 0)), 0);
  main.innerHTML = `${ph('Receiving', 'Parts that came in, and the vendor they came from.', `<a class="btn primary" href="#receive">${icon('receive')}Receive parts</a>`)}
    ${draft?.lines?.length ? `<div class="notice info">${icon('receive')}<span>${draft.lines.length} part${draft.lines.length === 1 ? '' : 's'} scanned${draft.vendor ? ` from ${esc(draft.vendor)}` : ''} but not saved yet.</span><span class="acts"><a class="btn mini primary" href="#receive">Keep going</a></span></div>` : ''}
    <section class="panel"><div class="hd"><h2>Deliveries</h2><select id="rvf" style="width:auto" aria-label="Vendor"><option value="">Every vendor</option>${state.vendors.map(v => `<option value="${v.id}" ${String(v.id) === String(f.vendor) ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
      ${rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Received</th><th>Vendor</th><th>Invoice or packing slip</th><th class="num">Parts</th><th class="num">Pieces</th><th class="num">Cost</th><th>Received by</th></tr></thead><tbody>
        ${rows.map(r => `<tr class="click" data-r="${r.id}"><td class="nowrap">${esc(fmtDate(r.received_on))}</td><td><b>${esc(r.vendors?.name || '')}</b></td><td>${esc(r.vendor_ref || '')}${r.bill_id ? ' <span class="tag">In bills</span>' : ''}</td>
          <td class="num">${r.receipt_lines.length}</td><td class="num">${qf(r.receipt_lines.reduce((a, l) => a + Number(l.qty), 0))}</td><td class="num">${money(cost(r))}</td><td>${esc(personName(r.created_by))}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon('receive')}<b>${f.vendor ? 'Nothing received from this vendor yet' : 'Nothing received yet'}</b>When a delivery comes in, choose Receive parts and scan each box. Stock goes up when you save.</div>`}</section>`;
  $('#rvf').onchange = e => { store.set('recvFilter', { vendor: e.target.value }); route(); };
  $$('tr[data-r]').forEach(tr => { tr.onclick = guard(() => receiptDialog(Number(tr.dataset.r))); });
}
async function receiptDialog(id) {
  const r = await q(sb.from('receipts').select('*, vendors(name), receipt_lines(*)').eq('id', id).single());
  const lines = r.receipt_lines.sort((a, b) => a.id - b.id);
  const total = lines.reduce((a, l) => a + r2(Number(l.qty) * Number(l.unit_cost || 0)), 0);
  openDialog(`From ${r.vendors?.name || 'vendor'}, ${fmtDate(r.received_on)}`, `${r.vendor_ref ? `<p style="margin-top:0">Invoice or packing slip <b>${esc(r.vendor_ref)}</b>${r.bill_id ? '. Entered in Bills.' : ''}</p>` : ''}
    <div class="scroll"><table class="stack"><thead><tr><th>Part</th><th class="num">Qty</th><th class="num">Cost each</th><th class="num">Total</th><th>On order</th></tr></thead><tbody>
      ${lines.map(l => `<tr><td>${l.item_id ? `<a href="#item-${l.item_id}"><b>${esc(l.part_number || '')}</b></a>` : `<b>${esc(l.part_number || '')}</b> <span class="tag">Not stocked</span>`} <span class="muted">${esc(l.description || '')}</span></td><td class="num">${qf(l.qty)}</td><td class="num">${l.unit_cost === null ? '' : money(l.unit_cost)}</td><td class="num">${money(Number(l.qty) * Number(l.unit_cost || 0))}</td><td>${(l.po_ids || []).map(p => `<a href="#po-${p}">PO #${p}</a>`).join(', ')}</td></tr>`).join('')}
      <tr class="sumrow"><td><b>Total</b></td><td class="num"><b>${qf(lines.reduce((a, l) => a + Number(l.qty), 0))}</b></td><td></td><td class="num"><b>${money(total)}</b></td><td></td></tr></tbody></table></div>
    ${r.notes ? `<p style="margin:12px 0 0">${esc(r.notes)}</p>` : ''}<p class="muted small" style="margin:10px 0 0">Received by ${esc(personName(r.created_by) || 'someone')}, ${esc(fmtWhen(r.created_at))}.</p>`, { wide: true });
  $$('a', dlg).forEach(a => { a.addEventListener('click', () => closeDialog()); });
}
async function viewReceive(_, token) {
  const blankDraft = () => ({ vendor: '', date: todayStr(), ref: '', notes: '', bill: true, lines: [] });
  let d = { ...blankDraft(), ...store.get('recvDraft', {}) };
  if (!Array.isArray(d.lines)) d.lines = [];
  let onOrder = {};
  const save = () => store.set('recvDraft', d);
  if (!live(token)) return;
  main.innerHTML = `${ph('Receive parts', 'Scan each box or type its part number. Stock goes up when you save.', `<a class="btn" href="#receiving">Deliveries</a>`)}
    <div class="sheet">
      <section class="panel"><div class="hd"><h2>Delivery</h2></div><div class="bd">${vendorList()}<div class="grid3">
        <div class="field"><label for="rv1">Vendor</label><input id="rv1" list="vendors" value="${esc(d.vendor)}" placeholder="Who it came from" autocomplete="off"></div>
        <div class="field"><label for="rv2">Date received</label><input id="rv2" type="date" value="${esc(d.date)}"></div>
        <div class="field"><label for="rv3">Vendor’s invoice or packing slip</label><input id="rv3" value="${esc(d.ref)}" placeholder="Number on their paperwork" autocomplete="off"></div></div>
        <div id="rvorder"></div></div></section>
      <section class="panel"><div class="hd"><h2>What came in</h2><button class="quiet" id="rvsearch">${icon('search')}Search parts</button><button class="quiet" id="rvns">${icon('plus')}Not in inventory</button></div>
        <div class="bd" style="padding-bottom:14px"><form id="rvf" class="scanbox"><input id="rvc" placeholder="Scan a barcode or type a part number" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-label="Barcode or part number"><button class="primary">Add</button><button type="button" id="rvcam">${icon('camera')}Camera</button></form></div>
        <div id="rvlines"></div></section>
      <section class="panel"><div class="bd" id="rvfoot"></div></section></div>`;
  const vendorObj = () => state.vendors.find(v => v.name.toLowerCase() === d.vendor.trim().toLowerCase()) || null;
  const loadOrders = async () => {
    onOrder = {};
    const v = vendorObj(), box = $('#rvorder');
    if (!v) { box.innerHTML = ''; return; }
    const pos = await q(sb.from('purchase_orders').select('id, po_lines(id, item_id, part_number, description, qty, qty_received, unit_cost)').eq('vendor_id', v.id).eq('status', 'ordered'));
    const open = pos.flatMap(p => p.po_lines.filter(l => l.item_id && Number(l.qty_received) < Number(l.qty)).map(l => ({ ...l, po_id: p.id })));
    for (const l of open) { const o = onOrder[l.item_id] = onOrder[l.item_id] || { qty: 0, pos: [], cost: l.unit_cost, part_number: l.part_number, description: l.description }; o.qty += Number(l.qty) - Number(l.qty_received); if (!o.pos.includes(l.po_id)) o.pos.push(l.po_id); }
    const n = Object.keys(onOrder).length;
    box.innerHTML = n ? `<div class="notice info" style="margin:0">${icon('orders')}<span>${n} part${n === 1 ? ' is' : 's are'} on order from ${esc(v.name)} (${pos.map(p => `PO #${p.id}`).join(', ')}). Scanned parts get checked off those orders.</span><span class="acts"><button class="mini" id="rvfill" type="button">Add everything on order</button></span></div>` : '';
    const fill = $('#rvfill');
    if (fill) fill.onclick = guard(async () => {
      const ids = Object.keys(onOrder).map(Number).filter(id => !d.lines.some(l => l.item_id === id));
      if (!ids.length) { toast('Everything on order is already on the list'); return; }
      const items = await q(sb.from('items').select('id, part_number, description, qty_on_hand').in('id', ids));
      for (const it of items) d.lines.push({ item_id: it.id, part_number: it.part_number, description: it.description, on_hand: Number(it.qty_on_hand), qty: onOrder[it.id].qty, unit_cost: onOrder[it.id].cost });
      save(); draw();
    });
    draw();
  };
  const addItem = async (it, qty = 1) => {
    const ex = d.lines.find(l => l.item_id === it.id);
    if (ex) { ex.qty = r2(Number(ex.qty) + qty); ok(`${it.part_number}: ${qf(ex.qty)}`); }
    else {
      const c = await q(sb.from('item_costs').select('cost').eq('item_id', it.id).maybeSingle());
      d.lines.push({ item_id: it.id, part_number: it.part_number, description: it.description || '', on_hand: Number(it.qty_on_hand ?? 0), qty, unit_cost: onOrder[it.id]?.cost ?? c?.cost ?? null });
      ok(`Added ${it.part_number}`);
    }
    save(); draw();
  };
  const notStocked = (pre = {}) => {
    openDialog('Not in inventory', `<form id="rnf"><p class="muted" style="margin-top:0">For something you don’t keep in stock, like shop supplies. To stock it, add it as a new part instead.</p>
      <div class="grid2"><div class="field"><label for="rn1">Part number</label><input id="rn1" name="part_number" value="${esc(pre.part_number || '')}"></div><div class="field"><label for="rn2">Description</label><input id="rn2" name="description" required></div>
      <div class="field"><label for="rn3">Quantity</label><input id="rn3" name="qty" inputmode="decimal" value="1" required></div><div class="field"><label for="rn4">Cost each</label><input id="rn4" name="cost" inputmode="decimal"></div></div>
      <button class="primary">Add to delivery</button></form>`);
    $('#rnf', dlg).onsubmit = e => {
      e.preventDefault();
      const v = fd(e.target), qn = num(v.qty);
      if (!(qn > 0)) { toast('Enter a quantity', 'err'); return; }
      d.lines.push({ item_id: null, part_number: blank(v.part_number), description: v.description, qty: qn, unit_cost: num(v.cost) });
      save(); closeDialog(); draw();
    };
  };
  const newPart = code => {
    const looksLikeBarcode = /^\d{8,14}$/.test(code);
    const chart = matrix().length > 0;
    openDialog('Add a new part', `<form id="rpf2"><div class="grid2">
      <div class="field"><label for="np1">Part number</label><input id="np1" name="part_number" required value="${looksLikeBarcode ? '' : esc(code)}" autocapitalize="characters"></div>
      <div class="field"><label for="np2">Description</label><input id="np2" name="description"></div>
      <div class="field"><label for="np3">Cost each</label><input id="np3" name="cost" inputmode="decimal"></div>
      <div class="field"><label for="np4">Retail</label><input id="np4" name="retail" inputmode="decimal" placeholder="${chart ? 'From the markup chart' : ''}"></div>
      ${looksLikeBarcode ? `<div class="field"><label for="np5">Factory barcode</label><input id="np5" name="barcode" value="${esc(code)}"></div>` : ''}</div>
      <button class="primary">Add part and receive it</button></form>`);
    const cost = $('#np3', dlg), ret = $('#np4', dlg);
    cost.oninput = () => { if (chart && !ret.dataset.touched) { const pr = chartPrice(num(cost.value)); ret.value = pr === null ? '' : pr.toFixed(2); } };
    ret.oninput = () => { ret.dataset.touched = '1'; };
    $('#rpf2', dlg).onsubmit = async e => {
      e.preventDefault();
      const v = fd(e.target), c = num(v.cost), rt = num(v.retail) ?? (chart ? chartPrice(c) : null) ?? 0;
      await busy(e.submitter, async () => {
        const it = await q(sb.from('items').insert({ part_number: v.part_number.trim(), description: v.description || '', retail: r2(rt), vendor_id: vendorObj()?.id ?? null, auto_price: chart && num(v.retail) === null }).select('*').single());
        if (c !== null) await q(sb.from('item_costs').upsert({ item_id: it.id, cost: c }));
        if (blank(v.barcode)) { try { await q(sb.from('item_barcodes').insert({ barcode: v.barcode.trim(), item_id: it.id, kind: 'factory' })); } catch (err) { fail(err); } }
        closeDialog();
        d.lines.push({ item_id: it.id, part_number: it.part_number, description: it.description, on_hand: 0, qty: 1, unit_cost: c });
        save(); draw(); ok(`${it.part_number} added to inventory`);
      });
    };
  };
  const addCode = async code => {
    if (!code) return;
    const items = await q(sb.rpc('find_item', { p_code: code }));
    if (items.length === 1) return addItem(items[0]);
    if (items.length > 1) { const it = await chooseItem(items); if (it) await addItem(it); return; }
    openDialog(`Nothing has the code ${code}`, `<p class="muted" style="margin-top:0">Link it to a part you already have and it scans from now on, or add it.</p>
      <div class="row"><button class="primary" id="mlink">Link to a part</button><button id="mnew">Add as a new part</button><button id="mns">Not in inventory</button></div>`);
    $('#mlink', dlg).onclick = guard(async () => {
      const it = await pickItem(`Link ${code} to a part`);
      if (!it) return;
      await q(sb.from('item_barcodes').insert({ barcode: code, item_id: it.id, kind: 'factory' }));
      ok(`Barcode linked to ${it.part_number}`);
      await addItem(it);
    });
    $('#mnew', dlg).onclick = () => newPart(code);
    $('#mns', dlg).onclick = () => notStocked({ part_number: /^\d{8,14}$/.test(code) ? '' : code });
  };
  const draw = () => {
    const box = $('#rvlines');
    const pieces = d.lines.reduce((a, l) => a + Number(l.qty || 0), 0), total = d.lines.reduce((a, l) => a + r2(Number(l.qty || 0) * Number(l.unit_cost || 0)), 0);
    box.innerHTML = d.lines.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Part</th><th class="num">On hand</th><th class="num">On order</th><th>Qty</th><th class="num">Cost each</th><th class="num">Total</th><th></th></tr></thead><tbody>
      ${d.lines.map((l, i) => { const o = l.item_id ? onOrder[l.item_id] : null; return `<tr><td><b>${esc(l.part_number || '')}</b>${l.item_id ? '' : ' <span class="tag">Not stocked</span>'}<div class="muted small">${esc(l.description || '')}</div></td>
        <td class="num">${l.item_id ? qf(l.on_hand ?? 0) : ''}</td><td class="num">${o ? `${qf(o.qty)} <span class="muted small">PO #${o.pos.join(', #')}</span>` : ''}</td>
        <td><span class="qty"><button type="button" data-dec="${i}" aria-label="One less">−</button><input data-q="${i}" value="${qf(l.qty)}" inputmode="decimal" aria-label="Quantity"><button type="button" data-inc="${i}" aria-label="One more">+</button></span></td>
        <td class="num"><input data-c="${i}" value="${l.unit_cost === null || l.unit_cost === undefined ? '' : Number(l.unit_cost).toFixed(2)}" inputmode="decimal" style="width:100px;text-align:right" aria-label="Cost each" placeholder="0.00"></td>
        <td class="num">${money(Number(l.qty || 0) * Number(l.unit_cost || 0))}</td><td class="num"><button type="button" class="quiet danger icon-only" data-rm="${i}" aria-label="Remove">${icon('trash')}</button></td></tr>`; }).join('')}</tbody></table></div>`
      : `<p class="empty">Nothing yet. Scan the first box or type its part number above.</p>`;
    const ref = d.ref.trim();
    $('#rvfoot').innerHTML = `<div class="rvsum"><span><b>${d.lines.length}</b> part${d.lines.length === 1 ? '' : 's'}, <b>${qf(pieces)}</b> piece${pieces === 1 ? '' : 's'}</span><span>Cost <b>${money(total)}</b></span></div>
      <label class="check"><input type="checkbox" id="rvbill" ${d.bill ? 'checked' : ''} ${ref ? '' : 'disabled'}>${ref ? `Put this in Bills as ${esc(d.vendor || 'the vendor')}’s invoice ${esc(ref)} for ${money(total)}` : 'Enter the vendor’s invoice number above to put this in Bills'}</label>
      <div class="field" style="margin:8px 0 14px"><label for="rv4">Notes</label><input id="rv4" value="${esc(d.notes)}" placeholder="Backordered items, damage, anything to remember"></div>
      <div class="row"><button class="primary" id="rvsave" ${d.lines.length ? '' : 'disabled'}>${icon('check')}Save and add to stock</button>${d.lines.length ? '<button class="quiet danger" id="rvclear" type="button">Start over</button>' : ''}</div>`;
    const setQ = (i, n) => { if (!(n > 0)) { toast('Quantity has to be more than zero. Use the trash can to remove a line.', 'err'); draw(); return; } d.lines[i].qty = r2(n); save(); draw(); };
    $$('[data-inc]', box).forEach(b => { b.onclick = () => setQ(+b.dataset.inc, Number(d.lines[+b.dataset.inc].qty) + 1); });
    $$('[data-dec]', box).forEach(b => { b.onclick = () => setQ(+b.dataset.dec, Number(d.lines[+b.dataset.dec].qty) - 1); });
    $$('[data-q]', box).forEach(inp => { inp.onchange = () => setQ(+inp.dataset.q, num(inp.value)); });
    $$('[data-c]', box).forEach(inp => { inp.onchange = () => { const n = num(inp.value); d.lines[+inp.dataset.c].unit_cost = n === null || n < 0 ? null : r2(n); save(); draw(); }; });
    $$('[data-rm]', box).forEach(b => { b.onclick = () => { d.lines.splice(+b.dataset.rm, 1); save(); draw(); }; });
    $('#rvbill').onchange = e => { d.bill = e.target.checked; save(); };
    $('#rv4').onchange = e => { d.notes = e.target.value; save(); };
    const clr = $('#rvclear');
    if (clr) clr.onclick = guard(async () => { if (!await confirmBox('Start over', 'Clear everything scanned on this delivery?', 'Clear', true)) return; d = blankDraft(); save(); route(); });
    $('#rvsave').onclick = guard(async () => {
      if (!d.vendor.trim()) { toast('Enter the vendor these came from', 'err'); $('#rv1').focus(); return; }
      const btn = $('#rvsave');
      await busy(btn, async () => {
        const vid = await vendorIdFor(d.vendor);
        const lines = d.lines.map(l => l.item_id ? { item_id: l.item_id, qty: Number(l.qty), unit_cost: l.unit_cost ?? null } : { part_number: l.part_number, description: l.description, qty: Number(l.qty), unit_cost: l.unit_cost ?? null });
        await q(sb.rpc('receive_shipment', { p_vendor_id: vid, p_received_on: d.date || todayStr(), p_vendor_ref: blank(d.ref), p_notes: blank(d.notes), p_lines: lines, p_make_bill: !!(d.bill && d.ref.trim()) }));
        const n = d.lines.length, vname = d.vendor;
        d = blankDraft(); save();
        ok(`Received ${n} part${n === 1 ? '' : 's'} from ${vname}. Stock is updated.`);
        location.hash = 'receiving';
      });
    });
  };
  const v1 = $('#rv1');
  v1.onchange = () => { d.vendor = v1.value.trim(); save(); loadOrders().catch(fail); };
  $('#rv2').onchange = e => { d.date = e.target.value; save(); };
  $('#rv3').oninput = e => { d.ref = e.target.value; save(); };
  $('#rv3').onchange = () => draw();
  $('#rvf').onsubmit = e => { e.preventDefault(); const c = $('#rvc').value.trim(); $('#rvc').value = ''; addCode(c).catch(fail); };
  $('#rvcam').onclick = async () => addCode(await cameraScan()).catch(fail);
  $('#rvsearch').onclick = guard(async () => { const it = await pickItem('Add a part to this delivery'); if (it) await addItem(it); });
  $('#rvns').onclick = () => notStocked();
  state.scanHandler = code => addCode(code).catch(fail);
  draw();
  await loadOrders();
  if (finePointer()) (d.vendor ? $('#rvc') : v1).focus();
}

/* ---------- Saved jobs (parts and labor added in one tap) ---------- */
const JOB_SEL = 'id, name, complaint, correction, updated_at, job_template_parts(id, item_id, part_number, description, qty, unit_price, sort, items(part_number, description, retail, active)), job_template_labor(id, description, hours, rate, taxable, sort)';
function jobPrice(t) {
  const shopRate = Number(state.settings.labor_rate) || 0;
  const p = (t.job_template_parts || []).reduce((a, x) => a + r2(Number(x.qty) * Number(x.item_id ? x.items?.retail ?? 0 : x.unit_price ?? 0)), 0);
  const l = (t.job_template_labor || []).reduce((a, x) => a + r2(Number(x.hours) * Number(x.rate ?? shopRate)), 0);
  return { parts: p, labor: l, hours: (t.job_template_labor || []).reduce((a, x) => a + Number(x.hours), 0), total: p + l };
}
const jobSummary = t => {
  const n = (t.job_template_parts || []).length, j = jobPrice(t);
  return [n ? `${n} part${n === 1 ? '' : 's'}` : '', j.hours ? `${h2(j.hours)} h labor` : ''].filter(Boolean).join(', ') || 'Nothing on it yet';
};
async function viewJobs(_, token) {
  const rows = await q(sb.from('job_templates').select(JOB_SEL).eq('active', true).order('name'));
  if (!live(token)) return;
  main.innerHTML = `${ph('Saved jobs', 'Jobs you do over and over. Add one to a work order or estimate and its parts and labor go on in one tap.', `<a class="btn" href="#workorders">${icon('workorders')}Work orders</a><button class="primary" id="jnew">${icon('plus')}New saved job</button>`)}
    <section class="panel"><div class="hd"><input id="jq" data-search placeholder="Search saved jobs" autocomplete="off" style="flex:1 1 240px" aria-label="Search saved jobs"></div><div id="jlist"></div></section>`;
  const draw = () => {
    const ws = words($('#jq').value);
    const list = rows.filter(t => ws.every(w => t.name.toLowerCase().includes(w.toLowerCase())));
    $('#jlist').innerHTML = list.length ? `<table class="stack"><thead><tr><th>Saved job</th><th>On it</th><th class="num">Price today</th></tr></thead><tbody>
      ${list.map(t => `<tr class="click" data-id="${t.id}"><td><b>${esc(t.name)}</b></td><td>${esc(jobSummary(t))}</td><td class="num">${money(jobPrice(t).total)}</td></tr>`).join('')}</tbody></table>`
      : `<div class="empty">${icon('estimate')}<b>${rows.length ? 'No saved jobs match' : 'No saved jobs yet'}</b>${rows.length ? '' : 'Make one here, or open a finished work order and choose Save as saved job.'}</div>`;
    $$('#jlist tr[data-id]').forEach(tr => { tr.onclick = () => { location.hash = 'job-' + tr.dataset.id; }; });
  };
  $('#jq').oninput = draw;
  $('#jnew').onclick = () => newJobDialog();
  draw();
}
function newJobDialog(woId = null) {
  openDialog(woId ? 'Save as saved job' : 'New saved job', `<form id="njf">${woId ? `<p class="muted" style="margin-top:0">Saves the parts, labor, complaint and correction from work order #${woId}.</p>` : ''}
    <div class="field"><label for="nj1">Name</label><input id="nj1" name="name" required placeholder="Whelen strobe kit install" autocomplete="off"></div>
    <button class="primary">${woId ? 'Save job' : 'Make saved job'}</button></form>`);
  $('#njf', dlg).onsubmit = async e => {
    e.preventDefault();
    const name = fd(e.target).name.trim();
    if (!name) return;
    await busy(e.submitter, async () => {
      let id;
      if (woId) id = await q(sb.rpc('save_job_template', { p_work_order_id: woId, p_name: name }));
      else id = (await q(sb.from('job_templates').insert({ name }).select('id').single())).id;
      closeDialog();
      ok(`Saved job “${name}” ${woId ? 'saved' : 'made'}`);
      if (!woId) location.hash = 'job-' + id;
    });
  };
}
async function viewJob(id, token) {
  const t = await q(sb.from('job_templates').select(JOB_SEL).eq('id', id).maybeSingle());
  if (!live(token)) return;
  if (!t) { main.innerHTML = '<div class="panel"><div class="empty"><b>That saved job wasn’t found</b><a href="#jobs">Back to saved jobs</a></div></div>'; return; }
  const shopRate = Number(state.settings.labor_rate) || 0;
  const parts = (t.job_template_parts || []).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const labor = (t.job_template_labor || []).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const reload = () => { if (location.hash === '#job-' + id) route(); };
  const j = jobPrice(t);
  main.innerHTML = `${ph(esc(t.name), 'Saved job', `<a class="btn" href="#jobs">All saved jobs</a><button class="quiet danger" id="jdel">${icon('trash')}Delete</button>`)}
    <div class="sheet">
    <section class="panel"><div class="hd"><h2>Name and notes</h2><span class="saved" id="jsv"></span></div><div class="bd" id="jform">
      <div class="field"><label for="j1">Name</label><input id="j1" name="name" value="${esc(t.name)}" required></div>
      <div class="grid2"><div class="field"><label for="j2">Complaint</label><textarea id="j2" name="complaint" placeholder="Goes on the work order when its complaint is blank">${esc(t.complaint || '')}</textarea></div>
      <div class="field"><label for="j3">Correction</label><textarea id="j3" name="correction" placeholder="Goes on the work order when its correction is blank">${esc(t.correction || '')}</textarea></div></div></div></section>
    <section class="panel"><div class="hd"><h2>Parts</h2><button class="quiet" id="jpadd">${icon('search')}Add a part</button><button class="quiet" id="jpns">${icon('plus')}Non-stock part</button></div>
      ${parts.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Part number</th><th>Description</th><th>Qty</th><th class="num">Price each</th><th></th></tr></thead><tbody>
        ${parts.map((p, i) => `<tr><td><b>${esc(p.item_id ? p.items?.part_number : p.part_number || '')}</b>${p.item_id ? (p.items?.active === false ? ' <span class="tag">Inactive</span>' : '') : ' <span class="tag">Non-stock</span>'}</td><td>${esc(p.item_id ? p.items?.description : p.description)}</td>
          <td><input data-jq="${i}" value="${qf(p.qty)}" inputmode="decimal" style="width:80px" aria-label="Quantity"></td>
          <td class="num">${p.item_id ? `${money(p.items?.retail)} <span class="muted small">today</span>` : `<input data-jp="${i}" value="${Number(p.unit_price ?? 0).toFixed(2)}" inputmode="decimal" style="width:104px;text-align:right" aria-label="Price">`}</td>
          <td class="num"><button class="quiet danger icon-only" data-jpx="${i}" aria-label="Remove">${icon('trash')}</button></td></tr>`).join('')}</tbody></table></div>
        <div class="ft">Stocked parts go on at their price on the day you use the job.</div>` : '<p class="empty">No parts yet.</p>'}</section>
    <section class="panel"><div class="hd"><h2>Labor</h2><button class="quiet" id="jladd">${icon('plus')}Add labor</button></div>
      ${labor.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Labor</th><th class="num">Hours</th><th class="num">Rate</th><th class="num">Total</th><th></th></tr></thead><tbody>
        ${labor.map((l, i) => `<tr><td>${esc(l.description)}</td><td class="num">${h2(l.hours)}</td><td class="num">${l.rate === null ? `${money(shopRate)} <span class="muted small">shop rate</span>` : money(l.rate)}</td><td class="num">${money(Number(l.hours) * Number(l.rate ?? shopRate))}</td>
          <td class="num"><button class="quiet" data-jle="${i}">Edit</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No labor yet.</p>'}</section>
    <section class="panel"><div class="sumbox"><div><span>Parts</span><span>${money(j.parts)}</span></div><div><span>Labor</span><span>${money(j.labor)}</span></div><div class="t"><span>Price today, before tax</span><span>${money(j.total)}</span></div></div></section></div>`;
  const sv = $('#jsv');
  $$('#jform [name]').forEach(el => {
    el.onchange = guard(async () => {
      const v = el.name === 'name' ? el.value.trim() : blank(el.value);
      if (el.name === 'name' && !v) { toast('A saved job needs a name', 'err'); el.value = t.name; return; }
      await q(sb.from('job_templates').update({ [el.name]: v }).eq('id', id));
      t[el.name] = v;
      if (el.name === 'name') $('.ph h1').textContent = v;
      sv.textContent = 'Saved'; clearTimeout(sv._t); sv._t = setTimeout(() => { sv.textContent = ''; }, 1800);
    });
  });
  const nextSort = () => parts.length ? Math.max(...parts.map(p => p.sort)) + 1 : 0;
  $('#jpadd').onclick = guard(async () => {
    const it = await pickItem('Add a part to this job');
    if (!it) return;
    const ex = parts.find(p => p.item_id === it.id);
    if (ex) await q(sb.from('job_template_parts').update({ qty: Number(ex.qty) + 1 }).eq('id', ex.id));
    else await q(sb.from('job_template_parts').insert({ template_id: id, item_id: it.id, part_number: it.part_number, description: it.description || '', qty: 1, sort: nextSort() }));
    reload();
  });
  $('#jpns').onclick = () => {
    openDialog('Non-stock part', `<form id="jnsf"><div class="grid2"><div class="field"><label for="js1">Part number</label><input id="js1" name="part_number"></div><div class="field"><label for="js2">Description</label><input id="js2" name="description" required></div>
      <div class="field"><label for="js3">Quantity</label><input id="js3" name="qty" inputmode="decimal" value="1" required></div><div class="field"><label for="js4">Price each</label><input id="js4" name="price" inputmode="decimal" required></div></div>
      <button class="primary">Add to saved job</button></form>`);
    $('#jnsf', dlg).onsubmit = async e => {
      e.preventDefault();
      const v = fd(e.target), qn = num(v.qty), pr = num(v.price);
      if (!(qn > 0) || pr === null || pr < 0) { toast('Enter a quantity and a price', 'err'); return; }
      await busy(e.submitter, async () => {
        await q(sb.from('job_template_parts').insert({ template_id: id, part_number: blank(v.part_number), description: v.description, qty: qn, unit_price: r2(pr), sort: nextSort() }));
        closeDialog(); reload();
      });
    };
  };
  $$('[data-jq]').forEach(el => { el.onchange = guard(async () => { const n = num(el.value); if (!(n > 0)) { toast('Quantity has to be more than zero', 'err'); return; } await q(sb.from('job_template_parts').update({ qty: n }).eq('id', parts[+el.dataset.jq].id)); reload(); }); });
  $$('[data-jp]').forEach(el => { el.onchange = guard(async () => { const n = num(el.value); if (n === null || n < 0) return; await q(sb.from('job_template_parts').update({ unit_price: r2(n) }).eq('id', parts[+el.dataset.jp].id)); reload(); }); });
  $$('[data-jpx]').forEach(b => { b.onclick = guard(async () => { await q(sb.from('job_template_parts').delete().eq('id', parts[+b.dataset.jpx].id)); reload(); }); });
  const laborDlg = l => {
    const isNew = !l;
    openDialog(isNew ? 'Add labor' : 'Edit labor', `<form id="jlf"><div class="field"><label for="jl1">Description</label><textarea id="jl1" name="description" required>${esc(l?.description || t.name)}</textarea></div>
      <div class="grid2"><div class="field"><label for="jl2">Hours</label><input id="jl2" name="hours" inputmode="decimal" value="${l ? h2(l.hours) : ''}" required></div>
      <div class="field"><label for="jl3">Rate</label><input id="jl3" name="rate" inputmode="decimal" value="${l?.rate == null ? '' : Number(l.rate).toFixed(2)}" placeholder="Shop rate, ${money(shopRate)}"></div></div>
      <div class="row" style="margin-top:12px"><button class="primary">${isNew ? 'Add labor' : 'Save'}</button>${isNew ? '' : '<button type="button" class="quiet danger" id="jldel">Remove</button>'}</div></form>`);
    $('#jlf', dlg).onsubmit = async e => {
      e.preventDefault();
      const v = fd(e.target), hh = num(v.hours), rr = num(v.rate);
      if (!(hh > 0)) { toast('Enter the hours', 'err'); return; }
      if (rr !== null && rr < 0) { toast('Enter a rate, or leave it blank for the shop rate', 'err'); return; }
      const row = { description: v.description.trim(), hours: r2(hh), rate: rr === null ? null : r2(rr) };
      await busy(e.submitter, async () => {
        if (isNew) await q(sb.from('job_template_labor').insert({ ...row, template_id: id, sort: labor.length ? Math.max(...labor.map(x => x.sort)) + 1 : 0 }));
        else await q(sb.from('job_template_labor').update(row).eq('id', l.id));
        closeDialog(); reload();
      });
    };
    const d = $('#jldel', dlg); if (d) d.onclick = guard(async () => { await q(sb.from('job_template_labor').delete().eq('id', l.id)); closeDialog(); reload(); });
  };
  $('#jladd').onclick = () => laborDlg(null);
  $$('[data-jle]').forEach(b => { b.onclick = () => laborDlg(labor[+b.dataset.jle]); });
  $('#jdel').onclick = guard(async () => {
    if (!await confirmBox('Delete saved job', `Delete “${t.name}”? Work orders it was used on keep their parts and labor.`, 'Delete', true)) return;
    await q(sb.from('job_templates').delete().eq('id', id));
    ok('Saved job deleted');
    location.hash = 'jobs';
  });
}
async function applyJobDialog(woId, after) {
  const rows = await q(sb.from('job_templates').select(JOB_SEL).eq('active', true).order('name'));
  openDialog('Add a saved job', rows.length ? `<input id="ajq" placeholder="Search saved jobs" autocomplete="off" aria-label="Search saved jobs"><div id="ajl" style="margin-top:8px"></div>`
    : `<p class="empty" style="padding:8px 0">No saved jobs yet.</p><p class="small">Open a work order you’ve finished and choose Save as saved job, or make one on the <a href="#jobs">Saved jobs</a> page.</p>`, { wide: true });
  if (!rows.length) return;
  const draw = () => {
    const ws = words($('#ajq', dlg).value);
    const list = rows.filter(t => ws.every(w => t.name.toLowerCase().includes(w.toLowerCase())));
    $('#ajl', dlg).innerHTML = list.length ? `<table class="kvt"><tbody>${list.map(t => `<tr class="click" data-t="${t.id}"><td><b>${esc(t.name)}</b><br><span class="muted small">${esc(jobSummary(t))}</span></td><td class="num">${money(jobPrice(t).total)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No saved jobs match.</p>';
    $$('#ajl tr[data-t]', dlg).forEach(tr => {
      tr.onclick = guard(async () => {
        if (tr.dataset.busy) return;
        tr.dataset.busy = '1';
        const t = rows.find(x => x.id === Number(tr.dataset.t));
        const res = await q(sb.rpc('apply_job_template', { p_template_id: t.id, p_work_order_id: woId }));
        closeDialog();
        ok(`Added ${t.name}: ${res.parts} part line${res.parts === 1 ? '' : 's'}, ${res.labor} labor line${res.labor === 1 ? '' : 's'}`);
        await after();
      });
    });
  };
  $('#ajq', dlg).oninput = draw;
  if (finePointer()) $('#ajq', dlg).focus();
  draw();
}

/* ---------- Customers ---------- */
async function viewCustomers(_, token) {
  if (!live(token)) return;
  const f = store.get('custQ', '');
  main.innerHTML = `${ph('Customers', '', `<button class="primary" id="cadd">${icon('plus')}Add customer</button>`)}
    <section class="panel"><div class="hd"><input id="cq2" data-search placeholder="Search customers" value="${esc(f)}" autocomplete="off" aria-label="Search customers"></div><div id="clist">${skel()}</div></section>`;
  let t = 0;
  const load = async () => {
    const text = $('#cq2').value.trim();
    store.set('custQ', text);
    let qb = sb.from('customers').select('id, name, contact_name, phone, city, state, terms, active').order('name').limit(300);
    for (const w of words(text)) qb = qb.ilike('name', `%${w}%`);
    const rows = await q(qb);
    if (!live(token)) return;
    $('#clist').innerHTML = rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>City</th><th>Terms</th></tr></thead><tbody>
      ${rows.map(c => `<tr class="click" data-id="${c.id}"><td><b>${esc(c.name)}</b>${c.active ? '' : ' <span class="tag">Inactive</span>'}</td><td>${esc(c.contact_name || '')}</td><td>${esc(c.phone || '')}</td><td>${esc([c.city, c.state].filter(Boolean).join(', '))}</td><td>${esc(c.terms || '')}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon('customers')}${text ? '<b>No customers match</b>' : `<b>No customers yet</b>${isStaff() ? 'Add one, or bring in your QuickBooks customer list from Import.' : ''}`}</div>`;
    $$('#clist tr[data-id]').forEach(tr => { tr.onclick = () => { location.hash = 'customer-' + tr.dataset.id; }; });
  };
  $('#cq2').oninput = () => { clearTimeout(t); t = setTimeout(() => load().catch(fail), 300); };
  $('#cadd').onclick = () => customerDialog(null, c => { location.hash = 'customer-' + c.id; });
  await load();
}
// Billing address: prints in the Bill To box on invoices and statements
function billingFields(c = {}) {
  return `<fieldset class="addr"><legend>Billing address</legend>
    <div class="field"><label for="ba1">Street or PO box</label><textarea id="ba1" name="address" rows="2" style="min-height:64px" placeholder="Street, suite or PO box" autocomplete="street-address">${esc(c.address || '')}</textarea></div>
    <div class="addr3"><div class="field"><label for="ba2">City</label><input id="ba2" name="city" value="${esc(c.city || '')}" autocomplete="address-level2"></div>
      <div class="field"><label for="ba3">State</label><input id="ba3" name="state" value="${esc(c.state || '')}" maxlength="20" autocomplete="address-level1"></div>
      <div class="field"><label for="ba4">ZIP</label><input id="ba4" name="zip" inputmode="numeric" value="${esc(c.zip || '')}" autocomplete="postal-code"></div></div></fieldset>`;
}
function customerFields(c = {}) {
  return `<div class="grid2">
    <div class="field"><label for="f1">Name</label><input id="f1" name="name" value="${esc(c.name || '')}" required></div>
    <div class="field"><label for="f2">Contact person</label><input id="f2" name="contact_name" value="${esc(c.contact_name || '')}"></div>
    <div class="field"><label for="f3">Phone</label><input id="f3" name="phone" type="tel" value="${esc(c.phone || '')}"></div>
    <div class="field"><label for="f4">Email</label><input id="f4" name="email" type="email" value="${esc(c.email || '')}"></div></div>
    ${billingFields(c)}
    <div class="grid2"><div class="field"><label for="f9">Terms</label><input id="f9" name="terms" list="termlist" value="${esc(c.terms || '')}"><datalist id="termlist"><option value="Due on receipt"><option value="Net 15"><option value="Net 30"><option value="COD"></datalist></div></div>
    <div class="field"><label for="f10">Notes</label><textarea id="f10" name="notes">${esc(c.notes || '')}</textarea></div>
    <label class="check"><input type="checkbox" name="tax_exempt" ${c.tax_exempt ? 'checked' : ''}>Tax exempt</label>`;
}
const customerRow = f => { const v = fd(f); return { name: v.name, contact_name: blank(v.contact_name), phone: blank(v.phone), email: blank(v.email), address: blank(v.address), city: blank(v.city), state: blank(v.state), zip: blank(v.zip), terms: blank(v.terms), notes: blank(v.notes), tax_exempt: f.tax_exempt.checked }; };
function customerDialog(c, after) {
  openDialog(c ? 'Edit customer' : 'Add customer', `<form id="cf">${customerFields(c || {})}<div class="row" style="margin-top:12px"><button class="primary">Save customer</button></div></form>`, { wide: true });
  $('#cf', dlg).onsubmit = async e => {
    e.preventDefault();
    await busy(e.submitter, async () => {
      const row = customerRow(e.target);
      const saved = c ? await q(sb.from('customers').update(row).eq('id', c.id).select('*').single()) : await q(sb.from('customers').insert(row).select('*').single());
      closeDialog();
      ok('Customer saved');
      after(saved);
    });
  };
}
function unitDialog(customerId, u) {
  return new Promise(res => {
    let done = false;
    openDialog(u ? 'Edit unit' : 'New unit', `<form id="uf"><div class="grid3">
      <div class="field"><label for="u1">Unit number</label><input id="u1" name="unit_number" value="${esc(u?.unit_number || '')}"></div>
      <div class="field"><label for="u2">Year</label><input id="u2" name="year" inputmode="numeric" value="${u?.year ?? ''}"></div>
      <div class="field"><label for="u3">Make</label><input id="u3" name="make" value="${esc(u?.make || '')}"></div>
      <div class="field"><label for="u4">Model</label><input id="u4" name="model" value="${esc(u?.model || '')}"></div>
      <div class="field"><label for="u5">Plate</label><input id="u5" name="plate" value="${esc(u?.plate || '')}"></div></div>
      <div class="field"><label for="u6">VIN</label><input id="u6" name="vin" value="${esc(u?.vin || '')}" autocapitalize="characters" spellcheck="false" maxlength="17"></div>
      <div class="field"><label for="u7">Notes</label><textarea id="u7" name="notes">${esc(u?.notes || '')}</textarea></div>
      ${u ? `<label class="check"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}>Active</label>` : ''}
      <div class="row" style="margin-top:12px"><button class="primary">Save unit</button></div></form>`, { wide: true, onClose: () => { if (!done) res(null); } });
    $('#uf', dlg).onsubmit = async e => {
      e.preventDefault();
      const f = e.target, v = fd(f);
      const row = { unit_number: blank(v.unit_number), year: num(v.year), make: blank(v.make), model: blank(v.model), plate: blank(v.plate), vin: blank(v.vin)?.toUpperCase() ?? null, notes: blank(v.notes) };
      if (u) row.active = f.active.checked;
      await busy(e.submitter, async () => {
        const saved = u ? await q(sb.from('units').update(row).eq('id', u.id).select('*').single()) : await q(sb.from('units').insert({ ...row, customer_id: customerId }).select('*').single());
        done = true;
        closeDialog();
        ok('Unit saved');
        res(saved);
      });
    };
  });
}
async function viewCustomer(id, token) {
  const staff = isStaff();
  const [c, units, wos, invs, sos] = await Promise.all([
    q(sb.from('customers').select('*').eq('id', id).maybeSingle()),
    q(sb.from('units').select('*').eq('customer_id', id).order('unit_number')),
    q(sb.from('work_orders').select('id, status, kind, counter_sale, created_at, complaint, unit_id, units(unit_number, year, make, model), wo_parts(qty, unit_price), wo_labor(hours, rate)').eq('customer_id', id).order('id', { ascending: false }).limit(100)),
    staff ? q(sb.from('invoices').select('id, invoice_date, due_date, total, paid, balance, status, work_order_id').eq('customer_id', id).order('id', { ascending: false }).limit(200)) : Promise.resolve([]),
    staff ? q(sb.from('special_orders').select('*, vendors(name)').eq('customer_id', id).neq('status', 'cancelled').order('id', { ascending: false }).limit(50)) : Promise.resolve([]),
  ]);
  if (!live(token)) return;
  if (!c) { main.innerHTML = '<div class="panel"><div class="empty"><b>That customer wasn’t found</b><a href="#customers">Back to customers</a></div></div>'; return; }
  const addr = [c.address, [c.city, c.state].filter(Boolean).join(', '), c.zip].filter(Boolean).join(' ');
  const open = invs.filter(i => i.status === 'open');
  const owed = open.reduce((a, i) => a + Number(i.balance), 0), overdue = open.filter(i => invKey(i) === 'overdue').reduce((a, i) => a + Number(i.balance), 0);
  main.innerHTML = `${ph(esc(c.name), '', `<button id="cedit">Edit</button>${staff ? `<button id="cso">${icon('orders')}Special order</button>` : ''}<a class="btn" href="#new-est-${c.id}">${icon('estimate')}Estimate</a><a class="btn primary" href="#new-wo-${c.id}">${icon('plus')}New work order</a>`)}
    ${staff ? `<div class="kv"><div><span>Owes</span><b>${money(owed)}</b></div><div><span>Overdue</span><b class="${overdue > 0 ? 'neg' : ''}">${money(overdue)}</b></div><div><span>Open invoices</span><b>${open.length}</b></div><div><span>Terms</span><b>${esc(c.terms || 'Not set')}</b></div></div>` : ''}
    <div class="cols2">
      <section class="panel"><div class="hd"><h2>Contact</h2></div><div class="bd"><dl class="facts">
        ${c.contact_name ? `<dt>Contact</dt><dd>${esc(c.contact_name)}</dd>` : ''}${c.phone ? `<dt>Phone</dt><dd>${esc(c.phone)}</dd>` : ''}${c.email ? `<dt>Email</dt><dd>${esc(c.email)}</dd>` : ''}
        ${addr ? `<dt>Billing address</dt><dd>${custAddr(c)}</dd>` : ''}<dt>Terms</dt><dd>${esc(c.terms || 'Not set')}</dd><dt>Tax</dt><dd>${c.tax_exempt ? 'Exempt' : 'Taxable'}</dd></dl>
        ${c.notes ? `<p style="margin:14px 0 0">${esc(c.notes)}</p>` : ''}</div></section>
      <section class="panel"><div class="hd"><h2>Units</h2><button class="quiet" id="unew">${icon('plus')}New unit</button></div>
        ${units.length ? `<table class="stack"><thead><tr><th>Unit</th><th>Vehicle</th><th>VIN</th><th></th></tr></thead><tbody>
          ${units.map((u, i) => `<tr><td><b>${esc(u.unit_number || '')}</b>${u.active ? '' : ' <span class="tag">Inactive</span>'}</td><td>${esc([u.year, u.make, u.model].filter(Boolean).join(' '))}</td><td>${esc(u.vin || '')}</td><td class="num"><button class="quiet" data-u="${i}">Edit</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">No units yet.</p>'}</section></div>
    ${staff ? `<section class="panel"><div class="hd"><h2>Invoices</h2>${open.length ? `<button class="quiet" id="cstmt">${icon('print')}Print statement</button>` : ''}</div>${invs.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th>Work order</th><th class="num">Total</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>
      ${invs.map(i => `<tr class="click" data-inv="${i.id}"><td><b>#${i.id}</b></td><td class="nowrap">${fmtDate(i.invoice_date)}</td><td class="nowrap">${fmtDate(i.due_date)}</td><td>${i.work_order_id ? '#' + i.work_order_id : ''}</td><td class="num">${money(i.total)}</td><td class="num">${i.status === 'void' ? '' : money(i.balance)}</td><td>${invBadge(i)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No invoices yet.</p>'}</section>` : ''}
    ${sos.length ? `<section class="panel"><div class="hd"><h2>Special orders</h2><a class="btn quiet" href="#orders">${icon('orders')}Parts orders</a></div><div class="scroll"><table class="stack"><thead><tr><th>Part</th><th class="num">Qty</th><th>Vendor</th><th>Status</th><th>Expected</th></tr></thead><tbody>
      ${sos.map(o => `<tr class="click ${o.status === 'on_wo' ? 'gone' : ''}" data-so="${o.id}"><td><span class="strike"><b>${esc(o.part_number || '')}</b> ${esc(o.description)}</span></td><td class="num">${qf(o.qty)}</td><td>${esc(o.vendors?.name || '')}</td><td>${soBadge(o)}</td><td class="nowrap">${fmtDate(o.expected_date)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
    <section class="panel"><div class="hd"><h2>Work order history</h2></div>${wos.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Number</th><th>Opened</th><th>Unit</th><th>Complaint</th><th>Status</th><th class="num">Total</th></tr></thead><tbody>
      ${wos.map(w => `<tr class="click" data-wo="${w.id}"><td><b>#${w.id}</b></td><td class="nowrap">${fmtDate((w.created_at || '').slice(0, 10))}</td><td>${esc(unitLabel(w.units))}</td><td>${esc((w.complaint || '').slice(0, 80))}</td><td>${woBadge(w)}</td><td class="num">${money(woTotal(w))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No work orders yet.</p>'}</section>`;
  const reload = () => route();
  $('#cedit').onclick = () => customerDialog(c, reload);
  $('#unew').onclick = guard(async () => { if (await unitDialog(c.id, null)) reload(); });
  $$('[data-u]').forEach(b => { b.onclick = guard(async () => { if (await unitDialog(c.id, units[+b.dataset.u])) reload(); }); });
  $$('tr[data-wo]').forEach(tr => { tr.onclick = () => { location.hash = 'wo-' + tr.dataset.wo; }; });
  $$('tr[data-inv]').forEach(tr => { tr.onclick = () => { location.hash = 'invoice-' + tr.dataset.inv; }; });
  $$('tr[data-so]').forEach(tr => { tr.onclick = guard(() => soDialog(sos.find(o => String(o.id) === tr.dataset.so), {}, reload)); });
  const cs = $('#cso'); if (cs) cs.onclick = () => soDialog(null, { customer: c }, reload);
  const stm = $('#cstmt'); if (stm) stm.onclick = () => printStatement(c, open);
}

/* ---------- Employees (admin) ---------- */
async function viewEmployees(_, token) {
  await loadLookups();
  if (!live(token)) return;
  const ppl = state.people;
  main.innerHTML = `${ph('Employees', 'Each person signs in with their own username and password. An iPad stays signed in until they sign out.', `<button class="primary" id="eadd">${icon('plus')}Add employee</button>`)}
    <section class="panel"><div class="scroll"><table class="stack"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>On schedule</th><th>Login</th><th></th></tr></thead><tbody>
    ${ppl.map((p, i) => `<tr><td><b>${esc(p.full_name)}</b>${p.id === state.me.id ? ' <span class="tag">You</span>' : ''}</td><td>${esc(p.username)}</td><td>${ROLE[p.role]}</td><td>${p.on_schedule ? 'Yes' : 'No'}</td><td>${p.active ? 'Active' : '<span class="muted">Turned off</span>'}</td>
      <td class="num"><span class="row" style="justify-content:flex-end;flex-wrap:nowrap"><button class="quiet" data-e="${i}">Edit</button><button class="quiet" data-pw="${i}">Reset password</button></span></td></tr>`).join('')}</tbody></table></div></section>
    <section class="panel"><div class="hd"><h2>What each role can do</h2></div><div class="bd"><dl class="facts">
      <dt>Admin</dt><dd>Everything, including employees and shop settings.</dd>
      <dt>Office</dt><dd>Sees costs and margins, edits parts and customers, imports, adjusts counts, edits invoiced work orders.</dd>
      <dt>Tech</dt><dd>Works work orders, scans parts on and off, receives stock, uses the schedule. Never sees cost.</dd></dl></div></section>`;
  $('#eadd').onclick = () => {
    openDialog('Add employee', `<form id="ef"><div class="grid2">
      <div class="field"><label for="ea">Full name</label><input id="ea" name="full_name" required></div>
      <div class="field"><label for="eb">Username</label><input id="eb" name="username" autocapitalize="none" spellcheck="false" required placeholder="First name, no spaces"></div>
      <div class="field"><label for="ec">Role</label><select id="ec" name="role"><option value="tech">Tech</option><option value="office">Office</option><option value="admin">Admin</option></select></div>
      <div class="field"><label for="ed">Starting password, 8 or more characters</label><input id="ed" name="password" minlength="8" required autocomplete="new-password"></div></div>
      <label class="check"><input type="checkbox" name="on_schedule" checked>Show on the schedule board</label>
      <p class="muted small">They can change their password under Account.</p><button class="primary">Create login</button></form>`);
    $('#ec', dlg).onchange = e => { $('[name=on_schedule]', dlg).checked = e.target.value !== 'office'; };
    $('#ef', dlg).onsubmit = async e => {
      e.preventDefault();
      const f = e.target, v = fd(f);
      await busy(e.submitter, async () => {
        await employeesFn({ action: 'create', full_name: v.full_name, username: v.username.toLowerCase(), role: v.role, password: v.password, on_schedule: f.on_schedule.checked });
        closeDialog();
        ok(`Login created for ${v.full_name}`);
        route();
      });
    };
  };
  $$('[data-e]').forEach(b => {
    b.onclick = () => {
      const p = ppl[+b.dataset.e];
      openDialog(`Edit ${p.full_name}`, `<form id="ef2"><div class="field"><label for="eg">Full name</label><input id="eg" name="full_name" value="${esc(p.full_name)}" required></div>
        <div class="field"><label for="eh">Role</label><select id="eh" name="role">${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${k === p.role ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <label class="check"><input type="checkbox" name="on_schedule" ${p.on_schedule ? 'checked' : ''}>Show on the schedule board</label>
        <label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}>Login is active (turn off when someone leaves)</label>
        <div class="row" style="margin-top:12px"><button class="primary">Save</button></div></form>`);
      $('#ef2', dlg).onsubmit = async e => {
        e.preventDefault();
        const f = e.target, v = fd(f);
        await busy(e.submitter, async () => {
          await employeesFn({ action: 'update', user_id: p.id, full_name: v.full_name, role: v.role, active: f.active.checked, on_schedule: f.on_schedule.checked });
          closeDialog();
          ok('Employee saved');
          route();
        });
      };
    };
  });
  $$('[data-pw]').forEach(b => {
    b.onclick = () => {
      const p = ppl[+b.dataset.pw];
      openDialog(`New password for ${p.full_name}`, `<form id="pf"><div class="field"><label for="ei">New password, 8 or more characters</label><input id="ei" name="password" minlength="8" required autocomplete="new-password"></div><button class="primary">Set password</button></form>`);
      $('#pf', dlg).onsubmit = async e => {
        e.preventDefault();
        const v = fd(e.target);
        await busy(e.submitter, async () => {
          await employeesFn({ action: 'set_password', user_id: p.id, password: v.password });
          closeDialog();
          ok('Password set');
        });
      };
    };
  });
}

/* ---------- Import from QuickBooks Desktop ---------- */
const ITEM_FIELDS = [
  ['part_number', 'Part number or item name', ['item', 'item name', 'name', 'part number', 'part #', 'part no', 'part', 'sku', 'item number', 'item #']],
  ['description', 'Description', ['description', 'sales description', 'sales desc', 'desc', 'purchase description']],
  ['purchase_description', 'Purchase description, used when Description is blank', ['purchase description', 'purchase desc']],
  ['cost', 'Cost', ['cost', 'purchase cost', 'avg cost', 'average cost', 'unit cost']],
  ['retail', 'Retail price', ['price', 'sales price', 'rate', 'retail', 'list price']],
  ['qty', 'On hand', ['quantity on hand', 'qty on hand', 'on hand', 'quantity', 'qty']],
  ['reorder_point', 'Reorder point', ['reorder pt (min)', 'reorder point (min)', 'reorder point', 'reorder pt', 'min']],
  ['vendor', 'Preferred vendor', ['preferred vendor', 'vendor']],
  ['bin', 'Bin or location', ['bin', 'location', 'bin location', 'site']],
  ['barcode', 'Barcode or UPC', ['barcode', 'bar code', 'upc', 'ean']],
  ['category', 'Category', ['category', 'group', 'class']],
  ['tax', 'Sales tax code', ['sales tax code', 'tax code', 'taxable']],
  ['type', 'Item type', ['type', 'item type']],
  ['active', 'Active status', ['active status', 'active', 'status']],
];
const CUST_FIELDS = [
  ['name', 'Customer name', ['customer', 'company', 'company name', 'name', 'customer name', 'display name']],
  ['contact_name', 'Contact', ['contact', 'primary contact', 'contact name', 'full name']],
  ['first', 'First name', ['first name', 'first']],
  ['last', 'Last name', ['last name', 'last']],
  ['phone', 'Phone', ['main phone', 'phone', 'work phone', 'mobile', 'phone number']],
  ['email', 'Email', ['main email', 'email', 'e-mail', 'email address']],
  ['address', 'Street', ['bill to street1', 'billing street', 'street', 'address', 'bill to 2', 'billing address 1', 'bill to 1']],
  ['city', 'City', ['bill to city', 'billing city', 'city']],
  ['state', 'State', ['bill to state', 'billing state', 'state']],
  ['zip', 'ZIP', ['bill to zip', 'billing zip', 'zip', 'zip code', 'postal code']],
  ['terms', 'Terms', ['terms']],
  ['notes', 'Notes', ['note', 'notes']],
  ['active', 'Active status', ['active status', 'active', 'status']],
];
function guessMap(fields, headers) {
  const used = new Set(), map = {};
  const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
  for (const [key, , aliases] of fields) {
    for (const a of aliases) {
      const h = headers.find(x => norm(x) === a && !used.has(x));
      if (h) { map[key] = h; used.add(h); break; }
    }
  }
  return map;
}
async function viewImport(_, token) {
  if (!live(token)) return;
  main.innerHTML = `${ph('Import from QuickBooks', 'Bring in your parts and customers once. Running an import again updates parts with the same part number and skips customers you already have.')}
    <div class="cols2">
      <section class="panel"><div class="hd"><h2>Parts</h2></div><div class="bd"><ol class="steps"><li>In QuickBooks Desktop open Lists, then Item List.</li><li>Choose Excel, then Export all items.</li><li>Pick “Create a comma separated values (.csv) file” and save it.</li><li>Choose that file here.</li></ol>
        <input type="file" id="fitems" accept=".csv,text/csv" aria-label="Item list file"></div></section>
      <section class="panel"><div class="hd"><h2>Customers</h2></div><div class="bd"><ol class="steps"><li>Open the Customer Center.</li><li>Choose Excel, then Export Customer List.</li><li>Pick “Create a comma separated values (.csv) file” and save it.</li><li>Choose that file here.</li></ol>
        <input type="file" id="fcust" accept=".csv,text/csv" aria-label="Customer list file"></div></section></div>
    <h2 class="sech">What’s still owed, on the day you switch</h2>
    <p class="small" style="margin:-4px 0 12px;max-width:70ch">Do these last, after the final payment and bill are entered in QuickBooks. Each unpaid invoice comes over as one line with its open balance and keeps its QuickBooks number. Running one again skips anything already brought over.</p>
    <div class="cols2">
      <section class="panel"><div class="hd"><h2>Unpaid customer invoices</h2></div><div class="bd"><ol class="steps"><li>Open Reports, then Customers &amp; Receivables, then A/R Aging Detail.</li><li>Set the date to today.</li><li>Choose Excel, then Create New Worksheet, and pick “Create a comma separated values (.csv) file”.</li><li>Choose that file here.</li></ol>
        <input type="file" id="fopeninv" accept=".csv,text/csv" aria-label="A/R aging detail file"></div></section>
      <section class="panel"><div class="hd"><h2>Unpaid vendor bills</h2></div><div class="bd"><ol class="steps"><li>Open Reports, then Vendors &amp; Payables, then A/P Aging Detail.</li><li>Set the date to today.</li><li>Choose Excel, then Create New Worksheet, and pick “Create a comma separated values (.csv) file”.</li><li>Choose that file here.</li></ol>
        <input type="file" id="fopenbill" accept=".csv,text/csv" aria-label="A/P aging detail file"></div></section></div>
    <div id="imp"></div>`;
  $('#fitems').onchange = e => { const f = e.target.files[0]; if (f) parseCsv(f, 'items').catch(fail); };
  $('#fcust').onchange = e => { const f = e.target.files[0]; if (f) parseCsv(f, 'customers').catch(fail); };
  $('#fopeninv').onchange = e => { const f = e.target.files[0]; if (f) parseOpen(f, 'invoices').catch(fail); };
  $('#fopenbill').onchange = e => { const f = e.target.files[0]; if (f) parseOpen(f, 'bills').catch(fail); };
}

/* Open balances from QuickBooks aging reports */
const OPEN_FIELDS = {
  invoices: [
    ['type', 'Type', ['type', 'transaction type']],
    ['name', 'Customer', ['name', 'customer', 'customer:job', 'customer name', 'customer full name', 'source name']],
    ['number', 'Invoice number', ['num', 'no.', 'number', 'invoice #', 'invoice no', 'invoice no.', 'invoice number', 'ref no.', 'ref #']],
    ['date', 'Date', ['date', 'invoice date', 'txn date', 'transaction date']],
    ['due', 'Due date', ['due date', 'due']],
    ['terms', 'Terms', ['terms']],
    ['po', 'P.O. number', ['p. o. #', 'p.o. #', 'po #', 'po number', 'p.o. no.', 'p.o.', 'po']],
    ['balance', 'Open balance', ['open balance', 'balance', 'amount due', 'open bal', 'balance due']],
  ],
  bills: [
    ['type', 'Type', ['type', 'transaction type']],
    ['name', 'Vendor', ['name', 'vendor', 'vendor name', 'source name']],
    ['number', 'Bill number', ['num', 'ref no.', 'ref #', 'no.', 'bill no', 'bill no.', 'bill #', 'number', 'invoice #']],
    ['date', 'Date', ['date', 'bill date', 'txn date', 'transaction date']],
    ['due', 'Due date', ['due date', 'due']],
    ['balance', 'Open balance', ['open balance', 'balance', 'amount due', 'open bal', 'balance due']],
  ],
};
const qbDate = s => {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return '';
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return `${y}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
};
const qbMoney = s => { const t = String(s ?? '').trim(); if (!t) return null; const neg = /^\(.*\)$/.test(t) || /^-/.test(t); const n = num(t.replace(/[^0-9.]/g, '')); return n === null ? null : neg ? -n : n; };
async function parseOpen(file, kind) {
  await loadScript(LIB.csv, 'the spreadsheet reader');
  window.Papa.parse(file, {
    header: false, skipEmptyLines: 'greedy',
    complete: res => {
      const raw = res.data.map(r => r.map(c => String(c ?? '').trim()));
      const norm = c => c.toLowerCase().replace(/\s+/g, ' ');
      let hi = raw.slice(0, 20).findIndex(r => r.some(c => /^(num|no\.?|number|ref no\.?|invoice #|bill no\.?)$/.test(norm(c))) && r.some(c => /balance|amount/.test(norm(c))));
      if (hi < 0) hi = 0;
      const seen = {};
      const headers = raw[hi].map(h => { if (!h) return ''; seen[h] = (seen[h] || 0) + 1; return seen[h] > 1 ? `${h} ${seen[h]}` : h; });
      const data = raw.slice(hi + 1).map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']).filter(([h]) => h)));
      const hs = headers.filter(Boolean);
      if (!data.length || !hs.length) { toast('That file has no rows', 'err'); return; }
      openImportScreen(kind, data, hs);
    },
    error: err => fail(err),
  });
}
function openImportScreen(kind, data, headers) {
  const inv = kind === 'invoices', fields = OPEN_FIELDS[kind];
  const map = guessMap(fields, headers);
  const box = $('#imp');
  const val = (r, k) => map[k] ? String(r[map[k]] ?? '').trim() : '';
  const types = () => {
    if (!map.type) return [];
    const counts = {};
    for (const r of data) { const t = val(r, 'type'); if (t && qbMoney(val(r, 'balance'))) counts[t] = (counts[t] || 0) + 1; }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  };
  const wanted = t => inv ? /invoice/i.test(t) : /bill|credit/i.test(t);
  const rows = () => {
    const tlist = types();
    const allowed = new Set(tlist.filter((_, i) => $(`[data-type="${i}"]`, box)?.checked).map(([t]) => t));
    const useParent = $('#parent', box)?.checked;
    const out = [];
    for (const r of data) {
      let name = val(r, 'name');
      const bal = qbMoney(val(r, 'balance'));
      if (!name || !bal || /^total\b/i.test(name)) continue;
      if (tlist.length && !allowed.has(val(r, 'type'))) continue;
      if (inv && !val(r, 'number')) continue;
      if (useParent && name.includes(':')) name = name.split(':')[0].trim();
      out.push({ [inv ? 'customer' : 'vendor']: name, number: val(r, 'number'), date: qbDate(val(r, 'date')), due: qbDate(val(r, 'due')), terms: val(r, 'terms'), po: val(r, 'po'), balance: bal });
    }
    return out;
  };
  const preview = () => {
    const list = rows(), credits = inv ? list.filter(r => r.balance < 0).length : 0;
    const total = list.reduce((a, r) => a + r.balance, 0);
    $('#prev', box).innerHTML = `<p class="small"><b>${qf(list.length)}</b> ${inv ? 'invoices' : 'bills'} totaling <b>${money(total)}</b>.${credits ? ` ${credits} credit${credits === 1 ? '' : 's'} with a negative balance will be left out; enter those by hand.` : ''} The first 8:</p>
      <div class="scroll"><table><thead><tr><th>${inv ? 'Customer' : 'Vendor'}</th><th>Number</th><th>Date</th><th>Due</th><th class="num">Open balance</th></tr></thead><tbody>
      ${list.slice(0, 8).map(r => `<tr><td>${esc(r.customer || r.vendor)}</td><td>${esc(r.number)}</td><td>${fmtDate(r.date)}</td><td>${fmtDate(r.due)}</td><td class="num">${money(r.balance)}</td></tr>`).join('')}</tbody></table></div>`;
  };
  const runImport = async () => {
    const list = rows();
    if (!list.length) { toast('Nothing to bring over with these settings', 'err'); return; }
    if (!map.name || !map.balance) { toast(`Choose the ${inv ? 'customer' : 'vendor'} and open balance columns`, 'err'); return; }
    const total = list.reduce((a, r) => a + r.balance, 0);
    if (!await confirmBox('Bring over balances', `Bring over ${qf(list.length)} unpaid ${inv ? 'invoices' : 'bills'} totaling ${money(total)}?`, 'Bring them over')) return;
    const btn = $('#go', box), prog = $('#prog', box);
    btn.disabled = true;
    let added = 0, skipped = 0, made = 0, next = null;
    try {
      for (let i = 0; i < list.length; i += 200) {
        const res = await q(sb.rpc(inv ? 'import_open_invoices' : 'import_open_bills', { p_rows: list.slice(i, i + 200) }));
        added += res.added || 0; skipped += (res.skipped || 0) + (res.credits || 0); made += (res.customers_added ?? res.vendors_added) || 0; next = res.next_invoice ?? next;
        prog.textContent = `${qf(Math.min(i + 200, list.length))} of ${qf(list.length)}`;
      }
      prog.textContent = `Brought over ${qf(added)} ${inv ? 'invoices' : 'bills'}.${skipped ? ` Skipped ${qf(skipped)} already here or not usable.` : ''}${made ? ` Added ${qf(made)} new ${inv ? 'customers' : 'vendors'}.` : ''}${inv && next ? ` New invoices start at #${next}.` : ''}`;
      ok('Balances brought over');
      if (!inv) await loadLookups();
    } finally { btn.disabled = false; }
  };
  const draw = () => {
    const tlist = types();
    const anyWanted = tlist.some(([t]) => wanted(t));
    const colons = map.name && data.some(r => val(r, 'name').includes(':'));
    box.innerHTML = `<section class="panel"><div class="hd"><h2>${inv ? 'Unpaid customer invoices' : 'Unpaid vendor bills'}, ${qf(data.length)} rows in the file</h2></div><div class="bd">
      <h3>Columns</h3><p class="muted small">Check each match. Rows without ${inv ? 'a customer, an invoice number' : 'a vendor'} and a balance, like headings and totals, are left out.</p>
      <div class="grid3">${fields.map(([key, label]) => `<div class="field"><label for="o-${key}">${esc(label)}</label><select id="o-${key}" data-k="${key}"><option value="">Skip</option>${headers.map(h => `<option ${map[key] === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>`).join('')}</div>
      ${tlist.length ? `<h3>Kinds to bring over</h3><div class="row">${tlist.map(([t, n], i) => `<label class="check"><input type="checkbox" data-type="${i}" ${(!anyWanted || wanted(t)) ? 'checked' : ''}>${esc(t)} (${n})</label>`).join('')}</div>` : ''}
      ${colons ? `<label class="check"><input type="checkbox" id="parent" checked>Use the ${inv ? 'customer' : 'vendor'} name before the colon (QuickBooks shows jobs as Customer:Job)</label>` : ''}
      <h3 style="margin-top:14px">Preview</h3><div id="prev"></div></div>
      <div class="ft"><span class="row"><button class="primary" id="go">Bring them over</button><span id="prog"></span></span></div></section>`;
    $$('select[data-k]', box).forEach(sel => { sel.onchange = () => { if (sel.value) map[sel.dataset.k] = sel.value; else delete map[sel.dataset.k]; draw(); }; });
    $$('input[type=checkbox]', box).forEach(c => { c.onchange = preview; });
    $('#go', box).onclick = guard(runImport);
    preview();
  };
  draw();
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function parseCsv(file, kind) {
  await loadScript(LIB.csv, 'the spreadsheet reader');
  window.Papa.parse(file, {
    header: true, skipEmptyLines: 'greedy', transformHeader: h => String(h).trim(),
    complete: res => {
      const headers = (res.meta.fields || []).filter(h => h !== '');
      if (!res.data.length || !headers.length) { toast('That file has no rows', 'err'); return; }
      importScreen(kind, res.data, headers);
    },
    error: err => fail(err),
  });
}
function importScreen(kind, data, headers) {
  const fields = kind === 'items' ? ITEM_FIELDS : CUST_FIELDS;
  const map = guessMap(fields, headers);
  const box = $('#imp');
  const types = () => {
    const c = map.type;
    if (!c) return [];
    const counts = {};
    for (const r of data) { const t = String(r[c] ?? '').trim() || '(blank)'; counts[t] = (counts[t] || 0) + 1; }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  };
  const defaultType = t => /inventory part|non-inventory part|inventory assembly|^part$|^parts$/i.test(t);
  const val = (r, k) => map[k] ? String(r[map[k]] ?? '').trim() : '';
  const rows = () => {
    const tlist = types();
    const allowed = new Set(tlist.filter((_, i) => $(`[data-type="${i}"]`, box)?.checked).map(([t]) => t));
    const skipInactive = $('#skipinactive', box)?.checked;
    const out = [];
    for (const r of data) {
      if (skipInactive && /not|inactive|no/i.test(val(r, 'active'))) continue;
      if (kind === 'items') {
        if (tlist.length && !allowed.has(val(r, 'type') || '(blank)')) continue;
        let pn = val(r, 'part_number'), cat = val(r, 'category');
        if (!pn) continue;
        if ($('#splitc', box)?.checked && pn.includes(':')) { const seg = pn.split(':').map(s => s.trim()).filter(Boolean); pn = seg.pop(); if (!cat) cat = seg.join(' / '); }
        const tax = val(r, 'tax');
        out.push({
          part_number: pn, description: val(r, 'description') || val(r, 'purchase_description'), category: cat || null,
          cost: num(val(r, 'cost')), retail: num(val(r, 'retail')), qty: map.qty ? num(val(r, 'qty')) : null,
          reorder_point: num(val(r, 'reorder_point')), vendor: val(r, 'vendor') || null, bin: val(r, 'bin') || null,
          barcode: val(r, 'barcode') || null, taxable: tax ? !/^non|^no|exempt|false/i.test(tax) : null,
        });
      } else {
        const name = val(r, 'name');
        if (!name) continue;
        if ($('#skipjobs', box)?.checked && name.includes(':')) continue;
        out.push({
          name, contact_name: val(r, 'contact_name') || [val(r, 'first'), val(r, 'last')].filter(Boolean).join(' ') || null,
          phone: val(r, 'phone') || null, email: val(r, 'email') || null, address: val(r, 'address') || null, city: val(r, 'city') || null,
          state: val(r, 'state') || null, zip: val(r, 'zip') || null, terms: val(r, 'terms') || null, notes: val(r, 'notes') || null,
        });
      }
    }
    return out;
  };
  const preview = () => {
    const list = rows();
    const cols = kind === 'items'
      ? [['part_number', 'Part number'], ['description', 'Description'], ['category', 'Category'], ['cost', 'Cost', money], ['retail', 'Retail', money], ['qty', 'On hand', v => v === null ? '' : qf(v)], ['vendor', 'Vendor']]
      : [['name', 'Name'], ['contact_name', 'Contact'], ['phone', 'Phone'], ['email', 'Email'], ['city', 'City'], ['state', 'State'], ['terms', 'Terms']];
    $('#prev', box).innerHTML = `<p class="small"><b>${qf(list.length)}</b> ${kind === 'items' ? 'parts' : 'customers'} will be imported. The first 8:</p><div class="scroll"><table><thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>
      ${list.slice(0, 8).map(r => `<tr>${cols.map(([k, , f]) => `<td>${esc(f ? f(r[k]) : (r[k] ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  };
  const runImport = async () => {
    const list = rows();
    if (!list.length) { toast('Nothing to import with these settings', 'err'); return; }
    if (kind === 'items' && !map.part_number) { toast('Choose the part number column', 'err'); return; }
    if (!await confirmBox('Import', `Import ${qf(list.length)} ${kind === 'items' ? 'parts' : 'customers'}?`, 'Import')) return;
    const btn = $('#go', box), prog = $('#prog', box);
    btn.disabled = true;
    let a = 0, b = 0;
    try {
      for (let i = 0; i < list.length; i += 250) {
        const chunk = list.slice(i, i + 250);
        const res = await q(sb.rpc(kind === 'items' ? 'import_items' : 'import_customers', { p_rows: chunk }));
        a += res.inserted || 0;
        b += (kind === 'items' ? res.updated : res.skipped) || 0;
        prog.textContent = `${qf(Math.min(i + 250, list.length))} of ${qf(list.length)}`;
      }
      prog.textContent = kind === 'items' ? `Imported ${qf(a)} new parts and updated ${qf(b)}.` : `Imported ${qf(a)} new customers. ${qf(b)} were already here.`;
      ok('Import finished');
      if (kind === 'items') await loadLookups();
    } finally { btn.disabled = false; }
  };
  const draw = () => {
    const tlist = types();
    const anyDefault = tlist.some(([t]) => defaultType(t));
    const hasColons = kind === 'items' && map.part_number && data.some(r => String(r[map.part_number] ?? '').includes(':'));
    box.innerHTML = `<section class="panel"><div class="hd"><h2>${kind === 'items' ? 'Parts' : 'Customers'} file, ${qf(data.length)} rows</h2></div><div class="bd">
      <h3>Columns</h3><p class="muted small">Check each match. Choose Skip to leave a column out.</p>
      <div class="grid3">${fields.map(([key, label]) => `<div class="field"><label for="m-${key}">${esc(label)}</label><select id="m-${key}" data-k="${key}"><option value="">Skip</option>${headers.map(h => `<option ${map[key] === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>`).join('')}</div>
      ${tlist.length ? `<h3>Item types to bring in</h3><div class="row">${tlist.map(([t, n], i) => `<label class="check"><input type="checkbox" data-type="${i}" ${(!anyDefault || defaultType(t)) ? 'checked' : ''}>${esc(t)} (${n})</label>`).join('')}</div>` : ''}
      ${map.active ? '<label class="check"><input type="checkbox" id="skipinactive" checked>Skip inactive</label>' : ''}
      ${hasColons ? '<label class="check"><input type="checkbox" id="splitc" checked>Split names like Filters:Oil:LF9009 into part number LF9009, category Filters / Oil</label>' : ''}
      ${kind === 'customers' ? '<label class="check"><input type="checkbox" id="skipjobs" checked>Skip jobs (names like Customer:Job)</label>' : ''}
      <h3 style="margin-top:14px">Preview</h3><div id="prev"></div></div>
      <div class="ft"><span class="row"><button class="primary" id="go">Import</button><span id="prog"></span></span></div></section>`;
    $$('select[data-k]', box).forEach(s => { s.onchange = () => { if (s.value) map[s.dataset.k] = s.value; else delete map[s.dataset.k]; draw(); }; });
    $$('input[type=checkbox]', box).forEach(c => { c.onchange = preview; });
    $('#go', box).onclick = guard(runImport);
    preview();
  };
  draw();
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- Account and shop settings ---------- */
async function viewAccount(_, token) {
  const nums = isAdmin() ? await q(sb.rpc('next_numbers')) : null;
  if (!live(token)) return;
  const size = store.get('labelSize', '2.25x1.25');
  const s = state.settings;
  main.innerHTML = `${ph('Account', '', `<button id="out">${icon('logout')}Sign out</button>`)}
    <div class="cols2">
      <section class="panel"><div class="hd"><h2>${esc(state.me.full_name)}</h2><span class="muted">${esc(state.me.username)}, ${ROLE[state.me.role]}</span></div>
        <form id="pwf"><div class="bd"><div class="field"><label for="a1">New password, 8 or more characters</label><input id="a1" name="p1" type="password" minlength="8" required autocomplete="new-password"></div>
        <div class="field" style="margin:0"><label for="a2">New password again</label><input id="a2" name="p2" type="password" minlength="8" required autocomplete="new-password"></div></div>
        <div class="ft"><button class="primary">Change password</button></div></form></section>
      <section class="panel"><div class="hd"><h2>This device</h2></div><div class="bd">
        <div class="field"><label for="a3">Label printer</label><select id="a3">${Object.entries(LABELS).map(([k, v]) => `<option value="${k}" ${k === size ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
        ${isStaff() ? `<div class="field"><label for="a4">${matrix().length ? 'Markup % for new parts priced by hand' : 'Default markup % for new parts'}</label><input id="a4" inputmode="decimal" value="${esc(store.get('defaultMarkup', 40))}"></div>
        <label>Line up checks on this printer, in inches</label><div class="grid2" style="margin-bottom:4px">
          <div class="field"><label for="a10" class="muted" style="font-weight:500">Move right (use a minus to move left)</label><input id="a10" inputmode="decimal" value="${esc(store.get('checkDx', 0))}"></div>
          <div class="field"><label for="a11" class="muted" style="font-weight:500">Move down (use a minus to move up)</label><input id="a11" inputmode="decimal" value="${esc(store.get('checkDy', 0))}"></div></div>
        <p style="margin:0 0 14px"><button type="button" id="testchk">${icon('print')}Print a test check on plain paper</button></p>` : ''}
        <p class="small" style="margin:0">On an iPad or iPhone, open this site in Safari, tap Share, then Add to Home Screen. It opens full screen like an app.</p></div></section></div>
    ${isAdmin() ? `<form class="panel" id="shopf"><div class="hd"><h2>Shop settings</h2></div><div class="bd"><div class="grid2">
      <div class="field"><label for="a5">Shop name on printouts</label><input id="a5" name="shop_name" value="${esc(s.shop_name)}" required></div>
      <div class="field"><label for="a6">Hours a tech works in a day</label><input id="a6" name="day_hours" inputmode="decimal" value="${esc(s.day_hours)}" required></div>
      <div class="field"><label for="a7">Shop labor rate, per hour</label><input id="a7" name="labor_rate" inputmode="decimal" value="${esc(Number(s.labor_rate || 0).toFixed(2))}"></div>
      <div class="field"><label for="a8">Payroll week starts on</label><select id="a8" name="week_start">${DOW.map((d, i) => `<option value="${i + 1}" ${Number(s.week_start || 1) === i + 1 ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
      <div class="field"><label for="a9">Overtime after this many hours a week</label><input id="a9" name="ot_after" inputmode="decimal" value="${esc(s.ot_after ?? 40)}"></div></div>
      <label>Days the shop is open</label><div class="row">${DOW.map((d, i) => `<label class="check" style="margin-right:10px"><input type="checkbox" name="wd" value="${i + 1}" ${s.work_days.includes(i + 1) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
      <div class="ft"><button class="primary">Save shop settings</button></div></form>
    <form class="panel" id="invf"><div class="hd"><h2>Invoices and sales tax</h2></div><div class="bd"><div class="grid2">
      <div class="field"><label for="b1">Sales tax rate, %</label><input id="b1" name="tax_rate" inputmode="decimal" value="${esc(Number(s.tax_rate || 0))}"></div>
      <div class="field"><label for="b2">Time zone</label><select id="b2" name="time_zone">${[['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'], ['America/Los_Angeles', 'Pacific']].map(([k, v]) => `<option value="${k}" ${k === (s.time_zone || 'America/Chicago') ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label for="b3">Shop phone</label><input id="b3" name="shop_phone" type="tel" value="${esc(s.shop_phone || '')}"></div>
      <div class="field"><label for="b4">Shop address, as it prints on invoices</label><textarea id="b4" name="shop_address" style="min-height:64px">${esc(s.shop_address || '')}</textarea></div></div>
      <div class="field"><label for="b5">Note at the bottom of every invoice</label><textarea id="b5" name="invoice_note" placeholder="Thank you for your business. Payment due per terms.">${esc(s.invoice_note || '')}</textarea></div>
      <label class="check"><input type="checkbox" name="labor_taxable" ${s.labor_taxable ? 'checked' : ''}>Charge sales tax on labor by default</label>
      <p class="small muted" style="margin:6px 0 0">Ask your accountant which rate applies and whether labor is taxed for your kind of work. Parts follow each part’s Taxable box. Tax-exempt customers are never charged.</p></div>
      <div class="ft"><button class="primary">Save invoice settings</button></div></form>
    <form class="panel" id="numf"><div class="hd"><h2>Numbering</h2></div><div class="bd"><div class="grid3">
      <div class="field"><label for="c1n">Next invoice number</label><input id="c1n" name="invoice" inputmode="numeric" value="${nums?.invoice ?? ''}"></div>
      <div class="field"><label for="c2n">Next work order number</label><input id="c2n" name="work_order" inputmode="numeric" value="${nums?.work_order ?? ''}"></div>
      <div class="field"><label for="c3n">Next purchase order number</label><input id="c3n" name="purchase_order" inputmode="numeric" value="${nums?.purchase_order ?? ''}"></div>
      <div class="field"><label for="c4n">Next check number</label><input id="c4n" name="next_check" inputmode="numeric" value="${esc(s.next_check ?? '')}" placeholder="From your check paper"></div></div>
      <p class="small muted" style="margin:0">To pick up where QuickBooks left off, set the next invoice number one past your last QuickBooks invoice. Numbers can only go up.</p></div>
      <div class="ft"><button class="primary">Save numbering</button></div></form>
    <form class="panel" id="mxf"><div class="hd"><h2>Markup chart</h2></div><div class="bd" id="mxbox"></div>
      <div class="ft"><span class="row"><button class="primary">Save chart</button><button type="button" id="mxrep">Reprice parts</button></span></div></form>
    <section class="panel" id="bkp"><div class="hd"><h2>Backups</h2></div><div class="bd">${skel()}</div></section>` : ''}`;
  $('#out').onclick = guard(async () => { await sb.auth.signOut(); });
  $('#a3').onchange = e => { store.set('labelSize', e.target.value); ok('Label printer saved on this device'); };
  const a4 = $('#a4'); if (a4) a4.onchange = e => { const n = num(e.target.value); if (n !== null) { store.set('defaultMarkup', n); ok('Default markup saved on this device'); } };
  for (const [id, key] of [['#a10', 'checkDx'], ['#a11', 'checkDy']]) {
    const el = $(id);
    if (el) el.onchange = () => { const n = num(el.value) ?? 0; if (Math.abs(n) > 1) { toast('Keep the nudge under 1 inch', 'err'); return; } store.set(key, n); ok('Check position saved on this device'); };
  }
  const tc = $('#testchk'); if (tc) tc.onclick = printTestCheck;
  $('#pwf').onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    if (v.p1 !== v.p2) { toast('The two passwords don’t match', 'err'); return; }
    await busy(e.submitter, async () => {
      const { error } = await sb.auth.updateUser({ password: v.p1 });
      if (error) throw error;
      e.target.reset();
      ok('Password changed');
    });
  };
  const sf = $('#shopf');
  if (sf) sf.onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = fd(f);
    const wd = $$('[name=wd]', f).filter(c => c.checked).map(c => Number(c.value));
    const dh = num(v.day_hours);
    if (!wd.length) { toast('Pick at least one day', 'err'); return; }
    if (!(dh > 0 && dh <= 24)) { toast('Hours in a day must be between 1 and 24', 'err'); return; }
    await busy(e.submitter, async () => {
      const saved = await q(sb.from('shop_settings').update({ shop_name: v.shop_name, day_hours: dh, work_days: wd, labor_rate: num(v.labor_rate) ?? 0, week_start: Number(v.week_start) || 1, ot_after: num(v.ot_after) || 40 }).eq('id', 1).select('*').single());
      state.settings = saved;
      ok('Shop settings saved');
    });
  };
  const inf = $('#invf');
  if (inf) inf.onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = fd(f), rate = num(v.tax_rate) ?? 0;
    if (rate < 0 || rate >= 30) { toast('Enter a tax rate from 0 to 30', 'err'); return; }
    await busy(e.submitter, async () => {
      state.settings = await q(sb.from('shop_settings').update({ tax_rate: rate, time_zone: v.time_zone, shop_phone: blank(v.shop_phone), shop_address: blank(v.shop_address), invoice_note: blank(v.invoice_note), labor_taxable: f.labor_taxable.checked }).eq('id', 1).select('*').single());
      ok('Invoice settings saved');
    });
  };
  const nf = $('#numf');
  if (nf) nf.onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    await busy(e.submitter, async () => {
      for (const k of ['invoice', 'work_order', 'purchase_order']) {
        const n = num(v[k]);
        if (n !== null && n !== Number(nums[k])) await q(sb.rpc('set_next_number', { p_kind: k, p_next: Math.round(n) }));
      }
      const nc = num(v.next_check);
      if (nc !== (state.settings.next_check === null ? null : Number(state.settings.next_check))) state.settings = await q(sb.from('shop_settings').update({ next_check: nc === null ? null : Math.round(nc) }).eq('id', 1).select('*').single());
      ok('Numbering saved');
      route();
    });
  };
  if (isAdmin()) { markupChartForm($('#mxf')); backupsPanel($('#bkp')); }
}

/* Markup chart editor (admin) */
const STARTER_CHART = [{ up_to: 10, markup: 100 }, { up_to: 50, markup: 75 }, { up_to: 100, markup: 60 }, { up_to: 250, markup: 45 }, { up_to: 500, markup: 35 }, { up_to: null, markup: 30 }];
function markupChartForm(form) {
  const saved = matrix().length > 0;
  let rows = sortTiers(saved ? matrix() : STARTER_CHART).map(t => ({ up_to: t.up_to === null ? null : Number(t.up_to), markup: Number(t.markup) }));
  const box = $('#mxbox', form);
  const draw = () => {
    box.innerHTML = `<p class="small" style="margin:0 0 12px">${saved ? 'Sets retail from cost.' : '<b>Not set up yet.</b> These tiers are a starting point. Change them to match how you price, then save.'} Parts with “Price from the markup chart” checked follow it, and their price changes when their cost does.</p>
      <div class="scroll"><table class="mx"><thead><tr><th>Part cost</th><th>Markup %</th><th class="num ex">Example</th><th></th></tr></thead><tbody>
      ${rows.map((r, i) => {
        const lo = i ? rows[i - 1].up_to : 0, ex = r.up_to === null ? (lo || 100) * 2 : r.up_to;
        return `<tr><td>${r.up_to === null ? `Over ${money(lo || 0)}` : `<span class="row" style="flex-wrap:nowrap;gap:6px"><span class="muted nowrap">Up to $</span><input data-u="${i}" value="${r.up_to}" inputmode="decimal" style="width:104px" aria-label="Cost up to"></span>`}</td>
          <td><input data-m="${i}" value="${r.markup}" inputmode="decimal" style="width:88px" aria-label="Markup percent"></td>
          <td class="num muted nowrap ex">${money(ex)} cost sells for ${money(r2(ex * (1 + (Number(r.markup) || 0) / 100)))}</td>
          <td class="num">${r.up_to === null ? '' : `<button type="button" class="quiet danger icon-only" data-x="${i}" aria-label="Remove tier">${icon('trash')}</button>`}</td></tr>`;
      }).join('')}</tbody></table></div>
      <p style="margin:10px 0 0"><button type="button" class="quiet" id="mxadd">${icon('plus')}Add a tier</button></p>`;
    $$('[data-u]', box).forEach(el => { el.onchange = () => { rows[+el.dataset.u].up_to = num(el.value); draw(); }; });
    $$('[data-m]', box).forEach(el => { el.onchange = () => { rows[+el.dataset.m].markup = num(el.value); draw(); }; });
    $$('[data-x]', box).forEach(b => { b.onclick = () => { rows.splice(+b.dataset.x, 1); draw(); }; });
    $('#mxadd', box).onclick = () => {
      const fixed = rows.filter(r => r.up_to !== null), top = fixed.length ? fixed[fixed.length - 1] : null;
      rows.splice(rows.length - 1, 0, { up_to: top ? top.up_to * 2 : 25, markup: top ? top.markup : 50 });
      draw();
    };
  };
  draw();
  form.onsubmit = async e => {
    e.preventDefault();
    const fixed = rows.filter(r => r.up_to !== null);
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.markup === null || r.markup < 0 || r.markup > 1000) { toast('Each markup has to be from 0 to 1000%', 'err'); return; }
      if (r.up_to !== null && !(r.up_to > 0)) { toast('Each cost has to be more than zero', 'err'); return; }
    }
    for (let i = 1; i < fixed.length; i++) if (fixed[i].up_to <= fixed[i - 1].up_to) { toast('Costs have to go up from one tier to the next', 'err'); return; }
    const clean = sortTiers(rows).map(r => ({ up_to: r.up_to === null ? null : r2(r.up_to), markup: Number(r.markup) }));
    await busy(e.submitter, async () => {
      state.settings = await q(sb.from('shop_settings').update({ price_matrix: clean }).eq('id', 1).select('*').single());
      ok('Markup chart saved. Use Reprice parts to bring existing prices in line.');
      markupChartForm(form);
    });
  };
  $('#mxrep', form).onclick = guard(() => {
    if (!matrix().length) { toast('Save the chart first', 'err'); return; }
    repriceDialog();
  });
}
function repriceDialog() {
  openDialog('Reprice parts', `<form id="rpf"><label class="radio"><input type="radio" name="who" value="auto" checked><span><b>Parts already on the chart</b><br><span class="muted small">Only parts with “Price from the markup chart” checked</span></span></label>
    <label class="radio"><input type="radio" name="who" value="all"><span><b>Every part that has a cost</b><br><span class="muted small">Puts them all on the chart. Parts without a cost keep their price.</span></span></label>
    <div id="rpout" style="margin-top:12px"></div>
    <div class="row" style="margin-top:12px"><button class="primary" id="rpgo" disabled>Change prices</button></div></form>`, { wide: true });
  const form = $('#rpf', dlg), out = $('#rpout', dlg), go = $('#rpgo', dlg);
  let n = 0;
  const preview = async () => {
    go.disabled = true;
    out.innerHTML = '<p class="muted">Checking prices…</p>';
    const all = form.who.value === 'all';
    const res = await q(sb.rpc('reprice_items', { p_apply: false, p_all: all }));
    n = Number(res.count) || 0;
    out.innerHTML = n ? `<p style="margin:0 0 8px"><b>${qf(n)}</b> price${n === 1 ? '' : 's'} will change.${n > 25 ? ' The 25 biggest changes:' : ''}</p>
      <div class="scroll" style="max-height:300px"><table class="stack"><thead><tr><th>Part</th><th class="num">Now</th><th class="num">New</th></tr></thead><tbody>
      ${res.samples.map(r => `<tr><td><b>${esc(r.part_number)}</b> <span class="muted">${esc(r.description || '')}</span></td><td class="num">${money(r.old)}</td><td class="num ${Number(r.new) < Number(r.old) ? 'neg' : ''}">${money(r.new)}</td></tr>`).join('')}</tbody></table></div>`
      : `<p class="muted" style="margin:0">${all ? 'Every part with a cost already matches the chart.' : 'Every part on the chart already matches it.'}</p>`;
    go.textContent = n ? `Change ${qf(n)} price${n === 1 ? '' : 's'}` : all ? 'Put every part on the chart' : 'Change prices';
    go.disabled = !n && !all;
  };
  $$('[name=who]', form).forEach(r => { r.onchange = () => preview().catch(fail); });
  form.onsubmit = async e => {
    e.preventDefault();
    await busy(go, async () => {
      const res = await q(sb.rpc('reprice_items', { p_apply: true, p_all: form.who.value === 'all' }));
      closeDialog();
      ok(`${qf(res.count)} price${Number(res.count) === 1 ? '' : 's'} updated`);
    });
  };
  preview().catch(fail);
}

/* Backups (admin) */
const kb = n => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
async function backupsPanel(box) {
  try { await drawBackups(box); }
  catch (e) {
    box.innerHTML = `<div class="hd"><h2>Backups</h2></div><div class="bd"><p style="margin:0 0 12px">Couldn’t get the list of backups. ${esc(friendly(e))}</p><button id="bkretry">Try again</button> <button id="dlall">${icon('download')}Download everything</button> <span class="muted small" id="dlmsg"></span></div>`;
    $('#bkretry', box).onclick = () => backupsPanel(box);
    const dl = $('#dlall', box); dl.onclick = () => busy(dl, () => exportAll($('#dlmsg', box)));
  }
}
async function drawBackups(box) {
  const [files, log] = await Promise.all([
    sb.storage.from('backups').list('', { limit: 20, sortBy: { column: 'name', order: 'desc' } }).then(({ data, error }) => { if (error) throw error; return (data || []).filter(f => f.name.endsWith('.zip')); }),
    q(sb.from('backup_log').select('*').order('made_at', { ascending: false }).limit(40)),
  ]);
  const lastSaved = log.find(l => l.kind !== 'drive'), lastDrive = log.find(l => l.kind === 'drive');
  const when = l => new Date(l.made_at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fileDate = name => { const m = name.match(/(\d{4}-\d{2}-\d{2})(?:-(\d{2})(\d{2}))?/); return m ? fmtDate(m[1]) + (m[2] ? `, ${Number(m[2]) % 12 || 12}:${m[3]} ${Number(m[2]) < 12 ? 'a.m.' : 'p.m.'}` : '') : name; };
  box.innerHTML = `<div class="hd"><h2>Backups</h2></div><div class="bd">
    <p style="margin:0 0 12px">Every Sunday at 2 a.m. the app saves a copy of everything: customers, parts, work orders, invoices, payments, bills and time. It keeps the last 12. Each copy is a zip of spreadsheets that opens in Excel.</p>
    <dl class="facts"><dt>Last copy</dt><dd>${lastSaved ? esc(when(lastSaved)) : 'None yet'}</dd>
      <dt>Google Drive</dt><dd>${lastDrive ? `Last copy sent ${esc(when(lastDrive))}` : 'Not set up yet'} <button class="quiet mini" id="bkdrive">${lastDrive ? 'Set up again' : 'Set up Google Drive copies'}</button></dd></dl></div>
    ${files.length ? `<table class="stack"><thead><tr><th>Saved copy</th><th class="num">Size</th><th></th></tr></thead><tbody>
      ${files.map((f, i) => `<tr><td>${esc(fileDate(f.name))}</td><td class="num">${f.metadata?.size ? kb(f.metadata.size) : ''}</td><td class="num"><button class="quiet" data-bk="${i}">${icon('download')}Download</button></td></tr>`).join('')}</tbody></table>` : ''}
    <div class="ft"><span class="row"><button id="bknow">Back up now</button><button id="dlall">${icon('download')}Download everything</button><span class="muted small" id="dlmsg"></span></span></div>`;
  $$('[data-bk]', box).forEach(b => {
    b.onclick = guard(async () => {
      const f = files[+b.dataset.bk];
      const { data, error } = await sb.storage.from('backups').download(f.name);
      if (error) throw error;
      downloadBlob(`${state.settings.shop_name} ${f.name.replace(/^shop-data-/, 'data ')}`, data);
    });
  });
  const now = $('#bknow', box);
  now.onclick = () => busy(now, async () => {
    const { data, error } = await sb.functions.invoke('backup', { body: { mode: 'manual' } });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    ok(`Backup saved, ${qf(data.rows)} rows`);
    await drawBackups(box);
  });
  const dl = $('#dlall', box); dl.onclick = () => busy(dl, () => exportAll($('#dlmsg', box)));
  $('#bkdrive', box).onclick = guard(driveSetupDialog);
}
async function driveSetupDialog() {
  const key = await q(sb.rpc('backup_drive_key'));
  if (!key) { toast('Only the admin can set this up', 'err'); return; }
  const script = `// ${state.settings.shop_name}: copies the shop app's data into Google Drive every Sunday.
// Run "setup" once. It saves a copy now and sets up the weekly copy.
const BACKUP_URL = '${CFG.supabaseUrl}/functions/v1/backup';
const BACKUP_KEY = '${key}'; // keep this private: it lets someone download the shop's data
const FOLDER_NAME = 'Vanderbeek shop app backups';
const KEEP = 52; // copies to keep, one a week

function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('backup').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(5).create();
  backup();
}

function backup() {
  const res = UrlFetchApp.fetch(BACKUP_URL, { method: 'get', headers: { 'x-backup-key': BACKUP_KEY }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('Backup failed: ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 300));
  const folders = DriveApp.getFoldersByName(FOLDER_NAME);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(FOLDER_NAME);
  const day = Utilities.formatDate(new Date(), 'America/Chicago', 'yyyy-MM-dd');
  folder.createFile(res.getBlob().setName('Shop data ' + day + '.zip'));
  const files = [];
  const it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort((a, b) => b.getDateCreated() - a.getDateCreated());
  files.slice(KEEP).forEach(f => f.setTrashed(true));
}
`;
  openDialog('Copy backups to Google Drive', `<ol class="steps">
      <li>On a computer, sign in to the Google account that should hold the backups, then go to <b>script.google.com</b> and click <b>New project</b>.</li>
      <li>Delete what’s in the editor, paste the script below, and click the save icon.</li>
      <li>In the bar above the code, pick <b>setup</b> and click <b>Run</b>. Google asks for permission: choose your account, click <b>Advanced</b>, then <b>Go to Untitled project</b>, then <b>Allow</b>. Google shows that warning for any script you write yourself.</li>
      <li>Check Google Drive for a folder named “Vanderbeek shop app backups” with today’s copy. A new copy lands there every Sunday morning, and the last 52 are kept.</li></ol>
    <textarea id="drvs" readonly spellcheck="false" style="width:100%;min-height:220px;font:12.5px/1.45 ui-monospace,Menlo,Consolas,monospace" aria-label="Google Drive backup script">${esc(script)}</textarea>
    <div class="row" style="margin-top:10px"><button class="primary" id="drvc">Copy script</button><span class="muted small">Keep this script private. It holds the key that lets it download your data.</span></div>`, { wide: true });
  $('#drvc', dlg).onclick = async () => {
    const ta = $('#drvs', dlg);
    try { await navigator.clipboard.writeText(ta.value); } catch { ta.select(); document.execCommand('copy'); }
    ok('Script copied');
  };
}

/* ---------- Time clock page ---------- */
const punchHours = p => ((p.clock_out ? new Date(p.clock_out) : new Date()) - new Date(p.clock_in)) / 36e5;
function payrollCalc(punches, from, to) {
  const cap = Number(state.settings.ot_after) || 40, t = todayStr(), out = {}, weekTot = {};
  const sorted = [...punches].sort((a, b) => new Date(a.clock_in) - new Date(b.clock_in));
  for (const p of sorted) {
    const day = ymd(new Date(p.clock_in));
    let issue = null, hours = 0;
    if (p.clock_out) hours = (new Date(p.clock_out) - new Date(p.clock_in)) / 36e5;
    else if (day === t) hours = (Date.now() - new Date(p.clock_in)) / 36e5;
    else issue = 'missing';
    const wk = p.employee_id + weekStartOf(day), before = weekTot[wk] || 0;
    const reg = Math.max(0, Math.min(hours, cap - before)), ot = hours - reg;
    weekTot[wk] = before + hours;
    if (day < from || day > to) continue;
    const e = out[p.employee_id] = out[p.employee_id] || { reg: 0, ot: 0, issues: 0, rows: [] };
    e.reg += reg; e.ot += ot; if (issue) e.issues++;
    e.rows.push({ p, day, hours, reg, ot, issue });
  }
  return out;
}
function punchDialog(p, after) {
  const isNew = !p.id;
  openDialog(`${isNew ? 'Add time' : 'Edit time'} for ${personName(p.employee_id)}`, `<form id="pdf"><div class="grid2">
    <div class="field"><label for="pi">Clock in</label><input id="pi" type="datetime-local" name="cin" value="${localInput(p.clock_in) || `${todayStr()}T07:00`}" required></div>
    <div class="field"><label for="po">Clock out</label><input id="po" type="datetime-local" name="cout" value="${localInput(p.clock_out)}"></div></div>
    <div class="field"><label for="pn">Reason</label><input id="pn" name="note" value="${esc(p.note || '')}" placeholder="Forgot to clock out"></div>
    ${p.edited_by ? `<p class="muted small">Last changed by ${esc(personName(p.edited_by))} on ${esc(fmtWhen(p.edited_at))}</p>` : ''}
    <div class="row"><button class="primary">Save</button>${isNew ? '' : '<button type="button" class="quiet danger" id="pdel">Delete</button>'}</div></form>`);
  $('#pdf', dlg).onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    const cin = new Date(v.cin), cout = v.cout ? new Date(v.cout) : null;
    if (cout && cout <= cin) { toast('Clock out has to be after clock in', 'err'); return; }
    const row = { clock_in: cin.toISOString(), clock_out: cout ? cout.toISOString() : null, note: blank(v.note) };
    await busy(e.submitter, async () => {
      if (isNew) await q(sb.from('time_punches').insert({ ...row, employee_id: p.employee_id })); else await q(sb.from('time_punches').update(row).eq('id', p.id));
      closeDialog(); ok('Time saved'); await after();
    });
  };
  const del = $('#pdel', dlg);
  if (del) del.onclick = guard(async () => { if (!await confirmBox('Delete time', 'Delete this shift?', 'Delete', true)) return; await q(sb.from('time_punches').delete().eq('id', p.id)); ok('Shift deleted'); await after(); });
}
const csvCell = v => { const x = String(v ?? ''); return /[",\r\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; };
function download(name, text, type = 'text/csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
async function viewTime(_, token) {
  const staff = isStaff();
  const tabs = [['me', 'My time'], ...(staff ? [['now', 'Who’s in'], ['sheets', 'Timesheets'], ['payroll', 'Payroll hours']] : [])];
  let tab = store.get('timeTab', 'me');
  if (!tabs.some(x => x[0] === tab)) tab = 'me';
  main.innerHTML = `${ph('Time clock')}<div class="tabs" id="ttabs">${tabs.map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div><div id="tpane">${skel()}</div>`;
  const show = async k => {
    store.set('timeTab', k);
    $$('#ttabs button').forEach(b => b.classList.toggle('on', b.dataset.t === k));
    await TIME[k]($('#tpane'), token, () => show(k), show);
  };
  $$('#ttabs button').forEach(b => { b.onclick = () => show(b.dataset.t).catch(fail); });
  await show(tab);
}
const TIME = {
  async me(pane, token, again) {
    await loadClock();
    const ws = weekStartOf(todayStr()), we = addDays(ws, 6);
    const [punches, jobs, opts] = await Promise.all([
      q(sb.from('time_punches').select('*').eq('employee_id', state.me.id).gte('clock_in', isoStart(ws)).lt('clock_in', isoStart(addDays(we, 1))).order('clock_in')),
      q(sb.from('job_time').select('*, work_orders(id, customers(name))').eq('employee_id', state.me.id).gte('started_at', isoStart(ws)).lt('started_at', isoStart(addDays(we, 1))).order('started_at')),
      startOptions(),
    ]);
    if (!live(token)) return;
    const total = punches.reduce((a, p) => a + punchHours(p), 0);
    const byWo = {};
    for (const j of jobs) {
      const k = j.work_order_id;
      byWo[k] = byWo[k] || { wo: j.work_orders, hours: 0, running: false };
      byWo[k].hours += ((j.ended_at ? new Date(j.ended_at) : new Date()) - new Date(j.started_at)) / 36e5;
      if (!j.ended_at) byWo[k].running = true;
    }
    pane.innerHTML = `<div id="clockbox">${clockCard(opts)}</div>
      <div class="cols2"><section class="panel"><div class="hd"><h2>This week</h2><span class="muted">${fmtDay(ws, { month: 'short', day: 'numeric' })} to ${fmtDay(we, { month: 'short', day: 'numeric' })}</span></div>
        ${punches.length ? `<table class="stack"><thead><tr><th>Day</th><th>In</th><th>Out</th><th class="num">Hours</th></tr></thead><tbody>${punches.map(p => `<tr><td>${esc(fmtDay(ymd(new Date(p.clock_in)), { weekday: 'short', month: 'short', day: 'numeric' }))}</td><td>${fmtClock(p.clock_in)}</td><td>${p.clock_out ? fmtClock(p.clock_out) : '<span class="okc">On the clock</span>'}</td><td class="num">${h2(punchHours(p))}</td></tr>`).join('')}</tbody></table>
        <div class="totals"><span>This week <b>${h2(total)} h</b></span></div>` : `<div class="empty">${icon('clock')}<b>No time this week yet</b></div>`}</section>
      <section class="panel"><div class="hd"><h2>Jobs this week</h2></div>${Object.keys(byWo).length ? `<table class="stack"><thead><tr><th>Work order</th><th class="num">Hours</th></tr></thead><tbody>${Object.entries(byWo).map(([k, v]) => `<tr class="click" data-wo="${k}"><td><b>#${k}</b> ${esc(v.wo?.customers?.name || '')}${v.running ? ' <span class="live"></span>' : ''}</td><td class="num">${h2(v.hours)}</td></tr>`).join('')}</tbody></table>` : `<div class="empty">${icon('wrench')}<b>No job clock time this week</b>Start a job clock from a work order.</div>`}</section></div>
      <p class="muted small">If a time is wrong, ask the office to fix it.</p>`;
    bindClock($('#clockbox'), again);
    $$('tr[data-wo]', pane).forEach(tr => { tr.onclick = () => { location.hash = 'wo-' + tr.dataset.wo; }; });
  },
  async now(pane, token, again) {
    const t = todayStr();
    const [status, today, wos] = await Promise.all([
      q(sb.rpc('shop_status')),
      q(sb.from('time_punches').select('employee_id, clock_in, clock_out').gte('clock_in', isoStart(t))),
      q(sb.from('work_orders').select('id, customers(name)').in('status', OPEN).limit(500)),
    ]);
    if (!live(token)) return;
    const woName = wid => wos.find(w => w.id === wid)?.customers?.name || '';
    const rows = state.people.filter(p => p.active).map(p => ({ p, s: status.find(r => r.employee_id === p.id), today: today.filter(x => x.employee_id === p.id).reduce((a, x) => a + punchHours(x), 0) }))
      .sort((a, b) => Number(!!b.s?.shift_since) - Number(!!a.s?.shift_since) || a.p.full_name.localeCompare(b.p.full_name));
    pane.innerHTML = `<section class="panel"><div class="hd"><h2>${rows.filter(r => r.s?.shift_since).length} of ${rows.length} on the clock</h2><button class="quiet" id="trf">Refresh</button></div>
      <table class="stack"><thead><tr><th>Name</th><th>Status</th><th>Job</th><th class="num">Hours today</th></tr></thead><tbody>
      ${rows.map(({ p, s, today: h }) => `<tr><td><b>${esc(p.full_name)}</b></td><td>${s?.shift_since ? `<span class="okc">In since ${fmtClock(s.shift_since)}</span>` : '<span class="muted">Out</span>'}</td><td>${s?.work_order_id ? `<a href="#wo-${s.work_order_id}">#${s.work_order_id} ${esc(woName(s.work_order_id))}</a><span class="muted"> since ${fmtClock(s.job_since)}</span>` : ''}</td><td class="num">${h ? h2(h) : ''}</td></tr>`).join('')}</tbody></table></section>`;
    $('#trf', pane).onclick = () => again().catch(fail);
  },
  async sheets(pane, token, again) {
    const ppl = state.people.filter(p => p.active || p.id === state.sheetEmp);
    if (!state.sheetEmp || !ppl.some(p => p.id === state.sheetEmp)) state.sheetEmp = (ppl.find(p => p.role === 'tech') || ppl[0])?.id;
    if (!state.sheetWeek) state.sheetWeek = weekStartOf(todayStr());
    const ws = state.sheetWeek, we = addDays(ws, 6);
    const punches = await q(sb.from('time_punches').select('*').eq('employee_id', state.sheetEmp).gte('clock_in', isoStart(ws)).lt('clock_in', isoStart(addDays(we, 1))).order('clock_in'));
    if (!live(token)) return;
    const r = payrollCalc(punches, ws, we)[state.sheetEmp] || { reg: 0, ot: 0, issues: 0, rows: [] };
    pane.innerHTML = `<section class="panel"><div class="hd"><select id="semp" style="width:auto" aria-label="Employee">${ppl.map(p => `<option value="${p.id}" ${p.id === state.sheetEmp ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select>
        <span class="seg"><button class="icon-only" id="sprev" aria-label="Previous week">${icon('left')}</button><button id="sthis">This week</button><button class="icon-only" id="snext" aria-label="Next week">${icon('right')}</button></span>
        <span class="muted">${fmtDay(ws, { month: 'short', day: 'numeric' })} to ${fmtDay(we, { month: 'short', day: 'numeric', year: 'numeric' })}</span><button class="primary" id="sadd" style="margin-left:auto">${icon('plus')}Add time</button></div>
      ${r.rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Day</th><th>In</th><th>Out</th><th class="num">Hours</th><th>Note</th><th></th></tr></thead><tbody>
        ${r.rows.map(x => `<tr><td>${esc(fmtDay(x.day, { weekday: 'short', month: 'short', day: 'numeric' }))}</td><td>${fmtClock(x.p.clock_in)}</td><td>${x.p.clock_out ? fmtClock(x.p.clock_out) : x.issue ? '<span class="neg">Missing</span>' : '<span class="okc">On the clock</span>'}</td><td class="num">${h2(x.hours)}</td><td>${esc(x.p.note || '')}${x.p.edited_by ? ` <span class="tag" title="Changed by ${esc(personName(x.p.edited_by))}">Edited</span>` : ''}</td><td class="num"><button class="quiet" data-pe="${x.p.id}">Edit</button></td></tr>`).join('')}</tbody></table></div>
        <div class="totals"><span class="muted">Regular ${h2(r.reg)} h</span><span class="muted">Overtime ${h2(r.ot)} h</span><span>Total <b>${h2(r.reg + r.ot)} h</b></span></div>` : `<div class="empty">${icon('clock')}<b>No time this week</b>Use Add time to enter a shift by hand.</div>`}</section>`;
    $('#semp', pane).onchange = e => { state.sheetEmp = e.target.value; again().catch(fail); };
    $('#sprev', pane).onclick = () => { state.sheetWeek = addDays(ws, -7); again().catch(fail); };
    $('#snext', pane).onclick = () => { state.sheetWeek = addDays(ws, 7); again().catch(fail); };
    $('#sthis', pane).onclick = () => { state.sheetWeek = weekStartOf(todayStr()); again().catch(fail); };
    $('#sadd', pane).onclick = () => punchDialog({ employee_id: state.sheetEmp }, again);
    $$('[data-pe]', pane).forEach(b => { b.onclick = () => punchDialog(punches.find(p => String(p.id) === b.dataset.pe), again); });
  },
  async payroll(pane, token, again, show) {
    const ws = weekStartOf(todayStr());
    const R = { last: [addDays(ws, -7), addDays(ws, -1), 'Last week'], two: [addDays(ws, -14), addDays(ws, -1), 'Last 2 weeks'], this: [ws, addDays(ws, 6), 'This week'], custom: [store.get('payFrom', addDays(ws, -7)), store.get('payTo', addDays(ws, -1)), 'Pick dates'] };
    let pr = store.get('payRange', 'last'); if (!R[pr]) pr = 'last';
    const [from, to] = R[pr];
    const punches = await q(sb.from('time_punches').select('*').gte('clock_in', isoStart(weekStartOf(from))).lt('clock_in', isoStart(addDays(to, 1))).order('clock_in').limit(10000));
    if (!live(token)) return;
    const res = payrollCalc(punches, from, to);
    const list = Object.entries(res).map(([eid, v]) => ({ eid, name: personName(eid) || 'Former employee', ...v })).sort((a, b) => a.name.localeCompare(b.name));
    const T = list.reduce((a, e) => ({ reg: a.reg + e.reg, ot: a.ot + e.ot, issues: a.issues + e.issues }), { reg: 0, ot: 0, issues: 0 });
    const rangeText = `${fmtDay(from, { month: 'short', day: 'numeric' })} to ${fmtDay(to, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    pane.innerHTML = `<section class="panel"><div class="hd"><span class="seg" id="prs">${Object.entries(R).map(([k, v]) => `<button data-r="${k}" class="${k === pr ? 'on' : ''}">${v[2]}</button>`).join('')}</span>
        ${pr === 'custom' ? `<input type="date" id="pfrom" value="${from}" style="width:auto" aria-label="From"><input type="date" id="pto" value="${to}" style="width:auto" aria-label="To">` : `<span class="muted">${rangeText}</span>`}
        <span class="acts" style="margin-left:auto"><button id="pcsv"${list.length ? '' : ' disabled'}>${icon('import')}Download CSV</button><button id="pprint"${list.length ? '' : ' disabled'}>${icon('print')}Print</button></span></div>
      ${T.issues ? `<div class="notice" style="margin:14px 16px 0">${T.issues} shift${T.issues === 1 ? ' is' : 's are'} missing a clock-out and count${T.issues === 1 ? 's' : ''} as 0 hours. Fix ${T.issues === 1 ? 'it' : 'them'} under Timesheets.</div>` : ''}
      ${list.length ? `<table class="stack"><thead><tr><th>Employee</th><th class="num">Regular</th><th class="num">Overtime</th><th class="num">Total</th><th></th></tr></thead><tbody>
        ${list.map(e => `<tr class="click" data-emp="${e.eid}"><td><b>${esc(e.name)}</b>${e.issues ? ' <span class="tag warn-tag">Missing clock-out</span>' : ''}</td><td class="num">${h2(e.reg)}</td><td class="num">${e.ot ? `<b>${h2(e.ot)}</b>` : h2(0)}</td><td class="num"><b>${h2(e.reg + e.ot)}</b></td><td class="num"><span class="muted small">Timesheet</span></td></tr>`).join('')}
        <tr class="sumrow"><td><b>Everyone</b></td><td class="num"><b>${h2(T.reg)}</b></td><td class="num"><b>${h2(T.ot)}</b></td><td class="num"><b>${h2(T.reg + T.ot)}</b></td><td></td></tr></tbody></table>`
      : `<div class="empty">${icon('clock')}<b>No time in this range</b></div>`}
      <div class="ft">Hours past ${qf(state.settings.ot_after || 40)} in a payroll week count as overtime. The payroll week starts on ${DOW[(Number(state.settings.week_start) || 1) - 1]}. Change both under Account.</div></section>`;
    $$('#prs button', pane).forEach(b => { b.onclick = () => { store.set('payRange', b.dataset.r); again().catch(fail); }; });
    const pf = $('#pfrom', pane), pt = $('#pto', pane);
    if (pf) pf.onchange = pt.onchange = () => { if (pf.value && pt.value && pf.value <= pt.value) { store.set('payFrom', pf.value); store.set('payTo', pt.value); again().catch(fail); } };
    $$('tr[data-emp]', pane).forEach(tr => { tr.onclick = () => { state.sheetEmp = tr.dataset.emp; state.sheetWeek = weekStartOf(from); show('sheets').catch(fail); }; });
    const detail = list.flatMap(e => e.rows.map(x => [e.name, x.day, fmtClock(x.p.clock_in), x.p.clock_out ? fmtClock(x.p.clock_out) : (x.issue ? 'MISSING' : 'on the clock'), h2(x.hours), x.p.note || '']));
    const pc = $('#pcsv', pane);
    if (pc) pc.onclick = () => {
      const rows = [[`${state.settings.shop_name} hours`, `${from} to ${to}`], [], ['Employee', 'Regular hours', 'Overtime hours', 'Total hours'], ...list.map(e => [e.name, h2(e.reg), h2(e.ot), h2(e.reg + e.ot)]), ['Everyone', h2(T.reg), h2(T.ot), h2(T.reg + T.ot)], [], ['Employee', 'Date', 'Clock in', 'Clock out', 'Hours', 'Note'], ...detail];
      download(`Hours ${from} to ${to}.csv`, rows.map(r => r.map(csvCell).join(',')).join('\r\n'));
    };
    const pp = $('#pprint', pane);
    if (pp) pp.onclick = () => {
      printDoc(`<style>#print-area{font:10.5pt/1.35 Inter,Arial,sans-serif;color:#000}#print-area table{width:100%;border-collapse:collapse;margin:8px 0 18px}#print-area th,#print-area td{border-bottom:1px solid #aaa;padding:3px 6px;text-align:left;background:none}#print-area .r{text-align:right}#print-area h1{font:700 18pt/1.1 Inter,Arial,sans-serif;margin:0 0 2px}#print-area img{width:2in;float:right}</style>
        <img src="brand/logo.png" alt=""><h1>Hours, ${esc(rangeText)}</h1><p>${esc(state.settings.shop_name)}. Overtime after ${qf(state.settings.ot_after || 40)} hours a week.</p>
        <table><thead><tr><th>Employee</th><th class="r">Regular</th><th class="r">Overtime</th><th class="r">Total</th></tr></thead><tbody>${list.map(e => `<tr><td>${esc(e.name)}</td><td class="r">${h2(e.reg)}</td><td class="r">${h2(e.ot)}</td><td class="r">${h2(e.reg + e.ot)}</td></tr>`).join('')}<tr><td><b>Everyone</b></td><td class="r"><b>${h2(T.reg)}</b></td><td class="r"><b>${h2(T.ot)}</b></td><td class="r"><b>${h2(T.reg + T.ot)}</b></td></tr></tbody></table>
        <table><thead><tr><th>Employee</th><th>Date</th><th>In</th><th>Out</th><th class="r">Hours</th><th>Note</th></tr></thead><tbody>${detail.map(d => `<tr><td>${esc(d[0])}</td><td>${esc(fmtDate(d[1]))}</td><td>${esc(d[2])}</td><td>${esc(d[3])}</td><td class="r">${esc(d[4])}</td><td>${esc(d[5])}</td></tr>`).join('')}</tbody></table>`, `Hours ${from} to ${to}`);
    };
  },
};

/* ---------- Office numbers on the dashboard ---------- */
async function officeNumbers() {
  const [ready, open, sos, bills] = await Promise.all([
    q(sb.from('work_orders').select('id').eq('kind', 'job').eq('status', 'complete').limit(2000)),
    q(sb.from('invoices').select('balance').eq('status', 'open').limit(5000)),
    q(sb.from('special_orders').select('status').in('status', ['to_order', 'arrived']).limit(5000)),
    q(sb.from('vendor_bills').select('amount').eq('status', 'open').lte('due_date', addDays(todayStr(), 7)).limit(5000)),
  ]);
  return { billsDue: bills.reduce((a, b) => a + Number(b.amount), 0), ready: ready.length, owed: open.reduce((a, i) => a + Number(i.balance), 0), arrived: sos.filter(o => o.status === 'arrived').length, toOrder: sos.filter(o => o.status === 'to_order').length };
}

/* ---------- printing ---------- */
const PRINT_CSS = `@page{size:letter;margin:0.5in}#print-area{font:10.5pt/1.4 Inter,Arial,sans-serif;color:#000}
  #print-area table{width:100%;border-collapse:collapse;margin-top:14px}#print-area th,#print-area td{border-bottom:1px solid #aaa;padding:4px 6px;text-align:left;vertical-align:top;background:none}
  #print-area th{border-bottom:1.5px solid #000;font-weight:700}#print-area .r{text-align:right}#print-area .sec td{font-weight:700;border-bottom:1px solid #000;padding-top:10px}
  #print-area h1{font:700 22pt/1.1 Inter,Arial,sans-serif;margin:0 0 4px}#print-area .hdr{display:flex;justify-content:space-between;align-items:flex-start;gap:24px}
  #print-area .hdr img{width:2.3in;height:auto}#print-area .two{display:flex;gap:28px;margin-top:20px}#print-area .two>div{flex:1}
  #print-area h3{font:700 9pt/1.2 Inter,Arial,sans-serif;color:#444;margin:0 0 3px}#print-area .tot{width:3.1in;margin:12px 0 0 auto}
  #print-area .tot div{display:flex;justify-content:space-between;padding:2px 0}#print-area .tot .big{font-size:13pt;font-weight:700;border-top:1.5px solid #000;padding-top:5px;margin-top:4px}
  #print-area .note{margin-top:24px;font-size:9.5pt;color:#222;white-space:pre-line}#print-area .void{font:700 16pt/1 Inter,Arial,sans-serif;color:#B8070C;border:2px solid #B8070C;padding:4px 10px;display:inline-block;margin-top:8px}`;
// Prints a letter-size document. The page margin is zero so the browser has no room for its own
// date, time, page title and web address; a spacer row at the top and bottom of every page puts the margins back.
function printDoc(html, title) {
  $('#print-area').innerHTML = `<table class="pgx"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td>${html}</td></tr></tbody></table>
    <style>@page{size:letter;margin:0}
    #print-area table.pgx{width:100%;border-collapse:collapse;border:0;margin:0}
    #print-area table.pgx>thead>tr>td,#print-area table.pgx>tfoot>tr>td{height:0.45in;padding:0;border:0;background:none}
    #print-area table.pgx>tbody>tr>td{padding:0 0.5in;border:0;vertical-align:top;background:none;font:inherit}</style>`;
  const before = document.title;
  if (title) document.title = title;
  const restore = () => { document.title = before; window.removeEventListener('afterprint', restore); };
  window.addEventListener('afterprint', restore);
  setTimeout(() => { window.print(); setTimeout(restore, 30000); }, 300);
}
function printHtml(html, title) { printDoc(`<style>${PRINT_CSS}</style>${html}`, title); }
function shopBlock() {
  const s = state.settings;
  return `<b>${esc(s.shop_name)}</b>${s.shop_address ? `<br>${esc(s.shop_address).replace(/\n/g, '<br>')}` : ''}${s.shop_phone ? `<br>${esc(s.shop_phone)}` : ''}`;
}
const custAddr = c => [c.address, [[c.city, c.state].filter(Boolean).join(', '), c.zip].filter(Boolean).join(' ')].filter(x => x && String(x).trim()).map(x => esc(String(x).trim()).replace(/\n/g, '<br>')).join('<br>');

/* ---------- Counter sale ---------- */
async function startCounterSale() {
  const c = await pickCustomer();
  if (!c) return;
  const wo = await q(sb.from('work_orders').insert({ customer_id: c.id, counter_sale: true, complaint: 'Counter sale' }).select('id').single());
  ok(`Counter sale #${wo.id} started. Scan the parts.`);
  location.hash = 'wo-' + wo.id;
}

/* ---------- Invoices ---------- */
async function viewInvoices(_, token) {
  let tab = store.get('invTab', 'unpaid');
  if (!['unpaid', 'paid', 'void', 'all', 'aging'].includes(tab)) tab = 'unpaid';
  main.innerHTML = `${ph('Invoices', '', `<button id="icounter">${icon('cart')}Counter sale</button>`)}
    <div class="tabs" id="itabs2">${[['unpaid', 'Unpaid'], ['paid', 'Paid'], ['void', 'Void'], ['all', 'All'], ['aging', 'Who owes']].map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div><div id="ipane2">${skel()}</div>`;
  $('#icounter').onclick = guard(startCounterSale);
  const show = async k => {
    store.set('invTab', k);
    $$('#itabs2 button').forEach(b => b.classList.toggle('on', b.dataset.t === k));
    const pane = $('#ipane2');
    if (k === 'aging') await agingPane(pane, token); else await invListPane(pane, k, token);
  };
  $$('#itabs2 button').forEach(b => { b.onclick = () => show(b.dataset.t).catch(fail); });
  await show(tab);
}
async function invListPane(pane, tab, token) {
  pane.innerHTML = `<section class="panel"><div class="hd"><input id="iq" data-search placeholder="Invoice number, work order number or customer" value="${esc(store.get('invQ', ''))}" autocomplete="off" aria-label="Search invoices"></div><div id="ilist">${skel()}</div></section>`;
  let t = 0;
  const load = async () => {
    const text = $('#iq', pane).value.trim();
    store.set('invQ', text);
    const byName = text && !/^\d+$/.test(text);
    let qb = sb.from('invoices').select(`id, invoice_date, due_date, status, total, paid, balance, work_order_id, customer_id, customers${byName ? '!inner' : ''}(name)`);
    if (tab === 'unpaid') qb = qb.eq('status', 'open'); else if (tab !== 'all') qb = qb.eq('status', tab);
    if (/^\d+$/.test(text)) qb = qb.or(`id.eq.${text},work_order_id.eq.${text}`);
    else for (const w of words(text)) qb = qb.ilike('customers.name', `%${w}%`);
    const rows = await q(qb.order(tab === 'unpaid' ? 'due_date' : 'id', { ascending: tab === 'unpaid' }).limit(300));
    if (!live(token)) return;
    const owed = rows.reduce((a, i) => a + (i.status === 'open' ? Number(i.balance) : 0), 0);
    $('#ilist', pane).innerHTML = rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Invoice</th><th>Date</th><th>Customer</th><th>Work order</th><th>Due</th><th class="num">Total</th><th class="num">Balance</th><th>Status</th></tr></thead><tbody>
      ${rows.map(i => `<tr class="click" data-id="${i.id}"><td><b>#${i.id}</b></td><td class="nowrap">${fmtDate(i.invoice_date)}</td><td>${esc(i.customers?.name)}</td><td>${i.work_order_id ? '#' + i.work_order_id : ''}</td><td class="nowrap">${fmtDate(i.due_date)}</td><td class="num">${money(i.total)}</td><td class="num">${i.status === 'void' ? '' : money(i.balance)}</td><td>${invBadge(i)}</td></tr>`).join('')}</tbody></table></div>
      ${tab === 'unpaid' ? `<div class="totals"><span class="muted">${rows.length} unpaid</span><span>Owed <b>${money(owed)}</b></span></div>` : ''}`
      : `<div class="empty">${icon('invoices')}<b>${text ? 'No invoices match' : tab === 'unpaid' ? 'Nothing unpaid' : 'No invoices here'}</b>${!text && tab === 'unpaid' ? 'Open a finished work order and use Create invoice.' : ''}</div>`;
    $$('tr[data-id]', pane).forEach(tr => { tr.onclick = () => { location.hash = 'invoice-' + tr.dataset.id; }; });
  };
  $('#iq', pane).oninput = () => { clearTimeout(t); t = setTimeout(() => load().catch(fail), 300); };
  await load();
}

const AGE = [['cur', 'Not due yet'], ['a30', '1 to 30 days'], ['a60', '31 to 60'], ['a90', '61 to 90'], ['a91', 'Over 90']];
function ageKey(due) {
  if (!due) return 'cur';
  const d = Math.round((pdate(todayStr()) - pdate(due)) / 864e5);
  return d <= 0 ? 'cur' : d <= 30 ? 'a30' : d <= 60 ? 'a60' : d <= 90 ? 'a90' : 'a91';
}
async function agingPane(pane, token) {
  const rows = await q(sb.from('invoices').select('id, invoice_date, due_date, balance, customer_id, customers(name, phone)').eq('status', 'open').limit(5000));
  if (!live(token)) return;
  const by = {};
  for (const i of rows) {
    const c = by[i.customer_id] = by[i.customer_id] || { id: i.customer_id, name: i.customers?.name || '', phone: i.customers?.phone || '', cur: 0, a30: 0, a60: 0, a90: 0, a91: 0, total: 0, n: 0 };
    const b = Number(i.balance);
    c[ageKey(i.due_date)] += b; c.total += b; c.n++;
  }
  const list = Object.values(by).filter(c => Math.abs(c.total) > 0.004).sort((a, b) => b.total - a.total);
  const T = { cur: 0, a30: 0, a60: 0, a90: 0, a91: 0, total: 0 };
  for (const c of list) for (const k in T) T[k] += c[k];
  pane.innerHTML = `<section class="panel"><div class="hd"><h2>Who owes the shop</h2><span class="acts"><button id="acsv" ${list.length ? '' : 'disabled'}>${icon('download')}Download CSV</button><button id="aprint" ${list.length ? '' : 'disabled'}>${icon('print')}Print</button></span></div>
    ${list.length ? `<div class="scroll"><table class="stack aging"><thead><tr><th>Customer</th><th>Phone</th>${AGE.map(([, l]) => `<th class="num">${l}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
      ${list.map(c => `<tr class="click" data-c="${c.id}"><td><b>${esc(c.name)}</b><div class="muted small">${c.n} open invoice${c.n === 1 ? '' : 's'}</div></td><td class="nowrap">${esc(c.phone)}</td>${AGE.map(([k]) => `<td class="num ${['a60', 'a90', 'a91'].includes(k) && c[k] > 0 ? 'hot' : ''}">${c[k] ? money(c[k]) : ''}</td>`).join('')}<td class="num"><b>${money(c.total)}</b></td></tr>`).join('')}
      <tr class="sumrow"><td><b>Everyone</b></td><td></td>${AGE.map(([k]) => `<td class="num"><b>${money(T[k])}</b></td>`).join('')}<td class="num"><b>${money(T.total)}</b></td></tr></tbody></table></div>`
    : `<div class="empty">${icon('money')}<b>Nobody owes the shop</b>Unpaid invoices show up here, sorted by how late they are.</div>`}
    <div class="ft">Days late count from each invoice’s due date. An invoice on Due on receipt terms is due the day it’s written.</div></section>`;
  $$('tr[data-c]', pane).forEach(tr => { tr.onclick = () => { location.hash = 'customer-' + tr.dataset.c; }; });
  const head = ['Customer', 'Phone', ...AGE.map(a => a[1]), 'Total'];
  const body = list.map(c => [c.name, c.phone, ...AGE.map(([k]) => h2(c[k])), h2(c.total)]);
  const ac = $('#acsv', pane);
  if (ac) ac.onclick = () => download(`Who owes ${todayStr()}.csv`, [head, ...body, ['Everyone', '', ...AGE.map(([k]) => h2(T[k])), h2(T.total)]].map(r => r.map(csvCell).join(',')).join('\r\n'));
  const ap = $('#aprint', pane);
  if (ap) ap.onclick = () => printHtml(`<div class="hdr"><div><h1>Who owes the shop</h1>As of ${esc(fmtDate(todayStr()))}</div><img src="brand/logo.png" alt=""></div>
    <table><thead><tr>${head.map((h, i) => `<th class="${i > 1 ? 'r' : ''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${list.map(c => `<tr><td>${esc(c.name)}</td><td>${esc(c.phone)}</td>${AGE.map(([k]) => `<td class="r">${c[k] ? money(c[k]) : ''}</td>`).join('')}<td class="r"><b>${money(c.total)}</b></td></tr>`).join('')}
    <tr><td><b>Everyone</b></td><td></td>${AGE.map(([k]) => `<td class="r"><b>${money(T[k])}</b></td>`).join('')}<td class="r"><b>${money(T.total)}</b></td></tr></tbody></table>`);
}

async function viewInvoice(id, token) {
  const [inv, lines, pays] = await Promise.all([
    q(sb.from('invoices').select('*, customers(*), work_orders(counter_sale)').eq('id', id).maybeSingle()),
    q(sb.from('invoice_lines').select('*').eq('invoice_id', id).order('sort')),
    q(sb.from('payments').select('*').eq('invoice_id', id).order('paid_on').order('id')),
  ]);
  if (!live(token)) return;
  if (!inv) { main.innerHTML = '<div class="panel"><div class="empty"><b>That invoice wasn’t found</b><a href="#invoices">Back to invoices</a></div></div>'; return; }
  const cs = !!inv.work_orders?.counter_sale;
  const c = inv.customers, k = invKey(inv), isVoid = inv.status === 'void';
  const bal = Number(inv.balance), canPay = !isVoid && bal > 0;
  const partsL = lines.filter(l => l.kind !== 'labor'), laborL = lines.filter(l => l.kind === 'labor');
  const lineRow = l => `<tr><td>${l.kind === 'labor' ? esc(personName(l.employee_id)) : `<b>${esc(l.part_number || '')}</b>`}</td><td>${esc(l.description)}${l.taxable || inv.tax_exempt ? '' : ' <span class="tag">No tax</span>'}</td><td class="num">${l.kind === 'labor' ? h2(l.qty) + ' h' : qf(l.qty)}</td><td class="num">${money(l.unit_price)}</td><td class="num">${money(l.line_total)}</td></tr>`;
  const dueText = isVoid ? '' : bal <= 0 ? 'Paid in full' : `${money(bal)} due ${inv.due_date && inv.due_date !== inv.invoice_date ? fmtDate(inv.due_date) : 'on receipt'}`;
  main.innerHTML = `${ph(`${cs ? 'Sales receipt' : 'Invoice'} #${inv.id}`, `<span class="headline-status">${invBadge(inv)}<span class="${k === 'overdue' ? 'neg' : ''}">${esc(dueText)}</span></span><a href="#customer-${c.id}">${esc(c.name)}</a>${inv.work_order_id ? `, from <a href="#wo-${inv.work_order_id}">${cs ? 'counter sale' : 'work order'} #${inv.work_order_id}</a>` : ''}`,
    `${canPay ? `<button class="primary" id="ipay">${icon('money')}Record payment</button>` : ''}<button id="iprint">${icon('print')}Print</button>${!isVoid && Number(inv.paid) === 0 ? `<button class="quiet danger" id="ivoid">${icon('ban')}Void</button>` : ''}`)}
    ${isVoid ? `<div class="notice bad">${icon('ban')}<span>Voided ${esc(fmtDate((inv.voided_at || '').slice(0, 10)))}${inv.void_reason ? `: ${esc(inv.void_reason)}` : ''}. The work order is open again for changes.</span></div>` : ''}
    <section class="panel"><div class="doc"><div class="doc-top">
        <div><h3>${cs ? 'Sold to' : 'Bill to'}</h3><p><b>${esc(c.name)}</b>${custAddr(c) ? `<br>${custAddr(c)}` : ''}${c.phone ? `<br>${esc(c.phone)}` : ''}${c.email ? `<br>${esc(c.email)}` : ''}</p></div>
        <dl class="facts"><dt>${cs ? 'Date' : 'Invoice date'}</dt><dd>${esc(fmtDate(inv.invoice_date))}</dd>${cs ? '' : `<dt>Terms</dt><dd>${esc(inv.terms || 'Due on receipt')}</dd>`}
          ${inv.po_number ? `<dt>PO number</dt><dd>${esc(inv.po_number)}</dd>` : ''}${inv.unit_label ? `<dt>Unit</dt><dd>${esc(inv.unit_label)}</dd>` : ''}${inv.tax_exempt ? '<dt>Sales tax</dt><dd>Exempt</dd>' : ''}</dl></div></div>
      <div class="scroll"><table class="stack"><thead><tr><th>Part number</th><th>Description</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr></thead><tbody>
        ${partsL.length ? `<tr class="sec"><td colspan="5">Parts</td></tr>${partsL.map(lineRow).join('')}` : ''}
        ${laborL.length ? `<tr class="sec"><td colspan="5">Labor</td></tr>${laborL.map(lineRow).join('')}` : ''}</tbody></table></div>
      <div class="sumbox"><div><span>Parts</span><span>${money(inv.parts_total)}</span></div><div><span>Labor</span><span>${money(inv.labor_total)}</span></div>
        <div><span>${inv.tax_exempt ? 'Sales tax, exempt' : `Sales tax ${qf(inv.tax_rate)}% on ${money(inv.taxable_total)}`}</span><span>${money(inv.tax)}</span></div>
        <div class="t"><span>Total</span><span>${money(inv.total)}</span></div>${Number(inv.paid) ? `<div><span>Paid</span><span>−${money(inv.paid)}</span></div>` : ''}
        ${isVoid ? '' : `<div class="due ${bal <= 0 ? 'zero' : ''}"><span>${bal <= 0 ? 'Paid in full' : 'Balance due'}</span><span>${money(Math.max(0, bal))}</span></div>`}</div></section>
    <div>
      <section class="panel"><div class="hd"><h2>Payments</h2>${canPay ? `<button class="quiet" id="ipay2">${icon('plus')}Record payment</button>` : ''}</div>
        ${pays.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>How</th><th>Reference</th><th>Taken by</th><th class="num">Amount</th><th></th></tr></thead><tbody>
          ${pays.map(p => `<tr><td class="nowrap">${esc(fmtDate(p.paid_on))}</td><td>${esc(PAY[p.method] || p.method)}</td><td>${esc(p.reference || '')}</td><td>${esc(personName(p.received_by))}</td><td class="num">${money(p.amount)}</td><td class="num"><button class="quiet danger icon-only" data-rmp="${p.id}" aria-label="Remove payment">${icon('trash')}</button></td></tr>`).join('')}</tbody></table></div>`
        : `<p class="empty">${isVoid ? 'No payments.' : 'No payments yet.'}</p>`}</section>
      <section class="panel"><div class="hd"><h2>Note on this ${cs ? 'receipt' : 'invoice'}</h2><span class="saved" id="insv"></span></div><div class="bd">
        <textarea id="inote" placeholder="Prints on the ${cs ? 'receipt' : 'invoice'} above the shop note" ${isVoid ? 'disabled' : ''}>${esc(inv.notes || '')}</textarea></div></section></div>`;
  const again = () => route();
  for (const b of ['#ipay', '#ipay2']) { const el = $(b); if (el) el.onclick = () => paymentDialog(inv, again); }
  $('#iprint').onclick = () => (cs ? printReceipt : printInvoice)(inv, lines, pays);
  if (state.payNow === inv.id) { state.payNow = null; if (canPay) paymentDialog(inv, again); }
  const iv = $('#ivoid');
  if (iv) iv.onclick = () => {
    openDialog(`Void invoice #${inv.id}`, `<form id="vf"><p>Voiding keeps the invoice on record but takes it off the books. Work order #${inv.work_order_id || ''} opens again so you can fix it and invoice again.</p>
      <div class="field"><label for="vr">Reason</label><input id="vr" name="reason" required placeholder="Wrong part billed"></div><button class="danger">Void invoice</button></form>`);
    $('#vf', dlg).onsubmit = async e => {
      e.preventDefault();
      const v = fd(e.target);
      await busy(e.submitter, async () => { await q(sb.rpc('void_invoice', { p_id: inv.id, p_reason: v.reason })); closeDialog(); ok(`Invoice #${inv.id} voided`); again(); });
    };
  };
  $$('[data-rmp]').forEach(b => {
    b.onclick = guard(async () => {
      const p = pays.find(x => String(x.id) === b.dataset.rmp);
      if (!await confirmBox('Remove payment', `Remove the ${money(p.amount)} ${PAY[p.method].toLowerCase()} payment from ${fmtDate(p.paid_on)}?`, 'Remove', true)) return;
      await q(sb.from('payments').delete().eq('id', p.id));
      ok('Payment removed');
      again();
    });
  });
  const note = $('#inote');
  note.onchange = guard(async () => {
    await q(sb.from('invoices').update({ notes: blank(note.value) }).eq('id', inv.id));
    inv.notes = blank(note.value);
    const s = $('#insv'); s.textContent = 'Saved'; setTimeout(() => { s.textContent = ''; }, 1800);
  });
}
function paymentDialog(inv, after) {
  const bal = Number(inv.balance);
  const REF = { cash: ['Note', 'Optional'], check: ['Check number', ''], card: ['Last 4 digits or approval code', 'Optional'], other: ['How they paid', 'ACH, Zelle, trade'] };
  let method = 'cash';
  openDialog(`Payment on invoice #${inv.id}`, `<form id="payf"><p>Balance due <b style="font:700 24px/1 var(--disp)">${money(bal)}</b></p>
    <label>How they paid</label><div class="seg" id="pmeth" style="margin:0 0 14px">${Object.entries(PAY).map(([k, v]) => `<button type="button" data-m="${k}" class="${k === method ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div class="grid2"><div class="field"><label for="pa">Amount</label><input id="pa" name="amount" inputmode="decimal" value="${bal.toFixed(2)}" required></div>
      <div class="field"><label for="pd">Date</label><input id="pd" name="paid_on" type="date" value="${todayStr()}" required></div></div>
    <div class="field"><label for="pr" id="prl">Note</label><input id="pr" name="reference" placeholder="Optional"></div>
    <div class="notice info" id="pchg" hidden></div>
    <p class="muted small">Card payments are recorded here, not charged. Run the card on your card machine as usual.</p>
    <button class="primary">${icon('money')}Record payment</button></form>`);
  const f = $('#payf', dlg), amt = $('#pa', dlg), chg = $('#pchg', dlg);
  const upd = () => {
    const a = num(amt.value);
    const over = a !== null && a > bal + 0.004;
    chg.hidden = !over;
    if (over) chg.textContent = method === 'cash' ? `Change due ${money(a - bal)}. The payment is recorded as ${money(bal)}.` : `That’s more than the ${money(bal)} balance.`;
  };
  $$('[data-m]', dlg).forEach(b => {
    b.onclick = () => {
      method = b.dataset.m;
      $$('[data-m]', dlg).forEach(x => x.classList.toggle('on', x === b));
      $('#prl', dlg).textContent = REF[method][0];
      $('#pr', dlg).placeholder = REF[method][1];
      upd();
    };
  });
  amt.oninput = upd;
  f.onsubmit = async e => {
    e.preventDefault();
    const v = fd(f);
    let a = num(v.amount);
    if (!(a > 0)) { toast('Enter the amount paid', 'err'); return; }
    if (a > bal + 0.004) { if (method !== 'cash') { toast(`That’s more than the ${money(bal)} balance`, 'err'); return; } a = bal; }
    await busy(e.submitter, async () => {
      await q(sb.from('payments').insert({ invoice_id: inv.id, amount: r2(a), method, reference: blank(v.reference), paid_on: v.paid_on || todayStr() }));
      closeDialog();
      ok(r2(a) >= bal ? `Invoice #${inv.id} paid in full` : `${money(a)} recorded. ${money(bal - a)} still owed.`);
      after();
    });
  };
  setTimeout(() => { amt.focus(); amt.select(); }, 60);
}
// Printed invoice laid out like a QuickBooks Desktop invoice: boxed header fields, ruled item grid, totals box
const QB_CSS = `@page{size:letter;margin:0.45in}
  #print-area .qb{font:9.5pt/1.3 Arial,Helvetica,sans-serif;color:#000}
  #print-area .qb table{width:100%;border-collapse:collapse;margin:0}
  #print-area .qb th,#print-area .qb td{border:1px solid #000;padding:3px 6px;vertical-align:top;text-align:left;background:none}
  #print-area .qb th{background:#E6E6E6;font:bold 9.5pt/1.3 Arial,Helvetica,sans-serif;color:#000;text-align:center;white-space:normal;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  #print-area .qb .r{text-align:right}#print-area .qb .c{text-align:center}
  #print-area .qb .top{display:flex;justify-content:space-between;align-items:flex-start;gap:24px}
  #print-area .qb .co img{width:2.1in;height:auto;display:block;margin:0 0 6px}
  #print-area .qb .co{line-height:1.35}
  #print-area .qb .ttl{text-align:right}
  #print-area .qb .ttl h1{font:bold 22pt/1 Arial,Helvetica,sans-serif;margin:0 0 8px;letter-spacing:.02em}
  #print-area .qb .ttl table{width:2.6in;margin-left:auto}
  #print-area .qb .boxes{display:flex;gap:0.35in;margin:18px 0 12px}
  #print-area .qb .boxes table{width:3.3in}
  #print-area .qb .boxes td{height:0.95in;line-height:1.35}
  #print-area .qb .fields{margin:0 0 -1px}
  #print-area .qb .items td{border-top:0;border-bottom:0}
  #print-area .qb .items tr.last td{border-bottom:1px solid #000}
  #print-area .qb .items tr.sec td{font-weight:bold}
  #print-area .qb .foot{display:flex;justify-content:space-between;gap:0.3in;margin-top:-1px}
  #print-area .qb .msg{flex:1;border:1px solid #000;padding:6px 8px;white-space:pre-line;min-height:0.9in}
  #print-area .qb .msg b{display:block;margin:0 0 3px}
  #print-area .qb .tot{width:3.1in;margin:0}
  #print-area .qb .tot td{border:1px solid #000;padding:4px 8px}
  #print-area .qb .tot td:first-child{font-weight:bold}
  #print-area .qb .tot tr.big td{font-size:11pt;font-weight:bold}
  #print-area .qb .void{display:inline-block;margin-top:6px;border:2px solid #000;padding:2px 10px;font-weight:bold;font-size:14pt}`;
function printInvoice(inv, lines, pays) {
  const c = inv.customers, s = state.settings;
  const partsL = lines.filter(l => l.kind !== 'labor'), laborL = lines.filter(l => l.kind === 'labor');
  const row = l => `<tr><td>${esc(l.kind === 'labor' ? 'Labor' : l.part_number || 'Part')}</td><td>${esc(l.description)}${!l.taxable && !inv.tax_exempt && l.kind !== 'labor' ? ' (non-taxable)' : ''}</td><td class="r">${l.kind === 'labor' ? h2(l.qty) : qf(l.qty)}</td><td class="r">${Number(l.unit_price).toFixed(2)}</td><td class="r">${Number(l.line_total).toFixed(2)}</td></tr>`;
  const body = [...partsL.map(row), ...laborL.map(row)];
  const filler = Math.max(0, 14 - body.length);
  const subtotal = Number(inv.parts_total) + Number(inv.labor_total);
  const bal = Number(inv.balance);
  const due = inv.due_date && inv.due_date !== inv.invoice_date ? fmtDate(inv.due_date) : 'Due on receipt';
  const msg = [inv.notes, s.invoice_note].filter(Boolean).join('\n\n');
  printHtml(`<style>${QB_CSS}</style><div class="qb">
    <div class="top"><div class="co"><img src="brand/logo.png" alt=""><b>${esc(s.shop_name)}</b>${s.shop_address ? `<br>${esc(s.shop_address).replace(/\n/g, '<br>')}` : ''}${s.shop_phone ? `<br>${esc(s.shop_phone)}` : ''}</div>
      <div class="ttl"><h1>Invoice</h1><table><tr><th>Date</th><th>Invoice #</th></tr><tr><td class="c">${esc(fmtDate(inv.invoice_date))}</td><td class="c">${inv.id}</td></tr></table>${inv.status === 'void' ? '<span class="void">VOID</span>' : ''}</div></div>
    <div class="boxes"><table><tr><th style="text-align:left">Bill To</th></tr><tr><td><b>${esc(c.name)}</b>${c.contact_name ? `<br>Attn: ${esc(c.contact_name)}` : ''}${custAddr(c) ? `<br>${custAddr(c)}` : ''}${c.phone ? `<br>${esc(c.phone)}` : ''}</td></tr></table>
      <table><tr><th style="text-align:left">Unit</th></tr><tr><td>${esc(inv.unit_label || '')}</td></tr></table></div>
    <table class="fields"><tr><th>P.O. No.</th><th>Terms</th><th>Due Date</th><th>Work Order</th></tr>
      <tr><td class="c">${esc(inv.po_number || '')}</td><td class="c">${esc(inv.terms || 'Due on receipt')}</td><td class="c">${esc(due)}</td><td class="c">${inv.work_order_id || ''}</td></tr></table>
    <table class="items"><colgroup><col style="width:1.35in"><col><col style="width:0.6in"><col style="width:0.85in"><col style="width:0.95in"></colgroup>
      <thead><tr><th>Item</th><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
      <tbody>${body.join('')}${filler ? `<tr><td style="height:${(filler * 0.22).toFixed(2)}in"></td><td></td><td></td><td></td><td></td></tr>` : ''}<tr class="last"><td></td><td></td><td></td><td></td><td></td></tr></tbody></table>
    <div class="foot"><div class="msg">${msg ? esc(msg) : ''}</div>
      <table class="tot"><tr><td>Subtotal</td><td class="r">${money(subtotal)}</td></tr>
        <tr><td>${inv.tax_exempt ? 'Sales Tax (exempt)' : `Sales Tax (${qf(inv.tax_rate)}%)`}</td><td class="r">${money(inv.tax)}</td></tr>
        <tr class="big"><td>Total</td><td class="r">${money(inv.total)}</td></tr>
        <tr><td>Payments/Credits</td><td class="r">${Number(inv.paid) ? '-' + money(inv.paid) : money(0)}</td></tr>
        <tr class="big"><td>Balance Due</td><td class="r">${inv.status === 'void' ? money(0) : money(Math.max(0, bal))}</td></tr></table></div>
    ${pays.length ? `<p style="margin:8px 0 0;font-size:8.5pt">Payments received: ${pays.map(p => `${esc(fmtDate(p.paid_on))} ${esc(PAY[p.method])}${p.method === 'check' && p.reference ? ` #${esc(p.reference)}` : ''} ${money(p.amount)}`).join('; ')}</p>` : ''}</div>`, `Invoice ${inv.id} ${c.name}`);
}
// A counter sale prints as a plain sales receipt: what was sold, the tax, how they paid. No terms, unit or work order.
function printReceipt(inv, lines, pays) {
  const c = inv.customers, s = state.settings;
  const body = lines.map(l => `<tr><td>${esc(l.kind === 'labor' ? 'Labor' : l.part_number || 'Item')}</td><td>${esc(l.description)}${!l.taxable && !inv.tax_exempt && l.kind !== 'labor' ? ' (non-taxable)' : ''}</td><td class="r">${l.kind === 'labor' ? h2(l.qty) : qf(l.qty)}</td><td class="r">${Number(l.unit_price).toFixed(2)}</td><td class="r">${Number(l.line_total).toFixed(2)}</td></tr>`);
  const filler = Math.max(0, 8 - body.length);
  const subtotal = Number(inv.parts_total) + Number(inv.labor_total);
  const paid = Number(inv.paid), bal = Number(inv.balance);
  const how = pays.length ? [...new Set(pays.map(p => PAY[p.method] || p.method))].join(', ') : 'Charged to account';
  const ref = pays.map(p => p.reference).filter(Boolean).join(', ');
  const msg = [inv.notes, s.invoice_note].filter(Boolean).join('\n\n');
  printDoc(`<style>${QB_CSS}</style><div class="qb">
    <div class="top"><div class="co"><img src="brand/logo.png" alt=""><b>${esc(s.shop_name)}</b>${s.shop_address ? `<br>${esc(s.shop_address).replace(/\n/g, '<br>')}` : ''}${s.shop_phone ? `<br>${esc(s.shop_phone)}` : ''}</div>
      <div class="ttl"><h1>Sales Receipt</h1><table><tr><th>Date</th><th>Sale No.</th></tr><tr><td class="c">${esc(fmtDate(inv.invoice_date))}</td><td class="c">${inv.id}</td></tr></table>${inv.status === 'void' ? '<span class="void">VOID</span>' : ''}</div></div>
    <div class="boxes"><table><tr><th style="text-align:left">Sold To</th></tr><tr><td><b>${esc(c.name)}</b>${custAddr(c) ? `<br>${custAddr(c)}` : ''}${c.phone ? `<br>${esc(c.phone)}` : ''}</td></tr></table></div>
    <table class="fields"><tr><th>Payment Method</th><th>Check / Ref No.</th><th>P.O. No.</th></tr>
      <tr><td class="c">${esc(how)}</td><td class="c">${esc(ref)}</td><td class="c">${esc(inv.po_number || '')}</td></tr></table>
    <table class="items"><colgroup><col style="width:1.35in"><col><col style="width:0.6in"><col style="width:0.85in"><col style="width:0.95in"></colgroup>
      <thead><tr><th>Item</th><th>Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
      <tbody>${body.join('')}${filler ? `<tr><td style="height:${(filler * 0.22).toFixed(2)}in"></td><td></td><td></td><td></td><td></td></tr>` : ''}<tr class="last"><td></td><td></td><td></td><td></td><td></td></tr></tbody></table>
    <div class="foot"><div class="msg">${msg ? esc(msg) : ''}</div>
      <table class="tot"><tr><td>Subtotal</td><td class="r">${money(subtotal)}</td></tr>
        <tr><td>${inv.tax_exempt ? 'Sales Tax (exempt)' : `Sales Tax (${qf(inv.tax_rate)}%)`}</td><td class="r">${money(inv.tax)}</td></tr>
        <tr class="big"><td>Total</td><td class="r">${money(inv.total)}</td></tr>
        ${paid ? `<tr><td>Paid</td><td class="r">${money(paid)}</td></tr>` : ''}
        ${bal > 0.004 && inv.status !== 'void' ? `<tr class="big"><td>Balance Due</td><td class="r">${money(bal)}</td></tr>` : ''}</table></div>
    ${bal <= 0.004 && paid && inv.status !== 'void' ? '<p style="margin:10px 0 0;font:bold 11pt Arial,Helvetica,sans-serif">Paid in full. Thank you.</p>' : ''}</div>`, `Sales receipt ${inv.id} ${c.name}`);
}
function printStatement(c, open) {
  const list = [...open].sort((a, b) => (a.invoice_date < b.invoice_date ? -1 : 1));
  const total = list.reduce((a, i) => a + Number(i.balance), 0);
  const late = i => { const d = i.due_date ? Math.round((pdate(todayStr()) - pdate(i.due_date)) / 864e5) : 0; return d > 0 ? `${d} days` : ''; };
  printHtml(`<div class="hdr"><div><img src="brand/logo.png" alt=""><p style="margin:8px 0 0">${shopBlock()}</p></div><div style="text-align:right"><h1>Statement</h1>${esc(fmtDate(todayStr()))}</div></div>
    <div class="two"><div><h3>To</h3><b>${esc(c.name)}</b>${custAddr(c) ? `<br>${custAddr(c)}` : ''}</div><div><h3>Terms</h3>${esc(c.terms || 'Due on receipt')}</div></div>
    <table><thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th>Past due</th><th class="r">Total</th><th class="r">Paid</th><th class="r">Balance</th></tr></thead><tbody>
      ${list.map(i => `<tr><td>#${i.id}</td><td>${esc(fmtDate(i.invoice_date))}</td><td>${esc(fmtDate(i.due_date))}</td><td>${late(i)}</td><td class="r">${money(i.total)}</td><td class="r">${money(i.paid)}</td><td class="r">${money(i.balance)}</td></tr>`).join('')}</tbody></table>
    <div class="tot"><div class="big"><span>Amount due</span><span>${money(total)}</span></div></div>
    ${state.settings.invoice_note ? `<div class="note">${esc(state.settings.invoice_note)}</div>` : ''}`, `Statement ${c.name}`);
}

/* ---------- Photos on work orders ---------- */
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const sc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * sc);
    cv.height = Math.round(img.naturalHeight * sc);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
    return blob ? { blob, ext: 'jpg', type: 'image/jpeg' } : null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
async function uploadPhoto(woId, file) {
  const small = await shrinkPhoto(file);
  const up = small || { blob: file, ext: (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg', type: file.type || 'image/jpeg' };
  const path = `${woId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${up.ext}`;
  const { error } = await sb.storage.from('wo-photos').upload(path, up.blob, { contentType: up.type, upsert: false });
  if (error) throw error;
  try { await q(sb.from('wo_photos').insert({ work_order_id: woId, path })); }
  catch (e) { await sb.storage.from('wo-photos').remove([path]); throw e; }
}
async function photosPanel(box, woId, canAdd) {
  const rows = await q(sb.from('wo_photos').select('*').eq('work_order_id', woId).order('id'));
  const urls = {};
  if (rows.length) {
    const { data, error } = await sb.storage.from('wo-photos').createSignedUrls(rows.map(r => r.path), 3600);
    if (error) throw error;
    for (const d of data || []) if (d.signedUrl) urls[d.path] = d.signedUrl;
  }
  box.innerHTML = `<div class="hd"><h2>Photos${rows.length ? ` <span class="muted" style="font-weight:500">${rows.length}</span>` : ''}</h2>${canAdd ? `<button class="quiet" id="phadd">${icon('photo')}Add photos</button><input type="file" id="phfile" accept="image/*" multiple hidden>` : ''}</div>
    ${rows.length ? `<div class="photos">${rows.map((r, i) => `<button class="ph-t" data-ph="${i}" aria-label="Open photo ${i + 1}${r.caption ? ': ' + esc(r.caption) : ''}">${urls[r.path] ? `<img src="${esc(urls[r.path])}" alt="" loading="lazy">` : ''}</button>`).join('')}</div>`
      : `<p class="empty" style="padding:16px">${canAdd ? 'No photos yet. Take before and after shots, damage and serial plates.' : 'No photos.'}</p>`}`;
  const again = () => photosPanel(box, woId, canAdd).catch(fail);
  const add = $('#phadd', box), file = $('#phfile', box);
  if (add) {
    add.onclick = () => file.click();
    file.onchange = guard(async () => {
      const files = [...file.files];
      file.value = '';
      if (!files.length) return;
      add.disabled = true;
      let n = 0;
      try {
        for (const f of files) { add.textContent = `Uploading ${n + 1} of ${files.length}`; await uploadPhoto(woId, f); n++; }
        ok(`${n} photo${n === 1 ? '' : 's'} added`);
      } finally { again(); }
    });
  }
  $$('[data-ph]', box).forEach(b => { b.onclick = () => { const r = rows[+b.dataset.ph]; photoDialog(r, urls[r.path], again); }; });
}
function photoDialog(r, url, after) {
  const mine = isStaff() || r.taken_by === state.me.id;
  openDialog('Photo', `<div class="lightbox">${url ? `<img src="${esc(url)}" alt="${esc(r.caption || 'Work order photo')}">` : '<p class="muted">This photo couldn’t be loaded.</p>'}</div>
    <p class="muted small" style="margin:10px 0">Added by ${esc(personName(r.taken_by) || 'a former employee')}, ${esc(fmtWhen(r.created_at))}</p>
    ${mine ? `<form id="capf" class="row" style="flex-wrap:nowrap"><input name="caption" value="${esc(r.caption || '')}" placeholder="Caption, like Driver side before" aria-label="Caption"><button>Save</button></form>` : r.caption ? `<p>${esc(r.caption)}</p>` : ''}
    <div class="row" style="margin-top:12px">${url ? `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">${icon('download')}Full size</a>` : ''}${mine ? `<button class="quiet danger" id="phdel">${icon('trash')}Delete photo</button>` : ''}</div>`, { wide: true });
  const cf = $('#capf', dlg);
  if (cf) cf.onsubmit = async e => { e.preventDefault(); await busy(e.submitter, async () => { await q(sb.from('wo_photos').update({ caption: blank(cf.caption.value) }).eq('id', r.id)); closeDialog(); ok('Caption saved'); after(); }); };
  const del = $('#phdel', dlg);
  if (del) del.onclick = guard(async () => {
    if (!await confirmBox('Delete photo', 'Delete this photo for good?', 'Delete', true)) return;
    await q(sb.from('wo_photos').delete().eq('id', r.id));
    await sb.storage.from('wo-photos').remove([r.path]);
    ok('Photo deleted');
    after();
  });
}

/* ---------- Parts orders: special orders, purchase orders, reorder list ---------- */
const SO_SEL = '*, customers(id, name), vendors(name), units(unit_number, year, make, model)';
async function openPoLines() {
  return q(sb.from('po_lines').select('special_order_id, po_id, purchase_orders!inner(status)').not('special_order_id', 'is', null).in('purchase_orders.status', ['draft', 'ordered']).limit(5000));
}
async function viewOrders(_, token) {
  let tab = store.get('ordersTab', 'special');
  if (!['special', 'pos', 'reorder'].includes(tab)) tab = 'special';
  main.innerHTML = `${ph('Parts orders', '', `<button id="onewpo">${icon('plus')}Purchase order</button><button class="primary" id="onewso">${icon('plus')}Special order</button>`)}
    <div class="tabs" id="otabs">${[['special', 'Special orders'], ['pos', 'Purchase orders'], ['reorder', 'Reorder list']].map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div><div id="opane">${skel()}</div>`;
  const show = async k => {
    store.set('ordersTab', k);
    $$('#otabs button').forEach(b => b.classList.toggle('on', b.dataset.t === k));
    await ORDERS[k]($('#opane'), token, () => show(k));
  };
  $('#onewso').onclick = guard(() => soDialog(null, {}, () => show('special')));
  $('#onewpo').onclick = () => newPODialog();
  $$('#otabs button').forEach(b => { b.onclick = () => show(b.dataset.t).catch(fail); });
  await show(tab);
}
const SO_FILT = { waiting: ['Waiting', ['to_order', 'ordered']], arrived: ['Arrived', ['arrived']], on_wo: ['On work orders', ['on_wo']], cancelled: ['Cancelled', ['cancelled']], all: ['All', null] };
const SO_ORDER = { to_order: 0, ordered: 1, arrived: 2, on_wo: 3, cancelled: 4 };
const ORDERS = {
  async special(pane, token, again) {
    const f = { f: 'waiting', vendor: '', q: '', ...store.get('soFilter', {}) };
    if (!SO_FILT[f.f]) f.f = 'waiting';
    const [rows, onPo] = await Promise.all([q(sb.from('special_orders').select(SO_SEL).order('id', { ascending: false }).limit(1000)), openPoLines()]);
    if (!live(token)) return;
    const poOf = {};
    for (const l of onPo) poOf[l.special_order_id] = l.po_id;
    const vendors = [...new Map(rows.filter(o => o.vendor_id).map(o => [String(o.vendor_id), o.vendors?.name || ''])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const cnt = k => rows.filter(o => !SO_FILT[k][1] || SO_FILT[k][1].includes(o.status)).length;
    pane.innerHTML = `<section class="panel"><div class="hd"><span class="seg" id="sof">${Object.entries(SO_FILT).map(([k, v]) => `<button data-f="${k}" class="${k === f.f ? 'on' : ''}">${v[0]}${k === 'all' ? '' : ` ${cnt(k)}`}</button>`).join('')}</span>
        <select id="sov" style="width:auto;max-width:220px" aria-label="Vendor"><option value="">Every vendor</option>${vendors.map(([id, n]) => `<option value="${id}" ${id === f.vendor ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <input id="soq" data-search placeholder="Customer or part" value="${esc(f.q)}" autocomplete="off" style="flex:1 1 180px" aria-label="Search special orders"></div>
      <div class="bulk" id="sobulk" hidden><span id="socnt"></span><span class="acts"><button class="mini" data-b="ordered">Mark ordered</button><button class="mini good" data-b="arrived">${icon('arrived')}Mark arrived</button><button class="mini primary" data-b="move">Move to work order</button></span></div>
      <div id="solist"></div></section>`;
    const draw = () => {
      const fk = $('#sof .on', pane).dataset.f, vend = $('#sov', pane).value, text = $('#soq', pane).value.trim().toLowerCase();
      store.set('soFilter', { f: fk, vendor: vend, q: $('#soq', pane).value.trim() });
      const list = rows.filter(o => (!SO_FILT[fk][1] || SO_FILT[fk][1].includes(o.status)) && (!vend || String(o.vendor_id) === vend)
        && (!text || words(text).every(w => `${o.customers?.name} ${o.part_number} ${o.description} ${o.vendor_ref}`.toLowerCase().includes(w.toLowerCase()))))
        .sort((a, b) => SO_ORDER[a.status] - SO_ORDER[b.status] || (a.vendors?.name || '').localeCompare(b.vendors?.name || '') || a.id - b.id);
      const act = o => o.status === 'to_order' ? `<button class="mini" data-one="ordered" data-id="${o.id}">Ordered</button>`
        : o.status === 'ordered' ? `<button class="mini good" data-one="arrived" data-id="${o.id}">Arrived</button>`
          : o.status === 'arrived' ? `<button class="mini primary" data-one="move" data-id="${o.id}">To work order</button>`
            : o.status === 'on_wo' && o.work_order_id ? `<a href="#wo-${o.work_order_id}">Work order #${o.work_order_id}</a>` : '';
      $('#solist', pane).innerHTML = list.length ? `<div class="scroll"><table class="stack"><thead><tr><th class="chk"><input type="checkbox" id="soall" aria-label="Select all"></th><th>Customer</th><th>Part</th><th class="num">Qty</th><th>Vendor</th><th>Status</th><th>Ordered</th><th>Expected</th><th></th></tr></thead><tbody>
        ${list.map(o => `<tr class="click ${o.status === 'on_wo' || o.status === 'cancelled' ? 'gone' : ''}" data-row="${o.id}"><td class="chk">${['on_wo', 'cancelled'].includes(o.status) ? '' : `<input type="checkbox" data-pick="${o.id}" aria-label="Select">`}</td>
          <td><b>${esc(o.customers?.name || '')}</b>${o.units ? `<div class="muted small">${esc(unitLabel(o.units))}</div>` : ''}</td>
          <td><span class="strike"><b>${esc(o.part_number || '')}</b> ${esc(o.description)}</span>${o.vendor_ref ? `<div class="muted small">Order ${esc(o.vendor_ref)}</div>` : ''}</td><td class="num">${qf(o.qty)}</td>
          <td>${esc(o.vendors?.name || '')}</td><td>${soBadge(o)}${poOf[o.id] ? ` <a class="tag" href="#po-${poOf[o.id]}">PO #${poOf[o.id]}</a>` : ''}</td>
          <td class="nowrap">${o.ordered_at ? esc(fmtDate(o.ordered_at.slice(0, 10))) : ''}</td><td class="nowrap ${o.status === 'ordered' && o.expected_date && o.expected_date < todayStr() ? 'low' : ''}">${esc(fmtDate(o.expected_date))}</td><td class="num nowrap">${act(o)}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="empty">${icon('orders')}<b>${text || vend ? 'Nothing matches' : fk === 'waiting' ? 'Nothing on order' : 'Nothing here'}</b>${fk === 'waiting' && !text && !vend ? 'Use Special order to log a part you’re ordering for a customer.' : ''}</div>`;
      const sel = () => $$('[data-pick]', pane).filter(c => c.checked).map(c => rows.find(o => String(o.id) === c.dataset.pick));
      const bulk = () => { const s = sel(); $('#sobulk', pane).hidden = !s.length; $('#socnt', pane).textContent = `${s.length} selected`; };
      $$('[data-pick]', pane).forEach(c => { c.onclick = e => e.stopPropagation(); c.onchange = bulk; });
      const all = $('#soall', pane);
      if (all) all.onchange = () => { $$('[data-pick]', pane).forEach(c => { c.checked = all.checked; }); bulk(); };
      $$('tr[data-row]', pane).forEach(tr => { tr.onclick = e => { if (e.target.closest('button,a,input')) return; soDialog(rows.find(o => String(o.id) === tr.dataset.row), {}, again).catch(fail); }; });
      $$('[data-one]', pane).forEach(b => { b.onclick = guard(() => soAction(b.dataset.one, [rows.find(o => String(o.id) === b.dataset.id)], again)); });
      $$('[data-b]', pane).forEach(b => { b.onclick = guard(() => soAction(b.dataset.b, sel(), again)); });
      bulk();
    };
    $$('#sof button', pane).forEach(b => { b.onclick = () => { $$('#sof button', pane).forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    $('#sov', pane).onchange = draw;
    let t = 0;
    $('#soq', pane).oninput = () => { clearTimeout(t); t = setTimeout(draw, 200); };
    draw();
  },

  async pos(pane, token) {
    let f = store.get('poFilter', 'open');
    const rows = await q(sb.from('purchase_orders').select('*, vendors(name), po_lines(qty, qty_received, unit_cost)').order('id', { ascending: false }).limit(300));
    if (!live(token)) return;
    const F = { open: ['Open', ['draft', 'ordered']], received: ['Received', ['received']], cancelled: ['Cancelled', ['cancelled']], all: ['All', null] };
    if (!F[f]) f = 'open';
    pane.innerHTML = `<section class="panel"><div class="hd"><span class="seg" id="pof">${Object.entries(F).map(([k, v]) => `<button data-f="${k}" class="${k === f ? 'on' : ''}">${v[0]}</button>`).join('')}</span></div><div id="polist"></div></section>`;
    const draw = () => {
      const k = $('#pof .on', pane).dataset.f;
      store.set('poFilter', k);
      const list = rows.filter(p => !F[k][1] || F[k][1].includes(p.status));
      $('#polist', pane).innerHTML = list.length ? `<div class="scroll"><table class="stack"><thead><tr><th>PO</th><th>Vendor</th><th>Status</th><th>Created</th><th>Ordered</th><th>Expected</th><th class="num">Lines</th><th class="num">Cost</th></tr></thead><tbody>
        ${list.map(p => `<tr class="click" data-po="${p.id}"><td><b>#${p.id}</b></td><td>${esc(p.vendors?.name || '')}</td><td>${badge(p.status, PO_ST[p.status])}</td><td class="nowrap">${esc(fmtDate(p.created_at.slice(0, 10)))}</td><td class="nowrap">${p.ordered_at ? esc(fmtDate(p.ordered_at.slice(0, 10))) : ''}</td><td class="nowrap">${esc(fmtDate(p.expected_date))}</td>
          <td class="num">${p.po_lines.length}</td><td class="num">${money(p.po_lines.reduce((a, l) => a + l.qty * (Number(l.unit_cost) || 0), 0))}</td></tr>`).join('')}</tbody></table></div>`
        : `<div class="empty">${icon('orders')}<b>No purchase orders here</b>Start one with Purchase order, or from the Reorder list.</div>`;
      $$('tr[data-po]', pane).forEach(tr => { tr.onclick = () => { location.hash = 'po-' + tr.dataset.po; }; });
    };
    $$('#pof button', pane).forEach(b => { b.onclick = () => { $$('#pof button', pane).forEach(x => x.classList.toggle('on', x === b)); draw(); }; });
    draw();
  },

  async reorder(pane, token) {
    const [items, sos, onPo] = await Promise.all([q(sb.rpc('reorder_list')), q(sb.from('special_orders').select(SO_SEL).eq('status', 'to_order').order('id')), openPoLines()]);
    if (!live(token)) return;
    const busySo = new Set(onPo.map(l => l.special_order_id));
    const freeSo = sos.filter(o => !busySo.has(o.id));
    const target = i => Number(i.max_qty) > 0 ? Number(i.max_qty) : Number(i.reorder_point) * 2;
    const sugg = i => Math.max(0, Math.ceil(target(i) - Number(i.qty_on_hand) - Number(i.on_order)));
    const groups = {};
    for (const i of items) (groups[i.vendor_id || 0] = groups[i.vendor_id || 0] || { items: [], sos: [] }).items.push(i);
    for (const o of freeSo) (groups[o.vendor_id || 0] = groups[o.vendor_id || 0] || { items: [], sos: [] }).sos.push(o);
    const vname = id => state.vendors.find(v => v.id === Number(id))?.name || 'Vendor';
    const keys = Object.keys(groups).filter(k => k !== '0').sort((a, b) => vname(a).localeCompare(vname(b)));
    if (groups[0]) keys.push('0');
    pane.innerHTML = keys.length ? keys.map(k => {
      const g = groups[k], nov = k === '0';
      return `<section class="panel" data-v="${k}"><div class="hd"><h2>${nov ? 'No vendor set' : esc(vname(k))}</h2>${nov ? '' : `<button class="primary mini" data-mk="${k}">${icon('plus')}Create purchase order</button>`}</div>
        ${nov ? '<div class="notice" style="margin:12px 16px 0">Give these parts a vendor so they can go on a purchase order.</div>' : ''}
        <div class="scroll"><table class="stack"><thead><tr>${nov ? '' : '<th class="chk"></th>'}<th>Part</th><th class="num">On hand</th><th class="num">Reorder at</th><th class="num">Stock up to</th><th class="num">On order</th><th class="num">Order</th><th class="num">Cost each</th></tr></thead><tbody>
        ${g.sos.map(o => `<tr>${nov ? '' : `<td class="chk"><input type="checkbox" data-so="${o.id}" checked aria-label="Include"></td>`}<td><b>${esc(o.part_number || '')}</b> ${esc(o.description)}<div class="muted small">Special order for ${esc(o.customers?.name || '')}</div></td><td></td><td></td><td></td><td></td><td class="num">${qf(o.qty)}</td><td class="num">${o.unit_cost === null ? '' : money(o.unit_cost)}</td></tr>`).join('')}
        ${g.items.map(i => { const s = sugg(i); return `<tr>${nov ? '' : `<td class="chk"><input type="checkbox" data-it="${i.item_id}" ${s > 0 ? 'checked' : ''} aria-label="Include"></td>`}<td>${nov ? `<a href="#item-${i.item_id}"><b>${esc(i.part_number)}</b></a>` : `<b>${esc(i.part_number)}</b>`} ${esc(i.description)}</td>
          <td class="num ${Number(i.qty_on_hand) < 0 ? 'neg' : 'low'}">${qf(i.qty_on_hand)}</td><td class="num">${qf(i.reorder_point)}</td><td class="num">${Number(i.max_qty) ? qf(i.max_qty) : '<span class="muted">' + qf(target(i)) + '</span>'}</td><td class="num">${Number(i.on_order) ? qf(i.on_order) : ''}</td>
          <td class="num">${nov ? qf(s) : `<input data-q="${i.item_id}" value="${s || ''}" placeholder="0" inputmode="decimal" style="width:76px;text-align:right" aria-label="Quantity to order">`}</td><td class="num">${i.cost === null ? '' : money(i.cost)}</td></tr>`; }).join('')}</tbody></table></div></section>`;
    }).join('') + '<p class="muted small">Parts show here when on hand drops to the reorder point. The order quantity fills the shelf back to “Stock up to,” or twice the reorder point when that’s blank, minus what’s already on order.</p>'
      : `<section class="panel"><div class="empty">${icon('check')}<b>Nothing to reorder</b>Parts show up here when they drop to their reorder point. Set reorder points on each part’s Details tab.</div></section>`;
    $$('[data-mk]', pane).forEach(b => {
      b.onclick = guard(async () => {
        const sec = b.closest('[data-v]'), vid = Number(b.dataset.mk), g = groups[b.dataset.mk];
        const lines = [];
        for (const c of $$('[data-so]', sec).filter(x => x.checked)) {
          const o = g.sos.find(x => String(x.id) === c.dataset.so);
          lines.push({ special_order_id: o.id, item_id: o.item_id, part_number: o.part_number, description: o.description, qty: o.qty, unit_cost: o.unit_cost });
        }
        for (const c of $$('[data-it]', sec).filter(x => x.checked)) {
          const i = g.items.find(x => String(x.item_id) === c.dataset.it), n = num($(`[data-q="${i.item_id}"]`, sec).value);
          if (n > 0) lines.push({ item_id: i.item_id, part_number: i.part_number, description: i.description, qty: n, unit_cost: i.cost });
        }
        if (!lines.length) { toast('Check at least one part with a quantity', 'err'); return; }
        b.disabled = true;
        const po = await q(sb.from('purchase_orders').insert({ vendor_id: vid }).select('id').single());
        await q(sb.from('po_lines').insert(lines.map(l => ({ ...l, po_id: po.id }))));
        ok(`Purchase order #${po.id} created`);
        location.hash = 'po-' + po.id;
      });
    });
  },
};

async function soAction(kind, list, after) {
  list = list.filter(Boolean);
  if (!list.length) return;
  if (kind === 'ordered') {
    const todo = list.filter(o => o.status === 'to_order');
    if (!todo.length) { toast('Those are already ordered', 'err'); return; }
    markOrderedDialog(todo, after);
  } else if (kind === 'arrived') {
    const todo = list.filter(o => ['to_order', 'ordered'].includes(o.status));
    if (!todo.length) { toast('Those aren’t waiting to arrive', 'err'); return; }
    const n = await q(sb.rpc('special_arrived', { p_ids: todo.map(o => o.id) }));
    ok(`${n} part${n === 1 ? '' : 's'} marked arrived`);
    const custs = new Set(todo.map(o => o.customer_id));
    if (custs.size === 1 && await confirmBox('Parts arrived', `Put ${n === 1 ? 'it' : 'them'} on a work order for ${todo[0].customers?.name || 'the customer'} and set up the appointment now?`, 'Move to work order')) {
      await moveDialog(todo.map(o => ({ ...o, status: 'arrived' })), after);
    } else after();
  } else if (kind === 'move') {
    await moveDialog(list, after);
  }
}
function markOrderedDialog(list, after) {
  const vend = [...new Set(list.map(o => o.vendors?.name).filter(Boolean))].join(', ');
  openDialog(list.length === 1 ? 'Mark ordered' : `Mark ${list.length} parts ordered`, `<form id="mof"><p>${list.map(o => `<b>${esc(o.part_number || '')}</b> ${esc(o.description)}`).join('<br>')}</p>${vend ? `<p class="muted">From ${esc(vend)}</p>` : ''}
    <div class="grid2"><div class="field"><label for="mo1">Vendor order or confirmation number</label><input id="mo1" name="ref"></div><div class="field"><label for="mo2">Expected</label><input id="mo2" type="date" name="exp"></div></div>
    <button class="primary">Mark ordered</button></form>`);
  $('#mof', dlg).onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    const patch = { status: 'ordered', ordered_at: new Date().toISOString() };
    if (blank(v.ref)) patch.vendor_ref = v.ref;
    if (blank(v.exp)) patch.expected_date = v.exp;
    await busy(e.submitter, async () => {
      await q(sb.from('special_orders').update(patch).in('id', list.map(o => o.id)).eq('status', 'to_order'));
      closeDialog();
      ok(`${list.length} part${list.length === 1 ? '' : 's'} marked ordered`);
      after();
    });
  };
}
async function moveDialog(list, after) {
  const custId = list[0].customer_id;
  if (list.some(o => o.customer_id !== custId)) { toast('Pick parts for one customer at a time', 'err'); return; }
  if (list.some(o => o.status !== 'arrived')) { toast('Only parts that have arrived can go on a work order. Mark them arrived first.', 'err'); return; }
  const [wos, units, cust] = await Promise.all([
    q(sb.from('work_orders').select('id, status, scheduled_date, complaint, units(unit_number, year, make, model)').eq('customer_id', custId).eq('kind', 'job').in('status', OPEN).order('id', { ascending: false })),
    q(sb.from('units').select('*').eq('customer_id', custId).eq('active', true).order('unit_number')),
    q(sb.from('customers').select('id, name').eq('id', custId).single()),
  ]);
  const unitId = list.find(o => o.unit_id)?.unit_id || (units.length === 1 ? units[0].id : '');
  const techs = state.people.filter(p => p.active);
  openDialog('Move to a work order', `<form id="mvf"><p><b>${esc(cust.name)}</b>: ${list.map(o => `${qf(o.qty)} × ${esc(o.description)}`).join(', ')}</p>
    <label class="radio"><input type="radio" name="dest" value="new" checked><span><b>New work order and appointment</b><br><span class="muted small">Puts the job on the schedule board for the day and tech you pick</span></span></label>
    ${wos.map(w => `<label class="radio"><input type="radio" name="dest" value="${w.id}"><span><b>Add to work order #${w.id}</b><br><span class="muted small">${esc(unitLabel(w.units) || 'No unit')}, ${w.scheduled_date ? esc(fmtDate(w.scheduled_date)) : 'not scheduled'}${w.complaint ? `. ${esc(w.complaint.slice(0, 70))}` : ''}</span></span></label>`).join('')}
    <div id="mvnew" style="margin-top:12px"><div class="grid2">
      <div class="field"><label for="mv1">Day</label><input id="mv1" type="date" name="day"></div>
      <div class="field"><label for="mv2">Drop-off time</label><input id="mv2" type="time" name="time"></div>
      <div class="field"><label for="mv3">Tech</label><select id="mv3" name="tech"><option value="">Unassigned</option>${techs.map(p => `<option value="${p.id}">${esc(p.full_name)}</option>`).join('')}</select></div>
      <div class="field"><label for="mv4">Estimated hours</label><input id="mv4" name="hours" inputmode="decimal"></div>
      <div class="field"><label for="mv5">Unit</label><select id="mv5" name="unit"><option value="">No unit</option>${units.map(u => `<option value="${u.id}" ${u.id === unitId ? 'selected' : ''}>${esc(unitLabel(u) || u.vin || 'Unit')}</option>`).join('')}</select></div></div>
      <div class="field"><label for="mv6">Complaint</label><textarea id="mv6" name="complaint">${esc('Install ' + list.map(o => o.description).join(', '))}</textarea></div></div>
    <button class="primary">${icon('check')}Move ${list.length === 1 ? 'part' : `${list.length} parts`}</button></form>`, { wide: true });
  const f = $('#mvf', dlg);
  const tog = () => { $('#mvnew', dlg).hidden = f.dest.value !== 'new'; };
  $$('[name=dest]', dlg).forEach(r => { r.onchange = tog; });
  f.onsubmit = async e => {
    e.preventDefault();
    const v = fd(f);
    if (v.time && !v.day) { toast('Pick a day for the drop-off time', 'err'); return; }
    await busy(e.submitter, async () => {
      let woId = Number(v.dest);
      if (v.dest === 'new') {
        const wo = await q(sb.from('work_orders').insert({ customer_id: custId, unit_id: num(v.unit), complaint: blank(v.complaint), scheduled_date: blank(v.day), assigned_to: blank(v.tech), est_hours: num(v.hours) }).select('id').single());
        woId = wo.id;
        if (v.day && v.time) await q(sb.from('schedule_events').insert({ kind: 'appointment', title: `Drop-off for #${woId}`, event_date: v.day, start_time: v.time, customer_id: custId, tech_id: blank(v.tech) }));
      }
      const n = await q(sb.rpc('special_to_wo', { p_ids: list.map(o => o.id), p_work_order_id: woId }));
      closeDialog();
      ok(`${n} part${n === 1 ? '' : 's'} moved to work order #${woId}`);
      if (location.hash === '#wo-' + woId) route(); else location.hash = 'wo-' + woId;
    });
  };
}
async function soDialog(o, pre = {}, after = () => {}) {
  let cust = o ? { id: o.customer_id, name: o.customers?.name } : pre.customer || null;
  if (o && !cust.name) cust.name = (await q(sb.from('customers').select('name').eq('id', o.customer_id).single())).name;
  if (o && o.vendor_id && !o.vendors) o.vendors = { name: state.vendors.find(v => v.id === o.vendor_id)?.name || '' };
  let itemId = o?.item_id || null;
  const isNew = !o, editable = isNew || ['to_order', 'ordered', 'arrived'].includes(o.status);
  const dis = editable ? '' : 'disabled';
  openDialog(isNew ? 'New special order' : `Special order #${o.id}`, `<form id="sof2">${vendorList()}
    ${o ? `<p class="row">${soBadge(o)}${o.ordered_at ? `<span class="muted small">Ordered ${esc(fmtDate(o.ordered_at.slice(0, 10)))}</span>` : ''}${o.arrived_at ? `<span class="muted small">Arrived ${esc(fmtDate(o.arrived_at.slice(0, 10)))}</span>` : ''}${o.work_order_id ? `<a href="#wo-${o.work_order_id}">Work order #${o.work_order_id}</a>` : ''}</p>` : ''}
    <div class="field"><label>Customer</label><div class="row"><b id="socn">${cust ? esc(cust.name) : 'None chosen'}</b>${isNew ? `<button type="button" id="socp">${cust ? 'Change' : 'Choose customer'}</button>` : ''}</div></div>
    <div class="grid2">
      <div class="field"><label for="so2">Vendor it’s coming from</label><input id="so2" name="vendor" list="vendors" required value="${esc(o?.vendors?.name || '')}" ${dis}></div>
      <div class="field"><label for="so1">Unit</label><select id="so1" name="unit_id" ${dis}><option value="">No unit</option></select></div>
      <div class="field"><label for="so3">Part number</label><div class="row" style="flex-wrap:nowrap"><input id="so3" name="part_number" value="${esc(o?.part_number || '')}" autocapitalize="characters" spellcheck="false" ${dis}>${editable ? `<button type="button" id="sofind" class="icon-only" aria-label="Find in inventory" title="Find in inventory">${icon('search')}</button>` : ''}</div></div>
      <div class="field"><label for="so4">Description</label><input id="so4" name="description" required value="${esc(o?.description || '')}" ${dis}></div>
      <div class="field"><label for="so5">Quantity</label><input id="so5" name="qty" inputmode="decimal" value="${o ? qf(o.qty) : 1}" required ${dis}></div>
      <div class="field"><label for="so6">Vendor order number</label><input id="so6" name="vendor_ref" value="${esc(o?.vendor_ref || '')}" ${dis}></div>
      <div class="field"><label for="so7">Cost each</label><input id="so7" name="unit_cost" inputmode="decimal" value="${o?.unit_cost ?? ''}" ${dis}></div>
      <div class="field"><label for="so8">Price to customer, each</label><input id="so8" name="unit_price" inputmode="decimal" value="${o?.unit_price ?? ''}" ${dis}></div>
      <div class="field"><label for="so9">Deposit taken, for your records</label><input id="so9" name="deposit" inputmode="decimal" value="${o?.deposit ?? ''}" ${dis}></div>
      <div class="field"><label for="so10">Expected</label><input id="so10" type="date" name="expected_date" value="${esc(o?.expected_date || '')}" ${dis}></div></div>
    <div class="field"><label for="so11">Notes</label><textarea id="so11" name="notes" ${dis}>${esc(o?.notes || '')}</textarea></div>
    <p class="muted small" id="solink">${itemId ? 'Linked to an inventory part. It goes into stock when it arrives and comes out when it goes on the work order.' : ''}</p>
    <div class="row">${editable ? `<button class="primary">${isNew ? 'Save special order' : 'Save changes'}</button>` : ''}
      ${o?.status === 'to_order' ? '<button type="button" data-st="ordered">Mark ordered</button>' : ''}
      ${o && ['to_order', 'ordered'].includes(o.status) ? `<button type="button" class="good" data-st="arrived">${icon('arrived')}Mark arrived</button>` : ''}
      ${o?.status === 'arrived' ? '<button type="button" class="primary" data-st="move">Move to work order</button>' : ''}
      ${o && ['to_order', 'ordered'].includes(o.status) ? '<button type="button" class="quiet danger" data-st="cancel">Cancel order</button>' : ''}
      ${o?.status === 'cancelled' ? `<button type="button" data-st="reopen">${icon('undo')}Reopen</button>` : ''}</div></form>`, { wide: true });
  const f = $('#sof2', dlg);
  const loadUnits = async () => {
    const sel = $('#so1', dlg);
    if (!cust) { sel.innerHTML = '<option value="">Choose a customer first</option>'; return; }
    const units = await q(sb.from('units').select('*').eq('customer_id', cust.id).eq('active', true).order('unit_number'));
    const cur = o?.unit_id || pre.unitId || '';
    sel.innerHTML = '<option value="">No unit</option>' + units.map(u => `<option value="${u.id}" ${u.id === cur ? 'selected' : ''}>${esc(unitLabel(u) || u.vin || 'Unit')}</option>`).join('');
  };
  await loadUnits();
  const cp = $('#socp', dlg);
  if (cp) cp.onclick = guard(async () => {
    const keep = fd(f);
    const c = await pickCustomer();
    await soDialog(null, { ...pre, customer: c || cust, keep }, after);
  });
  if (pre.keep) for (const [k, v] of Object.entries(pre.keep)) { const el = f.elements[k]; if (el && !el.disabled) el.value = v; }
  if (pre.keep?.item_id) itemId = pre.keep.item_id;
  const fi = $('#sofind', dlg);
  if (fi) fi.onclick = guard(async () => {
    const keep = fd(f);
    const it = await pickItem('Find the part in inventory');
    let cost = null;
    if (it) cost = (await q(sb.from('item_costs').select('cost').eq('item_id', it.id).maybeSingle()))?.cost ?? null;
    const full = it ? await q(sb.from('items').select('vendor_id').eq('id', it.id).single()) : null;
    const k2 = it ? { ...keep, part_number: it.part_number, description: it.description, unit_price: keep.unit_price || Number(it.retail).toFixed(2), unit_cost: keep.unit_cost || (cost ?? ''), vendor: keep.vendor || (state.vendors.find(v => v.id === full?.vendor_id)?.name || ''), item_id: it.id } : { ...keep, item_id: itemId };
    if (o) { Object.assign(o, { item_id: k2.item_id }); await soDialog(o, { ...pre, keep: k2 }, after); }
    else await soDialog(null, { ...pre, customer: cust, keep: k2 }, after);
  });
  f.onsubmit = async e => {
    e.preventDefault();
    if (!cust) { toast('Choose the customer', 'err'); return; }
    const v = fd(f), qn = num(v.qty);
    if (!(qn > 0)) { toast('Enter a quantity', 'err'); return; }
    await busy(e.submitter, async () => {
      const row = { customer_id: cust.id, unit_id: num(v.unit_id), vendor_id: await vendorIdFor(v.vendor), item_id: itemId, part_number: blank(v.part_number), description: v.description,
        qty: qn, vendor_ref: blank(v.vendor_ref), unit_cost: num(v.unit_cost), unit_price: num(v.unit_price) === null ? null : r2(num(v.unit_price)), deposit: num(v.deposit), expected_date: blank(v.expected_date), notes: blank(v.notes) };
      if (o) await q(sb.from('special_orders').update(row).eq('id', o.id)); else await q(sb.from('special_orders').insert(row));
      closeDialog();
      ok(o ? 'Special order saved' : `Special order saved. Mark it ordered once you place it with ${v.vendor}.`);
      after();
    });
  };
  $$('[data-st]', dlg).forEach(b => {
    b.onclick = guard(async () => {
      const k = b.dataset.st;
      const full = { ...o, customers: o.customers || { id: o.customer_id, name: cust.name } };
      if (k === 'cancel') {
        if (!await confirmBox('Cancel special order', `Cancel the order for ${o.description}? It stays on record as cancelled.`, 'Cancel order', true)) return;
        await q(sb.from('special_orders').update({ status: 'cancelled' }).eq('id', o.id));
        ok('Special order cancelled'); after();
      } else if (k === 'reopen') {
        await q(sb.from('special_orders').update({ status: o.ordered_at ? 'ordered' : 'to_order' }).eq('id', o.id));
        ok('Special order reopened'); closeDialog(); after();
      } else await soAction(k, [full], after);
    });
  });
}

/* ---------- Purchase orders ---------- */
function newPODialog() {
  openDialog('New purchase order', `<form id="npf">${vendorList()}<div class="field"><label for="np1">Vendor</label><input id="np1" name="vendor" list="vendors" required></div>
    <p class="muted small">You can also build one from the Reorder list, which fills in parts that are running low.</p><button class="primary">Create purchase order</button></form>`);
  setTimeout(() => $('#np1', dlg)?.focus(), 60);
  $('#npf', dlg).onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    await busy(e.submitter, async () => {
      const po = await q(sb.from('purchase_orders').insert({ vendor_id: await vendorIdFor(v.vendor) }).select('id').single());
      closeDialog();
      location.hash = 'po-' + po.id;
    });
  };
}
async function viewPO(id, token) {
  const [po, lines] = await Promise.all([
    q(sb.from('purchase_orders').select('*, vendors(*)').eq('id', id).maybeSingle()),
    q(sb.from('po_lines').select('*, items(part_number, description, qty_on_hand, bin), special_orders(id, customer_id, customers(name))').eq('po_id', id).order('id')),
  ]);
  if (!live(token)) return;
  if (!po) { main.innerHTML = '<div class="panel"><div class="empty"><b>That purchase order wasn’t found</b><a href="#orders">Back to parts orders</a></div></div>'; return; }
  const draft = po.status === 'draft', ordered = po.status === 'ordered', openish = draft || ordered;
  const anyRecv = lines.some(l => Number(l.qty_received) > 0);
  const total = lines.reduce((a, l) => a + l.qty * (Number(l.unit_cost) || 0), 0);
  const v = po.vendors;
  main.innerHTML = `${ph(`Purchase order #${po.id}`, `<span class="headline-status">${badge(po.status, PO_ST[po.status])}<span>${lines.length} line${lines.length === 1 ? '' : 's'}, ${money(total)}${po.ordered_at ? `, ordered ${esc(fmtDate(po.ordered_at.slice(0, 10)))}` : ''}</span></span>${esc(v.name)}${v.phone ? `, ${esc(v.phone)}` : ''}${v.email ? `, <a href="mailto:${esc(v.email)}">${esc(v.email)}</a>` : ''}`,
    `${draft ? `<button class="primary" id="pomark">${icon('check')}Mark ordered</button>` : ''}${ordered ? `<button class="primary" id="porecv">${icon('arrived')}Receive</button>` : ''}<button id="poprint">${icon('print')}Print</button>
     ${openish && !anyRecv ? `<button class="quiet danger" id="pocancel">${draft ? `${icon('trash')}Delete` : `${icon('ban')}Cancel order`}</button>` : ''}`)}
    <div class="sheet">${openish ? `<section class="panel"><div class="hd"><h2>Details</h2><span class="saved" id="posv"></span></div><div class="bd"><div class="grid3" id="podet">
      <div class="field"><label for="pd1">Vendor order number</label><input id="pd1" name="vendor_ref" value="${esc(po.vendor_ref || '')}"></div>
      <div class="field"><label for="pd2">Expected</label><input id="pd2" type="date" name="expected_date" value="${esc(po.expected_date || '')}"></div>
      <div class="field"><label for="pd3">Note to vendor</label><input id="pd3" name="notes" value="${esc(po.notes || '')}"></div></div></div></section>` : ''}
    <section class="panel"><div class="hd"><h2>Parts</h2>${draft ? `<button class="quiet" id="posearch">${icon('search')}Search parts</button><button class="quiet" id="poso">${icon('orders')}Special orders</button><button class="quiet" id="polow">${icon('inventory')}Low stock</button>` : ''}</div>
      ${draft ? `<div class="bd" style="padding-bottom:14px"><form id="poscan" class="scanbox"><input id="pocode" placeholder="Scan or type a barcode or part number" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Barcode or part number"><button class="primary">Add</button><button type="button" id="pocam" class="icon-only" aria-label="Scan with camera">${icon('camera')}</button></form></div>` : ''}
      ${lines.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Part number</th><th>Description</th><th>For</th><th class="num">Qty</th><th class="num">Received</th><th class="num">Cost each</th><th class="num">Total</th><th></th></tr></thead><tbody>
        ${lines.map(l => `<tr><td><b>${esc(l.part_number || '')}</b></td><td>${esc(l.description)}</td><td>${l.special_orders ? `<span class="tag">Special order</span> ${esc(l.special_orders.customers?.name || '')}` : l.items ? `<span class="muted small">Stock${l.items.bin ? `, bin ${esc(l.items.bin)}` : ''}</span>` : ''}</td>
          <td class="num">${draft && !l.special_order_id ? `<input data-lq="${l.id}" value="${qf(l.qty)}" inputmode="decimal" style="width:72px;text-align:right" aria-label="Quantity">` : qf(l.qty)}</td>
          <td class="num ${Number(l.qty_received) >= Number(l.qty) ? '' : Number(l.qty_received) > 0 ? 'low' : ''}">${qf(l.qty_received)}</td>
          <td class="num">${draft ? `<input data-lc="${l.id}" value="${l.unit_cost === null ? '' : Number(l.unit_cost).toFixed(2)}" inputmode="decimal" style="width:92px;text-align:right" aria-label="Cost each">` : l.unit_cost === null ? '' : money(l.unit_cost)}</td>
          <td class="num">${money(l.qty * (Number(l.unit_cost) || 0))}</td><td class="num">${draft ? `<button class="quiet danger icon-only" data-lr="${l.id}" aria-label="Remove">${icon('trash')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="totals"><span>Cost <b>${money(total)}</b></span></div>` : `<p class="empty">${draft ? 'No parts yet. Scan a part, search, or pull in special orders and low-stock parts for this vendor.' : 'No parts on this order.'}</p>`}</section></div>`;
  const again = () => route();
  const det = $('#podet');
  if (det) $$('[name]', det).forEach(el => { el.onchange = guard(async () => { await q(sb.from('purchase_orders').update({ [el.name]: blank(el.value) }).eq('id', id)); const s = $('#posv'); s.textContent = 'Saved'; setTimeout(() => { s.textContent = ''; }, 1800); }); });
  $('#poprint').onclick = () => printPO(po, lines);
  const pc = $('#pocancel');
  if (pc) pc.onclick = guard(async () => {
    if (draft) {
      if (!await confirmBox('Delete purchase order', `Delete draft purchase order #${id}?`, 'Delete', true)) return;
      await q(sb.from('purchase_orders').delete().eq('id', id)); ok('Purchase order deleted'); location.hash = 'orders'; return;
    }
    if (!await confirmBox('Cancel purchase order', `Cancel purchase order #${id} with ${v.name}? Special orders on it stay marked ordered.`, 'Cancel order', true)) return;
    await q(sb.from('purchase_orders').update({ status: 'cancelled' }).eq('id', id)); ok('Purchase order cancelled'); again();
  });
  const pm = $('#pomark');
  if (pm) pm.onclick = () => {
    if (!lines.length) { toast('Add parts first', 'err'); return; }
    openDialog(`Mark #${id} ordered`, `<form id="pmf"><p>Once you’ve sent the order to ${esc(v.name)}, mark it ordered. Special orders on it are marked ordered too.</p>
      <div class="grid2"><div class="field"><label for="pm1">Vendor order or confirmation number</label><input id="pm1" name="ref" value="${esc(po.vendor_ref || '')}"></div><div class="field"><label for="pm2">Expected</label><input id="pm2" type="date" name="exp" value="${esc(po.expected_date || '')}"></div></div>
      <button class="primary">Mark ordered</button></form>`);
    $('#pmf', dlg).onsubmit = async e => {
      e.preventDefault();
      const f = fd(e.target);
      await busy(e.submitter, async () => {
        if (blank(f.exp)) await q(sb.from('purchase_orders').update({ expected_date: f.exp }).eq('id', id));
        await q(sb.rpc('po_mark_ordered', { p_id: id, p_vendor_ref: blank(f.ref) }));
        if (blank(f.exp)) await q(sb.from('special_orders').update({ expected_date: f.exp }).in('id', lines.filter(l => l.special_order_id).map(l => l.special_order_id)).is('expected_date', null));
        closeDialog(); ok(`Purchase order #${id} marked ordered`); again();
      });
    };
  };
  const pr = $('#porecv');
  if (pr) pr.onclick = () => receivePODialog(po, lines, again);
  if (!draft) return;
  const addItem = async item => {
    const ex = lines.find(l => l.item_id === item.id && !l.special_order_id);
    if (ex) await q(sb.from('po_lines').update({ qty: Number(ex.qty) + 1 }).eq('id', ex.id));
    else {
      const cost = (await q(sb.from('item_costs').select('cost').eq('item_id', item.id).maybeSingle()))?.cost ?? null;
      await q(sb.from('po_lines').insert({ po_id: id, item_id: item.id, part_number: item.part_number, description: item.description, qty: 1, unit_cost: cost }));
    }
    ok(`Added ${item.part_number}`);
    again();
  };
  const addCode = async code => {
    if (!code) return;
    const items = await q(sb.rpc('find_item', { p_code: code }));
    if (items.length === 1) return addItem(items[0]);
    if (items.length > 1) { const it = await chooseItem(items); if (it) await addItem(it); return; }
    toast(`Nothing in inventory matches ${code}`, 'err');
  };
  $('#poscan').onsubmit = e => { e.preventDefault(); const c = $('#pocode').value.trim(); $('#pocode').value = ''; addCode(c).catch(fail); };
  $('#pocam').onclick = async () => addCode(await cameraScan()).catch(fail);
  state.scanHandler = code => addCode(code).catch(fail);
  $('#posearch').onclick = guard(async () => { const it = await pickItem('Add a part'); if (it) await addItem(it); });
  $$('[data-lq]').forEach(inp => { inp.onchange = guard(async () => { const n = num(inp.value); if (!(n > 0)) { again(); return; } await q(sb.from('po_lines').update({ qty: n }).eq('id', Number(inp.dataset.lq))); again(); }); });
  $$('[data-lc]').forEach(inp => { inp.onchange = guard(async () => { await q(sb.from('po_lines').update({ unit_cost: num(inp.value) }).eq('id', Number(inp.dataset.lc))); again(); }); });
  $$('[data-lr]').forEach(b => { b.onclick = guard(async () => { await q(sb.from('po_lines').delete().eq('id', Number(b.dataset.lr))); again(); }); });
  const pickRows = (title, rows, label, onAdd) => {
    openDialog(title, rows.length ? `<form id="prf">${rows.map((r, i) => `<label class="radio"><input type="checkbox" name="r" value="${i}" checked><span>${label(r)}</span></label>`).join('')}<button class="primary" style="margin-top:6px">Add to purchase order</button></form>` : '<p class="empty">Nothing to add for this vendor.</p>', { wide: true });
    const f = $('#prf', dlg);
    if (f) f.onsubmit = async e => {
      e.preventDefault();
      const pick = $$('[name=r]', f).filter(c => c.checked).map(c => rows[+c.value]);
      if (!pick.length) { closeDialog(); return; }
      await busy(e.submitter, async () => { await onAdd(pick); closeDialog(); ok(`${pick.length} added`); again(); });
    };
  };
  $('#poso').onclick = guard(async () => {
    const [sos, onPo] = await Promise.all([q(sb.from('special_orders').select(SO_SEL).eq('status', 'to_order').eq('vendor_id', po.vendor_id).order('id')), openPoLines()]);
    const busySo = new Set(onPo.map(l => l.special_order_id));
    pickRows(`Special orders from ${v.name}`, sos.filter(o => !busySo.has(o.id)), o => `<b>${esc(o.part_number || '')} ${esc(o.description)}</b><br><span class="muted small">${qf(o.qty)} for ${esc(o.customers?.name || '')}</span>`,
      pick => q(sb.from('po_lines').insert(pick.map(o => ({ po_id: id, special_order_id: o.id, item_id: o.item_id, part_number: o.part_number, description: o.description, qty: o.qty, unit_cost: o.unit_cost })))));
  });
  $('#polow').onclick = guard(async () => {
    const all = await q(sb.rpc('reorder_list'));
    const rows = all.filter(i => i.vendor_id === po.vendor_id && !lines.some(l => l.item_id === i.item_id && !l.special_order_id));
    const sugg = i => Math.max(1, Math.ceil((Number(i.max_qty) > 0 ? Number(i.max_qty) : Number(i.reorder_point) * 2) - Number(i.qty_on_hand) - Number(i.on_order)));
    pickRows(`Low stock from ${v.name}`, rows, i => `<b>${esc(i.part_number)}</b> ${esc(i.description)}<br><span class="muted small">${qf(i.qty_on_hand)} on hand, order ${qf(sugg(i))}</span>`,
      pick => q(sb.from('po_lines').insert(pick.map(i => ({ po_id: id, item_id: i.item_id, part_number: i.part_number, description: i.description, qty: sugg(i), unit_cost: i.cost })))));
  });
}
function receivePODialog(po, lines, after) {
  const open = lines.filter(l => Number(l.qty_received) < Number(l.qty));
  openDialog(`Receive purchase order #${po.id}`, `<form id="rpf"><p class="muted">Enter what came in. Stock parts go on the shelf count. Special orders are marked arrived.</p>
    <table class="stack"><thead><tr><th>Part</th><th class="num">Still due</th><th class="num">Received now</th></tr></thead><tbody>
    ${open.map(l => `<tr><td><b>${esc(l.part_number || '')}</b> ${esc(l.description)}${l.special_orders ? `<div class="muted small">Special order for ${esc(l.special_orders.customers?.name || '')}</div>` : ''}</td><td class="num">${qf(l.qty - l.qty_received)}</td>
      <td class="num"><input data-rq="${l.id}" value="${qf(l.qty - l.qty_received)}" inputmode="decimal" style="width:84px;text-align:right" aria-label="Received now" ${l.special_order_id ? 'readonly' : ''}></td></tr>`).join('')}</tbody></table>
    <div class="panel" style="margin:16px 0 0"><div class="hd"><h2>Vendor’s invoice</h2><span class="muted small">Fill this in if the invoice came with the parts. It goes on Bills to pay.</span></div><div class="bd"><div class="grid3">
      <div class="field"><label for="rb1">Invoice number</label><input id="rb1" name="bill_number"></div>
      <div class="field"><label for="rb2">Invoice date</label><input id="rb2" name="bill_date" type="date" value="${todayStr()}"></div>
      <div class="field"><label for="rb3">Amount</label><input id="rb3" name="amount" inputmode="decimal"></div></div></div></div>
    <div class="row" style="margin-top:14px"><button class="primary">${icon('arrived')}Receive</button><button type="button" class="quiet" id="rpzero">Set all to 0</button></div></form>`, { wide: true });
  const recvCost = () => $$('[data-rq]', dlg).reduce((a, i) => { const l = open.find(x => String(x.id) === i.dataset.rq); return a + (num(i.value) || 0) * (Number(l?.unit_cost) || 0); }, 0);
  let amtTouched = false;
  const amtEl = $('#rb3', dlg);
  amtEl.value = recvCost().toFixed(2);
  amtEl.oninput = () => { amtTouched = true; };
  $$('[data-rq]', dlg).forEach(i => { i.addEventListener('input', () => { if (!amtTouched) amtEl.value = recvCost().toFixed(2); }); });
  $('#rpzero', dlg).onclick = () => { $$('[data-rq]', dlg).forEach(i => { if (!i.readOnly) i.value = '0'; }); if (!amtTouched) amtEl.value = recvCost().toFixed(2); };
  $('#rpf', dlg).onsubmit = async e => {
    e.preventDefault();
    const pay = $$('[data-rq]', dlg).map(i => ({ id: Number(i.dataset.rq), qty: num(i.value) || 0 })).filter(x => x.qty > 0);
    if (!pay.length) { toast('Nothing to receive', 'err'); return; }
    const fv = fd(e.target), billNo = (fv.bill_number || '').trim(), billAmt = num(fv.amount);
    if (billNo && !(billAmt > 0)) { toast('Enter the invoice amount', 'err'); return; }
    await busy(e.submitter, async () => {
      await q(sb.rpc('po_receive', { p_lines: pay }));
      if (billNo) {
        try {
          await q(sb.from('vendor_bills').insert({ vendor_id: po.vendor_id, bill_number: billNo, bill_date: fv.bill_date || todayStr(), due_date: dueFrom(po.vendor_id, fv.bill_date || todayStr()) || null, amount: r2(billAmt), po_id: po.id }));
          ok(`Bill ${billNo} added to Bills`);
        } catch (err) { toast(`Parts received, but the bill wasn’t saved: ${friendly(err)}`, 'err'); }
      }
      closeDialog();
      const so = lines.filter(l => l.special_order_id && pay.some(p => p.id === l.id));
      ok('Received');
      if (so.length && await confirmBox('Special orders arrived', `${so.length} special-order part${so.length === 1 ? '' : 's'} came in. Move ${so.length === 1 ? 'it' : 'them'} onto work orders and set up appointments now?`, 'Show arrived parts')) {
        store.set('ordersTab', 'special');
        store.set('soFilter', { f: 'arrived', vendor: '', q: '' });
        location.hash = 'orders';
        return;
      }
      after();
    });
  };
}
function printPO(po, lines) {
  const v = po.vendors, total = lines.reduce((a, l) => a + l.qty * (Number(l.unit_cost) || 0), 0);
  printHtml(`<div class="hdr"><div><img src="brand/logo.png" alt=""><p style="margin:8px 0 0">${shopBlock()}</p></div><div style="text-align:right"><h1>Purchase order #${po.id}</h1>${esc(fmtDate((po.ordered_at || po.created_at).slice(0, 10)))}${po.vendor_ref ? `<br>Vendor ref ${esc(po.vendor_ref)}` : ''}${po.expected_date ? `<br>Needed by ${esc(fmtDate(po.expected_date))}` : ''}</div></div>
    <div class="two"><div><h3>Vendor</h3><b>${esc(v.name)}</b>${v.phone ? `<br>${esc(v.phone)}` : ''}${v.email ? `<br>${esc(v.email)}` : ''}</div><div><h3>Ship to</h3>${shopBlock()}</div></div>
    <table><thead><tr><th>Part number</th><th>Description</th><th class="r">Qty</th><th class="r">Cost each</th><th class="r">Total</th></tr></thead><tbody>
      ${lines.map(l => `<tr><td>${esc(l.part_number || '')}</td><td>${esc(l.description)}</td><td class="r">${qf(l.qty)}</td><td class="r">${l.unit_cost === null ? '' : money(l.unit_cost)}</td><td class="r">${money(l.qty * (Number(l.unit_cost) || 0))}</td></tr>`).join('')}</tbody></table>
    <div class="tot"><div class="big"><span>Total</span><span>${money(total)}</span></div></div>${po.notes ? `<div class="note">${esc(po.notes)}</div>` : ''}`);
}

/* ---------- Reports ---------- */
const monthStart = s => s.slice(0, 7) + '-01';
const monthEnd = s => { const d = pdate(monthStart(s)); d.setMonth(d.getMonth() + 1); d.setDate(0); return ymd(d); };
const addMonths = (s, n) => { const d = pdate(monthStart(s)); d.setMonth(d.getMonth() + n); return ymd(d); };
const fmtMonth = (s, long = false) => pdate(s).toLocaleDateString('en-US', long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' });
function niceScale(max) {
  if (!(max > 0)) return { top: 1, step: 1 };
  const raw = max / 4, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s * 4 >= max) || mag * 10;
  return { top: step * 4, step };
}
const axisMoney = (v, top) => top >= 10000 ? `$${qf(v / 1000)}K` : `$${Math.round(v).toLocaleString('en-US')}`;
function salesChart(months) {
  const vals = months.map(m => m.sales), max = Math.max(...vals), { top, step } = niceScale(max);
  const peak = vals.indexOf(max), last = months.length - 1;
  return `<div class="chart" role="img" aria-label="Sales by month, before tax. Highest ${esc(fmtMonth(months[peak].month, true))} at ${money(max)}.">
    <div class="plot">${[1, 2, 3, 4].map(i => `<div class="grid" style="bottom:${i * 25}%"><span>${axisMoney(step * i, top)}</span></div>`).join('')}<div class="grid" style="bottom:0;border:0"><span>$0</span></div>
      ${months.map((m, i) => `<div class="col" tabindex="0" data-m="${i}" aria-label="${esc(fmtMonth(m.month, true))}: ${money(m.sales)}">${(i === peak || i === last) && m.sales > 0 ? `<em>${axisMoney(m.sales, top)}</em>` : ''}<i style="height:${(m.sales / top) * 100}%"></i></div>`).join('')}</div>
    <div class="xl">${months.map(m => `<span>${esc(fmtMonth(m.month))}</span>`).join('')}</div></div>`;
}
function bindChartTips(root, months) {
  const chart = $('.chart', root);
  if (!chart) return;
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  chart.append(tip);
  const show = el => {
    const m = months[+el.dataset.m];
    tip.innerHTML = `<b>${esc(fmtMonth(m.month, true))}</b><br>Sales ${money(m.sales)}<br>Parts ${money(m.parts)}, labor ${money(m.labor)}<br>${m.invoices} invoice${m.invoices === 1 ? '' : 's'}`;
    tip.hidden = false;
    const cr = chart.getBoundingClientRect(), er = el.getBoundingClientRect();
    const x = er.left - cr.left + er.width / 2;
    tip.style.left = `${Math.max(4, Math.min(x - tip.offsetWidth / 2, cr.width - tip.offsetWidth - 4))}px`;
    const ir = el.querySelector('i').getBoundingClientRect();
    tip.style.top = `${Math.max(0, ir.top - cr.top - tip.offsetHeight - 8)}px`;
  };
  $$('.col', chart).forEach(el => {
    el.onmouseenter = el.onfocus = el.onclick = () => show(el);
    el.onmouseleave = el.onblur = () => { tip.hidden = true; };
  });
}
const qStart = s => { const m = Number(s.slice(5, 7)); return `${s.slice(0, 4)}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`; };
function reportMonths(from, to) { const out = []; for (let m = monthStart(from); m <= to && out.length < 61; m = addMonths(m, 1)) out.push(m); return out; }
async function viewReports(_, token) {
  const t = todayStr(), y = Number(t.slice(0, 4)), qs = qStart(t);
  const R = {
    month: [monthStart(t), t, 'This month'], last: [addMonths(t, -1), monthEnd(addMonths(t, -1)), 'Last month'],
    quarter: [qs, t, 'This quarter'], lastq: [addMonths(qs, -3), addDays(qs, -1), 'Last quarter'],
    year: [`${y}-01-01`, t, 'This year'], lastyear: [`${y - 1}-01-01`, `${y - 1}-12-31`, 'Last year'],
    twelve: [addMonths(t, -11), t, 'Last 12 months'], custom: [store.get('repFrom', monthStart(t)), store.get('repTo', t), 'Pick dates'],
  };
  let rk = store.get('repRange', 'twelve');
  if (!R[rk]) rk = 'twelve';
  const [from, to] = R[rk];
  const TABS = [['overview', 'Overview'], ['tax', 'Sales tax'], ['accountant', 'For the accountant']];
  let tab = store.get('repTab', 'overview');
  if (!TABS.some(x => x[0] === tab)) tab = 'overview';
  const rangeText = `${fmtDay(from, { month: 'short', day: 'numeric', year: 'numeric' })} to ${fmtDay(to, { month: 'short', day: 'numeric', year: 'numeric' })}`;
  main.innerHTML = `${ph('Reports', rangeText)}
    <div class="row" style="margin:0 0 12px"><span class="seg" id="rrs">${Object.entries(R).map(([k, v]) => `<button data-r="${k}" class="${k === rk ? 'on' : ''}">${v[2]}</button>`).join('')}</span>
      ${rk === 'custom' ? `<input type="date" id="rfrom" value="${from}" style="width:auto" aria-label="From"><input type="date" id="rto" value="${to}" style="width:auto" aria-label="To">` : ''}</div>
    <div class="tabs rtabs" id="rtabs">${TABS.map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div id="rpane">${skel()}</div>`;
  $$('#rrs button').forEach(b => { b.onclick = () => { store.set('repRange', b.dataset.r); route(); }; });
  const rf = $('#rfrom'), rt = $('#rto');
  if (rf) rf.onchange = rt.onchange = () => { if (rf.value && rt.value && rf.value <= rt.value) { store.set('repFrom', rf.value); store.set('repTo', rt.value); route(); } };
  const show = async k => {
    store.set('repTab', k);
    $$('#rtabs button').forEach(b => b.classList.toggle('on', b.dataset.t === k));
    const pane = $('#rpane');
    pane.innerHTML = skel();
    await REPORT_PANES[k](pane, from, to, rangeText, token);
  };
  $$('#rtabs button').forEach(b => { b.onclick = () => show(b.dataset.t).catch(fail); });
  await show(tab);
}
const REPORT_PANES = {
  async overview(pane, from, to, rangeText, token) {
  const [sales, pays, parts, techs, owed] = await Promise.all([
    q(sb.rpc('report_sales', { p_from: from, p_to: to })),
    q(sb.rpc('report_payments', { p_from: from, p_to: to })),
    q(sb.rpc('report_parts', { p_from: from, p_to: to })),
    q(sb.rpc('report_techs', { p_from: from, p_to: to })),
    q(sb.from('invoices').select('balance').eq('status', 'open').limit(5000)),
  ]);
  if (!live(token) || !pane.isConnected) return;
  const months = [];
  for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) {
    const r = sales.find(x => x.month.slice(0, 7) === m.slice(0, 7));
    months.push({ month: m, invoices: r ? Number(r.invoices) : 0, parts: r ? Number(r.parts) : 0, labor: r ? Number(r.labor) : 0, tax: r ? Number(r.tax) : 0, total: r ? Number(r.total) : 0, sales: r ? Number(r.parts) + Number(r.labor) : 0 });
    if (months.length > 60) break;
  }
  const S = months.reduce((a, m) => ({ parts: a.parts + m.parts, labor: a.labor + m.labor, tax: a.tax + m.tax, invoices: a.invoices + m.invoices }), { parts: 0, labor: 0, tax: 0, invoices: 0 });
  const pRev = parts.reduce((a, p) => a + Number(p.revenue), 0), pCost = parts.reduce((a, p) => a + Number(p.cost), 0), missing = parts.reduce((a, p) => a + Number(p.missing_cost), 0);
  const byMethod = { cash: 0, check: 0, card: 0, other: 0 };
  for (const p of pays) byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);
  const received = Object.values(byMethod).reduce((a, b) => a + b, 0);
  const owedNow = owed.reduce((a, i) => a + Number(i.balance), 0);
  const techRows = techs.map(r => ({ ...r, name: personName(r.employee_id) || 'Former employee', shift: Number(r.shift_hours), job: Number(r.job_hours), billed: Number(r.billed_hours) })).sort((a, b) => a.name.localeCompare(b.name));
  pane.innerHTML = `<div class="kv"><div><span>Sales before tax</span><b>${money(S.parts + S.labor)}</b></div><div><span>Parts profit</span><b>${money(pRev - pCost)}</b></div>
      <div><span>Sales tax collected</span><b>${money(S.tax)}</b></div><div><span>Money taken in</span><b>${money(received)}</b></div>
      <div><span>Owed to the shop now</span><b><a href="#invoices" id="rowed" style="color:inherit">${money(owedNow)}</a></b></div></div>
    <section class="panel"><div class="hd"><h2>Sales by month</h2><span class="muted small">Before tax, from invoices. Voided invoices don’t count.</span><button class="quiet" data-csv="sales">${icon('download')}CSV</button></div>
      ${S.invoices ? (months.length > 1 ? salesChart(months) : '') : `<div class="empty">${icon('reports')}<b>No invoices in these dates</b>Sales show up here once you invoice work orders.</div>`}
      ${S.invoices ? `<div class="scroll"><table class="stack"><thead><tr><th>Month</th><th class="num">Invoices</th><th class="num">Parts</th><th class="num">Labor</th><th class="num">Sales tax</th><th class="num">Total</th></tr></thead><tbody>
        ${months.map(m => `<tr><td>${esc(fmtMonth(m.month, true))}</td><td class="num">${m.invoices}</td><td class="num">${money(m.parts)}</td><td class="num">${money(m.labor)}</td><td class="num">${money(m.tax)}</td><td class="num"><b>${money(m.total)}</b></td></tr>`).join('')}
        <tr class="sumrow"><td><b>Total</b></td><td class="num"><b>${S.invoices}</b></td><td class="num"><b>${money(S.parts)}</b></td><td class="num"><b>${money(S.labor)}</b></td><td class="num"><b>${money(S.tax)}</b></td><td class="num"><b>${money(S.parts + S.labor + S.tax)}</b></td></tr></tbody></table></div>` : ''}</section>
    <div class="rcols">
      <section class="panel"><div class="hd"><h2>Money taken in</h2><span class="muted small">By payment date</span></div>
        <table class="stack"><thead><tr><th>How they paid</th><th class="num">Amount</th></tr></thead><tbody>${Object.entries(PAY).map(([k, v]) => `<tr><td>${v}</td><td class="num">${money(byMethod[k] || 0)}</td></tr>`).join('')}
        <tr class="sumrow"><td><b>Total</b></td><td class="num"><b>${money(received)}</b></td></tr></tbody></table></section>
      <section class="panel"><div class="hd"><h2>Tech hours</h2><button class="quiet" data-csv="techs">${icon('download')}CSV</button></div>
        ${techRows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Tech</th><th class="num">Clocked in</th><th class="num">On jobs</th><th class="num">Billed</th><th class="num">Efficiency</th></tr></thead><tbody>
          ${techRows.map(r => `<tr><td><b>${esc(r.name)}</b></td><td class="num">${h2(r.shift)}</td><td class="num">${h2(r.job)}</td><td class="num">${h2(r.billed)}</td><td class="num">${r.job ? pct(r.billed / r.job * 100) : ''}</td></tr>`).join('')}</tbody></table></div>
          <div class="ft">Efficiency is billed hours divided by job clock hours. Over 100% means the jobs paid more hours than they took.</div>` : '<p class="empty">No clock time or billed labor in these dates.</p>'}</section></div>
    <section class="panel"><div class="hd"><h2>Parts profit</h2><span class="muted small">${parts.length} part${parts.length === 1 ? '' : 's'} sold</span><button class="quiet" data-csv="parts">${icon('download')}CSV</button></div>
      ${missing ? `<div class="notice" style="margin:12px 16px 0">${missing} sold line${missing === 1 ? ' has' : 's have'} no cost on file, so profit reads high for those parts. Add costs on each part’s Cost and retail tab.</div>` : ''}
      ${parts.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Part</th><th class="num">Qty sold</th><th class="num">Sales</th><th class="num">Cost</th><th class="num">Profit</th><th class="num">Margin</th></tr></thead><tbody>
        ${parts.slice(0, 150).map(p => { const pr = Number(p.revenue) - Number(p.cost); return `<tr><td><b>${esc(p.part_number || 'Non-stock')}</b> <span class="muted">${esc(p.description || '')}</span>${Number(p.missing_cost) ? ' <span class="tag warn-tag">No cost</span>' : ''}</td><td class="num">${qf(p.qty)}</td><td class="num">${money(p.revenue)}</td><td class="num">${money(p.cost)}</td><td class="num ${pr < 0 ? 'neg' : ''}">${money(pr)}</td><td class="num">${Number(p.revenue) ? pct(pr / Number(p.revenue) * 100) : ''}</td></tr>`; }).join('')}
        <tr class="sumrow"><td><b>All parts</b></td><td></td><td class="num"><b>${money(pRev)}</b></td><td class="num"><b>${money(pCost)}</b></td><td class="num"><b>${money(pRev - pCost)}</b></td><td class="num"><b>${pRev ? pct((pRev - pCost) / pRev * 100) : ''}</b></td></tr></tbody></table></div>
        ${parts.length > 150 ? '<div class="ft">Showing the top 150 by sales. The CSV has every part.</div>' : ''}` : '<p class="empty">No parts sold in these dates.</p>'}</section>`;
  if (S.invoices && months.length > 1) bindChartTips(pane, months);
  $('#rowed', pane).onclick = () => store.set('invTab', 'aging');
  const CSV = {
    sales: () => [['Month', 'Invoices', 'Parts', 'Labor', 'Sales tax', 'Total'], ...months.map(m => [m.month.slice(0, 7), m.invoices, h2(m.parts), h2(m.labor), h2(m.tax), h2(m.total)])],
    techs: () => [['Tech', 'Clocked in hours', 'Job clock hours', 'Billed hours'], ...techRows.map(r => [r.name, h2(r.shift), h2(r.job), h2(r.billed)])],
    parts: () => [['Part number', 'Description', 'Qty sold', 'Sales', 'Cost', 'Profit', 'Lines missing cost'], ...parts.map(p => [p.part_number, p.description, p.qty, h2(p.revenue), h2(p.cost), h2(Number(p.revenue) - Number(p.cost)), p.missing_cost])],
  };
  $$('[data-csv]', pane).forEach(b => { b.onclick = () => download(`${b.dataset.csv === 'sales' ? 'Sales by month' : b.dataset.csv === 'techs' ? 'Tech hours' : 'Parts profit'} ${from} to ${to}.csv`, '﻿' + CSV[b.dataset.csv]().map(r => r.map(csvCell).join(',')).join('\r\n')); });
  },

  async tax(pane, from, to, rangeText, token) {
    const rows = await q(sb.rpc('report_tax', { p_from: from, p_to: to }));
    if (!live(token) || !pane.isConnected) return;
    const rate = Number(state.settings.tax_rate) || 0;
    const ms = reportMonths(from, to).map(m => {
      const r = rows.find(x => x.month.slice(0, 7) === m.slice(0, 7)) || {};
      return { month: m, invoices: Number(r.invoices || 0), gross: Number(r.gross || 0), exempt: Number(r.exempt || 0), nontaxable: Number(r.nontaxable || 0), taxable: Number(r.taxable || 0), tax: Number(r.tax || 0) };
    });
    const T = ms.reduce((a, m) => { for (const k of ['invoices', 'gross', 'exempt', 'nontaxable', 'taxable', 'tax']) a[k] += m[k]; return a; }, { invoices: 0, gross: 0, exempt: 0, nontaxable: 0, taxable: 0, tax: 0 });
    const COLS = [['gross', 'Gross sales'], ['exempt', 'Sold to tax-exempt customers'], ['nontaxable', 'Not taxable'], ['taxable', 'Taxable sales'], ['tax', 'Sales tax collected']];
    pane.innerHTML = `<div class="kv"><div><span>Gross sales</span><b>${money(T.gross)}</b></div><div><span>Taxable sales</span><b>${money(T.taxable)}</b></div><div><span>Sales tax collected</span><b>${money(T.tax)}</b></div></div>
      <section class="panel"><div class="hd"><h2>Sales tax by month</h2><span class="muted small">${esc(rangeText)}</span><button class="quiet" id="txcsv">${icon('download')}CSV</button><button class="quiet" id="txprint">${icon('print')}Print</button></div>
        <div class="scroll"><table class="stack"><thead><tr><th>Month</th><th class="num">Invoices</th>${COLS.map(c => `<th class="num">${c[1]}</th>`).join('')}</tr></thead><tbody>
        ${ms.map(m => `<tr><td>${esc(fmtMonth(m.month, true))}</td><td class="num" data-l="Invoices">${m.invoices}</td>${COLS.map(([k, l]) => `<td class="num" data-l="${l}">${money(m[k])}</td>`).join('')}</tr>`).join('')}
        <tr class="sumrow"><td><b>Total</b></td><td class="num"><b>${T.invoices}</b></td>${COLS.map(([k]) => `<td class="num"><b>${money(T[k])}</b></td>`).join('')}</tr></tbody></table></div>
        <div class="ft">Gross sales are parts and labor before tax, by invoice date. Not taxable covers labor and parts that aren’t marked taxable. Voided invoices and balances brought over from QuickBooks don’t count. Your tax rate is set to ${qf(rate)}%. Have your accountant check the first return you file from these numbers.</div></section>`;
    const table = () => [['Month', 'Invoices', ...COLS.map(c => c[1])], ...ms.map(m => [m.month.slice(0, 7), m.invoices, ...COLS.map(([k]) => h2(m[k]))]), ['Total', T.invoices, ...COLS.map(([k]) => h2(T[k]))]];
    $('#txcsv', pane).onclick = () => download(`Sales tax ${from} to ${to}.csv`, '﻿' + table().map(r => r.map(csvCell).join(',')).join('\r\n'));
    $('#txprint', pane).onclick = () => printHtml(`<div class="hdr"><div>${shopBlock()}</div><div style="text-align:right"><h1>Sales tax</h1>${esc(rangeText)}</div></div>
      <table><thead><tr><th>Month</th><th class="r">Invoices</th>${COLS.map(c => `<th class="r">${c[1]}</th>`).join('')}</tr></thead><tbody>
      ${ms.map(m => `<tr><td>${esc(fmtMonth(m.month, true))}</td><td class="r">${m.invoices}</td>${COLS.map(([k]) => `<td class="r">${money(m[k])}</td>`).join('')}</tr>`).join('')}
      <tr><td><b>Total</b></td><td class="r"><b>${T.invoices}</b></td>${COLS.map(([k]) => `<td class="r"><b>${money(T[k])}</b></td>`).join('')}</tr></tbody></table>
      <p style="margin-top:14px;font-size:9.5pt">Tax rate ${qf(rate)}%. Gross sales are parts and labor before tax, by invoice date. Printed ${esc(new Date().toLocaleDateString('en-US'))}.</p>`);
  },

  async accountant(pane, from, to, rangeText, token) {
    const [sales, tax, pays, ap] = await Promise.all([
      q(sb.rpc('report_sales', { p_from: from, p_to: to })), q(sb.rpc('report_tax', { p_from: from, p_to: to })),
      q(sb.rpc('report_payments', { p_from: from, p_to: to })), q(sb.rpc('report_ap', { p_from: from, p_to: to })),
    ]);
    if (!live(token) || !pane.isConnected) return;
    const find = (list, m) => list.find(x => x.month.slice(0, 7) === m.slice(0, 7)) || {};
    const ms = reportMonths(from, to).map(m => {
      const sl = find(sales, m), tx = find(tax, m), a = find(ap, m);
      const paid = pays.filter(p => p.month.slice(0, 7) === m.slice(0, 7)).reduce((x, p) => x + Number(p.amount), 0);
      return { month: m, parts: Number(sl.parts || 0), labor: Number(sl.labor || 0), taxable: Number(tx.taxable || 0), tax: Number(sl.tax || 0), total: Number(sl.total || 0), received: paid, bills: Number(a.bills || 0), paidOut: Number(a.paid_out || 0) };
    });
    const T = ms.reduce((a, m) => { for (const k of Object.keys(a)) a[k] += m[k]; return a; }, { parts: 0, labor: 0, taxable: 0, tax: 0, total: 0, received: 0, bills: 0, paidOut: 0 });
    const byMethod = {};
    for (const p of pays) byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount);
    const COLS = [['parts', 'Parts sales'], ['labor', 'Labor sales'], ['tax', 'Sales tax'], ['total', 'Invoiced'], ['received', 'Payments received'], ['bills', 'Vendor bills'], ['paidOut', 'Paid to vendors']];
    pane.innerHTML = `<div class="cols2">
      <section class="panel"><div class="hd"><h2>Money in</h2></div><table class="kvt"><tbody>
        <tr><td>Parts sales</td><td class="num">${money(T.parts)}</td></tr><tr><td>Labor sales</td><td class="num">${money(T.labor)}</td></tr>
        <tr><td>Sales tax collected</td><td class="num">${money(T.tax)}</td></tr><tr class="sumrow"><td><b>Invoiced</b></td><td class="num"><b>${money(T.total)}</b></td></tr>
        ${Object.entries(PAY).map(([k, v]) => byMethod[k] ? `<tr><td>Received by ${v.toLowerCase()}</td><td class="num">${money(byMethod[k])}</td></tr>` : '').join('')}
        <tr class="sumrow"><td><b>Payments received</b></td><td class="num"><b>${money(T.received)}</b></td></tr></tbody></table></section>
      <section class="panel"><div class="hd"><h2>Money out</h2></div><table class="kvt"><tbody>
        <tr><td>Bills entered from vendors</td><td class="num">${money(T.bills)}</td></tr>
        <tr class="sumrow"><td><b>Paid to vendors</b></td><td class="num"><b>${money(T.paidOut)}</b></td></tr></tbody></table>
        <div class="ft">Payroll isn’t in here. Your accountant runs it from the hours on the Time clock page.</div></section></div>
      <section class="panel"><div class="hd"><h2>By month</h2><span class="muted small">${esc(rangeText)}</span><button class="primary" id="acczip">${icon('download')}Download for the accountant</button><button class="quiet" id="accprint">${icon('print')}Print</button></div>
        <div class="scroll"><table class="stack"><thead><tr><th>Month</th>${COLS.map(c => `<th class="num">${c[1]}</th>`).join('')}</tr></thead><tbody>
        ${ms.map(m => `<tr><td>${esc(fmtMonth(m.month, true))}</td>${COLS.map(([k, l]) => `<td class="num" data-l="${l}">${money(m[k])}</td>`).join('')}</tr>`).join('')}
        <tr class="sumrow"><td><b>Total</b></td>${COLS.map(([k]) => `<td class="num"><b>${money(T[k])}</b></td>`).join('')}</tr></tbody></table></div>
        <div class="ft">The download is a zip of spreadsheets with every invoice, payment received, vendor bill and check written in these dates, plus this summary. It opens in Excel and imports into most accounting programs.</div></section>`;
    $('#accprint', pane).onclick = () => printHtml(`<div class="hdr"><div>${shopBlock()}</div><div style="text-align:right"><h1>Monthly summary</h1>${esc(rangeText)}</div></div>
      <table><thead><tr><th>Month</th>${COLS.map(c => `<th class="r">${c[1]}</th>`).join('')}</tr></thead><tbody>
      ${ms.map(m => `<tr><td>${esc(fmtMonth(m.month, true))}</td>${COLS.map(([k]) => `<td class="r">${money(m[k])}</td>`).join('')}</tr>`).join('')}
      <tr><td><b>Total</b></td>${COLS.map(([k]) => `<td class="r"><b>${money(T[k])}</b></td>`).join('')}</tr></tbody></table>
      <p style="margin-top:14px;font-size:9.5pt">Sales by invoice date, voided invoices left out. Payments by the date received. Printed ${esc(new Date().toLocaleDateString('en-US'))}.</p>`);
    const zb = $('#acczip', pane);
    zb.onclick = () => busy(zb, async () => {
      const files = await accountantFiles(from, to, ms, COLS);
      downloadBlob(`${state.settings.shop_name} for the accountant ${from} to ${to}.zip`, makeZip(files));
      ok('Download ready');
    });
  },
};
async function allRows(make) {
  const out = [];
  for (let i = 0; ; i += 1000) { const page = await q(make().range(i, i + 999)); out.push(...page); if (page.length < 1000) return out; }
}
async function accountantFiles(from, to, ms, COLS) {
  const csv = rows => '﻿' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
  const [invs, pays, bills, vpay] = await Promise.all([
    allRows(() => sb.from('invoices').select('id, invoice_date, due_date, status, parts_total, labor_total, taxable_total, tax, total, balance, work_order_id, po_number, customers(name)').eq('opening', false).gte('invoice_date', from).lte('invoice_date', to).order('id')),
    allRows(() => sb.from('payments').select('id, paid_on, method, reference, amount, invoice_id, invoices(status, customers(name))').gte('paid_on', from).lte('paid_on', to).order('id')),
    allRows(() => sb.from('vendor_bills').select('id, bill_date, due_date, bill_number, amount, status, memo, vendors(name)').eq('opening', false).gte('bill_date', from).lte('bill_date', to).order('id')),
    allRows(() => sb.from('vendor_payments').select('id, paid_on, method, reference, amount, memo, voided_at, vendors(name)').gte('paid_on', from).lte('paid_on', to).order('id')),
  ]);
  const ST = { open: 'Open', paid: 'Paid', void: 'Void' };
  return [
    { name: 'Summary by month.csv', text: csv([['Month', ...COLS.map(c => c[1])], ...ms.map(m => [m.month.slice(0, 7), ...COLS.map(([k]) => h2(m[k]))])]) },
    { name: 'Invoices.csv', text: csv([['Date', 'Invoice', 'Customer', 'Status', 'Parts', 'Labor', 'Taxable', 'Sales tax', 'Total', 'Balance due', 'Due date', 'Work order', 'P.O.'],
      ...invs.map(i => [i.invoice_date, i.id, i.customers?.name, ST[i.status], h2(i.parts_total), h2(i.labor_total), h2(i.taxable_total), h2(i.tax), h2(i.total), h2(i.balance), i.due_date, i.work_order_id, i.po_number])]) },
    { name: 'Payments received.csv', text: csv([['Date', 'Invoice', 'Customer', 'Method', 'Check or reference', 'Amount', 'Invoice voided'],
      ...pays.map(p => [p.paid_on, p.invoice_id, p.invoices?.customers?.name, PAY[p.method] || p.method, p.reference, h2(p.amount), p.invoices?.status === 'void' ? 'Yes' : ''])]) },
    { name: 'Vendor bills.csv', text: csv([['Bill date', 'Vendor', 'Bill number', 'Amount', 'Due date', 'Status', 'Memo'],
      ...bills.map(b => [b.bill_date, b.vendors?.name, b.bill_number, h2(b.amount), b.due_date, ST[b.status], b.memo])]) },
    { name: 'Paid to vendors.csv', text: csv([['Date', 'Vendor', 'Method', 'Check or reference', 'Amount', 'Memo', 'Voided'],
      ...vpay.map(v => [v.paid_on, v.vendors?.name, PAYV[v.method] || v.method, v.reference, h2(v.amount), v.memo, v.voided_at ? 'Yes' : ''])]) },
    { name: 'README.txt', text: `${state.settings.shop_name}, ${from} to ${to}.\r\nInvoices are by invoice date and payments by the date received. Voided invoices are listed with status Void and are left out of the summary.\r\nBalances brought over from QuickBooks on the switch-over day are left out; they were already in QuickBooks.\r\n` },
  ];
}

/* ---------- Sales: quarter by quarter, and what's selling ---------- */
const qLabel = qs => `Q${Math.floor((Number(qs.slice(5, 7)) - 1) / 3) + 1} ${qs.slice(0, 4)}`;
const qEnd = qs => addDays(addMonths(qs, 3), -1);
const daysBetween = (a, b) => Math.round((pdate(b) - pdate(a)) / 864e5);
function change(now, then) {
  now = Number(now) || 0; then = Number(then) || 0;
  if (!then) return now ? '<span class="chg up">New</span>' : '';
  const p = (now - then) / Math.abs(then) * 100;
  if (Math.abs(p) < 0.5) return '<span class="chg">Same</span>';
  return `<span class="chg ${p > 0 ? 'up' : 'dn'}">${p > 0 ? '+' : '−'}${Math.abs(p) >= 100 ? qf(Math.round(Math.abs(p))) : Math.abs(p).toFixed(1)}%</span>`;
}
async function viewSales(_, token) {
  const t = todayStr(), cur = qStart(t);
  const quarters = Array.from({ length: 8 }, (_, i) => addMonths(cur, -3 * (7 - i)));
  let sel = store.get('salesQ', cur);
  if (!quarters.includes(sel)) sel = cur;
  let cmp = store.get('salesCmp', 'prev');
  if (!['prev', 'year'].includes(cmp)) cmp = 'prev';
  const from = sel, to = qEnd(sel) < t ? qEnd(sel) : t, partial = to < qEnd(sel);
  const cFrom = addMonths(sel, cmp === 'prev' ? -3 : -12);
  const cTo = partial ? addDays(cFrom, daysBetween(from, to)) : qEnd(cFrom);
  const [qs, items, itemsC, custs, custsC] = await Promise.all([
    q(sb.rpc('report_quarters', { p_from: quarters[0], p_to: t })),
    q(sb.rpc('report_items', { p_from: from, p_to: to })), q(sb.rpc('report_items', { p_from: cFrom, p_to: cTo })),
    q(sb.rpc('report_customers', { p_from: from, p_to: to })), q(sb.rpc('report_customers', { p_from: cFrom, p_to: cTo })),
  ]);
  if (!live(token)) return;
  // comparison totals use the same number of days when this quarter isn't over yet
  const cq = partial ? null : qs.find(r => r.quarter === cFrom);
  const sum = (rows, k) => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
  const Q = qs.find(r => r.quarter === sel) || {};
  const now = { sales: Number(Q.parts || 0) + Number(Q.labor || 0), parts: Number(Q.parts || 0), labor: Number(Q.labor || 0), invoices: Number(Q.invoices || 0), cost: Number(Q.parts_cost || 0) };
  const then = cq ? { sales: Number(cq.parts) + Number(cq.labor), parts: Number(cq.parts), labor: Number(cq.labor), invoices: Number(cq.invoices), cost: Number(cq.parts_cost) }
    : { parts: sum(itemsC, 'revenue'), cost: sum(itemsC, 'cost'), invoices: sum(custsC, 'invoices'), sales: sum(custsC, 'sales') };
  then.labor = then.labor ?? Math.max(0, then.sales - then.parts);
  const avg = x => x.invoices ? x.sales / x.invoices : 0;
  const cmpName = `${qLabel(cFrom)}${partial ? `, first ${daysBetween(from, to) + 1} days` : ''}`;
  const byKey = rows => Object.fromEntries(rows.map(r => [r.item_id ? 'i' + r.item_id : 'p' + r.part_number, r]));
  const prevI = byKey(itemsC), curI = byKey(items);
  const movers = [...new Set([...Object.keys(curI), ...Object.keys(prevI)])].map(k => {
    const a = curI[k], b = prevI[k];
    return { k, part_number: (a || b).part_number, description: (a || b).description, now: Number(a?.revenue || 0), then: Number(b?.revenue || 0), qNow: Number(a?.qty || 0), qThen: Number(b?.qty || 0) };
  }).map(m => ({ ...m, diff: m.now - m.then }));
  const up = movers.filter(m => m.diff > 0.004).sort((a, b) => b.diff - a.diff).slice(0, 8);
  const dn = movers.filter(m => m.diff < -0.004).sort((a, b) => a.diff - b.diff).slice(0, 8);
  const cats = {}, catsC = {};
  for (const r of items) cats[r.category || 'No category'] = (cats[r.category || 'No category'] || 0) + Number(r.revenue);
  for (const r of itemsC) catsC[r.category || 'No category'] = (catsC[r.category || 'No category'] || 0) + Number(r.revenue);
  const catRows = Object.entries(cats).sort((a, b) => b[1] - a[1]);
  const catMax = catRows.length ? catRows[0][1] : 0;
  const prevC = Object.fromEntries(custsC.map(c => [c.customer_id, c]));
  let sortBy = store.get('salesSort', 'revenue');
  const chartQs = quarters.map(qq => { const r = qs.find(x => x.quarter === qq); return { quarter: qq, sales: r ? Number(r.parts) + Number(r.labor) : 0, parts: r ? Number(r.parts) : 0, labor: r ? Number(r.labor) : 0, invoices: r ? Number(r.invoices) : 0 }; });
  const max = Math.max(...chartQs.map(x => x.sales)), { top, step } = niceScale(max);
  main.innerHTML = `${ph('Sales', `${esc(qLabel(sel))}${partial ? ' so far' : ''}, ${esc(fmtDay(from, { month: 'short', day: 'numeric' }))} to ${esc(fmtDay(to, { month: 'short', day: 'numeric', year: 'numeric' }))}. Compared with ${esc(cmpName)}.`)}
    <div class="row" style="margin:0 0 16px"><span class="seg" id="sqs">${quarters.slice().reverse().map(qq => `<button data-q="${qq}" class="${qq === sel ? 'on' : ''}">${qLabel(qq)}</button>`).join('')}</span>
      <span class="seg" id="scmp"><button data-c="prev" class="${cmp === 'prev' ? 'on' : ''}">vs quarter before</button><button data-c="year" class="${cmp === 'year' ? 'on' : ''}">vs same quarter last year</button></span></div>
    <div class="kv kvc"><div><span>Sales before tax</span><b>${money(now.sales)}</b>${change(now.sales, then.sales)}</div><div><span>Parts</span><b>${money(now.parts)}</b>${change(now.parts, then.parts)}</div>
      <div><span>Labor</span><b>${money(now.labor)}</b>${change(now.labor, then.labor)}</div><div><span>Parts profit</span><b>${money(now.parts - now.cost)}</b>${change(now.parts - now.cost, then.parts - then.cost)}</div>
      <div><span>Invoices</span><b>${qf(now.invoices)}</b>${change(now.invoices, then.invoices)}</div><div><span>Average sale</span><b>${money(avg(now))}</b>${change(avg(now), avg(then))}</div></div>
    <section class="panel"><div class="hd"><h2>Sales by quarter</h2><span class="muted small">Before tax. Tap a bar to see that quarter.</span></div>
      <div class="chart qchart" role="img" aria-label="Sales by quarter for the last two years"><div class="plot">${[1, 2, 3, 4].map(i => `<div class="grid" style="bottom:${i * 25}%"><span>${axisMoney(step * i, top)}</span></div>`).join('')}<div class="grid" style="bottom:0;border:0"><span>$0</span></div>
        ${chartQs.map((c, i) => `<button class="col${c.quarter === sel ? ' sel' : ''}" data-q="${c.quarter}" data-i="${i}" aria-label="${qLabel(c.quarter)}: ${money(c.sales)}">${c.sales > 0 ? `<em>${axisMoney(c.sales, top)}</em>` : ''}<i style="height:${max ? (c.sales / top) * 100 : 0}%"></i></button>`).join('')}</div>
        <div class="xl">${chartQs.map(c => `<span>${qLabel(c.quarter)}${c.quarter === cur ? ' so far' : ''}</span>`).join('')}</div></div></section>
    <section class="panel" id="sbest"></section>
    <div class="cols2">
      <section class="panel"><div class="hd"><h2>${icon('trend')}Selling more</h2><span class="muted small">Biggest gains vs ${esc(qLabel(cFrom))}</span></div>${moverTable(up)}</section>
      <section class="panel"><div class="hd"><h2>${icon('down')}Selling less</h2><span class="muted small">Biggest drops vs ${esc(qLabel(cFrom))}</span></div>${moverTable(dn)}</section></div>
    <div class="cols2">
      <section class="panel"><div class="hd"><h2>Parts sales by category</h2></div>${catRows.length ? `<table class="stack"><thead><tr><th>Category</th><th class="num">Sales</th><th class="sharecol">Share</th><th class="num">Change</th></tr></thead><tbody>
        ${catRows.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${money(v)}</td><td class="sharecol"><span class="share"><i style="width:${catMax ? v / catMax * 100 : 0}%"></i></span></td><td class="num">${change(v, catsC[k])}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No parts sold in this quarter.</p>'}</section>
      <section class="panel"><div class="hd"><h2>Top customers</h2></div>${custs.length ? `<table class="stack"><thead><tr><th>Customer</th><th class="num">Invoices</th><th class="num">Sales</th><th class="num">Change</th></tr></thead><tbody>
        ${custs.slice(0, 12).map(c => `<tr class="click" data-cust="${c.customer_id}"><td><b>${esc(c.name)}</b></td><td class="num">${qf(c.invoices)}</td><td class="num">${money(c.sales)}</td><td class="num">${change(c.sales, prevC[c.customer_id]?.sales)}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No sales in this quarter.</p>'}</section></div>`;
  const drawBest = () => {
    const box = $('#sbest');
    const key = { revenue: r => Number(r.revenue), qty: r => Number(r.qty), profit: r => Number(r.revenue) - Number(r.cost) }[sortBy];
    const list = [...items].sort((a, b) => key(b) - key(a));
    box.innerHTML = `<div class="hd"><h2>Best sellers</h2><span class="seg" id="ssort">${[['revenue', 'Most sales'], ['qty', 'Most sold'], ['profit', 'Most profit']].map(([k, v]) => `<button data-s="${k}" class="${k === sortBy ? 'on' : ''}">${v}</button>`).join('')}</span><button class="quiet" id="scsv">${icon('download')}CSV</button></div>
      ${list.length ? `<div class="scroll"><table class="stack"><thead><tr><th class="num">#</th><th>Part</th><th>Category</th><th class="num">Qty sold</th><th class="num">Sales</th><th class="num">Profit</th><th class="num">Margin</th><th class="num">Sales vs ${esc(qLabel(cFrom))}</th></tr></thead><tbody>
        ${list.slice(0, 30).map((r, i) => { const pr = Number(r.revenue) - Number(r.cost), pv = prevI[r.item_id ? 'i' + r.item_id : 'p' + r.part_number]; return `<tr${r.item_id ? ` class="click" data-item="${r.item_id}"` : ''}><td class="num muted">${i + 1}</td><td><b>${esc(r.part_number || 'Non-stock')}</b> <span class="muted">${esc(r.description || '')}</span>${Number(r.missing_cost) ? ' <span class="tag warn-tag">No cost</span>' : ''}</td><td>${esc(r.category || '')}</td>
          <td class="num">${qf(r.qty)}</td><td class="num">${money(r.revenue)}</td><td class="num ${pr < 0 ? 'neg' : ''}">${money(pr)}</td><td class="num">${Number(r.revenue) ? pct(pr / Number(r.revenue) * 100) : ''}</td><td class="num">${change(r.revenue, pv?.revenue)}</td></tr>`; }).join('')}</tbody></table></div>
        ${list.length > 30 ? `<div class="ft">Top 30 of ${qf(list.length)} parts sold. The CSV has all of them.</div>` : ''}` : '<p class="empty">No parts sold in this quarter yet.</p>'}`;
    $$('#ssort button', box).forEach(b => { b.onclick = () => { sortBy = b.dataset.s; store.set('salesSort', sortBy); drawBest(); }; });
    $$('tr[data-item]', box).forEach(tr => { tr.onclick = () => { location.hash = 'item-' + tr.dataset.item; }; });
    $('#scsv', box).onclick = () => download(`Best sellers ${qLabel(sel)}.csv`, '﻿' + [['Part number', 'Description', 'Category', 'Qty sold', 'Sales', 'Cost', 'Profit', `Sales ${qLabel(cFrom)}`], ...list.map(r => { const pv = prevI[r.item_id ? 'i' + r.item_id : 'p' + r.part_number]; return [r.part_number, r.description, r.category, r.qty, h2(r.revenue), h2(r.cost), h2(Number(r.revenue) - Number(r.cost)), h2(pv?.revenue || 0)]; })].map(r => r.map(csvCell).join(',')).join('\r\n'));
  };
  drawBest();
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true; $('.qchart').append(tip);
  $$('.qchart .col').forEach(el => {
    const c = chartQs[+el.dataset.i];
    el.onmouseenter = el.onfocus = () => {
      tip.innerHTML = `<b>${qLabel(c.quarter)}</b><br>Sales ${money(c.sales)}<br>Parts ${money(c.parts)}, labor ${money(c.labor)}<br>${c.invoices} invoice${c.invoices === 1 ? '' : 's'}`;
      tip.hidden = false;
      const cr = $('.qchart').getBoundingClientRect(), er = el.getBoundingClientRect(), ir = el.querySelector('i').getBoundingClientRect();
      tip.style.left = `${Math.max(4, Math.min(er.left - cr.left + er.width / 2 - tip.offsetWidth / 2, cr.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.max(0, ir.top - cr.top - tip.offsetHeight - 8)}px`;
    };
    el.onmouseleave = el.onblur = () => { tip.hidden = true; };
    el.onclick = () => { store.set('salesQ', el.dataset.q); route(); };
  });
  $$('#sqs button').forEach(b => { b.onclick = () => { store.set('salesQ', b.dataset.q); route(); }; });
  $$('#scmp button').forEach(b => { b.onclick = () => { store.set('salesCmp', b.dataset.c); route(); }; });
  $$('tr[data-cust]').forEach(tr => { tr.onclick = () => { location.hash = 'customer-' + tr.dataset.cust; }; });
}
function moverTable(list) {
  return list.length ? `<table class="stack"><thead><tr><th>Part</th><th class="num">Qty, then and now</th><th class="num">Sales now</th><th class="num">Change</th></tr></thead><tbody>
    ${list.map(m => `<tr><td><b>${esc(m.part_number || 'Non-stock')}</b> <span class="muted">${esc(m.description || '')}</span></td><td class="num">${qf(m.qThen)} to ${qf(m.qNow)}</td><td class="num">${money(m.now)}</td><td class="num"><span class="chg ${m.diff > 0 ? 'up' : 'dn'}">${m.diff > 0 ? '+' : '−'}${money(Math.abs(m.diff))}</span></td></tr>`).join('')}</tbody></table>`
    : '<p class="empty">Nothing to show yet.</p>';
}

/* ---------- Download everything (zip of CSV files) ---------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  const d = new Date(), dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dosTime, true); h.setUint16(12, dosDate, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(h.buffer, name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dosTime, true); c.setUint16(14, dosDate, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    central.push(c.buffer, name);
    off += 30 + name.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
}
function downloadBlob(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const EXPORT = [['customers', 'id'], ['units', 'id'], ['vendors', 'id'], ['items', 'id'], ['item_costs', 'item_id'], ['item_barcodes', 'barcode'], ['inventory_txns', 'id'],
  ['work_orders', 'id'], ['wo_parts', 'id'], ['wo_labor', 'id'], ['wo_photos', 'id'], ['invoices', 'id'], ['invoice_lines', 'id'], ['payments', 'id'],
  ['special_orders', 'id'], ['purchase_orders', 'id'], ['po_lines', 'id'], ['vendor_bills', 'id'], ['vendor_payments', 'id'], ['job_templates', 'id'], ['job_template_parts', 'id'], ['job_template_labor', 'id'], ['shop_tasks', 'id'], ['receipts', 'id'], ['receipt_lines', 'id'], ['time_punches', 'id'], ['job_time', 'id'], ['schedule_events', 'id'], ['profiles', 'id'], ['shop_settings', 'id'],
  ['vault_entries', 'id'], ['vault_numbers', 'id'], ['vault_fits', 'id'], ['vault_files', 'id'], ['vault_changes', 'id'], ['vault_questions', 'id']];
function toCsv(rows) {
  if (!rows.length) return '';
  const keys = [...new Set(rows.flatMap(r => Object.keys(r)))];
  const cell = v => csvCell(v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
  return '﻿' + [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\r\n');
}
async function exportAll(msg) {
  const files = [];
  let total = 0;
  for (const [table, key] of EXPORT) {
    if (msg) msg.textContent = `Reading ${table.replace(/_/g, ' ')}…`;
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const page = await q(sb.from(table).select('*').order(key).range(from, from + 999));
      rows.push(...page);
      if (page.length < 1000) break;
    }
    total += rows.length;
    files.push({ name: `${table}.csv`, text: toCsv(rows) });
  }
  files.push({ name: 'README.txt', text: `${state.settings.shop_name} data, downloaded ${new Date().toLocaleString('en-US')}.\r\nEach file is one table and opens in Excel. Rows link to each other by their id columns, for example work_orders.customer_id matches customers.id.\r\nPhotos stay in the app; wo_photos lists them.\r\n` });
  downloadBlob(`${state.settings.shop_name} data ${todayStr()}.zip`, makeZip(files));
  if (msg) msg.textContent = `${qf(total)} rows in ${files.length - 1} files.`;
  ok('Download ready');
}

/* ---------- Bills from vendors (accounts payable) and check printing ---------- */
const PAYV = { check: 'Check', ach: 'ACH', card: 'Card', cash: 'Cash', other: 'Other' };
const termsDays = t => { const m = String(t || '').match(/(\d+)/); return m ? Number(m[1]) : 0; };
const vendorById = id => state.vendors.find(v => v.id === Number(id));
const dueFrom = (vendorId, billDate) => billDate ? addDays(billDate, termsDays(vendorById(vendorId)?.terms)) : '';
function dollarsInWords(amount) {
  const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  const small = n => {
    let s = '';
    if (n >= 100) { s += ones[Math.floor(n / 100)] + ' hundred'; n %= 100; if (n) s += ' '; }
    if (n >= 20) { s += tens[Math.floor(n / 10)]; if (n % 10) s += '-' + ones[n % 10]; } else if (n) s += ones[n];
    return s;
  };
  const cents = Math.round(Number(amount) * 100);
  let d = Math.floor(cents / 100);
  const parts = [];
  for (const [v, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand'], [1, '']]) {
    if (d >= v) { parts.push(small(Math.floor(d / v)) + (name ? ' ' + name : '')); d %= v; }
  }
  const w = parts.join(' ') || 'zero';
  return `${w.charAt(0).toUpperCase()}${w.slice(1)} and ${String(cents % 100).padStart(2, '0')}/100`;
}
async function viewBills(_, token) {
  let tab = store.get('billsTab', 'topay');
  if (!['topay', 'paid', 'vendors'].includes(tab)) tab = 'topay';
  main.innerHTML = `${ph('Bills', '', `<button id="bvend">${icon('plus')}Vendor</button><button class="primary" id="bnew">${icon('plus')}Enter bill</button>`)}
    <div class="tabs" id="btabs">${[['topay', 'To pay'], ['paid', 'Payments'], ['vendors', 'Vendors']].map(([k, v]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${v}</button>`).join('')}</div><div id="bpane">${skel()}</div>`;
  const show = async k => {
    store.set('billsTab', k);
    $$('#btabs button').forEach(b => b.classList.toggle('on', b.dataset.t === k));
    await BILLS[k]($('#bpane'), token, () => show(k));
  };
  $('#bnew').onclick = () => billDialog(null, {}, () => show('topay'));
  $('#bvend').onclick = () => vendorDialog(null, () => show('vendors'));
  $$('#btabs button').forEach(b => { b.onclick = () => show(b.dataset.t).catch(fail); });
  await show(tab);
}
const BILLS = {
  async topay(pane, token, again) {
    const rows = await q(sb.from('vendor_bills').select('*, vendors(id, name, terms)').eq('status', 'open').order('due_date', { ascending: true, nullsFirst: true }).limit(2000));
    if (!live(token)) return;
    const f = { due: '', vendor: '', ...store.get('billsFilter', {}) };
    pane.innerHTML = `<section class="panel"><div class="hd"><div class="row"><label for="bdue" style="margin:0">Due by</label><input id="bdue" type="date" value="${esc(f.due)}" style="width:auto"></div>
        <select id="bven" style="width:auto;max-width:240px" aria-label="Vendor"><option value="">Every vendor</option>${[...new Map(rows.map(b => [String(b.vendor_id), b.vendors?.name || ''])).entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, n]) => `<option value="${id}" ${id === f.vendor ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
        <span class="acts" style="margin-left:auto"><button class="quiet" id="bprint">${icon('print')}Print list</button></span></div>
      <div class="bulk" id="bbulk" hidden><span id="bcnt"></span><span class="acts"><button class="primary mini" id="bpay">${icon('money')}Pay selected</button></span></div>
      <div id="blist"></div></section>`;
    let list = [];
    const draw = () => {
      const due = $('#bdue', pane).value, ven = $('#bven', pane).value;
      store.set('billsFilter', { due, vendor: ven });
      list = rows.filter(b => (!due || !b.due_date || b.due_date <= due) && (!ven || String(b.vendor_id) === ven));
      const groups = {};
      for (const b of list) (groups[b.vendor_id] = groups[b.vendor_id] || []).push(b);
      const keys = Object.keys(groups).sort((a, b) => (groups[a][0].vendors?.name || '').localeCompare(groups[b][0].vendors?.name || ''));
      const total = list.reduce((a, b) => a + Number(b.amount), 0);
      $('#blist', pane).innerHTML = list.length ? `<div class="scroll"><table class="stack"><thead><tr><th class="chk"></th><th>Vendor invoice</th><th>Date</th><th>Due</th><th>PO</th><th>Memo</th><th class="num">Amount</th></tr></thead><tbody>
        ${keys.map(k => { const g = groups[k], sum = g.reduce((a, b) => a + Number(b.amount), 0); return `<tr class="sec"><td colspan="7"><label class="check" style="min-height:0"><input type="checkbox" data-grp="${k}" aria-label="Select all from ${esc(g[0].vendors?.name || '')}">${esc(g[0].vendors?.name || '')}<span class="muted" style="font-weight:500">${g[0].vendors?.terms ? esc(g[0].vendors.terms) + ', ' : ''}${g.length} bill${g.length === 1 ? '' : 's'}, ${money(sum)}</span></label></td></tr>
          ${g.map(b => `<tr class="click" data-b="${b.id}"><td class="chk"><input type="checkbox" data-pick="${b.id}" data-v="${k}" aria-label="Select"></td><td><b>${esc(b.bill_number)}</b>${Number(b.amount) < 0 ? ' <span class="tag">Credit</span>' : ''}</td><td class="nowrap">${esc(fmtDate(b.bill_date))}</td>
            <td class="nowrap ${b.due_date && b.due_date < todayStr() ? 'neg' : ''}">${esc(fmtDate(b.due_date) || 'On receipt')}</td><td>${b.po_id ? `<a href="#po-${b.po_id}">#${b.po_id}</a>` : ''}</td><td>${esc(b.memo || '')}</td><td class="num">${money(b.amount)}</td></tr>`).join('')}`; }).join('')}
        <tr class="sumrow"><td></td><td colspan="5"><b>${list.length} bill${list.length === 1 ? '' : 's'}</b></td><td class="num"><b>${money(total)}</b></td></tr></tbody></table></div>`
        : `<div class="empty">${icon('bills')}<b>${rows.length ? 'Nothing due by that date' : 'No bills to pay'}</b>${rows.length ? '' : 'Enter a vendor’s invoice here, or when you receive a purchase order.'}</div>`;
      const sel = () => $$('[data-pick]', pane).filter(c => c.checked).map(c => list.find(b => String(b.id) === c.dataset.pick));
      const bulk = () => { const s = sel(); $('#bbulk', pane).hidden = !s.length; $('#bcnt', pane).textContent = `${s.length} selected, ${money(s.reduce((a, b) => a + Number(b.amount), 0))}`; };
      $$('[data-pick]', pane).forEach(c => { c.onclick = e => e.stopPropagation(); c.onchange = bulk; });
      $$('[data-grp]', pane).forEach(c => { c.onchange = () => { $$(`[data-v="${c.dataset.grp}"]`, pane).forEach(x => { x.checked = c.checked; }); bulk(); }; });
      $$('tr[data-b]', pane).forEach(tr => { tr.onclick = e => { if (e.target.closest('input,a')) return; billDialog(list.find(b => String(b.id) === tr.dataset.b), {}, again); }; });
      $('#bpay', pane).onclick = () => payBillsDialog(sel(), again);
      bulk();
    };
    $('#bdue', pane).onchange = draw;
    $('#bven', pane).onchange = draw;
    $('#bprint', pane).onclick = () => {
      const groups = {};
      for (const b of list) (groups[b.vendors?.name || ''] = groups[b.vendors?.name || ''] || []).push(b);
      const due = $('#bdue', pane).value;
      printHtml(`<div class="hdr"><div><h1>Bills to pay</h1>${due ? `Due by ${esc(fmtDate(due))}` : 'Everything unpaid'}, printed ${esc(fmtDate(todayStr()))}</div><img src="brand/logo.png" alt=""></div>
        <table><thead><tr><th>Vendor invoice</th><th>Date</th><th>Due</th><th>Memo</th><th class="r">Amount</th></tr></thead><tbody>
        ${Object.keys(groups).sort().map(n => `<tr class="sec"><td colspan="4">${esc(n)}</td><td class="r">${money(groups[n].reduce((a, b) => a + Number(b.amount), 0))}</td></tr>${groups[n].map(b => `<tr><td>${esc(b.bill_number)}</td><td>${esc(fmtDate(b.bill_date))}</td><td>${esc(fmtDate(b.due_date))}</td><td>${esc(b.memo || '')}</td><td class="r">${money(b.amount)}</td></tr>`).join('')}`).join('')}</tbody></table>
        <div class="tot"><div class="big"><span>Total</span><span>${money(list.reduce((a, b) => a + Number(b.amount), 0))}</span></div></div>`);
    };
    draw();
  },

  async paid(pane, token, again) {
    const rows = await q(sb.from('vendor_payments').select('*, vendors(name), vendor_bills(id)').order('paid_on', { ascending: false }).order('id', { ascending: false }).limit(300));
    if (!live(token)) return;
    pane.innerHTML = `<section class="panel">${rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Vendor</th><th>How</th><th>Check or reference</th><th class="num">Bills</th><th class="num">Amount</th><th></th></tr></thead><tbody>
      ${rows.map(p => `<tr class="click ${p.voided_at ? 'gone' : ''}" data-p="${p.id}"><td class="nowrap">${esc(fmtDate(p.paid_on))}</td><td><span class="strike"><b>${esc(p.vendors?.name || '')}</b></span></td><td>${esc(PAYV[p.method])}</td><td>${esc(p.reference || '')}</td><td class="num">${p.vendor_bills.length}</td><td class="num"><span class="strike">${money(p.amount)}</span></td><td>${p.voided_at ? '<span class="tag">Void</span>' : ''}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon('bills')}<b>No payments yet</b>Pay bills from the To pay tab.</div>`}</section>`;
    $$('tr[data-p]', pane).forEach(tr => { tr.onclick = () => paymentDetail(rows.find(p => String(p.id) === tr.dataset.p), again).catch(fail); });
  },

  async vendors(pane, token, again) {
    const [vs, open] = await Promise.all([q(sb.from('vendors').select('*').order('name')), q(sb.from('vendor_bills').select('vendor_id, amount').eq('status', 'open').limit(5000))]);
    if (!live(token)) return;
    const owed = {};
    for (const b of open) owed[b.vendor_id] = (owed[b.vendor_id] || 0) + Number(b.amount);
    pane.innerHTML = `<section class="panel">${vs.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Vendor</th><th>Terms</th><th>Phone</th><th>Email</th><th>Our account number</th><th class="num">Owed</th></tr></thead><tbody>
      ${vs.map(v => `<tr class="click" data-v="${v.id}"><td><b>${esc(v.name)}</b></td><td>${esc(v.terms || '')}</td><td class="nowrap">${esc(v.phone || '')}</td><td>${esc(v.email || '')}</td><td>${esc(v.account_no || '')}</td><td class="num">${owed[v.id] ? money(owed[v.id]) : ''}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon('orders')}<b>No vendors yet</b>Vendors are added when you type a new one on a part, order or bill.</div>`}</section>`;
    $$('tr[data-v]', pane).forEach(tr => { tr.onclick = () => vendorDialog(vs.find(v => String(v.id) === tr.dataset.v), again); });
  },
};
function vendorDialog(v, after) {
  openDialog(v ? v.name : 'New vendor', `<form id="vdf"><div class="grid2">
    <div class="field"><label for="vd1">Name, as it prints on checks</label><input id="vd1" name="name" required value="${esc(v?.name || '')}"></div>
    <div class="field"><label for="vd2">Terms</label><input id="vd2" name="terms" list="vterms" value="${esc(v?.terms || '')}" placeholder="Net 30"><datalist id="vterms"><option value="Due on receipt"><option value="Net 10"><option value="Net 15"><option value="Net 30"><option value="Net 60"></datalist></div>
    <div class="field"><label for="vd3">Phone</label><input id="vd3" name="phone" type="tel" value="${esc(v?.phone || '')}"></div>
    <div class="field"><label for="vd4">Email</label><input id="vd4" name="email" type="email" value="${esc(v?.email || '')}"></div>
    <div class="field"><label for="vd5">Our account number with them</label><input id="vd5" name="account_no" value="${esc(v?.account_no || '')}"></div></div>
    <div class="field"><label for="vd6">Mailing address, for the check</label><textarea id="vd6" name="address" placeholder="PO Box 123&#10;City, ST 12345">${esc(v?.address || '')}</textarea></div>
    <div class="field"><label for="vd7">Notes</label><input id="vd7" name="notes" value="${esc(v?.notes || '')}"></div>
    <button class="primary">${v ? 'Save vendor' : 'Add vendor'}</button></form>`, { wide: true });
  $('#vdf', dlg).onsubmit = async e => {
    e.preventDefault();
    const d = fd(e.target);
    const row = { name: d.name.trim(), terms: blank(d.terms), phone: blank(d.phone), email: blank(d.email), account_no: blank(d.account_no), address: blank(d.address), notes: blank(d.notes) };
    await busy(e.submitter, async () => {
      if (v) await q(sb.from('vendors').update(row).eq('id', v.id)); else await q(sb.from('vendors').insert(row));
      state.vendors = await q(sb.from('vendors').select('id, name, terms').order('name'));
      closeDialog();
      ok(v ? 'Vendor saved' : 'Vendor added');
      after();
    });
  };
}
function billDialog(b, pre = {}, after = () => {}) {
  const vname = b ? b.vendors?.name || vendorById(b.vendor_id)?.name || '' : pre.vendorName || '';
  const credit = b && Number(b.amount) < 0;
  openDialog(b ? `Bill ${b.bill_number}` : 'Enter a bill', `<form id="bdf">${vendorList()}
    ${b?.po_id || pre.poId ? `<p class="muted">From purchase order #${b?.po_id || pre.poId}</p>` : ''}
    <div class="grid2">
      <div class="field"><label for="bd1">Vendor</label><input id="bd1" name="vendor" list="vendors" required value="${esc(vname)}"></div>
      <div class="field"><label for="bd2">Vendor’s invoice number</label><input id="bd2" name="bill_number" required value="${esc(b?.bill_number || '')}"></div>
      <div class="field"><label for="bd3">Invoice date</label><input id="bd3" name="bill_date" type="date" required value="${esc(b?.bill_date || todayStr())}"></div>
      <div class="field"><label for="bd4">Due</label><input id="bd4" name="due_date" type="date" value="${esc(b?.due_date || '')}"></div>
      <div class="field"><label for="bd5">Amount</label><input id="bd5" name="amount" inputmode="decimal" required value="${b ? Math.abs(Number(b.amount)).toFixed(2) : pre.amount ? Number(pre.amount).toFixed(2) : ''}"></div>
      <div class="field"><label for="bd6">Memo</label><input id="bd6" name="memo" value="${esc(b?.memo || '')}" placeholder="Freight, shop supplies"></div></div>
    <label class="check"><input type="checkbox" name="credit" ${credit ? 'checked' : ''}>This is a credit from the vendor, like a return</label>
    <div class="row" style="margin-top:12px"><button class="primary">${b ? 'Save bill' : 'Enter bill'}</button>${b ? `<button type="button" class="quiet danger" id="bdvoid">${icon('ban')}Void bill</button>` : ''}</div></form>`, { wide: true });
  const f = $('#bdf', dlg);
  let dueTouched = !!b?.due_date;
  f.due_date.oninput = () => { dueTouched = true; };
  const setDue = () => { if (dueTouched) return; const v = state.vendors.find(x => x.name.toLowerCase() === f.vendor.value.trim().toLowerCase()); f.due_date.value = v ? dueFrom(v.id, f.bill_date.value) : f.bill_date.value; };
  f.vendor.onchange = f.bill_date.onchange = setDue;
  if (!b) setDue();
  f.onsubmit = async e => {
    e.preventDefault();
    const d = fd(f), amt = num(d.amount);
    if (!(amt > 0)) { toast('Enter the amount', 'err'); return; }
    await busy(e.submitter, async () => {
      const row = { vendor_id: await vendorIdFor(d.vendor), bill_number: d.bill_number.trim(), bill_date: d.bill_date, due_date: blank(d.due_date), amount: r2(f.credit.checked ? -amt : amt), memo: blank(d.memo) };
      if (!b && pre.poId) row.po_id = pre.poId;
      if (b) await q(sb.from('vendor_bills').update(row).eq('id', b.id)); else await q(sb.from('vendor_bills').insert(row));
      closeDialog();
      ok(b ? 'Bill saved' : `Bill ${row.bill_number} entered`);
      after();
    });
  };
  const vd = $('#bdvoid', dlg);
  if (vd) vd.onclick = guard(async () => {
    if (!await confirmBox('Void bill', `Void ${vname} invoice ${b.bill_number}? It stays on record as void and won’t be paid.`, 'Void bill', true)) return;
    await q(sb.from('vendor_bills').update({ status: 'void' }).eq('id', b.id));
    ok('Bill voided');
    after();
  });
}
function payBillsDialog(bills, after) {
  bills = bills.filter(Boolean);
  if (!bills.length) return;
  const groups = {};
  for (const b of bills) (groups[b.vendor_id] = groups[b.vendor_id] || { name: b.vendors?.name || '', bills: [] }).bills.push(b);
  const keys = Object.keys(groups).sort((a, b) => groups[a].name.localeCompare(groups[b].name));
  const totals = Object.fromEntries(keys.map(k => [k, groups[k].bills.reduce((a, b) => a + Number(b.amount), 0)]));
  const next = Number(state.settings.next_check) || null;
  let method = 'check';
  openDialog(keys.length === 1 ? `Pay ${groups[keys[0]].name}` : `Pay ${keys.length} vendors`, `<form id="pbf">
    <label>How you’re paying</label><div class="seg" id="pbm" style="margin:0 0 14px">${Object.entries(PAYV).filter(([k]) => k !== 'other').map(([k, v]) => `<button type="button" data-m="${k}" class="${k === method ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div class="field" style="max-width:220px"><label for="pb1">Date</label><input id="pb1" name="paid_on" type="date" value="${todayStr()}" required></div>
    <table class="stack"><thead><tr><th>Vendor</th><th class="num">Bills</th><th class="num">Amount</th><th id="pbrefh">Check number</th></tr></thead><tbody>
      ${keys.map((k, i) => `<tr><td><b>${esc(groups[k].name)}</b></td><td class="num">${groups[k].bills.length}</td><td class="num ${totals[k] <= 0 ? 'neg' : ''}">${money(totals[k])}</td><td><input data-ref="${k}" value="${next ? next + i : ''}" inputmode="numeric" style="max-width:150px" aria-label="Check number for ${esc(groups[k].name)}"></td></tr>`).join('')}
      <tr class="sumrow"><td><b>Total</b></td><td></td><td class="num"><b>${money(Object.values(totals).reduce((a, b) => a + b, 0))}</b></td><td></td></tr></tbody></table>
    <p class="muted small" id="pbnote" style="margin:10px 0 14px">One check goes to each vendor. Credits come off that vendor’s check.</p>
    <button class="primary">${icon('money')}Pay ${keys.length === 1 ? 'bill' + (bills.length === 1 ? '' : 's') : keys.length + ' vendors'}</button></form>`, { wide: true });
  $$('[data-m]', dlg).forEach(btn => {
    btn.onclick = () => {
      method = btn.dataset.m;
      $$('[data-m]', dlg).forEach(x => x.classList.toggle('on', x === btn));
      $('#pbrefh', dlg).textContent = method === 'check' ? 'Check number' : 'Reference';
      $$('[data-ref]', dlg).forEach((inp, i) => { inp.value = method === 'check' && next ? next + i : ''; inp.placeholder = method === 'check' ? '' : 'Optional'; });
      $('#pbnote', dlg).textContent = method === 'check' ? 'One check goes to each vendor. Credits come off that vendor’s check.' : 'Credits come off each vendor’s total.';
    };
  });
  $('#pbf', dlg).onsubmit = async e => {
    e.preventDefault();
    const bad = keys.find(k => totals[k] <= 0);
    if (bad) { toast(`Credits for ${groups[bad].name} are more than the bills. Leave the credit for later or add bills.`, 'err'); return; }
    const refs = Object.fromEntries($$('[data-ref]', dlg).map(i => [i.dataset.ref, i.value.trim()]));
    if (method === 'check' && Object.values(refs).some(r => !r)) { toast('Enter a check number for each vendor', 'err'); return; }
    const paidOn = fd(e.target).paid_on;
    await busy(e.submitter, async () => {
      const pids = await q(sb.rpc('pay_bills', { p_ids: bills.map(b => b.id), p_paid_on: paidOn, p_method: method, p_refs: refs }));
      state.settings = await q(sb.from('shop_settings').select('*').eq('id', 1).single());
      closeDialog();
      ok(`${pids.length} payment${pids.length === 1 ? '' : 's'} recorded`);
      if (method === 'check' && await confirmBox('Print checks', `Print ${pids.length} check${pids.length === 1 ? '' : 's'} now? Load your check paper first.`, 'Print checks')) await printChecks(pids);
      after();
    });
  };
}
async function paymentDetail(p, after) {
  const bills = await q(sb.from('vendor_bills').select('*').eq('payment_id', p.id).order('bill_date'));
  const isVoid = !!p.voided_at;
  openDialog(`${PAYV[p.method]}${p.reference ? ' ' + p.reference : ''} to ${p.vendors?.name || ''}`, `
    <p>${esc(fmtDate(p.paid_on))}, <b>${money(p.amount)}</b>${isVoid ? ` <span class="tag">Void${p.void_reason ? ': ' + esc(p.void_reason) : ''}</span>` : ''}</p>
    ${isVoid ? '<p class="muted">The bills went back to To pay when this was voided.</p>' : `<table class="stack"><thead><tr><th>Vendor invoice</th><th>Date</th><th class="num">Amount</th></tr></thead><tbody>${bills.map(b => `<tr><td>${esc(b.bill_number)}</td><td>${esc(fmtDate(b.bill_date))}</td><td class="num">${money(b.amount)}</td></tr>`).join('')}</tbody></table>`}
    <div class="row" style="margin-top:14px">${!isVoid && p.method === 'check' ? `<button id="pdprint">${icon('print')}Print check</button>` : ''}${isVoid ? '' : `<button class="quiet danger" id="pdvoid">${icon('ban')}Void payment</button>`}</div>`, { wide: true });
  const pp = $('#pdprint', dlg); if (pp) pp.onclick = () => printChecks([p.id]).catch(fail);
  const pv = $('#pdvoid', dlg);
  if (pv) pv.onclick = () => {
    openDialog('Void payment', `<form id="pvf"><p>Voiding puts ${bills.length === 1 ? 'the bill' : `all ${bills.length} bills`} back on To pay. Use this for a check that printed wrong or was never sent.</p>
      <div class="field"><label for="pv1">Reason</label><input id="pv1" name="reason" required placeholder="Check jammed in printer"></div><button class="danger">Void payment</button></form>`);
    $('#pvf', dlg).onsubmit = async e => { e.preventDefault(); const d = fd(e.target); await busy(e.submitter, async () => { await q(sb.rpc('void_vendor_payment', { p_id: p.id, p_reason: d.reason })); closeDialog(); ok('Payment voided'); after(); }); };
  };
}
// Voucher checks: check on the top third of a letter page, two stubs below. Positions match common QuickBooks-compatible voucher check paper.
const CHECK_CSS = `@page{size:letter;margin:0}
  #print-area .cpage{position:relative;width:8.5in;height:11in;overflow:hidden;font:10.5pt/1.25 Arial,Helvetica,sans-serif;color:#000;break-after:page;page-break-after:always}
  #print-area .cpage:last-child{break-after:auto;page-break-after:auto}
  #print-area .cin{position:absolute;inset:0}
  #print-area .f{position:absolute;white-space:nowrap}
  #print-area .words{width:6.9in;overflow:hidden}
  #print-area .stub{position:absolute;left:0.45in;width:7.6in;font-size:9.5pt}
  #print-area .stub .sh{display:flex;gap:0.4in;font-weight:bold;border-bottom:1px solid #000;padding-bottom:3px}
  #print-area .stub .sh span:first-child{flex:1}
  #print-area .stub table{width:100%;border-collapse:collapse;margin-top:4px}
  #print-area .stub th,#print-area .stub td{text-align:left;padding:2px 4px;border-bottom:1px solid #bbb;font-size:9pt;background:none}
  #print-area .stub th{border-bottom:1px solid #000;font:bold 9pt/1.3 Arial,Helvetica,sans-serif;color:#000;white-space:nowrap}
  #print-area .stub .r{text-align:right}
  #print-area .stub .stt{text-align:right;font:bold 10pt/1.3 Arial,Helvetica,sans-serif;margin-top:4px}
  #print-area .testmark{position:absolute;left:0.45in;top:10.55in;font-size:8pt;color:#666}`;
function checkPage(p, bills, test = false) {
  const dx = Number(store.get('checkDx', 0)) || 0, dy = Number(store.get('checkDy', 0)) || 0;
  const v = p.vendors || {};
  const words = dollarsInWords(p.amount);
  const memo = v.account_no ? `Acct ${v.account_no}` : bills.map(b => b.bill_number).join(', ').slice(0, 60);
  const d = pdate(p.paid_on);
  const date = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}/${d.getFullYear()}`;
  const amt = Number(p.amount).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const shown = bills.slice(0, 10);
  const stub = top => `<div class="stub" style="top:${top}in"><div class="sh"><span>${esc(v.name || '')}</span><span>${date}</span><span>Check ${esc(p.reference || '')}</span></div>
    <table><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th class="r">Original amt.</th><th class="r">Payment</th></tr></thead><tbody>
    ${shown.map(b => `<tr><td>${esc(fmtDate(b.bill_date))}</td><td>${Number(b.amount) < 0 ? 'Credit' : 'Bill'}</td><td>${esc(b.bill_number)}</td><td class="r">${Number(b.amount).toFixed(2)}</td><td class="r">${Number(b.amount).toFixed(2)}</td></tr>`).join('')}
    ${bills.length > shown.length ? `<tr><td colspan="5">and ${bills.length - shown.length} more</td></tr>` : ''}</tbody></table>
    <div class="stt">Check amount ${money(p.amount)}</div></div>`;
  return `<div class="cpage"><div class="cin" style="transform:translate(${dx}in,${dy}in)">
    <div class="f" style="top:0.62in;left:6.55in">${date}</div>
    <div class="f" style="top:1.06in;left:0.95in">${esc(v.name || '')}</div>
    <div class="f" style="top:1.06in;left:6.75in">**${amt}</div>
    <div class="f words" style="top:1.42in;left:0.45in">${esc(words)}${'*'.repeat(Math.max(0, 95 - words.length))}</div>
    <div class="f" style="top:1.8in;left:0.95in;white-space:pre-line;line-height:1.3">${esc(v.name || '')}${v.address ? '\n' + esc(v.address) : ''}</div>
    <div class="f" style="top:2.78in;left:0.7in">${esc(memo)}</div>
    ${stub(3.72)}${stub(7.22)}</div>${test ? '<div class="testmark">Test check. Hold this page against a blank check to line up the fields, then adjust the nudge in Account.</div>' : ''}</div>`;
}
async function printChecks(ids) {
  const pays = await q(sb.from('vendor_payments').select('*, vendors(name, address, account_no)').in('id', ids).eq('method', 'check').is('voided_at', null).order('reference'));
  const bills = await q(sb.from('vendor_bills').select('*').in('payment_id', ids).order('bill_date'));
  if (!pays.length) { toast('No checks to print', 'err'); return; }
  $('#print-area').innerHTML = `<style>${CHECK_CSS}</style>${pays.map(p => checkPage(p, bills.filter(b => b.payment_id === p.id))).join('')}`;
  setTimeout(() => window.print(), 300);
}
function printTestCheck() {
  const p = { amount: 1234.56, paid_on: todayStr(), reference: '0000', vendors: { name: 'Sample Vendor Supply', address: 'PO Box 100\nDes Moines, IA 50301', account_no: 'V-1001' } };
  const bills = [{ bill_date: todayStr(), bill_number: 'INV-1001', amount: 1000 }, { bill_date: todayStr(), bill_number: 'INV-1002', amount: 234.56 }];
  $('#print-area').innerHTML = `<style>${CHECK_CSS}</style>${checkPage(p, bills, true)}`;
  setTimeout(() => window.print(), 300);
}

/* ---------- Vault: the shop's own know-how (part numbers, diagrams, fixes, how-tos) ---------- */
const VKIND = {
  part: { one: 'Part number', many: 'Part numbers', icon: 'hash', title: 'What part is it?', ph: 'Primary fuel filter', body: 'Notes', bodyPh: 'Anything worth knowing: where it is, what to order with it, what not to buy.' },
  diagram: { one: 'Diagram', many: 'Diagrams', icon: 'zap', title: 'What does it show?', ph: 'Fuel pump relay and PCM wiring', body: 'Key facts from the diagram', bodyPh: 'Write out what matters, like: Fuel pump relay pin 86 from PCM pin 23, light green/red wire. Fuse F12, 20 amp.' },
  fix: { one: 'Fix', many: 'Fixes', icon: 'wrench', title: 'The problem in a few words', ph: 'Cranks, no start when hot', body: 'Notes', bodyPh: 'Tests that ruled things out, readings, what didn’t work.' },
  procedure: { one: 'How-to', many: 'How-tos', icon: 'list', title: 'What’s the job?', ph: 'Bleed the air from the fuel system', body: 'Steps', bodyPh: 'One step per line. Include torque specs, fluid amounts and special tools.' },
};
const VSYS = ['Engine', 'Fuel system', 'Air intake and exhaust', 'Emissions (DEF, DPF, EGR)', 'Cooling', 'Electrical and wiring', 'Lighting', 'Charging and starting',
  'Air brakes', 'Hydraulic brakes', 'Hydraulics and PTO', 'Transmission and driveline', 'Axles and suspension', 'Steering', 'HVAC', 'Body and upfit', 'Lift gate', 'Crane', 'Other'];
const VSTATUS = { verified: 'Verified', unverified: 'Not checked yet', flagged: 'Flagged as wrong' };
const VMAKES = ['Ford', 'Freightliner', 'International', 'Peterbilt', 'Kenworth', 'Mack', 'Volvo', 'Western Star', 'Hino', 'Isuzu', 'Chevrolet', 'GMC', 'Ram', 'Sterling'];
const vBadge = s => badge('v' + s, VSTATUS[s] || s);
const canVerify = () => !!state.me?.vault_verifier;
const yearsLabel = (a, b) => a && b && a !== b ? `${a}–${b}` : String(a || b || '');
const fitLabel = f => [yearsLabel(f.year_from, f.year_to), f.make, f.model, f.engine].filter(Boolean).join(' ');
const vText = s => esc(s || '').replace(/\n/g, '<br>');
const fmtStamp = s => s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
async function vaultUrls(paths) {
  const out = {};
  if (!paths.length) return out;
  const { data, error } = await sb.storage.from('vault').createSignedUrls(paths, 3600);
  if (error) throw error;
  for (const d of data || []) if (d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}
const isPdf = f => f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '');
// Diagrams need fine print to stay readable, so photos are kept much larger than work order photos.
async function shrinkForVault(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const sc = Math.min(1, 3200 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * sc);
    cv.height = Math.round(img.naturalHeight * sc);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9));
    return blob ? { blob, ext: 'jpg', type: 'image/jpeg' } : null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
async function vaultUpload(entryId, file, aiText = null) {
  const pdf = isPdf(file);
  if (!pdf && !/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '')) throw new Error(`${file.name} isn’t a photo or a PDF.`);
  if (file.size > 50 * 1048576) throw new Error(`${file.name} is over 50 MB. Split it into smaller files first.`);
  const up = pdf ? { blob: file, ext: 'pdf', type: 'application/pdf' }
    : (await shrinkForVault(file)) || { blob: file, ext: (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg', type: file.type || 'image/jpeg' };
  const path = `${entryId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${up.ext}`;
  const { error } = await sb.storage.from('vault').upload(path, up.blob, { contentType: up.type, upsert: false });
  if (error) throw error;
  try { await q(sb.from('vault_files').insert({ entry_id: entryId, path, name: file.name || (pdf ? 'Document.pdf' : 'Photo'), mime: up.type, ai_text: aiText || null })); }
  catch (e) { await sb.storage.from('vault').remove([path]); throw e; }
}

/* Pinch, drag and double-tap zoom for photos, so the fine print on a wiring diagram can be read on an iPad. */
function zoomViewer(list, start = 0) {
  let at = start, s = 1, tx = 0, ty = 0, fitW = 1, fitH = 1, lastTap = 0;
  const pts = new Map();
  let g = null;
  const ov = document.createElement('div');
  ov.className = 'zv';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-label', 'Photo viewer');
  ov.innerHTML = `<div class="zv-bar"><span class="zv-n"></span><div class="row">
      <button class="icon-only" data-zo aria-label="Zoom out">${icon('zoomout')}</button><button class="icon-only" data-zi aria-label="Zoom in">${icon('zoomin')}</button>
      ${list.length > 1 ? `<button class="icon-only" data-pv aria-label="Previous photo">${icon('left')}</button><button class="icon-only" data-nx aria-label="Next photo">${icon('right')}</button>` : ''}
      <a class="btn" data-full target="_blank" rel="noopener">${icon('extlink')}Full size</a><button data-x>${icon('close')}Close</button></div></div>
    <div class="zv-stage"><img alt=""></div><div class="zv-cap"></div>`;
  document.body.append(ov);
  document.body.classList.add('zv-open');
  const stage = $('.zv-stage', ov), img = $('img', ov);
  img.draggable = false;
  const W = () => stage.clientWidth, H = () => stage.clientHeight;
  const apply = () => { img.style.transform = `translate(${tx}px,${ty}px) scale(${s})`; };
  const clamp = () => {
    const w = fitW * s, h = fitH * s;
    tx = w <= W() ? (W() - w) / 2 : Math.min(0, Math.max(W() - w, tx));
    ty = h <= H() ? (H() - h) / 2 : Math.min(0, Math.max(H() - h, ty));
  };
  const zoomAt = (px, py, ns) => { ns = Math.min(10, Math.max(1, ns)); tx = px - (px - tx) * ns / s; ty = py - (py - ty) * ns / s; s = ns; clamp(); apply(); };
  const layout = () => {
    if (!img.naturalWidth) return;
    const r = Math.min(W() / img.naturalWidth, H() / img.naturalHeight);
    fitW = img.naturalWidth * r; fitH = img.naturalHeight * r;
    img.style.width = fitW + 'px'; img.style.height = fitH + 'px';
    s = 1; clamp(); apply();
  };
  const show = i => {
    at = (i + list.length) % list.length;
    const it = list[at];
    img.onload = layout;
    img.src = it.url;
    img.alt = it.caption || 'Vault photo';
    $('[data-full]', ov).href = it.url;
    $('.zv-n', ov).textContent = list.length > 1 ? `${at + 1} of ${list.length}` : '';
    $('.zv-cap', ov).textContent = it.caption || 'Pinch or double-tap to zoom, drag to move around.';
  };
  const close = () => { window.removeEventListener('resize', layout); document.removeEventListener('keydown', key); ov.remove(); document.body.classList.remove('zv-open'); };
  const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight' && list.length > 1) show(at + 1); else if (e.key === 'ArrowLeft' && list.length > 1) show(at - 1); else if (e.key === '+' || e.key === '=') zoomAt(W() / 2, H() / 2, s * 1.5); else if (e.key === '-') zoomAt(W() / 2, H() / 2, s / 1.5); };
  const local = e => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const startGesture = () => {
    const p = [...pts.values()];
    if (p.length >= 2) g = { pinch: true, d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, mx: (p[0].x + p[1].x) / 2, my: (p[0].y + p[1].y) / 2, s, tx, ty };
    else if (p.length === 1) g = { pinch: false, x: p[0].x, y: p[0].y, tx, ty };
    else g = null;
  };
  stage.addEventListener('pointerdown', e => {
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, local(e));
    if (pts.size === 1) {
      const now = Date.now(), p = local(e);
      if (now - lastTap < 300) { zoomAt(p.x, p.y, s > 1.2 ? 1 : 2.5); lastTap = 0; } else lastTap = now;
    }
    startGesture();
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !g) return;
    pts.set(e.pointerId, local(e));
    const p = [...pts.values()];
    if (g.pinch && p.length >= 2) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2;
      const ns = Math.min(10, Math.max(1, g.s * d / g.d));
      tx = mx - (g.mx - g.tx) * ns / g.s; ty = my - (g.my - g.ty) * ns / g.s; s = ns;
      clamp(); apply();
    } else if (!g.pinch && s > 1) {
      tx = g.tx + p[0].x - g.x; ty = g.ty + p[0].y - g.y;
      clamp(); apply();
    }
  });
  const up = e => { pts.delete(e.pointerId); startGesture(); };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { e.preventDefault(); const p = local(e); zoomAt(p.x, p.y, s * (e.deltaY < 0 ? 1.25 : 0.8)); }, { passive: false });
  $('[data-zi]', ov).onclick = () => zoomAt(W() / 2, H() / 2, s * 1.6);
  $('[data-zo]', ov).onclick = () => zoomAt(W() / 2, H() / 2, s / 1.6);
  const pv = $('[data-pv]', ov), nx = $('[data-nx]', ov);
  if (pv) pv.onclick = () => show(at - 1);
  if (nx) nx.onclick = () => show(at + 1);
  $('[data-x]', ov).onclick = close;
  window.addEventListener('resize', layout);
  document.addEventListener('keydown', key);
  show(at);
  $('[data-x]', ov).focus();
}

function vaultCard(r, urls) {
  const k = VKIND[r.kind] || VKIND.part;
  const fits = (r.fits || []).map(fitLabel).filter(Boolean);
  const nums = (r.numbers || []).slice(0, 4);
  const more = (r.numbers || []).length - nums.length;
  const thumb = r.first_photo && urls[r.first_photo] ? `<img src="${esc(urls[r.first_photo])}" alt="" loading="lazy">` : icon(k.icon);
  return `<a class="vcard" href="#vitem-${r.id}">
    <div class="vthumb">${thumb}</div>
    <div class="vmain">
      <div class="vt"><span>${esc(k.one)}${r.system ? ` · ${esc(r.system)}` : ''}</span>${vBadge(r.status)}${r.exact ? '<span class="tag">Exact part number match</span>' : ''}</div>
      <b class="vtitle">${esc(r.title)}</b>
      ${nums.length ? `<div class="vnums">${nums.map(n => `<span class="pn">${esc(n.number)}${n.brand ? `<small>${esc(n.brand)}</small>` : ''}</span>`).join('')}${more > 0 ? `<span class="muted small">+${more} more</span>` : ''}</div>` : ''}
      <div class="muted small">${[fits.length ? `Fits ${esc(fits.join('; '))}` : '', r.codes ? `Codes ${esc(r.codes)}` : '', r.files ? `${r.files} file${r.files === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')}</div>
    </div></a>`;
}

async function viewVault(_, token) {
  const f = state.vault || (state.vault = { q: '', kind: '', system: '', status: '' });
  const toCheck = canVerify() ? (await sb.from('vault_entries').select('id', { count: 'exact', head: true }).neq('status', 'verified')).count || 0 : 0;
  if (!live(token)) return;
  main.innerHTML = `${ph('Vault', 'The shop’s own know-how: part numbers, diagrams, fixes and how-tos. Anyone can add to it. An entry shows <b>Verified</b> once it has been checked.',
      `<a class="btn" href="#vgalaxy">${icon('orbit')}Galaxy view</a>${canVerify() ? `<a class="btn" href="#vcheck">${icon('verified')}Check entries${toCheck ? ` <span class="tag">${toCheck}</span>` : ''}</a>` : ''}<a class="btn primary" href="#vnew">${icon('plus')}Add to the vault</a>`)}
    <div class="vsearch">
      <div class="vqrow"><div class="vq">${icon('search')}<input type="search" id="vq" data-search value="${esc(f.q)}" placeholder="Search, or ask a question" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search the vault or ask a question" enterkeyhint="send"></div>
        <button type="button" class="primary" id="vask">${icon('brain')}Ask</button></div>
      <p class="hint" style="margin:0">Matches show as you type. Tap <b>Ask</b> and the AI answers from what’s in the vault, with the entries it used.</p>
      <div class="vfilters">
        <div class="seg" id="vkind">${[['', 'Everything'], ...Object.entries(VKIND).map(([key, v]) => [key, v.many])].map(([key, label]) => `<button type="button" data-k="${key}" class="${f.kind === key ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>
        <select id="vsys" aria-label="System"><option value="">Every system</option>${VSYS.map(x => `<option${f.system === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>
        <select id="vst" aria-label="Checked or not"><option value="">Checked or not</option><option value="verified"${f.status === 'verified' ? ' selected' : ''}>Verified only</option><option value="check"${f.status === 'check' ? ' selected' : ''}>Not checked yet or flagged</option></select>
      </div>
    </div>
    <div id="vans"></div>
    <div id="vres">${skel(5)}</div>`;
  const res = $('#vres');
  let n = 0, timer = 0;
  const run = async () => {
    const mine = ++n;
    const rows = await q(sb.rpc('vault_search', { p_q: f.q, p_kind: f.kind || null, p_system: f.system || null, p_status: f.status || null, p_limit: 120 }));
    const urls = await vaultUrls([...new Set(rows.map(r => r.first_photo).filter(Boolean))]).catch(() => ({}));
    if (mine !== n || !res.isConnected) return;
    const filtered = f.q || f.kind || f.system || f.status;
    if (!rows.length) {
      res.innerHTML = `<div class="panel"><div class="empty">${icon('brain')}<b>${filtered ? 'Nothing in the vault matches' : 'The vault is empty so far'}</b>
        ${filtered ? `That doesn’t mean the answer doesn’t exist, only that nobody has added it yet.` : 'Add the first part number, diagram, fix or how-to.'}
        <div style="margin-top:14px"><a class="btn primary" href="#vnew">${icon('plus')}Add to the vault</a></div></div></div>`;
      return;
    }
    res.innerHTML = `<p class="muted small" style="margin:0 0 8px">${rows.length === 120 ? 'Showing the best 120 matches' : `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`}</p><div class="vlist">${rows.map(r => vaultCard(r, urls)).join('')}</div>`;
  };
  const go = () => { clearTimeout(timer); timer = setTimeout(() => run().catch(fail), 220); };
  $('#vq').oninput = e => { f.q = e.target.value.trim(); go(); };
  const ask = () => { const question = $('#vq').value.trim(); if (!question) return toast('Type a question first.', 'err'); askVault($('#vans'), question); };
  $('#vask').onclick = ask;
  $('#vq').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ask(); } };
  $$('#vkind button').forEach(b => { b.onclick = () => { f.kind = b.dataset.k; $$('#vkind button').forEach(x => x.classList.toggle('on', x === b)); go(); }; });
  $('#vsys').onchange = e => { f.system = e.target.value; go(); };
  $('#vst').onchange = e => { f.status = e.target.value; go(); };
  await run();
  if (live(token) && finePointer() && !f.q) $('#vq')?.focus();
}

async function viewVaultEntry(id, token) {
  const [e, changes] = await Promise.all([
    q(sb.from('vault_entries').select('*, vault_numbers(*), vault_fits(*), vault_files(*)').eq('id', id).maybeSingle()),
    q(sb.from('vault_changes').select('*').eq('entry_id', id).order('changed_at', { ascending: false }).limit(60)),
  ]);
  if (!live(token)) return;
  if (!e) { main.innerHTML = '<div class="panel"><div class="empty"><b>That entry wasn’t found</b>It may have been deleted. <a href="#vault">Back to the vault</a></div></div>'; return; }
  const k = VKIND[e.kind] || VKIND.part;
  const nums = [...(e.vault_numbers || [])].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const fits = [...(e.vault_fits || [])].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const files = [...(e.vault_files || [])].sort((a, b) => a.sort - b.sort || a.id - b.id);
  const photos = files.filter(x => !/pdf/.test(x.mime || '')), pdfs = files.filter(x => /pdf/.test(x.mime || ''));
  const urls = await vaultUrls(files.map(x => x.path)).catch(() => ({}));
  if (!live(token)) return;
  const mine = e.created_by === state.me.id;
  const canDelete = canVerify() || (mine && e.status !== 'verified');
  const who = id2 => esc(personName(id2) || 'someone');
  const bar = e.status === 'verified'
    ? `<div class="vbar ok">${icon('verified')}<div><b>Verified</b> by ${who(e.verified_by)} on ${esc(fmtStamp(e.verified_at))}.</div></div>`
    : e.status === 'flagged'
      ? `<div class="vbar bad">${icon('flag')}<div><b>Flagged as wrong</b> by ${who(e.flagged_by)} on ${esc(fmtStamp(e.flagged_at))}: “${esc(e.flag_note)}”<br>Don’t rely on it until it has been checked.</div></div>`
      : `<div class="vbar wait">${icon('alert')}<div><b>Not checked yet.</b> Double-check it against the truck or the source before you rely on it.</div></div>`;
  const sec = (title, body, ic = '') => `<section class="panel"><div class="hd"><h2>${ic ? icon(ic) : ''}${title}</h2></div><div class="bd">${body}</div></section>`;
  main.innerHTML = `${ph(esc(e.title), `${esc(k.one)}${e.system ? ` · ${esc(e.system)}` : ''}`,
      `<a class="btn" href="#vault">${icon('brain')}Vault</a><a class="btn" href="#vedit-${e.id}">${icon('pen')}Edit</a>
       ${e.status !== 'flagged' ? `<button id="vflag">${icon('flag')}This is wrong</button>` : ''}
       ${canVerify() && e.status !== 'verified' ? `<button class="good" id="vok">${icon('verified')}Verify</button>` : ''}
       ${canVerify() && e.status === 'verified' ? `<button class="quiet" id="vun">${icon('undo')}Mark not checked</button>` : ''}
       ${canVerify() && e.status === 'flagged' ? `<button class="quiet" id="vclear">${icon('undo')}Clear the flag</button>` : ''}
       ${canDelete ? `<button class="quiet danger" id="vdel">${icon('trash')}Delete</button>` : ''}`)}
    ${bar}
    ${nums.length ? `<section class="panel"><div class="hd"><h2>${icon('hash')}Part numbers</h2><span class="muted small">Exactly as entered</span></div><div class="scroll"><table class="stack"><thead><tr><th>Number</th><th>Brand</th><th>Note</th><th></th></tr></thead><tbody>
      ${nums.map(n => `<tr><td><span class="pn pn-big">${esc(n.number)}</span></td><td>${esc(n.brand || '')}</td><td>${esc(n.note || '')}</td><td class="num"><button class="quiet" data-copy="${esc(n.number)}">${icon('copy')}Copy</button></td></tr>`).join('')}</tbody></table></div></section>` : ''}
    ${sec('Fits', fits.length ? `<ul class="vfits">${fits.map(x => `<li>${icon('truck')}${esc(fitLabel(x) || 'A specific unit')}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0">Not tied to a particular truck.</p>', 'truck')}
    ${e.codes ? sec('Fault codes', `<p class="pn" style="margin:0">${esc(e.codes)}</p>`, 'alert') : ''}
    ${e.kind === 'fix' && (e.symptom || e.cause || e.correction) ? `<section class="panel"><div class="bd vccc">
        ${e.symptom ? `<div><h3>Symptom</h3><p class="vtext">${vText(e.symptom)}</p></div>` : ''}
        ${e.cause ? `<div><h3>Cause</h3><p class="vtext">${vText(e.cause)}</p></div>` : ''}
        ${e.correction ? `<div><h3>Fix</h3><p class="vtext">${vText(e.correction)}</p></div>` : ''}</div></section>` : ''}
    ${e.body ? sec(esc(k.body), `<div class="vtext">${vText(e.body)}</div>`, e.kind === 'procedure' ? 'list' : 'note') : ''}
    ${files.length ? `<section class="panel"><div class="hd"><h2>${icon('photo')}Photos and PDFs</h2><span class="muted small">Tap a photo to zoom in</span></div>
      <div class="photos">${photos.map((x, i) => `<button class="ph-t" data-zv="${i}" aria-label="Open ${esc(x.caption || x.name || 'photo')}">${urls[x.path] ? `<img src="${esc(urls[x.path])}" alt="" loading="lazy">` : ''}</button>`).join('')}
      ${pdfs.map(x => urls[x.path] ? `<a class="ph-t pdf-t" href="${esc(urls[x.path])}" target="_blank" rel="noopener">${icon('pdf')}<span>${esc(x.name || 'PDF')}</span></a>` : '').join('')}</div></section>` : ''}
    ${(e.tags || []).length ? `<p>${e.tags.map(t => `<span class="tag">${esc(t)}</span>`).join(' ')}</p>` : ''}
    <p class="muted small">Added by ${who(e.created_by)} on ${esc(fmtStamp(e.created_at))}${e.updated_at && e.updated_at !== e.created_at ? `. Last changed by ${who(e.updated_by)}, ${esc(fmtWhen(e.updated_at))}` : ''}.</p>
    <details class="panel vhist"><summary class="hd"><h2>${icon('history')}History</h2><span class="muted small">${changes.length} change${changes.length === 1 ? '' : 's'}</span></summary>
      <ul>${changes.map((c, i) => `<li><span class="muted small">${esc(fmtWhen(c.changed_at))}</span> <b>${who(c.changed_by)}</b> ${esc(c.what)}${c.before ? ` <button class="quiet" data-before="${i}">See before</button>` : ''}</li>`).join('')}</ul></details>`;

  const after = () => route();
  $$('[data-copy]').forEach(b => { b.onclick = guard(async () => { await navigator.clipboard.writeText(b.dataset.copy); ok(`Copied ${b.dataset.copy}`); }); });
  const zl = photos.map(x => ({ url: urls[x.path], caption: x.caption || '' })).filter(x => x.url);
  $$('[data-zv]').forEach(b => { b.onclick = () => { const p = photos[+b.dataset.zv]; const i = zl.findIndex(x => x.url === urls[p.path]); if (i >= 0) zoomViewer(zl, i); }; });
  $$('[data-before]').forEach(b => {
    b.onclick = () => {
      const o = changes[+b.dataset.before].before || {};
      const ok2 = VKIND[o.kind] || k;
      const rows = [['Kind', ok2.one], ['Title', o.title], ['System', o.system], ['Fault codes', o.codes], ['Symptom', o.symptom], ['Cause', o.cause], ['Fix', o.correction], [ok2.body, o.body], ['Tags', (o.tags || []).join(', ')]].filter(r => r[1]);
      openDialog('What it said before this change', `<dl class="vbefore">${rows.map(r => `<dt>${esc(r[0])}</dt><dd class="vtext">${vText(r[1])}</dd>`).join('')}</dl>`, { wide: true });
    };
  });
  const flag = $('#vflag');
  if (flag) flag.onclick = () => {
    openDialog('What’s wrong with it?', `<form id="vff"><div class="field"><label for="vfn">Say what’s wrong so it can be checked</label><textarea id="vfn" name="note" required placeholder="Wrong part number for the 2015 and up, it’s FS20020"></textarea></div>
      <p class="muted small">Everyone will see it marked as flagged until it’s checked.</p><div class="row"><button class="danger">${icon('flag')}Flag it</button><button type="button" data-no>Cancel</button></div></form>`);
    $('[data-no]', dlg).onclick = closeDialog;
    $('#vff', dlg).onsubmit = async ev => {
      ev.preventDefault();
      const note = $('#vfn', dlg).value.trim();
      if (!note) return;
      await busy(ev.submitter, async () => { await q(sb.from('vault_entries').update({ status: 'flagged', flag_note: note }).eq('id', e.id)); closeDialog(); ok('Flagged. It will be checked.'); after(); });
    };
  };
  const setStatus = (btn, status, msg) => busy(btn, async () => { await q(sb.from('vault_entries').update({ status }).eq('id', e.id)); ok(msg); after(); });
  const vok = $('#vok');
  if (vok) vok.onclick = guard(async () => {
    if (!await confirmBox('Verify this entry', 'You checked it against the truck or the source and it’s right? Everyone will see it as verified.', 'Yes, verify it')) return;
    await setStatus(vok, 'verified', 'Verified');
  });
  const vun = $('#vun');
  if (vun) vun.onclick = () => setStatus(vun, 'unverified', 'Marked not checked');
  const vclear = $('#vclear');
  if (vclear) vclear.onclick = () => setStatus(vclear, 'unverified', 'Flag cleared');
  const vdel = $('#vdel');
  if (vdel) vdel.onclick = guard(async () => {
    if (!await confirmBox('Delete entry', `Delete “${e.title}” and its photos and PDFs for good?`, 'Delete', true)) return;
    if (files.length) await sb.storage.from('vault').remove(files.map(x => x.path));
    await q(sb.from('vault_entries').delete().eq('id', e.id));
    ok('Deleted');
    location.hash = 'vault';
  });
}

async function viewVaultEdit(id, token) {
  const isNew = !id;
  const [e, fitRows, unitRows] = await Promise.all([
    isNew ? null : q(sb.from('vault_entries').select('*, vault_numbers(*), vault_fits(*), vault_files(*)').eq('id', id).maybeSingle()),
    q(sb.from('vault_fits').select('make, model, engine').limit(2000)),
    q(sb.from('units').select('make, model').limit(2000)),
  ]);
  if (!live(token)) return;
  if (!isNew && !e) { main.innerHTML = '<div class="panel"><div class="empty"><b>That entry wasn’t found</b><a href="#vault">Back to the vault</a></div></div>'; return; }
  const d = e ? {
    kind: e.kind, title: e.title, system: e.system || '', codes: e.codes, symptom: e.symptom, cause: e.cause, correction: e.correction, body: e.body, tags: (e.tags || []).join(', '),
    numbers: [...e.vault_numbers].sort((a, b) => a.sort - b.sort || a.id - b.id), fits: [...e.vault_fits].sort((a, b) => a.sort - b.sort || a.id - b.id),
    files: [...e.vault_files].sort((a, b) => a.sort - b.sort || a.id - b.id),
  } : { kind: state.vaultKind || '', title: '', system: '', codes: '', symptom: '', cause: '', correction: '', body: '', tags: '', numbers: [], fits: [], files: [] };
  state.vaultKind = null;
  const uniq = (a, b) => [...new Set([...a, ...b].map(x => String(x || '').trim()).filter(Boolean))].sort((x, y) => x.localeCompare(y));
  const makes = uniq(VMAKES, [...fitRows.map(r => r.make), ...unitRows.map(r => r.make)]);
  const models = uniq([], [...fitRows.map(r => r.model), ...unitRows.map(r => r.model)]);
  const engines = uniq(['Cummins 6.7', 'Cummins L9', 'Cummins X15', 'Power Stroke 6.7', 'Power Stroke 7.3 gas', 'Duramax 6.6', 'Detroit DD13', 'Detroit DD15', 'PACCAR MX-13'], fitRows.map(r => r.engine));
  const urls = await vaultUrls(d.files.map(x => x.path)).catch(() => ({}));
  if (!live(token)) return;
  const removeFiles = new Set();
  let newFiles = [];
  const okBox = '<label class="vok"><input type="checkbox" name="ok"> Checked against the page</label>';
  const numRow = (n = {}, ai = false) => `<div class="vrow vnum${ai ? ' ai' : ''}" data-row="num"${n.id ? ` data-id="${n.id}"` : ''}${ai ? ' data-ai="1"' : ''}>
      <div><label>Part number</label><input name="number" class="pn" value="${esc(n.number || '')}" placeholder="FS1065" autocapitalize="characters" autocomplete="off" spellcheck="false"></div>
      <div><label>Brand</label><input name="brand" value="${esc(n.brand || '')}" placeholder="Fleetguard" list="vbrands"></div>
      <div><label>Note</label><input name="note" value="${esc(n.note || '')}" placeholder="OEM, or the cheaper one that fits"></div>
      <button type="button" class="quiet icon-only x" data-del aria-label="Remove this number">${icon('trash')}</button>${ai ? okBox : ''}</div>`;
  const fitRow = (x = {}, ai = false) => `<div class="vrow vfit${ai ? ' ai' : ''}" data-row="fit"${x.id ? ` data-id="${x.id}"` : ''}${x.unit_id ? ` data-unit="${x.unit_id}"` : ''}${ai ? ' data-ai="1"' : ''}>
      <div><label>Year from</label><input name="year_from" inputmode="numeric" value="${esc(x.year_from || '')}" placeholder="2011"></div>
      <div><label>to</label><input name="year_to" inputmode="numeric" value="${esc(x.year_to || '')}" placeholder="2016"></div>
      <div><label>Make</label><input name="make" value="${esc(x.make || '')}" list="vmakes" placeholder="Ford"></div>
      <div><label>Model</label><input name="model" value="${esc(x.model || '')}" list="vmodels" placeholder="F-650"></div>
      <div><label>Engine</label><input name="engine" value="${esc(x.engine || '')}" list="vengines" placeholder="Cummins 6.7"></div>
      <button type="button" class="quiet icon-only x" data-del aria-label="Remove this truck">${icon('trash')}</button>${ai ? okBox : ''}</div>`;
  const shows = (kinds, html) => `<div data-show="${kinds}">${html}</div>`;
  main.innerHTML = `${ph(isNew ? 'Add to the vault' : 'Edit vault entry', canVerify() ? 'You’re the checker, so what you save can go in as verified.' : 'It will show as <b>Not checked yet</b> until it has been verified.', `<a class="btn" href="${isNew ? '#vault' : `#vitem-${e.id}`}">Cancel</a>`)}
    <form id="vf" autocomplete="off">
      <section class="panel"><div class="hd"><h2>${isNew ? 'What are you adding?' : 'What kind of entry is it?'}</h2></div><div class="bd"><div class="vkinds">${Object.entries(VKIND).map(([key, v]) => `<button type="button" data-kind="${key}" class="${d.kind === key ? 'on' : ''}">${icon(v.icon)}${esc(v.one)}</button>`).join('')}</div>
        ${isNew ? `<div class="vstart"><span>Or start from a page and let the AI fill it in:</span>
          <label class="btn" for="vaicam">${icon('camera')}Photo of a page</label><input type="file" id="vaicam" accept="image/*" capture="environment" hidden>
          <label class="btn" for="vaipick">${icon('camera2')}Photo or PDF from files</label><input type="file" id="vaipick" accept="image/*,application/pdf,.pdf" hidden></div>` : ''}</div></section>
      <div id="vainote" hidden></div>
      <div id="vrest"${d.kind ? '' : ' hidden'}>
      <section class="panel"><div class="bd">
        <div class="field"><label for="vtitle" id="vtl">${esc((VKIND[d.kind] || VKIND.part).title)}</label><input id="vtitle" name="title" value="${esc(d.title)}" placeholder="${esc((VKIND[d.kind] || VKIND.part).ph)}" required></div>
        <div class="grid2">
          <div class="field"><label for="vsys2">System</label><select id="vsys2" name="system"><option value="">Pick one</option>${VSYS.map(x => `<option${d.system === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}${d.system && !VSYS.includes(d.system) ? `<option selected>${esc(d.system)}</option>` : ''}</select></div>
          <div class="field"><label for="vtags">Tags <span class="muted">(optional, commas between)</span></label><input id="vtags" name="tags" value="${esc(d.tags)}" placeholder="PTO, Stellar crane"></div>
        </div>
        ${shows('fix diagram', `<div class="field"><label for="vcodes">Fault codes <span class="muted">(optional)</span></label><input id="vcodes" name="codes" class="pn" value="${esc(d.codes)}" placeholder="SPN 157 FMI 18, P0087" autocapitalize="characters" spellcheck="false"></div>`)}
        ${shows('fix', `<div class="field"><label for="vsym">Symptom</label><textarea id="vsym" name="symptom" placeholder="What the driver or tech saw">${esc(d.symptom)}</textarea></div>
          <div class="field"><label for="vcause">Cause</label><textarea id="vcause" name="cause" placeholder="What was actually wrong">${esc(d.cause)}</textarea></div>
          <div class="field"><label for="vcorr">Fix</label><textarea id="vcorr" name="correction" placeholder="What fixed it, with part numbers">${esc(d.correction)}</textarea></div>`)}
        <div class="field"><label for="vbody" id="vbl">${esc((VKIND[d.kind] || VKIND.part).body)}</label><textarea id="vbody" name="body" rows="5" placeholder="${esc((VKIND[d.kind] || VKIND.part).bodyPh)}">${esc(d.body)}</textarea>
          <p class="hint">On an iPad, tap the microphone on the keyboard to talk instead of type.</p></div>
      </div></section>
      <section class="panel"><div class="hd"><h2>${icon('hash')}Part numbers</h2><button type="button" class="quiet" id="vaddnum">${icon('plus')}Add a number</button></div><div class="bd">
        <div class="vrows" id="vnums">${d.numbers.map(n => numRow(n)).join('')}</div>
        <p class="hint">Type each number exactly as it’s printed. Put other brands’ numbers for the same part on their own lines as cross-references.</p></div></section>
      <section class="panel"><div class="hd"><h2>${icon('truck')}Fits</h2><button type="button" class="quiet" id="vaddfit">${icon('plus')}Add a truck</button></div><div class="bd">
        <div class="vrows" id="vfitrows">${d.fits.map(x => fitRow(x)).join('')}</div>
        <p class="hint">Leave this empty if it applies to any truck.</p></div></section>
      <section class="panel"><div class="hd"><h2>${icon('photo')}Photos and PDFs</h2>
          <label class="btn quiet" for="vcam">${icon('camera')}Take a photo</label><input type="file" id="vcam" accept="image/*" capture="environment" hidden>
          <label class="btn quiet" for="vpick">${icon('camera2')}Add photos or PDFs</label><input type="file" id="vpick" accept="image/*,application/pdf,.pdf" multiple hidden></div>
        <div id="vfiles"></div>
        <p class="hint" style="padding:0 16px 14px">For diagrams and binder pages, lay the page flat, fill the frame and avoid glare. The original PDF reads best.</p></section>
      <section class="panel vaicheck" id="vaicheck" hidden><div class="bd"><label class="check"><input type="checkbox"> I checked the text the AI filled in (marked in yellow) against the page</label></div></section>
      ${canVerify() ? `<section class="panel"><div class="bd"><label class="check"><input type="checkbox" id="vver"${isNew || e.status === 'verified' ? ' checked' : ''}> Verified: I checked it and it’s right</label></div></section>` : ''}
      <div class="row"><button class="primary" id="vsave">${icon('check')}${isNew ? 'Save to the vault' : 'Save changes'}</button><a class="btn" href="${isNew ? '#vault' : `#vitem-${e.id}`}">Cancel</a></div>
      </div>
      <datalist id="vmakes">${makes.map(x => `<option value="${esc(x)}"></option>`).join('')}</datalist>
      <datalist id="vmodels">${models.map(x => `<option value="${esc(x)}"></option>`).join('')}</datalist>
      <datalist id="vengines">${engines.map(x => `<option value="${esc(x)}"></option>`).join('')}</datalist>
      <datalist id="vbrands">${['Motorcraft', 'Fleetguard', 'Donaldson', 'Baldwin', 'WIX', 'Cummins', 'Bosch', 'Delco Remy', 'Bendix', 'Haldex', 'Grote', 'Truck-Lite', 'Whelen', 'Dorman'].map(x => `<option value="${esc(x)}"></option>`).join('')}</datalist>
    </form>`;

  const form = $('#vf');
  let kind = d.kind;
  const setKind = kk => {
    kind = kk;
    const v = VKIND[kk];
    $$('[data-kind]', form).forEach(b => b.classList.toggle('on', b.dataset.kind === kk));
    $('#vrest').hidden = false;
    $$('[data-show]', form).forEach(el => { el.hidden = !el.dataset.show.split(' ').includes(kk); });
    $('#vtl').textContent = v.title; $('#vtitle').placeholder = v.ph;
    $('#vbl').textContent = v.body; $('#vbody').placeholder = v.bodyPh;
    if (kk === 'part' && !$$('#vnums [data-row]').length) addRow('#vnums', numRow());
  };
  const addRow = (sel, html) => { $(sel).insertAdjacentHTML('beforeend', html); const r = $(sel).lastElementChild; $('[data-del]', r).onclick = () => r.remove(); return r; };
  $$('[data-row] [data-del]', form).forEach(b => { b.onclick = () => b.closest('[data-row]').remove(); });
  $$('[data-kind]', form).forEach(b => { b.onclick = () => { setKind(b.dataset.kind); if (finePointer() && !$('#vtitle').value) $('#vtitle').focus(); }; });
  if (kind) setKind(kind);
  $('#vaddnum').onclick = () => { const r = addRow('#vnums', numRow()); $('input', r).focus(); };
  $('#vaddfit').onclick = () => { const r = addRow('#vfitrows', fitRow()); $('input', r).focus(); };

  const drawFiles = () => {
    const kept = d.files;
    const box = $('#vfiles');
    if (!kept.length && !newFiles.length) { box.innerHTML = '<p class="empty" style="padding:14px 16px 4px">No photos or PDFs yet.</p>'; return; }
    box.innerHTML = `<div class="photos">${kept.map(x => {
      const gone = removeFiles.has(x.id);
      const inner = /pdf/.test(x.mime || '') ? `<span class="pdf-t">${icon('pdf')}<span>${esc(x.name || 'PDF')}</span></span>` : urls[x.path] ? `<img src="${esc(urls[x.path])}" alt="">` : '';
      const read = !gone && urls[x.path] ? `<button type="button" class="vf-read" data-reade="${x.id}">${x.ai_text || readOld.has(x.id) ? 'Read again' : 'Read with AI'}</button>` : '';
      return `<div class="ph-t vf-t${gone ? ' gone' : ''}">${inner}${read}<button type="button" class="vf-x" data-rm="${x.id}" aria-label="${gone ? 'Keep' : 'Remove'} ${esc(x.name || 'file')}">${gone ? icon('undo') : icon('close')}</button></div>`;
    }).join('')}${newFiles.map((f, i) => `<div class="ph-t vf-t new">${f.preview ? `<img src="${esc(f.preview)}" alt="">` : `<span class="pdf-t">${icon('pdf')}<span>${esc(f.file.name)}</span></span>`}<span class="vf-new">New</span><button type="button" class="vf-read" data-readn="${i}">${f.aiText ? 'Read again' : 'Read with AI'}</button><button type="button" class="vf-x" data-rmn="${i}" aria-label="Remove ${esc(f.file.name)}">${icon('close')}</button></div>`).join('')}</div>`;
    $$('[data-rm]', box).forEach(b => { b.onclick = () => { const fid = Number(b.dataset.rm); if (removeFiles.has(fid)) removeFiles.delete(fid); else removeFiles.add(fid); drawFiles(); }; });
    $$('[data-rmn]', box).forEach(b => { b.onclick = () => { const f = newFiles[+b.dataset.rmn]; if (f.preview) URL.revokeObjectURL(f.preview); newFiles.splice(+b.dataset.rmn, 1); drawFiles(); }; });
    $$('[data-readn]', box).forEach(b => { b.onclick = () => { const f = newFiles[+b.dataset.readn]; readPage(b, async () => f.file, f.file.name, isPdf(f.file), t => { f.aiText = t; }); }; });
    $$('[data-reade]', box).forEach(b => {
      b.onclick = () => {
        const x = d.files.find(y => y.id === Number(b.dataset.reade));
        readPage(b, async () => { const r = await fetch(urls[x.path]); if (!r.ok) throw new Error('Couldn’t open that file.'); return r.blob(); }, x.name || 'file', /pdf/.test(x.mime || ''), t => { readOld.set(x.id, t); });
      };
    });
  };
  // The AI reads a photo or PDF and fills in what's empty. Everything it fills in is marked and has to be checked.
  const readOld = new Map();
  let aiText = false;
  const normPn = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const applyDraft = (r, name) => {
    if (!kind) setKind(r.kind || 'diagram');
    const fill = (sel, val, only) => {
      const el = $(sel);
      if (!el || !val || el.closest('[hidden]')) return;
      if (!el.value.trim()) el.value = val;
      else if (only || el.value.includes(val)) return;
      else el.value += (el.tagName === 'TEXTAREA' ? '\n\n' : ', ') + val;
      el.classList.add('ai-filled');
      aiText = true;
    };
    fill('#vtitle', r.title, true);
    if (r.system && !$('#vsys2').value) { $('#vsys2').value = r.system; $('#vsys2').classList.add('ai-filled'); aiText = true; }
    fill('#vcodes', r.codes); fill('#vsym', r.symptom); fill('#vcause', r.cause); fill('#vcorr', r.correction); fill('#vbody', r.key_facts);
    $$('#vnums [data-row]').forEach(row => { if (!row.dataset.id && !$('[name="number"]', row).value.trim()) row.remove(); });
    const have = new Set($$('#vnums [name="number"]').map(i => normPn(i.value)));
    let rows = 0;
    for (const n of r.part_numbers || []) { const k = normPn(n.number); if (!k || have.has(k)) continue; have.add(k); addRow('#vnums', numRow(n, true)); rows++; }
    for (const x of r.fits || []) { addRow('#vfitrows', fitRow(x, true)); rows++; }
    if (kind === 'part' && !$$('#vnums [data-row]').length) addRow('#vnums', numRow());
    $('#vaicheck').hidden = !aiText;
    const note = $('#vainote');
    note.hidden = false;
    note.innerHTML = `<div class="vbar wait">${icon('brain')}<div><b>The AI read “${esc(name)}”.</b> What it filled in is marked in yellow. Check every part number and truck against the page and tick each one before you save.${(r.unclear || []).length ? `<br><b>It wasn’t sure about:</b> ${r.unclear.map(esc).join('; ')}` : ''}${!rows && !aiText ? '<br>It didn’t find anything new to fill in.' : ''}</div></div>`;
    note.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const readPage = async (btn, getBlob, name, pdf, keep) => {
    const was = btn.innerHTML;
    btn.innerHTML = `${icon('brain')}Reading…`;
    btn.classList.add('working');
    await busy(btn, async () => {
      const r = await aiRead(await getBlob(), name, pdf, kind);
      keep(r.transcript || '');
      applyDraft(r, name);
      drawFiles();
    });
    if (btn.isConnected) { btn.innerHTML = was; btn.classList.remove('working'); }
  };
  const addFiles = list => {
    for (const file of list) {
      if (file.size > 50 * 1048576) { toast(`${file.name} is over 50 MB, so it was skipped.`, 'err'); continue; }
      newFiles.push({ file, preview: isPdf(file) ? null : URL.createObjectURL(file) });
    }
    drawFiles();
  };
  for (const inp of [$('#vcam'), $('#vpick')]) inp.onchange = () => { addFiles([...inp.files]); inp.value = ''; };
  for (const inp of [$('#vaicam'), $('#vaipick')].filter(Boolean)) {
    inp.onchange = () => {
      const file = inp.files[0];
      inp.value = '';
      if (!file) return;
      addFiles([file]);
      const f = newFiles[newFiles.length - 1];
      if (!f || f.file !== file) return;
      readPage(inp.previousElementSibling, async () => file, file.name, isPdf(file), t => { f.aiText = t; });
    };
  }
  drawFiles();

  const rowsOf = (sel, fields) => $$(`${sel} [data-row]`).map((r, i) => {
    const o = { id: r.dataset.id ? Number(r.dataset.id) : null, sort: i };
    for (const f2 of fields) o[f2] = $(`[name="${f2}"]`, r).value.trim();
    return o;
  });
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (!kind) return toast('Pick what you’re adding first.', 'err');
    const unchecked = $$('#vf [data-row][data-ai]').filter(r => !$('[name="ok"]', r).checked && (r.dataset.row !== 'num' || $('[name="number"]', r).value.trim()));
    if (unchecked.length) { unchecked[0].scrollIntoView({ block: 'center' }); return toast('Tick “Checked against the page” on each part number and truck the AI filled in, or remove it.', 'err'); }
    if ($$('#vf input, #vf textarea').some(el => !el.closest('[hidden]') && el.value.includes('[?]'))) return toast('Fix the spots the AI marked [?] first.', 'err');
    const aic = $('#vaicheck');
    if (!aic.hidden && !$('input', aic).checked) { aic.scrollIntoView({ block: 'center' }); return toast('Tick that you checked what the AI filled in.', 'err'); }
    const v = fd(form);
    const nums = rowsOf('#vnums', ['number', 'brand', 'note']).filter(n => n.number);
    const fits = [];
    for (const x of rowsOf('#vfitrows', ['year_from', 'year_to', 'make', 'model', 'engine'])) {
      if (!x.year_from && !x.year_to && !x.make && !x.model && !x.engine) continue;
      for (const yk of ['year_from', 'year_to']) {
        if (!x[yk]) { x[yk] = null; continue; }
        const y = Number(x[yk]);
        if (!Number.isInteger(y) || y < 1950 || y > 2100) return toast(`“${x[yk]}” isn’t a year. Use four digits, like 2011.`, 'err');
        x[yk] = y;
      }
      if (x.year_from && x.year_to && x.year_to < x.year_from) return toast('The “to” year is before the “from” year.', 'err');
      fits.push(x);
    }
    if (kind === 'part' && !nums.length) return toast('Add at least one part number, or pick a different kind of entry.', 'err');
    const row = {
      kind, title: v.title, system: blank(v.system),
      codes: ['fix', 'diagram'].includes(kind) ? v.codes || '' : '',
      symptom: kind === 'fix' ? v.symptom || '' : '', cause: kind === 'fix' ? v.cause || '' : '', correction: kind === 'fix' ? v.correction || '' : '',
      body: v.body || '', tags: String(v.tags || '').split(',').map(t => t.trim()).filter(Boolean),
    };
    const ver = $('#vver');
    if (ver) row.status = ver.checked ? 'verified' : isNew ? 'unverified' : e.status === 'flagged' ? 'flagged' : 'unverified';
    const btn = $('#vsave'), label = btn.innerHTML;
    await busy(btn, async () => {
     try {
      let entryId = e?.id;
      if (isNew) entryId = (await q(sb.from('vault_entries').insert(row).select('id').single())).id;
      else await q(sb.from('vault_entries').update(row).eq('id', entryId));
      // part numbers and fits: only touch what changed, so the history stays clean
      const sync = async (table, oldRows, newRows, fields) => {
        const keep = new Set(newRows.filter(r => r.id).map(r => r.id));
        const gone = oldRows.filter(r => !keep.has(r.id)).map(r => r.id);
        if (gone.length) await q(sb.from(table).delete().in('id', gone));
        const val = x => (x === '' || x === undefined ? null : x);
        for (const r of newRows.filter(r2 => r2.id)) {
          const o = oldRows.find(x => x.id === r.id);
          if (!o) continue;
          const patch = {};
          for (const f2 of [...fields, 'sort']) if (val(o[f2]) !== val(r[f2])) patch[f2] = val(r[f2]);
          if (Object.keys(patch).length) await q(sb.from(table).update(patch).eq('id', r.id));
        }
        const add = newRows.filter(r => !r.id).map(r => { const o = { entry_id: entryId, sort: r.sort }; for (const f2 of fields) o[f2] = r[f2] || null; return o; });
        if (add.length) await q(sb.from(table).insert(add));
      };
      await sync('vault_numbers', d.numbers, nums, ['number', 'brand', 'note']);
      await sync('vault_fits', d.fits, fits, ['year_from', 'year_to', 'make', 'model', 'engine']);
      const drop = d.files.filter(x => removeFiles.has(x.id));
      if (drop.length) {
        await q(sb.from('vault_files').delete().in('id', drop.map(x => x.id)));
        await sb.storage.from('vault').remove(drop.map(x => x.path));
      }
      let done = 0;
      for (const nf of newFiles) {
        btn.lastChild.textContent = `Uploading ${done + 1} of ${newFiles.length}…`;
        await vaultUpload(entryId, nf.file, nf.aiText);
        done++;
      }
      for (const [fid, t] of readOld) if (!removeFiles.has(fid)) await q(sb.from('vault_files').update({ ai_text: t || null }).eq('id', fid));
      for (const nf of newFiles) if (nf.preview) URL.revokeObjectURL(nf.preview);
      newFiles = [];
      ok(isNew ? 'Saved to the vault' : 'Changes saved');
      location.hash = `vitem-${entryId}`;
     } finally { if (btn.isConnected) btn.innerHTML = label; }
    });
  };
}

async function viewVaultCheck(_, token) {
  if (!canVerify()) return viewVault(_, token);
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  const asked = await q(sb.from('vault_questions').select('id, asked_by, question, answer, found, feedback, created_at').or('found.eq.false,feedback.not.is.null').gte('created_at', since).order('created_at', { ascending: false }).limit(100));
  const rows = await q(sb.from('vault_entries').select('id, kind, title, system, status, flag_note, flagged_by, created_by, updated_by, updated_at, vault_fits(year_from, year_to, make, model, engine)').neq('status', 'verified').order('updated_at', { ascending: true }).limit(500));
  if (!live(token)) return;
  rows.sort((a, b) => (a.status === 'flagged' ? 0 : 1) - (b.status === 'flagged' ? 0 : 1));
  main.innerHTML = `${ph('Check vault entries', 'Open each one, compare it with the truck or the source, then tap Verify. Flagged ones are at the top.', `<a class="btn" href="#vault">${icon('brain')}Vault</a>`)}
    <section class="panel">${rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Entry</th><th>Fits</th><th>Status</th><th>Last changed</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="click" data-id="${r.id}"><td><b>${esc(r.title)}</b><br><span class="muted small">${esc(VKIND[r.kind]?.one || r.kind)}${r.system ? ` · ${esc(r.system)}` : ''}</span></td>
        <td>${esc((r.vault_fits || []).map(fitLabel).filter(Boolean).join('; '))}</td>
        <td>${vBadge(r.status)}${r.status === 'flagged' ? `<br><span class="small">“${esc(r.flag_note)}”, ${esc(personName(r.flagged_by))}</span>` : ''}</td>
        <td>${esc(personName(r.updated_by) || personName(r.created_by))}<br><span class="muted small">${esc(fmtWhen(r.updated_at))}</span></td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon('verified')}<b>All caught up</b>Every entry in the vault has been verified.</div>`}</section>
    <section class="panel"><div class="hd"><h2>${icon('brain')}Questions the vault couldn’t answer</h2><span class="muted small">Last 60 days</span></div>
      ${asked.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Question</th><th>What happened</th><th>Asked</th></tr></thead><tbody>
        ${asked.map(x => `<tr><td data-l="Question"><b>${esc(x.question)}</b></td>
          <td data-l="What happened">${x.feedback ? `Marked not right: “${esc(x.feedback)}”` : 'Not in the vault'}<br><span class="muted small">${esc(String(x.answer || '').slice(0, 180))}</span></td>
          <td data-l="Asked">${esc(personName(x.asked_by))}<br><span class="muted small">${esc(fmtWhen(x.created_at))}</span></td></tr>`).join('')}</tbody></table></div>
        <p class="hint" style="padding:0 16px 14px">Adding what’s missing means it can answer next time.</p>`
      : `<div class="empty">${icon('verified')}<b>Nothing missed</b>Every question in the last 60 days got an answer nobody marked wrong.</div>`}</section>`;
  $$('tr[data-id]').forEach(tr => { tr.onclick = () => { location.hash = `vitem-${tr.dataset.id}`; }; });
}

/* ---------- Vault AI: ask the vault, read a page, galaxy view ---------- */
async function vaultAI(body) {
  const { data, error } = await sb.functions.invoke('vault-ai', { body });
  let msg = data?.error;
  if (error) {
    msg = error.message;
    try { const j = await error.context.json(); if (j?.error) msg = j.error; } catch { /* not JSON */ }
  }
  if (msg === 'AI_NOT_SET_UP') msg = canVerify() ? 'The AI isn’t set up: the Claude API key is missing in Supabase (Edge Functions, Secrets).' : 'The AI isn’t turned on yet.';
  if (msg) throw new Error(msg);
  return data;
}
const sortRows = a => [...(a || [])].sort((x, y) => (x.sort ?? 0) - (y.sort ?? 0) || x.id - y.id);
const toCard = r => ({
  ...r, numbers: sortRows(r.vault_numbers), fits: sortRows(r.vault_fits), files: (r.vault_files || []).length,
  first_photo: (sortRows(r.vault_files).find(f => /^image\//.test(f.mime || '')) || {}).path || null,
});

async function askVault(box, question) {
  const head = t => `<div class="hd"><h2>${icon('brain')}${t}</h2></div>`;
  box.innerHTML = `<section class="panel vans">${head('Asking the vault')}<div class="bd"><p class="vans-q">“${esc(question)}”</p><p class="muted" style="margin:0">Looking through the vault…</p></div></section>`;
  let a;
  try { a = await vaultAI({ action: 'ask', question }); }
  catch (e) {
    if (!box.isConnected) return;
    box.innerHTML = `<section class="panel vans">${head('Ask the vault')}<div class="bd"><p class="vans-q">“${esc(question)}”</p><div class="vbar bad">${icon('alert')}<div>${esc(e.message)}</div></div></div></section>`;
    return;
  }
  const ids = a.sources || [];
  const rows = ids.length ? await q(sb.from('vault_entries').select('id, kind, title, system, status, codes, updated_at, vault_numbers(id, number, brand, norm, sort), vault_fits(id, year_from, year_to, make, model, engine, sort), vault_files(id, path, mime, sort)').in('id', ids)) : [];
  const cards = ids.map(id => rows.find(r => r.id === id)).filter(Boolean).map(toCard);
  const urls = await vaultUrls(cards.map(c => c.first_photo).filter(Boolean)).catch(() => ({}));
  if (!box.isConnected) return;
  let text = esc(a.answer || '');
  for (const t of a.unmatched || []) text = text.split(esc(t)).join(`<mark class="vbadnum">${esc(t)}</mark>`);
  text = text.replace(/\[(\d+)\]/g, (m, id) => `<a href="#vitem-${id}">[${id}]</a>`).replace(/\n/g, '<br>');
  const flagged = cards.filter(c => c.status === 'flagged'), unchecked = cards.filter(c => c.status === 'unverified');
  box.innerHTML = `<section class="panel vans"><div class="hd"><h2>${icon('brain')}Answer from the vault</h2><span class="tag ${a.found ? 'ok' : 'bad'}">${a.found ? 'Found in the vault' : 'Not in the vault'}</span></div><div class="bd">
      <p class="vans-q">“${esc(question)}”</p>
      <div class="vans-a">${text}</div>
      ${(a.unmatched || []).length ? `<div class="vbar bad">${icon('alert')}<div><b>Check these against the entry:</b> ${a.unmatched.map(esc).join(', ')} ${a.unmatched.length === 1 ? 'is' : 'are'} in the answer but not word for word in the vault. Go by the entry, not the answer.</div></div>` : ''}
      ${flagged.length ? `<div class="vbar bad">${icon('flag')}<div>An entry it used is flagged as wrong. Don’t rely on it until it’s checked.</div></div>` : ''}
      ${unchecked.length ? `<div class="vbar wait">${icon('alert')}<div>Some of this comes from entries that haven’t been checked yet.</div></div>` : ''}
      ${cards.length ? `<h3 class="vans-h">Where it came from</h3><div class="vlist">${cards.map(c => vaultCard(c, urls)).join('')}</div>` : ''}
      <div class="row" style="margin-top:14px">${a.id ? `<button type="button" class="quiet" data-wrong>${icon('flag')}This answer isn’t right</button>` : ''}${a.found ? '' : `<a class="btn" href="#vnew">${icon('plus')}Add it to the vault</a>`}</div>
      <p class="muted small" style="margin:10px 0 0">Answers come only from what’s in the vault. Check the entry before you rely on it.</p>
    </div></section>`;
  const wrong = $('[data-wrong]', box);
  if (wrong) wrong.onclick = () => {
    openDialog('What’s wrong with the answer?', `<form id="vqf"><div class="field"><label for="vqn">What’s wrong? <span class="muted">(optional)</span></label><textarea id="vqn" placeholder="It gave the 2015 and up filter. Ours is a 2013."></textarea></div>
      <p class="muted small">Caleb sees this with the question, so the vault can be fixed.</p><div class="row"><button class="primary">${icon('flag')}Send it</button><button type="button" data-no>Cancel</button></div></form>`);
    $('[data-no]', dlg).onclick = closeDialog;
    $('#vqf', dlg).onsubmit = async ev => {
      ev.preventDefault();
      await busy(ev.submitter, async () => { await q(sb.rpc('vault_question_feedback', { p_id: a.id, p_note: $('#vqn', dlg).value.trim() })); closeDialog(); ok('Sent. Thanks.'); wrong.disabled = true; wrong.lastChild.textContent = 'Marked not right'; });
    };
  };
}

// Photos are sent to the AI as the whole page plus four zoomed quarters, so small print stays readable.
async function aiImages(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const W = img.naturalWidth, H = img.naturalHeight;
    const cut = (sx, sy, sw, sh) => {
      const sc = Math.min(1, 1568 / Math.max(sw, sh));
      const cv = document.createElement('canvas');
      cv.width = Math.round(sw * sc); cv.height = Math.round(sh * sc);
      cv.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
      return { media_type: 'image/jpeg', data: cv.toDataURL('image/jpeg', 0.88).split(',')[1] };
    };
    const out = [cut(0, 0, W, H)];
    if (Math.max(W, H) > 1900) {
      const hw = Math.round(W * 0.56), hh = Math.round(H * 0.56);
      for (const [x, y] of [[0, 0], [W - hw, 0], [0, H - hh], [W - hw, H - hh]]) out.push(cut(x, y, hw, hh));
    }
    return out;
  } finally { URL.revokeObjectURL(url); }
}
const blobBase64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('Couldn’t read the file.')); r.readAsDataURL(blob); });
async function aiRead(blob, name, pdf, kind) {
  if (pdf && blob.size > 10 * 1048576) throw new Error('That PDF is too big for the AI to read (over 10 MB). Split it into smaller files.');
  const payload = pdf ? { pdf: await blobBase64(blob) } : { images: await aiImages(blob) };
  return vaultAI({ action: 'read', kind: kind || '', name, ...payload });
}

/* Galaxy view: every entry is a dot around its system. 3D, with a switch to 2D when it gets crowded. */
const KCOLOR = { part: '#E9A23B', diagram: '#4C9BE8', fix: '#E5534B', procedure: '#46B37C' };
const webglOk = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };

async function viewVaultGalaxy(_, token) {
  const rows = await q(sb.from('vault_entries').select('id, kind, title, system, status, vault_fits(make, model), vault_numbers(norm)').limit(5000));
  if (!live(token)) return;
  let mode = store.get('vaultGalaxy', '3d');
  const can3d = webglOk();
  if (!can3d) mode = '2d';
  main.innerHTML = `${ph('Vault galaxy', 'Every entry is a dot, grouped around its system. Tap a dot to see what it is.',
      `<div class="seg" id="gmode"><button type="button" data-m="3d"${can3d ? '' : ' disabled'}>3D</button><button type="button" data-m="2d">2D</button></div><a class="btn" href="#vault">${icon('brain')}Vault</a>`)}
    <div class="galaxy" id="gal">
      <div class="g-stage" id="gstage"></div>
      <div class="g-labels" id="glabels"></div>
      <div class="g-legend">${Object.entries(VKIND).map(([k, v]) => `<span><i style="background:${KCOLOR[k]}"></i>${esc(v.many)} ${rows.filter(r => r.kind === k).length}</span>`).join('')}
        <span><i class="hub"></i>Systems</span><span class="g-note">Orange lines: same part number. Faint lines: same truck.</span></div>
      <div class="g-card" id="gcard" hidden></div>
    </div>`;
  if (!rows.length) {
    $('#gstage').innerHTML = `<div class="empty" style="color:#C9CFD6">${icon('brain')}<b>Nothing in the vault yet</b>Add entries and they show up here.</div>`;
    return;
  }
  // nodes: one per system, one per entry. links: entry to its system, entries sharing a part number, entries for the same truck
  const sysOf = r => r.system || 'No system';
  const systems = [...new Set(rows.map(sysOf))];
  const nodes = [
    ...systems.map(s => ({ id: 'sys:' + s, hub: true, name: s, val: 7, count: rows.filter(r => sysOf(r) === s).length })),
    ...rows.map(r => ({ id: r.id, name: r.title, kind: r.kind, status: r.status, system: sysOf(r), val: 2.2 })),
  ];
  const links = rows.map(r => ({ source: r.id, target: 'sys:' + sysOf(r), kind: 'sys' }));
  const chain = (groups, kind) => { for (const ids of groups.values()) for (let i = 1; i < ids.length; i++) links.push({ source: ids[i - 1], target: ids[i], kind }); };
  const byNum = new Map(), byTruck = new Map();
  for (const r of rows) {
    for (const n of new Set((r.vault_numbers || []).map(x => x.norm).filter(Boolean))) byNum.set(n, [...(byNum.get(n) || []), r.id]);
    for (const t of new Set((r.vault_fits || []).map(f => [f.make, f.model].filter(Boolean).join(' ').toUpperCase()).filter(Boolean))) byTruck.set(t, [...(byTruck.get(t) || []), r.id]);
  }
  chain(byNum, 'part');
  chain(byTruck, 'truck');

  const stage = $('#gstage'), labels = $('#glabels'), card = $('#gcard');
  let G = null, raf = 0;
  const size = () => ({ w: stage.clientWidth, h: stage.clientHeight });
  const linkColor = l => (l.kind === 'part' ? 'rgba(233,162,59,.8)' : l.kind === 'truck' ? 'rgba(150,170,230,.22)' : 'rgba(255,255,255,.16)');
  const show = n => {
    if (n.hub) {
      card.innerHTML = `<b>${esc(n.name)}</b><span class="muted">${n.count} ${n.count === 1 ? 'entry' : 'entries'}</span><button type="button" class="primary" data-sys>Show them in the vault</button>`;
      $('[data-sys]', card).onclick = () => { state.vault = { q: '', kind: '', system: n.name === 'No system' ? '' : n.name, status: '' }; location.hash = 'vault'; };
    } else {
      card.innerHTML = `<span class="g-kind"><i style="background:${KCOLOR[n.kind]}"></i>${esc(VKIND[n.kind]?.one || n.kind)} · ${esc(n.system)}</span><b>${esc(n.name)}</b>${vBadge(n.status)}<a class="btn primary" href="#vitem-${n.id}">Open</a>`;
    }
    card.hidden = false;
  };
  const stop = () => { cancelAnimationFrame(raf); if (G) { try { G.pauseAnimation(); G._destructor(); } catch { /* already gone */ } G = null; } stage.innerHTML = ''; labels.innerHTML = ''; };
  let fitted = false;
  const build = async m => {
    stop();
    fitted = false;
    card.hidden = true;
    mode = m;
    store.set('vaultGalaxy', m);
    $$('#gmode button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    const data = { nodes: nodes.map(n => ({ ...n })), links: links.map(l => ({ ...l })) };
    const { w, h } = size();
    try {
      if (m === '3d') {
        await loadScript('vendor/3d-force-graph-1.80.3.min.js', 'the galaxy view');
        if (!stage.isConnected || mode !== '3d') return;
        G = window.ForceGraph3D()(stage).width(w).height(h).backgroundColor('#0B0F26').showNavInfo(false).cooldownTime(4000)
          .graphData(data).nodeVal('val').nodeColor(n => (n.hub ? '#FFFFFF' : KCOLOR[n.kind])).nodeOpacity(0.95)
          .nodeLabel(n => esc(n.name)).linkColor(linkColor).linkWidth(l => (l.kind === 'part' ? 1.2 : 0)).linkOpacity(0.6)
          .onNodeClick(n => {
            show(n);
            const d = 1 + 70 / Math.max(1, Math.hypot(n.x, n.y, n.z));
            G.cameraPosition({ x: n.x * d, y: n.y * d, z: n.z * d }, n, 900);
          })
          .onBackgroundClick(() => { card.hidden = true; })
          .onEngineStop(() => { if (!fitted && G) { fitted = true; G.zoomToFit(600, 40); } });
        // names of the systems float beside their dots
        labels.innerHTML = data.nodes.filter(n => n.hub).map(n => `<span data-hub="${esc(n.id)}">${esc(n.name)}</span>`).join('');
        const tags = $$('span', labels).map(el => [el, data.nodes.find(n => n.id === el.dataset.hub)]);
        const tick = () => {
          if (!G) return;
          for (const [el, n] of tags) {
            if (n.x === undefined) continue;
            const p = G.graph2ScreenCoords(n.x, n.y, n.z);
            const on = p.x > -50 && p.y > -20 && p.x < stage.clientWidth + 50 && p.y < stage.clientHeight + 20;
            el.style.display = on ? '' : 'none';
            if (on) el.style.transform = `translate(${Math.round(p.x + 9)}px,${Math.round(p.y - 9)}px)`;
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } else {
        await loadScript('vendor/force-graph-1.52.1.min.js', 'the galaxy view');
        if (!stage.isConnected || mode !== '2d') return;
        G = window.ForceGraph()(stage).width(w).height(h).backgroundColor('#0B0F26').cooldownTime(4000)
          .graphData(data).nodeVal('val').nodeColor(n => (n.hub ? '#FFFFFF' : KCOLOR[n.kind])).nodeLabel(n => esc(n.name))
          .linkColor(linkColor).linkWidth(l => (l.kind === 'part' ? 1.5 : 0.6))
          .nodeCanvasObjectMode(n => (n.hub ? 'after' : undefined))
          .nodeCanvasObject((n, ctx, scale) => {
            const fs = 13 / scale;
            ctx.font = `600 ${fs}px Inter, Arial, sans-serif`;
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'center';
            ctx.fillText(n.name, n.x, n.y + 12 + fs);
          })
          .onNodeClick(n => { show(n); G.centerAt(n.x, n.y, 600); G.zoom(Math.max(G.zoom(), 3), 600); })
          .onBackgroundClick(() => { card.hidden = true; })
          .onEngineStop(() => { if (!fitted && G) { fitted = true; G.zoomToFit(600, 50); } });
      }
    } catch (e) {
      stage.innerHTML = `<div class="empty" style="color:#C9CFD6">${icon('alert')}<b>The galaxy view didn’t load</b>${esc(e.message)}</div>`;
      if (m === '3d') { toast('3D didn’t work on this screen, so it’s showing 2D.', 'err'); build('2d'); }
    }
  };
  $$('#gmode button').forEach(b => { b.onclick = () => { if (b.dataset.m !== mode || !G) build(b.dataset.m); }; });
  const resize = () => { if (G) { const { w, h } = size(); G.width(w).height(h); } };
  window.addEventListener('resize', resize);
  const watch = setInterval(() => {
    if (!live(token) || !stage.isConnected) { clearInterval(watch); window.removeEventListener('resize', resize); stop(); }
  }, 500);
  await build(mode);
}

const ROUTES = { home: viewHome, time: viewTime, schedule: viewSchedule, scan: viewScan, inventory: viewInventory, item: viewItem, 'new-item': viewNewItem, workorders: viewWorkOrders, wo: viewWO, 'new-wo': viewNewWO, customers: viewCustomers, customer: viewCustomer, employees: viewEmployees, import: viewImport, account: viewAccount,
  'new-est': (id, token) => viewNewWO(id, token, 'estimate'), needs: viewNeeds, notes: viewNotes, note: viewNote, receiving: viewReceiving, receive: viewReceive, sales: viewSales, jobs: viewJobs, job: viewJob, invoices: viewInvoices, invoice: viewInvoice, bills: viewBills, orders: viewOrders, po: viewPO, reports: viewReports,
  vault: viewVault, vitem: viewVaultEntry, vedit: viewVaultEdit, vnew: (_, token) => viewVaultEdit(null, token), vcheck: viewVaultCheck, vgalaxy: viewVaultGalaxy };

/* ---------- start ---------- */
// After an update the browser can hold the new index.html with an old app.js (or the other way round).
// The two then don't fit and the app breaks. If the versions differ, refresh both from the server once.
async function versionsMatch() {
  const htmlV = document.querySelector('meta[name="app-version"]')?.content || '';
  if (htmlV === APP_VERSION) { try { sessionStorage.removeItem('shop.healed'); } catch { /* private mode */ } return true; }
  const key = `${htmlV}|${APP_VERSION}`;
  let tried = null;
  try { tried = sessionStorage.getItem('shop.healed'); sessionStorage.setItem('shop.healed', key); } catch { /* private mode */ }
  if (tried === key) return true; // already refreshed once for this pair; carry on rather than loop
  main.innerHTML = '<p class="muted">Getting the newest version…</p>';
  await Promise.all(['./', 'index.html', 'config.js', 'app.js', 'vendor/icons.js']
    .map(u => fetch(u, { cache: 'reload' }).catch(() => {})));
  location.reload();
  return false;
}
async function hardReload() {
  try { sessionStorage.removeItem('shop.healed'); } catch { /* private mode */ }
  await Promise.all(['./', 'index.html', `config.js?v=${APP_VERSION}`, `app.js?v=${APP_VERSION}`, 'app.js'].map(u => fetch(u, { cache: 'reload' }).catch(() => {})));
  location.reload();
}
// Something other than the login went wrong while starting: keep the login, offer a retry.
function showStartError(e) {
  app.classList.add('out');
  $('#side').hidden = $('#topbar').hidden = $('#tabbar').hidden = true;
  main.innerHTML = `<div class="starterr"><div class="tape" aria-hidden="true"></div><div class="in">
    <img class="login-logo" src="brand/logo.webp" alt="Vanderbeek Truck Accessories" width="900" height="396">
    <h1>The app didn’t start</h1><p>${esc(friendly(e))}</p><p class="muted">You’re still signed in. This is usually a bad connection or an update still arriving.</p>
    <div class="row"><button class="primary" id="sretry">Try again</button><button class="quiet" id="sout">Sign out</button></div></div></div>`;
  $('#sretry').onclick = () => { $('#sretry').disabled = true; hardReload(); };
  $('#sout').onclick = async () => { await sb.auth.signOut().catch(() => {}); showLogin(); };
}
const isAuthError = e => /jwt|token|session|not authenticated|invalid claim|refresh/i.test(String(e?.message || e)) || e?.status === 401;
// Errors nobody caught: say so instead of failing silently. Only our own code, and not more than one a few seconds.
{
  let lastShown = 0;
  const report = err => {
    if (!state.me || !err) return;
    const stack = String(err.stack || '');
    if (stack && !stack.includes('app.js')) return;
    if (Date.now() - lastShown < 4000) return;
    lastShown = Date.now();
    toast(`Something went wrong: ${friendly(err)} If it keeps happening, reload the page.`, 'err');
  };
  window.addEventListener('error', e => report(e.error));
  window.addEventListener('unhandledrejection', e => report(e.reason));
}
sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT' && state.me) showLogin(); });
(async () => {
  if (!await versionsMatch()) return;
  let session = null;
  try {
    ({ data: { session } } = await sb.auth.getSession());
  } catch (e) { console.error(e); }
  if (!session) { await showLogin(); return; }
  try {
    await enter(session);
  } catch (e) {
    console.error(e);
    if (isAuthError(e)) { await sb.auth.signOut().catch(() => {}); await showLogin('Your sign-in ran out. Sign in again.'); }
    else showStartError(e);
  }
})();
}
