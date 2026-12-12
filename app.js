'use strict';
{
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

const state = { me: null, people: [], vendors: [], settings: { shop_name: CFG.shopName, day_hours: 8, work_days: [1, 2, 3, 4, 5] }, pendingScan: null, pendingBarcode: null, scanHandler: null, channel: null, dragging: false, week: null, newWo: null, clock: { shift: null, job: null }, running: new Set(), sheetWeek: null, sheetEmp: null };
const isStaff = () => !!state.me && ['admin', 'office'].includes(state.me.role);
const isAdmin = () => state.me?.role === 'admin';
const personName = id => state.people.find(p => p.id === id)?.full_name || '';
const unitLabel = u => u ? [u.unit_number ? `Unit ${u.unit_number}` : '', [u.year, u.make, u.model].filter(Boolean).join(' ')].filter(Boolean).join(', ') : '';
const st = s => `<span class="st st-${esc(s)}"><i></i>${esc(STATUS[s] || s)}</span>`;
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
function printLabels(list, showPrice) {
  const size = LABELS[store.get('labelSize', '2.25x1.25')] || LABELS['2.25x1.25'];
  const page = size.sheet
    ? '@page{size:letter;margin:0.5in 0.19in}#print-area .sheet{display:grid;grid-template-columns:repeat(3,2.625in);column-gap:0.125in;grid-auto-rows:1in}'
    : `@page{size:${size.w}in ${size.h}in;margin:0}#print-area .lbl{page-break-after:always;break-after:page}`;
  const labels = list.flatMap(l => Array.from({ length: Math.max(1, l.copies || 1) }, () => labelHtml(l, showPrice))).join('');
  $('#print-area').innerHTML = `<style>${page}
    #print-area .lbl{width:${size.w}in;height:${size.h}in;padding:0.06in 0.09in;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;font-family:Barlow,Arial,sans-serif;color:#000}
    #print-area .l-top{display:flex;justify-content:space-between;gap:6px;font-size:${size.h >= 1.25 ? 12 : 10}pt;line-height:1.1}
    #print-area .l-pn{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
    #print-area .l-desc{font-size:${size.h >= 1.25 ? 8 : 7}pt;line-height:1.1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #print-area .bc{width:100%;height:${size.h >= 2 ? 0.8 : size.h >= 1.25 ? 0.45 : 0.36}in;display:block}
    #print-area .l-bot{display:flex;justify-content:space-between;font-size:7pt;line-height:1}
  </style><div class="${size.sheet ? 'sheet' : ''}">${labels}</div>`;
  setTimeout(() => window.print(), 150);
}
async function labelDialog(item) {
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
    printLabels([{ code: f.code.value, part_number: item.part_number, description: item.description, bin: item.bin, retail: item.retail, copies }], f.price.checked);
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
      <details style="margin-top:12px"><summary class="btn quiet">${icon('plus')}New customer</summary><form id="cnew" style="margin-top:10px"><div class="field"><label for="cn1">Name</label><input id="cn1" name="name" required></div><div class="field"><label for="cn2">Phone</label><input id="cn2" name="phone" type="tel"></div><button class="primary">Add customer</button></form></details>`,
      { onClose: () => { if (!done) res(null); } });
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
      const c = await q(sb.from('customers').insert({ name: v.name, phone: blank(v.phone) }).select('id, name, phone').single());
      done = true; closeDialog(); res(c);
    });
    run().catch(fail);
    setTimeout(() => inp.focus(), 60);
  });
}
async function pickOpenWO() {
  const wos = await q(sb.from('work_orders').select('id, status, customers(name), units(unit_number, year, make, model)').in('status', OPEN).order('id', { ascending: false }).limit(200));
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
  const v = await q(sb.from('vendors').insert({ name: n }).select('id, name').single());
  state.vendors.push(v);
  state.vendors.sort((a, b) => a.name.localeCompare(b.name));
  return v.id;
}
const vendorList = () => `<datalist id="vendors">${state.vendors.map(v => `<option value="${esc(v.name)}"></option>`).join('')}</datalist>`;

/* ---------- pricing calculator (cost / markup / retail / margin) ---------- */
function bindPricing(root) {
  const f = n => $(`[name=${n}]`, root);
  const cost = f('cost'), mk = f('markup'), rt = f('retail'), mg = f('margin');
  if (!cost || !rt) return;
  const fill = from => {
    const c = num(cost.value), m = num(mk.value), g = num(mg.value);
    if (from === 'cost' || from === 'markup') { if (c !== null && m !== null) rt.value = r2(c * (1 + m / 100)).toFixed(2); }
    else if (from === 'margin') { if (c !== null && g !== null && g < 100) rt.value = r2(c / (1 - g / 100)).toFixed(2); }
    const c2 = num(cost.value), r3 = num(rt.value);
    if (c2 !== null && r3 !== null) {
      if (from !== 'markup') mk.value = c2 > 0 ? ((r3 - c2) / c2 * 100).toFixed(1) : '';
      if (from !== 'margin') mg.value = r3 > 0 ? ((r3 - c2) / r3 * 100).toFixed(1) : '';
    }
  };
  cost.oninput = () => fill('cost');
  mk.oninput = () => fill('markup');
  mg.oninput = () => fill('margin');
  rt.oninput = () => fill('retail');
  fill('retail');
}
const pricingFields = (cost, retail, markup) => `<div class="grid2">
  <div class="field"><label for="pc">Cost</label><input id="pc" name="cost" inputmode="decimal" value="${cost ?? ''}" placeholder="0.00"></div>
  <div class="field"><label for="pm">Markup %</label><input id="pm" name="markup" inputmode="decimal" value="${markup ?? ''}"></div>
  <div class="field"><label for="pr2">Retail</label><input id="pr2" name="retail" inputmode="decimal" value="${retail ?? ''}" placeholder="0.00"></div>
  <div class="field"><label for="pg">Margin %</label><input id="pg" name="margin" inputmode="decimal"></div></div>
  <p class="muted small" style="margin:0">Change any one and the others follow. Markup is figured on cost, margin on the selling price.</p>`;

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
  const wos = await q(sb.from('work_orders').select('id, scheduled_date, assigned_to, customers(name), units(unit_number, year, make, model)').in('status', OPEN).order('id', { ascending: false }).limit(150));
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
  main.innerHTML = `<div class="login"><div class="login-photo" role="img" aria-label="Vanderbeek trucks"></div>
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
  await Promise.all([loadLookups(), loadClock()]);
  renderShell();
  route();
}
async function loadLookups() {
  const [people, vendors, settings] = await Promise.all([
    q(sb.from('profiles').select('id, full_name, username, role, active, on_schedule').order('full_name')),
    q(sb.from('vendors').select('id, name').order('name')),
    q(sb.from('shop_settings').select('*').maybeSingle()),
  ]);
  state.people = people;
  state.vendors = vendors;
  if (settings) state.settings = settings;
}
const NAV = () => [
  ['home', 'Dashboard', 'dashboard'], ['schedule', 'Schedule', 'schedule'], ['workorders', 'Work orders', 'workorders'],
  ['time', 'Time clock', 'clock'], ['inventory', 'Inventory', 'inventory'], ['scan', 'Scan', 'scan'], ['customers', 'Customers', 'customers'],
  null,
  ...(isAdmin() ? [['employees', 'Employees', 'employees']] : []),
  ...(isStaff() ? [['import', 'Import', 'import']] : []),
  ['account', 'Account', 'account'],
];
function renderShell() {
  app.classList.remove('out', 'drawer');
  $('#side').hidden = $('#topbar').hidden = $('#tabbar').hidden = false;
  $('#nav').innerHTML = NAV().map(n => n ? `<a href="#${n[0]}" data-r="${n[0]}">${icon(n[2])}${n[1]}</a>` : '<hr>').join('');
  $('#me').innerHTML = `<b>${esc(state.me.full_name)}</b><span>${esc(ROLE[state.me.role])}</span>`;
  $('#who2').textContent = state.me.full_name;
  renderChip();
  $('#tabbar').innerHTML = [['home', 'Dashboard', 'dashboard'], ['schedule', 'Schedule', 'schedule'], ['workorders', 'Jobs', 'workorders'], ['scan', 'Scan', 'scan']]
    .map(n => `<a href="#${n[0]}" data-r="${n[0]}">${icon(n[2])}${n[1]}</a>`).join('') + `<button id="more">${icon('menu')}More</button>`;
  $('#more').onclick = () => app.classList.toggle('drawer');
  $('#scrim').onclick = () => app.classList.remove('drawer');
}

/* ---------- router ---------- */
let routeToken = 0;
const navGroup = n => ({ item: 'inventory', 'new-item': 'inventory', wo: 'workorders', 'new-wo': 'workorders', customer: 'customers' }[n] || n);
const live = t => t === routeToken;
function dropChannel() { if (state.channel) { sb.removeChannel(state.channel); state.channel = null; } }
async function route() {
  if (!state.me) return;
  state.scanHandler = null;
  dropChannel();
  app.classList.remove('drawer');
  if (dlg.open) closeDialog();
  const h = decodeURIComponent(location.hash.slice(1)) || 'home';
  const m = h.match(/^(.*?)(?:-(\d+))?$/);
  let name = m[1], id = m[2] ? Number(m[2]) : null;
  if (!ROUTES[name] || (name === 'employees' && !isAdmin()) || ((name === 'import' || name === 'new-item') && !isStaff())) { name = 'home'; id = null; }
  $$('#nav a, #tabbar a').forEach(a => a.classList.toggle('on', a.dataset.r === navGroup(name)));
  const token = ++routeToken;
  document.body.classList.add('busy');
  if (name !== 'home' && name !== 'time') loadClock().catch(() => {});
  try { await ROUTES[name](id, token); if (live(token)) window.scrollTo(0, 0); }
  catch (e) {
    console.error(e);
    if (live(token)) main.innerHTML = `<div class="panel"><div class="bd"><h2>This page didn’t load</h2><p>${esc(friendly(e))}</p><button id="rl">Try again</button></div></div>`;
    const rl = $('#rl'); if (rl) rl.onclick = route;
  } finally { if (live(token)) document.body.classList.remove('busy'); }
}
window.addEventListener('hashchange', route);

/* ---------- tickets (job cards) ---------- */
function ticket(w, day = null, drag = false) {
  const idx = day && w.scheduled_date ? Math.round((pdate(day) - pdate(w.scheduled_date)) / 864e5) : 0;
  const multi = (w.sched_days || 1) > 1;
  const unit = unitLabel(w.units);
  return `<div class="tk st-${esc(w.status)}${w.status === 'complete' || w.status === 'invoiced' ? ' done' : ''}" data-wo="${w.id}" data-off="${idx}"${drag ? ' data-drag' : ''} title="${esc(STATUS[w.status])}">
    <div class="l1"><span class="n">#${w.id}</span>${state.running.has(w.id) ? '<span class="live" title="On the job clock now"></span>' : ''}<span class="h">${multi ? `Day ${idx + 1} of ${w.sched_days}` : hrs(w.est_hours)}</span></div>
    <div class="c">${esc(w.customers?.name || '')}</div>${unit ? `<div class="u">${esc(unit)}</div>` : ''}${w.complaint ? `<div class="x">${esc(w.complaint)}</div>` : ''}</div>`;
}
function evChip(e) {
  const who = e.kind === 'time_off' ? (e.tech_id ? 'Off' : 'Closed') : e.kind === 'appointment' && e.start_time ? fmtTime(e.start_time) : '';
  return `<div class="ev ev-${esc(e.kind)}" data-ev="${e.id}">${who ? `<b>${esc(who)}</b>` : ''}${esc(e.title)}${e.customers?.name ? `<span class="muted"> for ${esc(e.customers.name)}</span>` : ''}</div>`;
}

/* ---------- Dashboard ---------- */
async function viewHome(_, token) {
  const t = todayStr();
  const [statuses, recent, events, unsched, low, status, jobs] = await Promise.all([
    q(sb.from('work_orders').select('status').neq('status', 'invoiced').limit(5000)),
    q(sb.from('work_orders').select(WO_SEL).lte('scheduled_date', t).gte('scheduled_date', addDays(t, -13))),
    q(sb.from('schedule_events').select('*, customers(name)').lte('event_date', t).or(`end_date.gte.${t},and(end_date.is.null,event_date.eq.${t})`)),
    q(sb.from('work_orders').select(WO_SEL).is('scheduled_date', null).in('status', OPEN).order('id').limit(8)),
    isStaff() ? q(sb.from('items').select('id, part_number, description, qty_on_hand, reorder_point').eq('active', true).eq('low_stock', true).order('qty_on_hand').limit(8)) : Promise.resolve([]),
    loadRunning(),
    loadClock().then(startOptions),
  ]);
  if (!live(token)) return;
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
  const hello = new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 17 ? 'Good afternoon' : 'Good evening';
  main.innerHTML = `<section class="hero"><img src="brand/trucks-band.jpg" alt="" width="1800" height="839"><div class="in">
      <p class="hello">${hello}, ${esc(state.me.full_name.split(' ')[0])}</p>
      <h1>${esc(fmtDay(t, { weekday: 'long', month: 'long', day: 'numeric' }))}</h1>
      <p>${todays.length} job${todays.length === 1 ? '' : 's'} on the board today${myCount ? `, ${myCount} yours` : ''}. ${onClock} on the clock.</p>
      <form id="hscan" class="scanbox"><input id="hcode" placeholder="Scan or type a barcode or part number" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search" aria-label="Barcode or part number" data-search><button class="primary">Look up</button><button type="button" id="hcam" class="icon-only" aria-label="Scan with camera">${icon('camera')}</button></form></div></section>
    <div id="clockbox">${clockCard(jobs)}</div>
    <div class="cols">
      <section class="panel"><div class="hd"><h2>Today</h2><a class="btn quiet" href="#schedule">${icon('schedule')}Schedule</a></div>
        ${shopEv.length ? `<div class="bd" style="padding-bottom:4px">${shopEv.map(evChip).join('')}</div>` : ''}
        ${rows.length ? rows.map(r => `<div class="line"><div class="who">${esc(r.name)}${r.id === state.me.id ? ' <span class="tag">You</span>' : ''}${r.s?.shift_since ? `<span class="who-status"><i></i>${r.s.work_order_id ? `On #${r.s.work_order_id}` : 'Clocked in'} since ${fmtClock(r.s.job_since || r.s.shift_since)}</span>` : ''}</div><div class="tks">${r.evs.map(evChip).join('')}${r.wos.map(w => ticket(w, t)).join('') || (r.evs.length ? '' : '<span class="muted">Nothing scheduled</span>')}</div></div>`).join('') : `<div class="empty">${icon('schedule')}<b>No one on the board yet</b>Turn on “Show on the schedule board” under Employees.</div>`}</section>
      <div>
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
  $$('.tk', main).forEach(el => { el.onclick = () => { location.hash = 'wo-' + el.dataset.wo; }; });
  $$('tr[data-item]').forEach(tr => { tr.onclick = () => { location.hash = 'item-' + tr.dataset.item; }; });
  $$('.ev', main).forEach(el => { el.onclick = guard(async () => { const e = events.find(x => String(x.id) === el.dataset.ev); if (e) await eventDialog(e, route); }); });
}

/* ---------- Schedule ---------- */
async function viewSchedule(_, token) {
  if (!state.week) state.week = mondayOf(todayStr());
  let data = null;
  const mode = () => store.get('schedMode', window.innerWidth < 760 ? 'list' : 'board');
  main.innerHTML = `${ph('Schedule', '<span id="wk"></span>', `
      <span class="seg"><button class="icon-only" id="prev" aria-label="Previous week">${icon('left')}</button><button id="thisw">This week</button><button class="icon-only" id="next" aria-label="Next week">${icon('right')}</button></span>
      <span class="seg" id="smode"><button data-m="board">${icon('board')}Board</button><button data-m="list">${icon('list')}List</button></span>
      <button id="addev">${icon('plus')}Add to schedule</button><a class="btn primary" href="#new-wo">${icon('plus')}New work order</a>`)}
    <div id="sched">${skel(6)}</div>`;
  const load = async () => {
    const week = state.week, end = addDays(week, 6);
    const [wos, unsched, events] = await Promise.all([
      loadRunning().then(() => q(sb.from('work_orders').select(WO_SEL).gte('scheduled_date', addDays(week, -13)).lte('scheduled_date', end).order('id'))),
      q(sb.from('work_orders').select(WO_SEL).is('scheduled_date', null).in('status', OPEN).order('id')),
      q(sb.from('schedule_events').select('*, customers(name)').lte('event_date', end).or(`end_date.gte.${week},and(end_date.is.null,event_date.gte.${week})`).order('start_time', { nullsFirst: true })),
    ]);
    if (!live(token)) return;
    data = { week, wos: wos.filter(w => woEnd(w) >= week), unsched, events };
    render();
  };
  const days = () => {
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(data.week, i);
      if (state.settings.work_days.includes(isoDow(d)) || data.wos.some(w => onDay(w, d)) || data.events.some(e => evOnDay(e, d) && e.kind !== 'time_off')) out.push(d);
    }
    return out;
  };
  const rowsFor = () => {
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
    const tray = `<aside class="panel tray" data-drop data-tray="1"><div class="hd"><h2>Not scheduled</h2><span class="muted">${data.unsched.length}</span></div><div class="bd">${data.unsched.length ? data.unsched.map(w => ticket(w, null, true)).join('') : '<p class="muted small" style="margin:0">Drag a job here to take it off the schedule.</p>'}</div></aside>`;
    if (mode() === 'list') {
      $('#sched').innerHTML = `<div class="sched">${tray}<div>${ds.map(d => {
        const evs = data.events.filter(e => evOnDay(e, d));
        const shop = evs.filter(e => !e.tech_id);
        const lines = rows.map(r => ({ r, wos: data.wos.filter(w => onDay(w, d) && (w.assigned_to || '') === r.key), evs: evs.filter(e => e.tech_id && e.tech_id === r.key) })).filter(x => x.wos.length || x.evs.length);
        return `<section class="panel day${d === t ? ' is-today' : ''}"><div class="hd"><h2>${esc(fmtDay(d, { weekday: 'long', month: 'short', day: 'numeric' }))}</h2><button class="quiet" data-addday="${d}">${icon('plus')}Add</button></div>
          ${shop.length ? `<div class="bd" style="padding-bottom:4px">${shop.map(evChip).join('')}</div>` : ''}
          ${lines.length ? lines.map(x => `<div class="line"><div class="who">${esc(x.r.name)}</div><div class="tks">${x.evs.map(evChip).join('')}${x.wos.map(w => ticket(w, d)).join('')}</div></div>`).join('') : (shop.length ? '' : '<p class="empty" style="padding:16px">Nothing scheduled</p>')}</section>`;
      }).join('')}</div></div>`;
    } else {
      const head = `<div class="corner"></div>` + ds.map(d => {
        const dayLoad = loadOf(data.wos.filter(w => onDay(w, d)));
        return `<div class="dh${d === t ? ' today' : ''}">${fmtDay(d, { weekday: 'short' })}${dayLoad ? `<small>${qf(r2(dayLoad))} h</small>` : ''}<b>${fmtDay(d, { day: 'numeric' })}</b></div>`;
      }).join('');
      const shopRow = `<div class="rh">Shop<span>Closures, drop-offs</span></div>` + ds.map(d => `<div class="cell shop${d === t ? ' today' : ''}">${data.events.filter(e => !e.tech_id && evOnDay(e, d)).map(evChip).join('')}<button class="add" data-add data-date="${d}" data-tech="shop" aria-label="Add for the whole shop">+</button></div>`).join('');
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
      $('#sched').innerHTML = `<div class="sched">${tray}<div class="board" id="board"><div class="bgrid" style="--n:${ds.length}">${head}${shopRow}${body}</div></div></div>`;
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
  const wos = await q(sb.from('work_orders').select('id, customers(name), units(unit_number)').in('status', OPEN).order('id', { ascending: false }).limit(200));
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
      <div class="field"><label for="d6">Reorder at</label><input id="d6" name="reorder_point" inputmode="decimal" value="${Number(item.reorder_point) || ''}" ${dis}></div></div>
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
          vendor_id: await vendorIdFor(v.vendor), reorder_point: num(v.reorder_point) ?? 0, notes: blank(v.notes),
          taxable: f.taxable.checked, active: f.active.checked,
        }).eq('id', item.id));
        ok('Details saved');
        reload();
      });
    };
  },
  async pricing(pane, item, reload) {
    const cost = item.item_costs?.cost ?? null;
    pane.innerHTML = `<form class="panel" id="ipf"><div class="bd">${pricingFields(cost !== null ? Number(cost).toFixed(2) : '', Number(item.retail).toFixed(2), '')}</div>
      <div class="ft"><button class="primary">Save pricing</button></div></form>`;
    bindPricing($('#ipf'));
    $('#ipf').onsubmit = async e => {
      e.preventDefault();
      const v = fd(e.target);
      const c = num(v.cost), r = num(v.retail);
      if (r === null || r < 0) { toast('Enter a retail price', 'err'); return; }
      await busy(e.submitter, async () => {
        await q(sb.from('items').update({ retail: r2(r) }).eq('id', item.id));
        if (c !== null) await q(sb.from('item_costs').upsert({ item_id: item.id, cost: c }));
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
      <div class="field"><label for="n8">Reorder at</label><input id="n8" name="reorder_point" inputmode="decimal" placeholder="0"></div></div></div>
      <div class="ft">Every part gets its own shop barcode for labels. A factory barcode is extra; both scan.</div></section>
    <div class="row"><button class="primary" name="go" value="open">Save part</button><button name="go" value="label">${icon('print')}Save and print labels</button><button name="go" value="another">Save and add another</button></div></form>`;
  bindPricing($('#nf'));
  $('#ncam').onclick = async () => { const c = await cameraScan(); if (c) $('#n6').value = c; };
  state.scanHandler = c => { $('#n6').value = c; };
  if (finePointer()) $('#n1').focus();
  $('#nf').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = fd(f), go = e.submitter?.value || 'open';
    const cost = num(v.cost), retail = num(v.retail) ?? 0, qty = num(v.qty);
    if (num(v.markup) !== null) store.set('defaultMarkup', num(v.markup));
    await busy(e.submitter, async () => {
      const item = await q(sb.from('items').insert({
        part_number: v.part_number, description: v.description || '', category: blank(v.category), bin: blank(v.bin),
        vendor_id: await vendorIdFor(v.vendor), retail: r2(retail), taxable: f.taxable.checked, reorder_point: num(v.reorder_point) ?? 0,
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
      if (go === 'another') { f.reset(); $('#pm').value = store.get('defaultMarkup', 40); $('#n1').focus(); return; }
      location.hash = 'item-' + item.id;
      if (go === 'label') setTimeout(() => labelDialog(item).catch(fail), 400);
    });
  };
}

/* ---------- Work orders ---------- */
async function viewWorkOrders(_, token) {
  const f = { tab: 'active', status: '', q: '', mine: false, ...store.get('woFilter', {}) };
  if (!['active', 'complete', 'invoiced', 'all'].includes(f.tab)) f.tab = 'active';
  if (!live(token)) return;
  main.innerHTML = `${ph('Work orders', '', `<a class="btn primary" href="#new-wo">${icon('plus')}New work order</a>`)}
    <div class="tabs" id="wtabs">${[['active', 'Active'], ['complete', 'Complete'], ['invoiced', 'Invoiced'], ['all', 'All']].map(([k, v]) => `<button data-t="${k}" class="${k === f.tab ? 'on' : ''}">${v}</button>`).join('')}</div>
    <section class="panel"><div class="hd"><input id="wq" data-search placeholder="Work order number or customer" value="${esc(f.q)}" autocomplete="off" style="flex:1 1 240px" aria-label="Search work orders">
      <select id="wst" style="width:auto" aria-label="Status"><option value="">Any active status</option>${OPEN.map(s => `<option value="${s}" ${s === f.status ? 'selected' : ''}>${STATUS[s]}</option>`).join('')}</select>
      <label class="check"><input type="checkbox" id="wmine" ${f.mine ? 'checked' : ''}>Mine</label></div><div id="wlist">${skel()}</div></section>`;
  let t = 0;
  const load = async () => {
    const tab = $('#wtabs .on').dataset.t, text = $('#wq').value.trim(), mine = $('#wmine').checked, status = $('#wst').value;
    $('#wst').hidden = tab !== 'active';
    store.set('woFilter', { tab, q: text, mine, status });
    const byName = text && !/^\d+$/.test(text);
    let qb = sb.from('work_orders').select(`id, status, scheduled_date, assigned_to, created_at, complaint, customers${byName ? '!inner' : ''}(name), units(unit_number, year, make, model), wo_parts(qty, unit_price), wo_labor(hours, rate)`);
    if (tab === 'active') qb = status ? qb.eq('status', status) : qb.in('status', OPEN);
    else if (tab !== 'all') qb = qb.eq('status', tab);
    if (/^\d+$/.test(text)) qb = qb.eq('id', Number(text));
    else for (const w of words(text)) qb = qb.ilike('customers.name', `%${w}%`);
    if (mine) qb = qb.eq('assigned_to', state.me.id);
    const rows = await q(qb.order('id', { ascending: false }).limit(200));
    if (!live(token)) return;
    $('#wlist').innerHTML = rows.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Number</th><th>Customer</th><th>Unit</th><th>Complaint</th><th>Status</th><th>Tech</th><th>Scheduled</th><th class="num">Total</th></tr></thead><tbody>
      ${rows.map(w => `<tr class="click" data-id="${w.id}"><td><b>#${w.id}</b></td><td>${esc(w.customers?.name)}</td><td>${esc(unitLabel(w.units))}</td><td>${esc((w.complaint || '').slice(0, 80))}</td><td>${st(w.status)}</td><td>${esc(personName(w.assigned_to))}</td><td class="nowrap">${fmtDate(w.scheduled_date)}</td>
        <td class="num">${money(woTotal(w))}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="empty">${icon('workorders')}<b>No work orders here</b></div>`;
    $$('#wlist tr[data-id]').forEach(tr => { tr.onclick = () => { location.hash = 'wo-' + tr.dataset.id; }; });
  };
  $$('#wtabs button').forEach(b => { b.onclick = () => { $$('#wtabs button').forEach(x => x.classList.toggle('on', x === b)); load().catch(fail); }; });
  $('#wq').oninput = () => { clearTimeout(t); t = setTimeout(() => load().catch(fail), 300); };
  $('#wmine').onchange = () => load().catch(fail);
  $('#wst').onchange = () => load().catch(fail);
  await load();
}

async function viewNewWO(customerId, token) {
  let customer = null;
  if (customerId) customer = await q(sb.from('customers').select('id, name').eq('id', customerId).maybeSingle());
  if (!live(token)) return;
  const pre = state.newWo || {};
  state.newWo = null;
  const techs = state.people.filter(p => p.active);
  main.innerHTML = `${ph('New work order')}<form id="wf">
    <section class="panel"><div class="hd"><h2>Customer and unit</h2></div><div class="bd">
      <div class="field"><label>Customer</label><div class="row"><b id="cname">${customer ? esc(customer.name) : 'None chosen'}</b><button type="button" id="cpick">${customer ? 'Change' : 'Choose customer'}</button></div></div>
      <div class="field"><label for="wunit">Unit</label><div class="row" style="flex-wrap:nowrap"><select id="wunit" name="unit_id"><option value="">No unit</option></select><button type="button" id="uadd">${icon('plus')}New unit</button></div></div>
      <div class="field"><label for="wc">Complaint</label><textarea id="wc" name="complaint" placeholder="What the customer says is wrong or wants done"></textarea></div>
      <div class="grid3"><div class="field"><label for="wp">PO number</label><input id="wp" name="po_number"></div>
        <div class="field"><label for="wm">Mileage</label><input id="wm" name="mileage" inputmode="numeric"></div>
        <div class="field"><label for="wh">Engine hours</label><input id="wh" name="engine_hours" inputmode="decimal"></div></div></div></section>
    <section class="panel"><div class="hd"><h2>Schedule</h2></div><div class="bd"><div class="grid3">
      <div class="field"><label for="wd">Day</label><input id="wd" name="scheduled_date" type="date" value="${esc(pre.date || '')}"></div>
      <div class="field"><label for="wa">Tech</label><select id="wa" name="assigned_to"><option value="">Unassigned</option>${techs.map(p => `<option value="${p.id}" ${p.id === pre.tech ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div>
      <div class="field"><label for="we">Estimated hours</label><input id="we" name="est_hours" inputmode="decimal"></div>
      <div class="field"><label for="wn">Days it takes</label><input id="wn" name="sched_days" type="number" min="1" max="14" value="1" inputmode="numeric"></div></div></div></section>
    <button class="primary">Create work order</button></form>`;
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
  $('#wf').onsubmit = async e => {
    e.preventDefault();
    if (!customer) { toast('Choose a customer first', 'err'); return; }
    const v = fd(e.target);
    await busy(e.submitter, async () => {
      const wo = await q(sb.from('work_orders').insert({
        customer_id: customer.id, unit_id: num(v.unit_id), complaint: blank(v.complaint), assigned_to: blank(v.assigned_to),
        scheduled_date: blank(v.scheduled_date), po_number: blank(v.po_number), mileage: num(v.mileage), engine_hours: num(v.engine_hours),
        est_hours: num(v.est_hours), sched_days: Math.max(1, Math.min(14, num(v.sched_days) || 1)),
      }).select('id').single());
      ok(`Work order #${wo.id} created`);
      location.hash = 'wo-' + wo.id;
    });
  };
}

async function viewWO(id, token) {
  const [wo, parts, labor, wtime] = await Promise.all([
    q(sb.from('work_orders').select('*, customers(id, name, phone, terms, tax_exempt), units(*)').eq('id', id).maybeSingle()),
    q(sb.from('wo_parts').select('*').eq('work_order_id', id).order('id')),
    q(sb.from('wo_labor').select('*').eq('work_order_id', id).order('id')),
    q(sb.rpc('wo_time', { p_work_order_id: id })),
  ]);
  if (!live(token)) return;
  if (!wo) { main.innerHTML = '<div class="panel"><div class="empty"><b>That work order wasn’t found</b><a href="#workorders">Back to work orders</a></div></div>'; return; }
  const staff = isStaff();
  const locked = wo.status === 'invoiced' && !staff;
  const dis = locked ? 'disabled' : '';
  const techs = state.people.filter(p => p.active || p.id === wo.assigned_to);
  main.innerHTML = `${ph(`Work order #${wo.id}`, `Opened ${fmtDate((wo.created_at || '').slice(0, 10))}`, `
      <select id="wst" style="width:auto" ${dis} aria-label="Status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === wo.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <button id="wprint">${icon('print')}Print</button>${staff ? `<button class="quiet danger" id="wdel">${icon('trash')}Delete</button>` : ''}`)}
    ${wo.status === 'invoiced' ? `<div class="notice">${staff ? 'Invoiced. Techs can no longer change this work order.' : 'Invoiced and locked. Ask the office to make changes.'}</div>` : ''}
    <div class="cols2">
      <section class="panel"><div class="hd"><h2><a href="#customer-${wo.customers.id}">${esc(wo.customers.name)}</a></h2><span class="saved" id="sv0"></span></div><div class="bd"><dl class="facts">
        ${wo.customers.phone ? `<dt>Phone</dt><dd>${esc(wo.customers.phone)}</dd>` : ''}${wo.customers.terms ? `<dt>Terms</dt><dd>${esc(wo.customers.terms)}</dd>` : ''}${wo.customers.tax_exempt ? '<dt>Tax</dt><dd>Exempt</dd>' : ''}
        <dt>Unit</dt><dd>${esc(unitLabel(wo.units) || 'None')}</dd>${wo.units?.vin ? `<dt>VIN</dt><dd>${esc(wo.units.vin)}</dd>` : ''}</dl>
        <div class="grid3" style="margin-top:14px" data-sv="sv0"><div class="field"><label for="e3">PO number</label><input id="e3" name="po_number" value="${esc(wo.po_number || '')}" ${dis}></div>
        <div class="field"><label for="e4">Mileage</label><input id="e4" name="mileage" inputmode="numeric" value="${wo.mileage ?? ''}" ${dis}></div>
        <div class="field"><label for="e5">Engine hours</label><input id="e5" name="engine_hours" inputmode="decimal" value="${wo.engine_hours ?? ''}" ${dis}></div></div></div></section>
      <section class="panel"><div class="hd"><h2>Schedule</h2><span class="saved" id="sv1"></span></div><div class="bd"><div class="grid2" data-sv="sv1">
        <div class="field"><label for="e1">Tech</label><select id="e1" name="assigned_to" ${dis}><option value="">Unassigned</option>${techs.map(p => `<option value="${p.id}" ${p.id === wo.assigned_to ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div>
        <div class="field"><label for="e2">Day</label><input id="e2" type="date" name="scheduled_date" value="${esc(wo.scheduled_date || '')}" ${dis}></div>
        <div class="field"><label for="e6">Estimated hours</label><input id="e6" name="est_hours" inputmode="decimal" value="${wo.est_hours ?? ''}" ${dis}></div>
        <div class="field"><label for="e7">Days it takes</label><input id="e7" name="sched_days" type="number" min="1" max="14" inputmode="numeric" value="${wo.sched_days || 1}" ${dis}></div></div></div></section></div>
    <section class="panel"><div class="hd"><h2>Parts</h2>${locked ? '' : `<button class="quiet" id="wpsearch">${icon('search')}Search parts</button><button class="quiet" id="wpns">${icon('plus')}Non-stock part</button>`}</div>
      ${locked ? '' : `<div class="bd" style="padding-bottom:14px"><form id="wpf" class="scanbox"><input id="wpc" placeholder="Scan or type a barcode or part number" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-label="Barcode or part number"><button class="primary">Add</button><button type="button" id="wpcam">${icon('camera')}Camera</button></form></div>`}
      <div id="wparts"></div></section>
    <section class="panel" id="wlabor"></section>
    <section class="panel wototal" id="wtotal"></section>
    <section class="panel"><div class="hd"><h2>Complaint, cause, correction</h2><span class="saved" id="sv2"></span></div><div class="bd" data-sv="sv2">
      <div class="field"><label for="c1">Complaint</label><textarea id="c1" name="complaint" ${dis}>${esc(wo.complaint || '')}</textarea></div>
      <div class="field"><label for="c2">Cause</label><textarea id="c2" name="cause" ${dis}>${esc(wo.cause || '')}</textarea></div>
      <div class="field"><label for="c3">Correction</label><textarea id="c3" name="correction" ${dis}>${esc(wo.correction || '')}</textarea></div>
      <div class="field" style="margin:0"><label for="c4">Notes</label><textarea id="c4" name="notes" ${dis}>${esc(wo.notes || '')}</textarea></div></div></section>`;

  const flash = el => { if (!el) return; el.textContent = 'Saved'; clearTimeout(el._t); el._t = setTimeout(() => { el.textContent = ''; }, 1800); };
  const saveField = async (patch, el) => { await q(sb.from('work_orders').update(patch).eq('id', id)); Object.assign(wo, patch); if (el) flash(el); else toast('Saved'); };
  $('#wst').onchange = guard(async e => {
    const v = e.target.value;
    if (v === 'invoiced' && !await confirmBox('Mark invoiced?', 'Techs can’t change an invoiced work order. Admin and office still can.', 'Mark invoiced')) { e.target.value = wo.status; return; }
    await saveField({ status: v });
  });
  $$('[data-sv] [name]', main).forEach(el => {
    el.onchange = guard(async () => {
      const n = el.name, raw = el.value;
      let val = ['mileage', 'engine_hours', 'est_hours'].includes(n) ? num(raw) : blank(raw);
      if (n === 'sched_days') val = Math.max(1, Math.min(14, num(raw) || 1));
      await saveField({ [n]: val }, $('#' + el.closest('[data-sv]').dataset.sv));
    });
  });
  $('#wprint').onclick = () => printWO(wo, parts, labor);
  const wdel = $('#wdel');
  if (wdel) wdel.onclick = guard(async () => {
    if (!await confirmBox('Delete work order', `Delete work order #${id}? Its parts go back into stock.`, 'Delete', true)) return;
    await q(sb.from('work_orders').delete().eq('id', id));
    ok(`Work order #${id} deleted`);
    location.hash = 'workorders';
  });

  const renderTotals = () => {
    const pt = parts.reduce((a, p) => a + p.qty * p.unit_price, 0), lt = labor.reduce((a, l) => a + l.hours * l.rate, 0);
    $('#wtotal').innerHTML = `<div class="sum"><div><span>Parts</span><b>${money(pt)}</b></div><div><span>Labor</span><b>${money(lt)}</b></div><div class="grand"><span>Total before tax</span><b>${money(pt + lt)}</b></div></div>`;
  };
  const refreshLabor = async () => {
    const [l, w] = await Promise.all([q(sb.from('wo_labor').select('*').eq('work_order_id', id).order('id')), q(sb.rpc('wo_time', { p_work_order_id: id }))]);
    labor.splice(0, labor.length, ...l); wtime.splice(0, wtime.length, ...w); renderLabor();
  };
  const laborDialog = (l, pre = {}) => {
    const isNew = !l;
    const cur = { description: wo.correction || 'Labor', hours: '', rate: Number(state.settings.labor_rate) || '', employee_id: wo.assigned_to || '', taxable: false, ...pre, ...(l || {}) };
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
    box.innerHTML = `<div class="hd"><h2>Labor</h2>${staff && !locked ? `<button class="quiet" id="lbclock">${icon('clock')}Bill clock time</button><button class="quiet" id="lbadd">${icon('plus')}Add labor</button>` : ''}</div>
      <div class="bd jobclock"><div class="jt"><b>Time on the job clock</b>${wtime.length ? `<ul>${wtime.map(r => `<li><span>${esc(personName(r.employee_id) || 'Former employee')}${r.running ? ' <span class="live" title="On the clock now"></span>' : ''}</span><span>${h2(r.hours)} h</span></li>`).join('')}<li class="tot"><span>Total</span><span>${h2(actual)} h</span></li></ul>` : '<p class="muted" style="margin:4px 0 0">No time on this job yet.</p>'}</div>
        ${locked ? '' : `<div class="cacts">${mineHere ? '<button class="btn-stop" id="jstop">Stop job clock</button>' : `<button class="btn-go" id="jstart">${icon('clock')}${state.clock.job ? 'Switch to this job' : 'Start job clock'}</button>`}</div>`}</div>
      ${labor.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Labor</th><th>Tech</th><th class="num">Hours</th><th class="num">Rate</th><th class="num">Total</th><th></th></tr></thead><tbody>
        ${labor.map((l, i) => `<tr><td>${esc(l.description)}</td><td>${esc(personName(l.employee_id))}</td><td class="num">${h2(l.hours)}</td><td class="num">${money(l.rate)}</td><td class="num">${money(l.hours * l.rate)}</td><td class="num">${staff && !locked ? `<button class="quiet" data-le="${i}">Edit</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
        <div class="totals"><span class="muted">${h2(billed)} h billed</span><span>Labor <b>${money(labor.reduce((a, l) => a + l.hours * l.rate, 0))}</b></span></div>` : `<p class="empty" style="padding:14px 16px">${staff ? 'No labor billed yet. Add a line, or bill the hours from the job clock.' : 'No labor billed yet.'}</p>`}`;
    const js = $('#jstart', box); if (js) js.onclick = guard(async () => { js.disabled = true; await clockDo('start', id); if (wo.status === 'open') { wo.status = 'in_progress'; $('#wst').value = 'in_progress'; } await refreshLabor(); });
    const jp = $('#jstop', box); if (jp) jp.onclick = guard(async () => { jp.disabled = true; await clockDo('stop'); await refreshLabor(); });
    const la = $('#lbadd', box); if (la) la.onclick = () => laborDialog(null);
    const lc = $('#lbclock', box); if (lc) lc.onclick = () => laborDialog(null, { hours: Math.max(0, r2(actual - billed)) || '' });
    $$('[data-le]', box).forEach(b => { b.onclick = () => laborDialog(labor[+b.dataset.le]); });
    renderTotals();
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
      <div class="totals"><span class="muted">Taxable ${money(taxable)}</span><span>Parts <b>${money(total)}</b></span></div>` : '<p class="empty">No parts yet. Scan a barcode to add one.</p>';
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
    state.scanHandler = code => addCode(code).catch(fail);
  }
  renderParts();
  renderLabor();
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
  const total = parts.reduce((s, p) => s + p.qty * p.unit_price, 0);
  const ltotal = labor.reduce((s, l) => s + l.hours * l.rate, 0);
  $('#print-area').innerHTML = `<style>@page{size:letter;margin:0.5in}#print-area{font:11pt/1.4 Barlow,Arial,sans-serif;color:#000}#print-area table{width:100%;border-collapse:collapse;margin-top:12px}#print-area th,#print-area td{border-bottom:1px solid #999;padding:4px 6px;text-align:left;background:none}#print-area .r{text-align:right}#print-area h1{font:700 20pt/1.1 "Barlow Semi Condensed",Arial,sans-serif;margin:0}#print-area .hdr{display:flex;justify-content:space-between;align-items:flex-start}#print-area img{width:2.4in;height:auto}</style>
    <div class="hdr"><img src="brand/logo.png" alt="${esc(state.settings.shop_name)}"><div style="text-align:right"><h1>Work order #${wo.id}</h1>${esc(STATUS[wo.status])}<br>${fmtDate((wo.created_at || '').slice(0, 10))}</div></div>
    <p><b>${esc(wo.customers.name)}</b><br>${esc(wo.customers.phone || '')}</p>
    <p>${esc(unitLabel(wo.units))}${wo.units?.vin ? `<br>VIN ${esc(wo.units.vin)}` : ''}${wo.mileage ? `<br>${qf(wo.mileage)} miles` : ''}${wo.engine_hours ? `<br>${qf(wo.engine_hours)} engine hours` : ''}${wo.po_number ? `<br>PO ${esc(wo.po_number)}` : ''}</p>
    <p><b>Complaint:</b> ${esc(wo.complaint || '')}<br><b>Cause:</b> ${esc(wo.cause || '')}<br><b>Correction:</b> ${esc(wo.correction || '')}</p>
    <table><thead><tr><th>Part number</th><th>Description</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Total</th></tr></thead><tbody>
    ${parts.map(p => `<tr><td>${esc(p.part_number || '')}</td><td>${esc(p.description)}</td><td class="r">${qf(p.qty)}</td><td class="r">${money(p.unit_price)}</td><td class="r">${money(p.qty * p.unit_price)}</td></tr>`).join('')}
    <tr><td colspan="4" class="r"><b>Parts</b></td><td class="r"><b>${money(total)}</b></td></tr></tbody></table>
    ${labor.length ? `<table><thead><tr><th>Labor</th><th class="r">Hours</th><th class="r">Rate</th><th class="r">Total</th></tr></thead><tbody>${labor.map(l => `<tr><td>${esc(l.description)}</td><td class="r">${h2(l.hours)}</td><td class="r">${money(l.rate)}</td><td class="r">${money(l.hours * l.rate)}</td></tr>`).join('')}
    <tr><td colspan="3" class="r"><b>Labor</b></td><td class="r"><b>${money(ltotal)}</b></td></tr></tbody></table>` : ''}
    <p style="text-align:right;font-size:14pt;margin-top:14px"><b>Total before tax ${money(total + ltotal)}</b></p>`;
  setTimeout(() => window.print(), 300);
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
function customerFields(c = {}) {
  return `<div class="grid2">
    <div class="field"><label for="f1">Name</label><input id="f1" name="name" value="${esc(c.name || '')}" required></div>
    <div class="field"><label for="f2">Contact person</label><input id="f2" name="contact_name" value="${esc(c.contact_name || '')}"></div>
    <div class="field"><label for="f3">Phone</label><input id="f3" name="phone" type="tel" value="${esc(c.phone || '')}"></div>
    <div class="field"><label for="f4">Email</label><input id="f4" name="email" type="email" value="${esc(c.email || '')}"></div>
    <div class="field"><label for="f5">Street</label><input id="f5" name="address" value="${esc(c.address || '')}"></div>
    <div class="field"><label for="f6">City</label><input id="f6" name="city" value="${esc(c.city || '')}"></div>
    <div class="field"><label for="f7">State</label><input id="f7" name="state" value="${esc(c.state || '')}"></div>
    <div class="field"><label for="f8">ZIP</label><input id="f8" name="zip" inputmode="numeric" value="${esc(c.zip || '')}"></div>
    <div class="field"><label for="f9">Terms</label><input id="f9" name="terms" list="termlist" value="${esc(c.terms || '')}"><datalist id="termlist"><option value="Due on receipt"><option value="Net 15"><option value="Net 30"><option value="COD"></datalist></div></div>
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
  const [c, units, wos] = await Promise.all([
    q(sb.from('customers').select('*').eq('id', id).maybeSingle()),
    q(sb.from('units').select('*').eq('customer_id', id).order('unit_number')),
    q(sb.from('work_orders').select('id, status, created_at, complaint, unit_id, units(unit_number, year, make, model), wo_parts(qty, unit_price), wo_labor(hours, rate)').eq('customer_id', id).order('id', { ascending: false }).limit(100)),
  ]);
  if (!live(token)) return;
  if (!c) { main.innerHTML = '<div class="panel"><div class="empty"><b>That customer wasn’t found</b><a href="#customers">Back to customers</a></div></div>'; return; }
  const addr = [c.address, [c.city, c.state].filter(Boolean).join(', '), c.zip].filter(Boolean).join(' ');
  main.innerHTML = `${ph(esc(c.name), '', `<button id="cedit">Edit</button><a class="btn primary" href="#new-wo-${c.id}">${icon('plus')}New work order</a>`)}
    <div class="cols2">
      <section class="panel"><div class="hd"><h2>Contact</h2></div><div class="bd"><dl class="facts">
        ${c.contact_name ? `<dt>Contact</dt><dd>${esc(c.contact_name)}</dd>` : ''}${c.phone ? `<dt>Phone</dt><dd>${esc(c.phone)}</dd>` : ''}${c.email ? `<dt>Email</dt><dd>${esc(c.email)}</dd>` : ''}
        ${addr ? `<dt>Address</dt><dd>${esc(addr)}</dd>` : ''}<dt>Terms</dt><dd>${esc(c.terms || 'Not set')}</dd><dt>Tax</dt><dd>${c.tax_exempt ? 'Exempt' : 'Taxable'}</dd></dl>
        ${c.notes ? `<p style="margin:14px 0 0">${esc(c.notes)}</p>` : ''}</div></section>
      <section class="panel"><div class="hd"><h2>Units</h2><button class="quiet" id="unew">${icon('plus')}New unit</button></div>
        ${units.length ? `<table class="stack"><thead><tr><th>Unit</th><th>Vehicle</th><th>VIN</th><th></th></tr></thead><tbody>
          ${units.map((u, i) => `<tr><td><b>${esc(u.unit_number || '')}</b>${u.active ? '' : ' <span class="tag">Inactive</span>'}</td><td>${esc([u.year, u.make, u.model].filter(Boolean).join(' '))}</td><td>${esc(u.vin || '')}</td><td class="num"><button class="quiet" data-u="${i}">Edit</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">No units yet.</p>'}</section></div>
    <section class="panel"><div class="hd"><h2>Work order history</h2></div>${wos.length ? `<div class="scroll"><table class="stack"><thead><tr><th>Number</th><th>Opened</th><th>Unit</th><th>Complaint</th><th>Status</th><th class="num">Total</th></tr></thead><tbody>
      ${wos.map(w => `<tr class="click" data-wo="${w.id}"><td><b>#${w.id}</b></td><td class="nowrap">${fmtDate((w.created_at || '').slice(0, 10))}</td><td>${esc(unitLabel(w.units))}</td><td>${esc((w.complaint || '').slice(0, 80))}</td><td>${st(w.status)}</td><td class="num">${money(woTotal(w))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No work orders yet.</p>'}</section>`;
  const reload = () => route();
  $('#cedit').onclick = () => customerDialog(c, reload);
  $('#unew').onclick = guard(async () => { if (await unitDialog(c.id, null)) reload(); });
  $$('[data-u]').forEach(b => { b.onclick = guard(async () => { if (await unitDialog(c.id, units[+b.dataset.u])) reload(); }); });
  $$('tr[data-wo]').forEach(tr => { tr.onclick = () => { location.hash = 'wo-' + tr.dataset.wo; }; });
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
    <div id="imp"></div>`;
  $('#fitems').onchange = e => { const f = e.target.files[0]; if (f) parseCsv(f, 'items'); };
  $('#fcust').onchange = e => { const f = e.target.files[0]; if (f) parseCsv(f, 'customers'); };
}
function parseCsv(file, kind) {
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
        ${isStaff() ? `<div class="field"><label for="a4">Default markup % for new parts</label><input id="a4" inputmode="decimal" value="${esc(store.get('defaultMarkup', 40))}"></div>` : ''}
        <p class="small" style="margin:0">On an iPad or iPhone, open this site in Safari, tap Share, then Add to Home Screen. It opens full screen like an app.</p></div></section></div>
    ${isAdmin() ? `<form class="panel" id="shopf"><div class="hd"><h2>Shop settings</h2></div><div class="bd"><div class="grid2">
      <div class="field"><label for="a5">Shop name on printouts</label><input id="a5" name="shop_name" value="${esc(s.shop_name)}" required></div>
      <div class="field"><label for="a6">Hours a tech works in a day</label><input id="a6" name="day_hours" inputmode="decimal" value="${esc(s.day_hours)}" required></div>
      <div class="field"><label for="a7">Shop labor rate, per hour</label><input id="a7" name="labor_rate" inputmode="decimal" value="${esc(Number(s.labor_rate || 0).toFixed(2))}"></div>
      <div class="field"><label for="a8">Payroll week starts on</label><select id="a8" name="week_start">${DOW.map((d, i) => `<option value="${i + 1}" ${Number(s.week_start || 1) === i + 1 ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
      <div class="field"><label for="a9">Overtime after this many hours a week</label><input id="a9" name="ot_after" inputmode="decimal" value="${esc(s.ot_after ?? 40)}"></div></div>
      <label>Days the shop is open</label><div class="row">${DOW.map((d, i) => `<label class="check" style="margin-right:10px"><input type="checkbox" name="wd" value="${i + 1}" ${s.work_days.includes(i + 1) ? 'checked' : ''}>${d}</label>`).join('')}</div></div>
      <div class="ft"><button class="primary">Save shop settings</button></div></form>` : ''}`;
  $('#out').onclick = guard(async () => { await sb.auth.signOut(); });
  $('#a3').onchange = e => { store.set('labelSize', e.target.value); ok('Label printer saved on this device'); };
  const a4 = $('#a4'); if (a4) a4.onchange = e => { const n = num(e.target.value); if (n !== null) { store.set('defaultMarkup', n); ok('Default markup saved on this device'); } };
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
      $('#print-area').innerHTML = `<style>@page{size:letter;margin:0.5in}#print-area{font:10.5pt/1.35 Barlow,Arial,sans-serif;color:#000}#print-area table{width:100%;border-collapse:collapse;margin:8px 0 18px}#print-area th,#print-area td{border-bottom:1px solid #aaa;padding:3px 6px;text-align:left;background:none}#print-area .r{text-align:right}#print-area h1{font:700 18pt/1.1 "Barlow Semi Condensed",Arial,sans-serif;margin:0 0 2px}#print-area img{width:2in;float:right}</style>
        <img src="brand/logo.png" alt=""><h1>Hours, ${esc(rangeText)}</h1><p>${esc(state.settings.shop_name)}. Overtime after ${qf(state.settings.ot_after || 40)} hours a week.</p>
        <table><thead><tr><th>Employee</th><th class="r">Regular</th><th class="r">Overtime</th><th class="r">Total</th></tr></thead><tbody>${list.map(e => `<tr><td>${esc(e.name)}</td><td class="r">${h2(e.reg)}</td><td class="r">${h2(e.ot)}</td><td class="r">${h2(e.reg + e.ot)}</td></tr>`).join('')}<tr><td><b>Everyone</b></td><td class="r"><b>${h2(T.reg)}</b></td><td class="r"><b>${h2(T.ot)}</b></td><td class="r"><b>${h2(T.reg + T.ot)}</b></td></tr></tbody></table>
        <table><thead><tr><th>Employee</th><th>Date</th><th>In</th><th>Out</th><th class="r">Hours</th><th>Note</th></tr></thead><tbody>${detail.map(d => `<tr><td>${esc(d[0])}</td><td>${esc(fmtDate(d[1]))}</td><td>${esc(d[2])}</td><td>${esc(d[3])}</td><td class="r">${esc(d[4])}</td><td>${esc(d[5])}</td></tr>`).join('')}</tbody></table>`;
      setTimeout(() => window.print(), 250);
    };
  },
};

const ROUTES = { home: viewHome, time: viewTime, schedule: viewSchedule, scan: viewScan, inventory: viewInventory, item: viewItem, 'new-item': viewNewItem, workorders: viewWorkOrders, wo: viewWO, 'new-wo': viewNewWO, customers: viewCustomers, customer: viewCustomer, employees: viewEmployees, import: viewImport, account: viewAccount };

/* ---------- start ---------- */
sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT' && state.me) showLogin(); });
(async () => {
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session) await enter(session); else await showLogin();
  } catch (e) {
    console.error(e);
    await showLogin(friendly(e));
  }
})();
}
