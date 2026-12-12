'use strict';
{
const CFG = window.SHOP_CONFIG;
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
const EMAIL_DOMAIN = 'staff.shop.invalid';
const main = document.getElementById('main');
const dlg = document.getElementById('dlg');

/* ---------- small helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
const pct = n => (n === null || n === undefined || !Number.isFinite(n)) ? '—' : `${n.toFixed(1)}%`;
const fmtDate = s => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
const fmtWhen = s => s ? new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const words = s => String(s ?? '').replace(/["\\]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 6);
const store = {
  get(k, d) { try { const v = localStorage.getItem('shop.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('shop.' + k, JSON.stringify(v)); } catch { /* storage unavailable */ } },
};
const fd = form => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
const blank = v => (v === undefined || v === null || String(v).trim() === '') ? null : String(v).trim();
const finePointer = () => window.matchMedia('(pointer:fine)').matches;

const STATUS = { open: 'Open', in_progress: 'In progress', waiting_parts: 'Waiting on parts', complete: 'Complete', invoiced: 'Invoiced' };
const OPEN = ['open', 'in_progress', 'waiting_parts'];
const ROLE = { admin: 'Admin', office: 'Office', tech: 'Tech' };
const TXN = { receive: 'Received', use: 'Used on WO', return: 'Returned', adjust: 'Count adjust', import: 'Import' };

const state = { me: null, people: [], vendors: [], pendingScan: null, pendingBarcode: null, scanHandler: null };
const isStaff = () => !!state.me && ['admin', 'office'].includes(state.me.role);
const isAdmin = () => state.me?.role === 'admin';
const personName = id => state.people.find(p => p.id === id)?.full_name || '';
const unitLabel = u => u ? [u.unit_number ? `Unit ${u.unit_number}` : '', [u.year, u.make, u.model].filter(Boolean).join(' ')].filter(Boolean).join(' · ') : '';
const pill = s => `<span class="pill s-${esc(s)}">${esc(STATUS[s] || s)}</span>`;

function friendly(err) {
  const m = err?.message || String(err);
  if (/Invalid login credentials/i.test(m)) return 'Wrong username or password';
  if (/items_part_number_key/i.test(m)) return 'An item with that part number already exists';
  if (/item_barcodes_pkey/i.test(m)) return 'That barcode is already linked to an item';
  if (/vendors_name_key/i.test(m)) return 'That vendor already exists';
  if (/row-level security|permission denied/i.test(m)) return 'Your login doesn’t have permission to do that';
  if (/Failed to fetch|NetworkError|Load failed|FunctionsFetchError/i.test(m)) return 'Can’t reach the server. Check the internet connection.';
  if (/banned/i.test(m)) return 'This login has been turned off. Ask the shop admin.';
  return m;
}
function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), kind === 'err' ? 6000 : 2800);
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
  dlg.innerHTML = `<div class="dlg-h"><h2>${esc(title)}</h2><button class="ghost" data-x>Close</button></div><div class="dlg-b">${body}</div>`;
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
    openDialog(title, `<p>${esc(msg)}</p><div class="row"><button class="${danger ? 'danger' : 'primary'}" data-ok>${esc(okLabel)}</button><button data-no>Cancel</button></div>`,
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
    openDialog('Scan with camera', `<div id="cam" class="cam"></div><p class="muted small" id="camhelp">Point the camera at the barcode and hold steady, about 6 inches away.</p>`,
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
        if (help) help.textContent = `The camera didn’t start (${err?.message || err}). Allow camera access for this site in Settings, or type the code instead.`;
      });
    } catch {
      const help = $('#camhelp');
      if (help) help.textContent = 'Camera scanning isn’t available on this device. Type the code instead.';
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
  if (location.hash === '#scan' || location.hash === '') route(); else location.hash = 'scan';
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
  try {
    window.JsBarcode(svg, code, { format: 'CODE128', displayValue: false, margin: 0, height: 50, width: 2 });
  } catch {
    return `<div class="small">${esc(code)}</div>`;
  }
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
    #print-area .lbl{width:${size.w}in;height:${size.h}in;padding:0.06in 0.09in;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;font-family:Figtree,Arial,sans-serif;color:#000}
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
    ? item.item_barcodes
    : await q(sb.from('item_barcodes').select('barcode, kind').eq('item_id', item.id));
  codes.sort((a, b) => (a.kind === 'shop' ? -1 : 1) - (b.kind === 'shop' ? -1 : 1));
  const size = store.get('labelSize', '2.25x1.25');
  openDialog('Print labels', `<form id="lf">
    <div class="field"><label for="lcode">Barcode on the label</label><select id="lcode" name="code">${codes.map(c => `<option value="${esc(c.barcode)}">${esc(c.barcode)} (${c.kind === 'shop' ? 'shop code' : 'factory'})</option>`).join('')}</select></div>
    <div class="grid2"><div class="field"><label for="lcopies">How many</label><input id="lcopies" name="copies" type="number" min="1" max="500" value="${Math.max(1, Math.min(50, Math.round(Number(item.qty_on_hand) || 1)))}" inputmode="numeric"></div>
    <div class="field"><label for="lsize">Label size</label><select id="lsize" name="size">${Object.entries(LABELS).map(([k, v]) => `<option value="${k}" ${k === size ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div></div>
    <label class="check"><input type="checkbox" name="price" ${store.get('labelPrice', true) ? 'checked' : ''}> Show retail price on the label</label>
    <div class="row" style="margin-top:12px"><button class="primary">Print</button></div></form>`);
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
function pickItem(title = 'Find an item') {
  return new Promise(res => {
    let done = false, t = 0;
    openDialog(title, `<input id="pq" placeholder="Search part # or description" autocomplete="off" spellcheck="false"><div id="pr" style="margin-top:8px"></div>`,
      { onClose: () => { if (!done) res(null); } });
    const inp = $('#pq', dlg), out = $('#pr', dlg);
    const run = async () => {
      const text = inp.value.trim();
      if (!text) { out.innerHTML = ''; return; }
      const rows = await q(searchItems(sb.from('items').select('id, part_number, description, qty_on_hand, retail, bin, active, taxable'), text).eq('active', true).order('part_number').limit(40));
      out.innerHTML = rows.length ? rows.map((r, i) => `<div class="list-item" data-i="${i}"><div class="grow"><b>${esc(r.part_number)}</b> <span class="muted">${esc(r.description)}</span></div><div class="right nowrap">${money(r.retail)}<div class="muted small">On hand ${qf(r.qty_on_hand)}</div></div></div>`).join('') : '<p class="empty">No matching items</p>';
      $$('[data-i]', out).forEach(el => { el.onclick = () => { done = true; closeDialog(); res(rows[Number(el.dataset.i)]); }; });
    };
    inp.oninput = () => { clearTimeout(t); t = setTimeout(() => run().catch(fail), 250); };
    setTimeout(() => inp.focus(), 60);
  });
}
function chooseItem(items, title = 'More than one item matches') {
  return new Promise(res => {
    let done = false;
    openDialog(title, items.map((r, i) => `<div class="list-item" data-i="${i}"><div class="grow"><b>${esc(r.part_number)}</b> <span class="muted">${esc(r.description)}</span></div><div class="nowrap">${money(r.retail)}</div></div>`).join(''),
      { onClose: () => { if (!done) res(null); } });
    $$('[data-i]', dlg).forEach(el => { el.onclick = () => { done = true; closeDialog(); res(items[Number(el.dataset.i)]); }; });
  });
}
function pickCustomer() {
  return new Promise(res => {
    let done = false, t = 0;
    openDialog('Choose a customer', `<input id="cq" placeholder="Search customers" autocomplete="off"><div id="cr" style="margin-top:8px"></div>
      <details style="margin-top:12px"><summary class="btn ghost">New customer</summary><form id="cnew" style="margin-top:10px"><div class="field"><label for="cn1">Name</label><input id="cn1" name="name" required></div><div class="field"><label for="cn2">Phone</label><input id="cn2" name="phone" type="tel"></div><button class="primary">Add customer</button></form></details>`,
      { onClose: () => { if (!done) res(null); } });
    const inp = $('#cq', dlg), out = $('#cr', dlg);
    const run = async () => {
      let qb = sb.from('customers').select('id, name, phone, city').eq('active', true).order('name').limit(40);
      for (const w of words(inp.value)) qb = qb.ilike('name', `%${w}%`);
      const rows = await q(qb);
      out.innerHTML = rows.length ? rows.map((r, i) => `<div class="list-item" data-i="${i}"><div class="grow"><b>${esc(r.name)}</b></div><div class="muted small">${esc(r.phone || r.city || '')}</div></div>`).join('') : '<p class="empty">No matching customers</p>';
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
    openDialog('Add to which work order?', wos.length ? wos.map((w, i) => `<div class="list-item" data-i="${i}"><div class="grow"><b>#${w.id}</b> ${esc(w.customers?.name)}<div class="muted small">${esc(unitLabel(w.units))}</div></div>${pill(w.status)}</div>`).join('') : '<p class="empty">No open work orders</p>',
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
  openDialog(`Receive ${item.part_number}`, `<form id="rf"><p class="muted">On hand now: <b>${qf(item.qty_on_hand)}</b></p>
    <div class="grid2"><div class="field"><label for="rq">Quantity received</label><input id="rq" name="qty" type="number" step="any" min="0" required inputmode="decimal"></div>
    ${isStaff() ? `<div class="field"><label for="rc">Cost each</label><input id="rc" name="cost" inputmode="decimal" value="${cost ?? ''}"></div>` : ''}</div>
    <div class="field"><label for="rn">Note (PO or invoice #)</label><input id="rn" name="note"></div>
    <button class="primary">Receive</button></form>`);
  setTimeout(() => $('#rq', dlg)?.focus(), 60);
  $('#rf', dlg).onsubmit = async e => {
    e.preventDefault();
    const v = fd(e.target);
    await busy(e.submitter, async () => {
      const n = await q(sb.rpc('receive_stock', { p_item_id: item.id, p_qty: num(v.qty), p_unit_cost: isStaff() ? num(v.cost) : null, p_note: blank(v.note) }));
      closeDialog();
      ok(`Received. On hand now ${qf(n)}`);
      if (after) after();
    });
  };
}
function countDialog(item, after) {
  openDialog(`Count ${item.part_number}`, `<form id="kf"><p class="muted">The app thinks there are <b>${qf(item.qty_on_hand)}</b>. Enter what's actually on the shelf.</p>
    <div class="field"><label for="kq">Counted quantity</label><input id="kq" name="qty" type="number" step="any" required inputmode="decimal" value="${Number(item.qty_on_hand)}"></div>
    <div class="field"><label for="kn">Reason</label><input id="kn" name="note" placeholder="Count, damaged, lost…"></div>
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
  const fill = (from) => {
    const c = num(cost.value), r = num(rt.value), m = num(mk.value), g = num(mg.value);
    if (from === 'cost' || from === 'markup') {
      if (c !== null && m !== null) rt.value = r2(c * (1 + m / 100)).toFixed(2);
    } else if (from === 'margin') {
      if (c !== null && g !== null && g < 100) rt.value = r2(c / (1 - g / 100)).toFixed(2);
    }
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
  <div class="field"><label for="pc">Cost (what you pay)</label><input id="pc" name="cost" inputmode="decimal" value="${cost ?? ''}" placeholder="0.00"></div>
  <div class="field"><label for="pm">Markup %</label><input id="pm" name="markup" inputmode="decimal" value="${markup ?? ''}"></div>
  <div class="field"><label for="pr2">Retail (what the customer pays)</label><input id="pr2" name="retail" inputmode="decimal" value="${retail ?? ''}" placeholder="0.00"></div>
  <div class="field"><label for="pg">Margin %</label><input id="pg" name="margin" inputmode="decimal"></div></div>
  <p class="muted small">Change any box and the others update. Markup is on cost; margin is the share of the sale price you keep.</p>`;

/* ---------- sign in ---------- */
async function showLogin(msg = '') {
  state.me = null;
  state.scanHandler = null;
  $('#hdr').hidden = true;
  let setup = false;
  try { setup = await q(sb.rpc('setup_needed')); } catch { /* offline or blocked */ }
  main.innerHTML = `<div class="login"><div class="brand"><i></i>${esc(CFG.shopName)}</div>
    ${msg ? `<div class="card miss">${esc(msg)}</div>` : ''}
    <div id="lg" ${setup ? 'hidden' : ''}><h1>Sign in</h1><form id="lf2">
      <div class="field"><label for="lu">Username</label><input id="lu" name="u" autocomplete="username" autocapitalize="none" spellcheck="false" required></div>
      <div class="field"><label for="lp">Password</label><input id="lp" name="p" type="password" autocomplete="current-password" required></div>
      <button class="primary" style="width:100%">Sign in</button></form>
      ${setup ? '<p><button class="ghost" id="tosetup">First-time setup</button></p>' : ''}</div>
    <div id="su" ${setup ? '' : 'hidden'}><h1>First-time setup</h1><p class="muted">Create the owner's admin login. You'll need the setup code you were given.</p><form id="sf">
      <div class="field"><label for="sc">Setup code</label><input id="sc" name="code" autocapitalize="characters" spellcheck="false" required></div>
      <div class="field"><label for="sn">Your name</label><input id="sn" name="name" required></div>
      <div class="field"><label for="sun">Pick a username</label><input id="sun" name="u" autocapitalize="none" spellcheck="false" required placeholder="caleb"></div>
      <div class="field"><label for="sp">Pick a password (8+ characters)</label><input id="sp" name="p" type="password" autocomplete="new-password" minlength="8" required></div>
      <button class="primary" style="width:100%">Create admin login</button></form>
      <p><button class="ghost" id="tologin">I already have a login</button></p></div></div>`;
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
  await loadLookups();
  renderShell();
  route();
}
async function loadLookups() {
  const [people, vendors] = await Promise.all([
    q(sb.from('profiles').select('id, full_name, username, role, active').order('full_name')),
    q(sb.from('vendors').select('id, name').order('name')),
  ]);
  state.people = people;
  state.vendors = vendors;
}
function renderShell() {
  $('#hdr').hidden = false;
  $('#shopname').textContent = CFG.shopName;
  $('#who').innerHTML = `${esc(state.me.full_name)} <span>· ${esc(ROLE[state.me.role])}</span>`;
  const links = [['scan', 'Scan'], ['inventory', 'Inventory'], ['workorders', 'Work orders'], ['customers', 'Customers']];
  if (isAdmin()) links.push(['employees', 'Employees']);
  if (isStaff()) links.push(['import', 'Import']);
  links.push(['account', 'Account']);
  $('#nav').innerHTML = links.map(([r, t]) => `<a href="#${r}" data-r="${r}">${t}</a>`).join('');
}

/* ---------- router ---------- */
let routeToken = 0;
const navGroup = n => ({ item: 'inventory', 'new-item': 'inventory', wo: 'workorders', 'new-wo': 'workorders', customer: 'customers' }[n] || n);
const live = t => t === routeToken;
async function route() {
  if (!state.me) return;
  state.scanHandler = null;
  if (dlg.open) closeDialog();
  const h = decodeURIComponent(location.hash.slice(1)) || 'scan';
  const m = h.match(/^(.*?)(?:-(\d+))?$/);
  let name = m[1], id = m[2] ? Number(m[2]) : null;
  if (!ROUTES[name] || (name === 'employees' && !isAdmin()) || ((name === 'import' || name === 'new-item') && !isStaff())) { name = 'scan'; id = null; }
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === navGroup(name)));
  const token = ++routeToken;
  main.innerHTML = '<p class="muted">Loading…</p>';
  window.scrollTo(0, 0);
  try { await ROUTES[name](id, token); }
  catch (e) {
    console.error(e);
    if (live(token)) main.innerHTML = `<div class="card"><h2>Something went wrong</h2><p>${esc(friendly(e))}</p><button id="rl">Try again</button></div>`;
    const rl = $('#rl'); if (rl) rl.onclick = route;
  }
}
window.addEventListener('hashchange', route);

/* ---------- Scan ---------- */
async function viewScan(_, token) {
  const wos = await q(sb.from('work_orders').select('id, customers(name), units(unit_number)').in('status', OPEN).order('id', { ascending: false }).limit(200));
  if (!live(token)) return;
  const mode = store.get('scanMode', 'price');
  const woSel = store.get('scanWo', '');
  main.innerHTML = `<div class="bar"><h1>Scan</h1></div>
  <div class="card">
    <div class="tabs" id="modes"><button data-m="price" class="${mode === 'price' ? 'on' : ''}">Price check</button><button data-m="wo" class="${mode === 'wo' ? 'on' : ''}">Add to work order</button></div>
    <div id="wopick" class="field" ${mode === 'wo' ? '' : 'hidden'}><label for="wosel">Work order</label><select id="wosel"><option value="">Choose an open work order…</option>
      ${wos.map(w => `<option value="${w.id}" ${String(w.id) === String(woSel) ? 'selected' : ''}>#${w.id} · ${esc(w.customers?.name)}${w.units?.unit_number ? ' · Unit ' + esc(w.units.unit_number) : ''}</option>`).join('')}</select></div>
    <form id="scanf" class="scanbox"><input id="code" placeholder="Scan or type a barcode or part #" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search"><button class="primary">Look up</button><button type="button" id="cambtn">Camera</button></form>
    <p class="muted small" style="margin:10px 0 0">A Bluetooth or USB scanner works on any screen. On a work order, scans go straight onto that work order.</p>
  </div><div id="result"></div>`;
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
  box.innerHTML = '<p class="muted">Looking up…</p>';
  const items = await q(sb.rpc('find_item', { p_code: code }));
  let item = items.length === 1 ? items[0] : items.length > 1 ? await chooseItem(items) : null;
  if (!items.length) { renderMiss(box, code); return; }
  if (!item) { box.innerHTML = ''; return; }
  let note = '';
  if (store.get('scanMode', 'price') === 'wo') {
    const woId = Number($('#wosel')?.value);
    if (!woId) toast('Pick a work order first, then scan again', 'err');
    else {
      await addItemToWO(woId, item);
      note = `<p class="pill s-complete" style="margin:0 0 10px">Added 1 to work order #${woId}</p>`;
      item = (await q(sb.from('items').select('*').eq('id', item.id).single()));
    }
  }
  await renderItemCard(box, item, note);
}
async function renderItemCard(box, item, note = '') {
  let cost = null;
  if (isStaff()) cost = (await q(sb.from('item_costs').select('cost').eq('item_id', item.id).maybeSingle()))?.cost ?? null;
  const margin = cost !== null && Number(item.retail) > 0 ? (item.retail - cost) / item.retail * 100 : null;
  box.innerHTML = `<div class="card hit">${note}
    <div class="row" style="justify-content:space-between;align-items:flex-start">
      <div style="flex:1 1 260px"><div class="muted">${esc(item.part_number)}${item.bin ? ' · Bin ' + esc(item.bin) : ''}${item.active ? '' : ' · <b>Inactive</b>'}</div><h2 style="margin-top:4px">${esc(item.description || item.part_number)}</h2></div>
      <div class="right"><div class="price">${money(item.retail)}</div>${cost !== null ? `<div class="muted small">Cost ${money(cost)} · Margin ${pct(margin)}</div>` : ''}</div></div>
    <div class="stats" style="margin-top:12px"><div class="stat"><span class="muted small">On hand</span><b class="${item.qty_on_hand < 0 ? 'neg' : item.low_stock ? 'low' : ''}">${qf(item.qty_on_hand)}</b></div>
      ${Number(item.reorder_point) > 0 ? `<div class="stat"><span class="muted small">Reorder at</span><b>${qf(item.reorder_point)}</b></div>` : ''}</div>
    <div class="row"><a class="btn" href="#item-${item.id}">Open item</a><button data-a="label">Print label</button><button data-a="recv">Receive</button><button data-a="wo">Add to work order</button></div></div>`;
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
  box.innerHTML = `<div class="card miss"><h2>No item has “${esc(code)}”</h2><p class="muted">If this is a factory barcode, link it to the item once and it will scan from then on.</p>
    <div class="row"><button class="primary" data-a="link">Link to an existing item</button>${isStaff() ? '<button data-a="new">Create a new item</button>' : ''}</div></div>`;
  $('[data-a=link]', box).onclick = guard(async () => {
    const item = await pickItem(`Link “${code}” to…`);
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
  main.innerHTML = `<div class="bar"><h1>Inventory</h1>${isStaff() ? '<a class="btn primary" href="#new-item">Add item</a>' : ''}</div>
    <div class="stats"><div class="stat card" style="margin:0"><span class="muted small">Active items</span><b>${qf(total.count)}</b></div>
      <div class="stat card" style="margin:0"><span class="muted small">At or below reorder point</span><b class="${low.count ? 'low' : ''}">${qf(low.count)}</b></div>
      <div class="stat card" style="margin:0"><span class="muted small">Below zero (check counts)</span><b class="${neg.count ? 'neg' : ''}">${qf(neg.count)}</b></div></div>
    <div class="card"><div class="row"><input id="iq" placeholder="Search part #, description, or scan a barcode" value="${esc(f.q)}" autocomplete="off" spellcheck="false" style="flex:1 1 260px">
      <label class="check"><input type="checkbox" id="ilow" ${f.low ? 'checked' : ''}> Low stock only</label>
      <label class="check"><input type="checkbox" id="iin" ${f.inactive ? 'checked' : ''}> Include inactive</label></div></div>
    <div id="ilist"><p class="muted">Loading…</p></div>`;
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
    $('#ilist').innerHTML = rows.length ? `<div class="card" style="padding:0 6px"><table class="stack"><thead><tr><th>Part #</th><th>Description</th><th>Bin</th><th class="right">On hand</th><th class="right">Retail</th>${staff ? '<th class="right">Cost</th><th class="right">Margin</th>' : ''}</tr></thead><tbody>
      ${rows.map(r => {
        const c = r.item_costs?.cost ?? null;
        const mg = c !== null && Number(r.retail) > 0 ? (r.retail - c) / r.retail * 100 : null;
        return `<tr class="click" data-id="${r.id}"><td><b>${esc(r.part_number)}</b>${r.active === false ? ' <span class="pill">Inactive</span>' : ''}</td><td>${esc(r.description)}</td><td>${esc(r.bin || '')}</td>
          <td class="right ${r.qty_on_hand < 0 ? 'neg' : r.low_stock ? 'low' : ''}">${qf(r.qty_on_hand)}</td><td class="right">${money(r.retail)}</td>
          ${staff ? `<td class="right">${c === null ? '' : money(c)}</td><td class="right">${pct(mg)}</td>` : ''}</tr>`;
      }).join('')}</tbody></table></div>
      <p class="muted small">${count > rows.length ? `Showing ${rows.length} of ${qf(count)}. Search to narrow it down.` : `${rows.length} item${rows.length === 1 ? '' : 's'}`}</p>`
      : `<div class="card empty">${text || filt.low ? 'No items match.' : 'No items yet. Add one, or bring in your QuickBooks item list from the Import tab.'}</div>`;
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
  if (!item) { main.innerHTML = '<div class="card">That item wasn’t found. <a href="#inventory">Back to inventory</a></div>'; return; }
  const cost = item.item_costs?.cost ?? null;
  const margin = cost !== null && Number(item.retail) > 0 ? (item.retail - cost) / item.retail * 100 : null;
  const tabs = [['details', 'Details'], ...(staff ? [['pricing', 'Cost & retail']] : []), ['barcodes', 'Barcodes'], ...(staff ? [['history', 'Stock history']] : []), ['used', 'Used on']];
  let tab = store.get('itemTab', 'details');
  if (!tabs.some(x => x[0] === tab)) tab = 'details';
  main.innerHTML = `<div class="bar"><h1>${esc(item.part_number)}</h1>
      <button data-a="label">Print labels</button><button data-a="recv">Receive</button>${staff ? '<button data-a="count">Count</button>' : ''}<button data-a="wo">Add to work order</button></div>
    <p class="muted" style="margin-top:-8px">${esc(item.description)}${item.active ? '' : ' · <b>Inactive</b>'}</p>
    <div class="stats">
      <div class="stat card" style="margin:0"><span class="muted small">On hand</span><b class="${item.qty_on_hand < 0 ? 'neg' : item.low_stock ? 'low' : ''}">${qf(item.qty_on_hand)}</b></div>
      <div class="stat card" style="margin:0"><span class="muted small">Retail</span><b>${money(item.retail)}</b></div>
      ${staff ? `<div class="stat card" style="margin:0"><span class="muted small">Cost</span><b>${cost === null ? '—' : money(cost)}</b></div><div class="stat card" style="margin:0"><span class="muted small">Margin</span><b>${pct(margin)}</b></div>` : ''}
      <div class="stat card" style="margin:0"><span class="muted small">Bin</span><b>${esc(item.bin || '—')}</b></div></div>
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
    pane.innerHTML = '<p class="muted">Loading…</p>';
    await ITEM_PANES[k](pane, item, reload);
  };
  $$('#itabs button').forEach(b => { b.onclick = () => show(b.dataset.t).catch(fail); });
  await show(tab);
}
const ITEM_PANES = {
  async details(pane, item, reload) {
    const staff = isStaff();
    const dis = staff ? '' : 'disabled';
    pane.innerHTML = `<form class="card" id="idf">${vendorList()}
      <div class="grid2"><div class="field"><label for="d1">Part number</label><input id="d1" name="part_number" value="${esc(item.part_number)}" required ${dis}></div>
      <div class="field"><label for="d2">Description</label><input id="d2" name="description" value="${esc(item.description)}" ${dis}></div>
      <div class="field"><label for="d3">Category</label><input id="d3" name="category" value="${esc(item.category || '')}" ${dis}></div>
      <div class="field"><label for="d4">Bin / location</label><input id="d4" name="bin" value="${esc(item.bin || '')}" ${dis}></div>
      <div class="field"><label for="d5">Vendor</label><input id="d5" name="vendor" list="vendors" value="${esc(item.vendors?.name || '')}" ${dis}></div>
      <div class="field"><label for="d6">Reorder when on hand is at or below</label><input id="d6" name="reorder_point" inputmode="decimal" value="${Number(item.reorder_point) || ''}" ${dis}></div></div>
      <div class="field"><label for="d7">Notes</label><textarea id="d7" name="notes" ${dis}>${esc(item.notes || '')}</textarea></div>
      <label class="check"><input type="checkbox" name="taxable" ${item.taxable ? 'checked' : ''} ${dis}> Charge sales tax on this part</label>
      <label class="check"><input type="checkbox" name="active" ${item.active ? 'checked' : ''} ${dis}> Active (uncheck to hide it from searches)</label>
      ${staff ? '<div class="row" style="margin-top:10px"><button class="primary">Save details</button></div>' : '<p class="muted small">Only admin or office can edit items.</p>'}</form>`;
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
        ok('Saved');
        reload();
      });
    };
  },
  async pricing(pane, item, reload) {
    const cost = item.item_costs?.cost ?? null;
    pane.innerHTML = `<form class="card" id="ipf"><h3>Cost and retail</h3>${pricingFields(cost !== null ? Number(cost).toFixed(2) : '', Number(item.retail).toFixed(2), '')}
      <div class="row"><button class="primary">Save pricing</button></div></form>`;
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
    pane.innerHTML = `<div class="card"><table><thead><tr><th>Barcode</th><th>Type</th><th></th></tr></thead><tbody>
      ${codes.map((c, i) => `<tr><td><b>${esc(c.barcode)}</b></td><td>${c.kind === 'shop' ? 'Shop code (made by the app)' : 'Factory'}</td><td class="right">${c.kind === 'factory' && isStaff() ? `<button class="danger" data-del="${i}">Remove</button>` : ''}</td></tr>`).join('')}
      </tbody></table>
      <h3 style="margin-top:16px">Add a factory barcode</h3><form id="bf" class="scanbox"><input name="code" placeholder="Scan or type the box barcode" autocomplete="off" spellcheck="false"><button class="primary">Add</button><button type="button" id="bcam">Camera</button></form></div>`;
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
        if (!await confirmBox('Remove barcode', `Remove ${c.barcode} from this item?`, 'Remove', true)) return;
        await q(sb.from('item_barcodes').delete().eq('barcode', c.barcode));
        ITEM_PANES.barcodes(pane, item, reload).catch(fail);
      });
    });
    state.scanHandler = code => add(code).catch(fail);
  },
  async history(pane, item) {
    const rows = await q(sb.from('inventory_txns').select('*').eq('item_id', item.id).order('created_at', { ascending: false }).limit(100));
    pane.innerHTML = rows.length ? `<div class="card" style="padding:0 6px"><table class="stack"><thead><tr><th>When</th><th>What</th><th class="right">Qty</th><th class="right">Cost each</th><th>Work order</th><th>By</th><th>Note</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td class="nowrap">${fmtWhen(r.created_at)}</td><td>${TXN[r.kind] || r.kind}</td><td class="right ${r.qty < 0 ? 'neg' : ''}">${r.qty > 0 ? '+' : ''}${qf(r.qty)}</td><td class="right">${r.unit_cost === null ? '' : money(r.unit_cost)}</td>
        <td>${r.work_order_id ? `<a href="#wo-${r.work_order_id}">#${r.work_order_id}</a>` : ''}</td><td>${esc(personName(r.created_by))}</td><td>${esc(r.note || '')}</td></tr>`).join('')}
      </tbody></table></div><p class="muted small">Every change to the quantity is listed here. Showing the last 100.</p>` : '<div class="card empty">No stock movement yet.</div>';
  },
  async used(pane, item) {
    const rows = await q(sb.from('wo_parts').select('qty, unit_price, created_at, work_orders(id, status, customers(name))').eq('item_id', item.id).order('created_at', { ascending: false }).limit(50));
    pane.innerHTML = rows.length ? `<div class="card" style="padding:0 6px"><table class="stack"><thead><tr><th>Work order</th><th>Customer</th><th>Status</th><th class="right">Qty</th><th class="right">Price</th><th>Added</th></tr></thead><tbody>
      ${rows.map(r => `<tr class="click" data-wo="${r.work_orders?.id}"><td><b>#${r.work_orders?.id}</b></td><td>${esc(r.work_orders?.customers?.name)}</td><td>${pill(r.work_orders?.status)}</td><td class="right">${qf(r.qty)}</td><td class="right">${money(r.unit_price)}</td><td class="nowrap">${fmtDate(r.created_at)}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="card empty">Not used on any work orders yet.</div>';
    $$('tr[data-wo]', pane).forEach(tr => { tr.onclick = () => { location.hash = 'wo-' + tr.dataset.wo; }; });
  },
};

async function viewNewItem(_, token) {
  if (!live(token)) return;
  const code = state.pendingBarcode;
  state.pendingBarcode = null;
  const mk = store.get('defaultMarkup', 40);
  main.innerHTML = `<div class="bar"><h1>Add item</h1></div><form id="nf">${vendorList()}
    <div class="card"><h3>The part</h3><div class="grid2">
      <div class="field"><label for="n1">Part number</label><input id="n1" name="part_number" required autocapitalize="characters" spellcheck="false"></div>
      <div class="field"><label for="n2">Description</label><input id="n2" name="description"></div>
      <div class="field"><label for="n3">Category</label><input id="n3" name="category"></div>
      <div class="field"><label for="n4">Bin / location</label><input id="n4" name="bin"></div>
      <div class="field"><label for="n5">Vendor</label><input id="n5" name="vendor" list="vendors"></div>
      <div class="field"><label for="n6">Factory barcode (if the box has one)</label><div class="row" style="flex-wrap:nowrap"><input id="n6" name="barcode" value="${esc(code || '')}" spellcheck="false"><button type="button" id="ncam">Camera</button></div></div></div>
      <label class="check"><input type="checkbox" name="taxable" checked> Charge sales tax on this part</label></div>
    <div class="card"><h3>Cost and retail</h3>${pricingFields('', '', mk)}</div>
    <div class="card"><h3>Stock</h3><div class="grid2">
      <div class="field"><label for="n7">Quantity on hand now</label><input id="n7" name="qty" type="number" step="any" min="0" inputmode="decimal" placeholder="0"></div>
      <div class="field"><label for="n8">Reorder when on hand is at or below</label><input id="n8" name="reorder_point" inputmode="decimal" placeholder="0"></div></div></div>
    <div class="row"><button class="primary" name="go" value="open">Save item</button><button name="go" value="label">Save and print labels</button><button name="go" value="another">Save and add another</button></div></form>
    <p class="muted small">The app gives every item its own shop barcode automatically. A factory barcode is extra, so both will scan.</p>`;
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
  const f = store.get('woFilter', { tab: 'open', q: '', mine: false });
  if (!live(token)) return;
  main.innerHTML = `<div class="bar"><h1>Work orders</h1><a class="btn primary" href="#new-wo">New work order</a></div>
    <div class="tabs" id="wtabs">${[['open', 'Open'], ['complete', 'Complete'], ['invoiced', 'Invoiced'], ['all', 'All']].map(([k, v]) => `<button data-t="${k}" class="${k === f.tab ? 'on' : ''}">${v}</button>`).join('')}</div>
    <div class="card"><div class="row"><input id="wq" placeholder="Search WO # or customer" value="${esc(f.q)}" autocomplete="off" style="flex:1 1 240px">
      <label class="check"><input type="checkbox" id="wmine" ${f.mine ? 'checked' : ''}> Assigned to me</label></div></div><div id="wlist"><p class="muted">Loading…</p></div>`;
  let t = 0;
  const load = async () => {
    const tab = $('#wtabs .on').dataset.t, text = $('#wq').value.trim(), mine = $('#wmine').checked;
    store.set('woFilter', { tab, q: text, mine });
    const byName = text && !/^\d+$/.test(text);
    let qb = sb.from('work_orders').select(`id, status, scheduled_date, assigned_to, created_at, complaint, customers${byName ? '!inner' : ''}(name), units(unit_number, year, make, model), wo_parts(qty, unit_price)`);
    if (tab === 'open') qb = qb.in('status', OPEN); else if (tab !== 'all') qb = qb.eq('status', tab);
    if (/^\d+$/.test(text)) qb = qb.eq('id', Number(text));
    else for (const w of words(text)) qb = qb.ilike('customers.name', `%${w}%`);
    if (mine) qb = qb.eq('assigned_to', state.me.id);
    const rows = await q(qb.order('id', { ascending: false }).limit(200));
    if (!live(token)) return;
    $('#wlist').innerHTML = rows.length ? `<div class="card" style="padding:0 6px"><table class="stack"><thead><tr><th>WO #</th><th>Customer</th><th>Unit</th><th>Complaint</th><th>Status</th><th>Tech</th><th>Scheduled</th><th class="right">Parts</th></tr></thead><tbody>
      ${rows.map(w => `<tr class="click" data-id="${w.id}"><td><b>#${w.id}</b></td><td>${esc(w.customers?.name)}</td><td>${esc(unitLabel(w.units))}</td><td>${esc((w.complaint || '').slice(0, 80))}</td><td>${pill(w.status)}</td><td>${esc(personName(w.assigned_to))}</td><td class="nowrap">${fmtDate(w.scheduled_date)}</td>
        <td class="right">${money(w.wo_parts.reduce((s, p) => s + p.qty * p.unit_price, 0))}</td></tr>`).join('')}</tbody></table></div>`
      : '<div class="card empty">No work orders here.</div>';
    $$('#wlist tr[data-id]').forEach(tr => { tr.onclick = () => { location.hash = 'wo-' + tr.dataset.id; }; });
  };
  $$('#wtabs button').forEach(b => { b.onclick = () => { $$('#wtabs button').forEach(x => x.classList.toggle('on', x === b)); load().catch(fail); }; });
  $('#wq').oninput = () => { clearTimeout(t); t = setTimeout(() => load().catch(fail), 300); };
  $('#wmine').onchange = () => load().catch(fail);
  await load();
}

async function viewNewWO(customerId, token) {
  let customer = null;
  if (customerId) customer = await q(sb.from('customers').select('id, name').eq('id', customerId).maybeSingle());
  if (!live(token)) return;
  const techs = state.people.filter(p => p.active);
  main.innerHTML = `<div class="bar"><h1>New work order</h1></div><form id="wf" class="card">
    <div class="field"><label>Customer</label><div class="row"><b id="cname">${customer ? esc(customer.name) : 'None chosen'}</b><button type="button" id="cpick">${customer ? 'Change' : 'Choose customer'}</button></div></div>
    <div class="field"><label for="wunit">Unit</label><div class="row" style="flex-wrap:nowrap"><select id="wunit" name="unit_id"><option value="">No unit</option></select><button type="button" id="uadd">New unit</button></div></div>
    <div class="field"><label for="wc">Complaint (what the customer says is wrong)</label><textarea id="wc" name="complaint"></textarea></div>
    <div class="grid3"><div class="field"><label for="wa">Tech</label><select id="wa" name="assigned_to"><option value="">Unassigned</option>${techs.map(p => `<option value="${p.id}">${esc(p.full_name)}</option>`).join('')}</select></div>
      <div class="field"><label for="wd">Scheduled date</label><input id="wd" name="scheduled_date" type="date"></div>
      <div class="field"><label for="wp">PO #</label><input id="wp" name="po_number"></div>
      <div class="field"><label for="wm">Mileage</label><input id="wm" name="mileage" inputmode="numeric"></div>
      <div class="field"><label for="wh">Engine hours</label><input id="wh" name="engine_hours" inputmode="decimal"></div></div>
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
      }).select('id').single());
      ok(`Work order #${wo.id} created`);
      location.hash = 'wo-' + wo.id;
    });
  };
}

async function viewWO(id, token) {
  const [wo, parts] = await Promise.all([
    q(sb.from('work_orders').select('*, customers(id, name, phone, terms, tax_exempt), units(*)').eq('id', id).maybeSingle()),
    q(sb.from('wo_parts').select('*').eq('work_order_id', id).order('id')),
  ]);
  if (!live(token)) return;
  if (!wo) { main.innerHTML = '<div class="card">That work order wasn’t found. <a href="#workorders">Back to work orders</a></div>'; return; }
  const staff = isStaff();
  const locked = wo.status === 'invoiced' && !staff;
  const dis = locked ? 'disabled' : '';
  const techs = state.people.filter(p => p.active || p.id === wo.assigned_to);
  main.innerHTML = `<div class="bar"><h1>Work order #${wo.id}</h1>
      <select id="wst" style="width:auto" ${dis}>${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === wo.status ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <button id="wprint">Print</button>${staff ? '<button class="danger" id="wdel">Delete</button>' : ''}</div>
    ${wo.status === 'invoiced' ? '<div class="card miss">This work order is invoiced and locked. Admin and office can still make changes.</div>' : ''}
    <div class="grid2">
      <div class="card"><h3><a href="#customer-${wo.customers.id}">${esc(wo.customers.name)}</a></h3>
        <p class="muted" style="margin:0">${esc(wo.customers.phone || '')}${wo.customers.terms ? ' · Terms ' + esc(wo.customers.terms) : ''}${wo.customers.tax_exempt ? ' · Tax exempt' : ''}</p>
        <p style="margin:10px 0 0"><b>${esc(unitLabel(wo.units) || 'No unit')}</b>${wo.units?.vin ? `<br><span class="muted small">VIN ${esc(wo.units.vin)}</span>` : ''}</p></div>
      <form class="card" id="wdf"><div class="grid2">
        <div class="field"><label for="e1">Tech</label><select id="e1" name="assigned_to" ${dis}><option value="">Unassigned</option>${techs.map(p => `<option value="${p.id}" ${p.id === wo.assigned_to ? 'selected' : ''}>${esc(p.full_name)}</option>`).join('')}</select></div>
        <div class="field"><label for="e2">Scheduled</label><input id="e2" type="date" name="scheduled_date" value="${esc(wo.scheduled_date || '')}" ${dis}></div>
        <div class="field"><label for="e3">PO #</label><input id="e3" name="po_number" value="${esc(wo.po_number || '')}" ${dis}></div>
        <div class="field"><label for="e4">Mileage</label><input id="e4" name="mileage" inputmode="numeric" value="${wo.mileage ?? ''}" ${dis}></div>
        <div class="field"><label for="e5">Engine hours</label><input id="e5" name="engine_hours" inputmode="decimal" value="${wo.engine_hours ?? ''}" ${dis}></div></div></form></div>
    <div class="card"><h3>Parts</h3>
      ${locked ? '' : `<form id="wpf" class="scanbox"><input id="wpc" placeholder="Scan or type barcode / part #" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"><button class="primary">Add</button><button type="button" id="wpcam">Camera</button></form>
      <div class="row" style="margin:10px 0"><button id="wpsearch">Search parts</button><button id="wpns">Non-stock part</button></div>`}
      <div id="wparts"></div></div>
    <form class="card" id="w3c">
      <div class="field"><label for="c1">Complaint</label><textarea id="c1" name="complaint" ${dis}>${esc(wo.complaint || '')}</textarea></div>
      <div class="field"><label for="c2">Cause</label><textarea id="c2" name="cause" ${dis}>${esc(wo.cause || '')}</textarea></div>
      <div class="field"><label for="c3">Correction</label><textarea id="c3" name="correction" ${dis}>${esc(wo.correction || '')}</textarea></div>
      <div class="field"><label for="c4">Notes</label><textarea id="c4" name="notes" ${dis}>${esc(wo.notes || '')}</textarea></div>
      <p class="muted small" style="margin:0">Changes save on their own when you leave a box.</p></form>
    <div class="card"><h3>Labor</h3><p class="muted" style="margin:0">Labor lines and the job clock come with the time-clock update.</p></div>`;

  const saveField = async (patch) => { await q(sb.from('work_orders').update(patch).eq('id', id)); toast('Saved'); };
  $('#wst').onchange = guard(async e => {
    const v = e.target.value;
    if (v === 'invoiced' && !await confirmBox('Mark invoiced?', 'Invoiced work orders are locked for techs. Admin and office can still edit.', 'Mark invoiced')) { e.target.value = wo.status; return; }
    await saveField({ status: v });
    wo.status = v;
  });
  $$('#wdf [name], #w3c [name]').forEach(el => {
    el.onchange = guard(async () => {
      const n = el.name, raw = el.value;
      const val = (n === 'mileage' || n === 'engine_hours') ? num(raw) : blank(raw);
      await saveField({ [n]: val });
    });
  });
  $('#wprint').onclick = () => printWO(wo, parts);
  const wdel = $('#wdel');
  if (wdel) wdel.onclick = guard(async () => {
    if (!await confirmBox('Delete work order', `Delete work order #${id}? Parts on it go back into stock.`, 'Delete', true)) return;
    await q(sb.from('work_orders').delete().eq('id', id));
    ok(`Work order #${id} deleted`);
    location.hash = 'workorders';
  });

  const renderParts = () => {
    const box = $('#wparts');
    const total = parts.reduce((s, p) => s + p.qty * p.unit_price, 0);
    const taxable = parts.filter(p => p.taxable).reduce((s, p) => s + p.qty * p.unit_price, 0);
    box.innerHTML = parts.length ? `<table class="stack"><thead><tr><th>Part #</th><th>Description</th><th>Qty</th><th class="right">Price</th><th class="right">Total</th><th></th></tr></thead><tbody>
      ${parts.map((p, i) => `<tr><td><b>${esc(p.part_number || '')}</b>${p.item_id ? '' : ' <span class="pill">Non-stock</span>'}</td><td>${esc(p.description)}</td>
        <td><span class="qtybox"><button data-dec="${i}" ${dis} aria-label="Less">−</button><input data-q="${i}" value="${qf(p.qty)}" inputmode="decimal" ${dis}><button data-inc="${i}" ${dis} aria-label="More">+</button></span></td>
        <td class="right">${staff && !locked ? `<input data-p="${i}" value="${Number(p.unit_price).toFixed(2)}" inputmode="decimal" style="width:100px;text-align:right">` : money(p.unit_price)}</td>
        <td class="right">${money(p.qty * p.unit_price)}</td><td class="right">${locked ? '' : `<button class="danger" data-rm="${i}">Remove</button>`}</td></tr>`).join('')}</tbody></table>
      <div class="tot"><span class="muted">Taxable ${money(taxable)}</span><span>Parts total <b>${money(total)}</b></span></div>` : '<p class="empty">No parts yet. Scan a barcode to add one.</p>';
    const setQty = async (i, n) => {
      const p = parts[i];
      if (!(n > 0)) { toast('Quantity must be more than zero. Use Remove to take it off.', 'err'); renderParts(); return; }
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
}
function nonStockDialog(woId, after) {
  openDialog('Non-stock part', `<form id="nsf"><p class="muted">For a special-order or one-off part that isn't in inventory.</p>
    <div class="grid2"><div class="field"><label for="s1">Part #</label><input id="s1" name="part_number"></div><div class="field"><label for="s2">Description</label><input id="s2" name="description" required></div>
    <div class="field"><label for="s3">Qty</label><input id="s3" name="qty" inputmode="decimal" value="1" required></div><div class="field"><label for="s4">Price each</label><input id="s4" name="price" inputmode="decimal" required></div></div>
    <label class="check"><input type="checkbox" name="taxable" checked> Taxable</label><button class="primary">Add to work order</button></form>`);
  $('#nsf', dlg).onsubmit = async e => {
    e.preventDefault();
    const f = e.target, v = fd(f), qn = num(v.qty), pr = num(v.price);
    if (!(qn > 0) || pr === null || pr < 0) { toast('Enter a quantity and a price', 'err'); return; }
    await busy(e.submitter, async () => {
      await q(sb.from('wo_parts').insert({ work_order_id: woId, part_number: blank(v.part_number), description: v.description, qty: qn, unit_price: r2(pr), taxable: f.taxable.checked }));
      closeDialog();
      ok('Added');
      after();
    });
  };
}
function printWO(wo, parts) {
  const total = parts.reduce((s, p) => s + p.qty * p.unit_price, 0);
  $('#print-area').innerHTML = `<style>@page{size:letter;margin:0.5in}#print-area{font:11pt/1.4 Figtree,Arial,sans-serif;color:#000}#print-area table{width:100%;border-collapse:collapse;margin-top:12px}#print-area th,#print-area td{border-bottom:1px solid #999;padding:4px 6px;text-align:left}#print-area .r{text-align:right}#print-area h1{font-size:20pt;margin:0}</style>
    <div style="display:flex;justify-content:space-between"><div><h1>${esc(CFG.shopName)}</h1></div><div style="text-align:right"><h1>Work order #${wo.id}</h1>${pillText(wo.status)}<br>${fmtDate(wo.created_at)}</div></div>
    <p><b>${esc(wo.customers.name)}</b> ${esc(wo.customers.phone || '')}<br>${esc(unitLabel(wo.units))}${wo.units?.vin ? ' · VIN ' + esc(wo.units.vin) : ''}${wo.mileage ? ' · ' + qf(wo.mileage) + ' mi' : ''}${wo.engine_hours ? ' · ' + qf(wo.engine_hours) + ' hrs' : ''}${wo.po_number ? '<br>PO ' + esc(wo.po_number) : ''}</p>
    <p><b>Complaint:</b> ${esc(wo.complaint || '')}<br><b>Cause:</b> ${esc(wo.cause || '')}<br><b>Correction:</b> ${esc(wo.correction || '')}</p>
    <table><thead><tr><th>Part #</th><th>Description</th><th class="r">Qty</th><th class="r">Price</th><th class="r">Total</th></tr></thead><tbody>
    ${parts.map(p => `<tr><td>${esc(p.part_number || '')}</td><td>${esc(p.description)}</td><td class="r">${qf(p.qty)}</td><td class="r">${money(p.unit_price)}</td><td class="r">${money(p.qty * p.unit_price)}</td></tr>`).join('')}
    <tr><td colspan="4" class="r"><b>Parts total</b></td><td class="r"><b>${money(total)}</b></td></tr></tbody></table>`;
  setTimeout(() => window.print(), 150);
}
const pillText = s => esc(STATUS[s] || s);

/* ---------- Customers ---------- */
async function viewCustomers(_, token) {
  if (!live(token)) return;
  const f = store.get('custQ', '');
  main.innerHTML = `<div class="bar"><h1>Customers</h1><button class="primary" id="cadd">Add customer</button></div>
    <div class="card"><input id="cq2" placeholder="Search customers" value="${esc(f)}" autocomplete="off"></div><div id="clist"><p class="muted">Loading…</p></div>`;
  let t = 0;
  const load = async () => {
    const text = $('#cq2').value.trim();
    store.set('custQ', text);
    let qb = sb.from('customers').select('id, name, contact_name, phone, city, state, terms, active').order('name').limit(300);
    for (const w of words(text)) qb = qb.ilike('name', `%${w}%`);
    const rows = await q(qb);
    if (!live(token)) return;
    $('#clist').innerHTML = rows.length ? `<div class="card" style="padding:0 6px"><table class="stack"><thead><tr><th>Name</th><th>Contact</th><th>Phone</th><th>City</th><th>Terms</th></tr></thead><tbody>
      ${rows.map(c => `<tr class="click" data-id="${c.id}"><td><b>${esc(c.name)}</b>${c.active ? '' : ' <span class="pill">Inactive</span>'}</td><td>${esc(c.contact_name || '')}</td><td>${esc(c.phone || '')}</td><td>${esc([c.city, c.state].filter(Boolean).join(', '))}</td><td>${esc(c.terms || '')}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="card empty">${text ? 'No customers match.' : 'No customers yet. Add one, or bring in your QuickBooks customer list from the Import tab.'}</div>`;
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
    <div class="field"><label for="f5">Street address</label><input id="f5" name="address" value="${esc(c.address || '')}"></div>
    <div class="field"><label for="f6">City</label><input id="f6" name="city" value="${esc(c.city || '')}"></div>
    <div class="field"><label for="f7">State</label><input id="f7" name="state" value="${esc(c.state || '')}"></div>
    <div class="field"><label for="f8">ZIP</label><input id="f8" name="zip" inputmode="numeric" value="${esc(c.zip || '')}"></div>
    <div class="field"><label for="f9">Terms</label><input id="f9" name="terms" list="termlist" value="${esc(c.terms || '')}"><datalist id="termlist"><option value="Due on receipt"><option value="Net 15"><option value="Net 30"><option value="COD"></datalist></div></div>
    <div class="field"><label for="f10">Notes</label><textarea id="f10" name="notes">${esc(c.notes || '')}</textarea></div>
    <label class="check"><input type="checkbox" name="tax_exempt" ${c.tax_exempt ? 'checked' : ''}> Tax exempt</label>`;
}
const customerRow = (f) => { const v = fd(f); return { name: v.name, contact_name: blank(v.contact_name), phone: blank(v.phone), email: blank(v.email), address: blank(v.address), city: blank(v.city), state: blank(v.state), zip: blank(v.zip), terms: blank(v.terms), notes: blank(v.notes), tax_exempt: f.tax_exempt.checked }; };
function customerDialog(c, after) {
  openDialog(c ? 'Edit customer' : 'Add customer', `<form id="cf">${customerFields(c || {})}<div class="row" style="margin-top:10px"><button class="primary">Save</button></div></form>`, { wide: true });
  $('#cf', dlg).onsubmit = async e => {
    e.preventDefault();
    await busy(e.submitter, async () => {
      const row = customerRow(e.target);
      const saved = c ? await q(sb.from('customers').update(row).eq('id', c.id).select('*').single()) : await q(sb.from('customers').insert(row).select('*').single());
      closeDialog();
      ok('Saved');
      after(saved);
    });
  };
}
function unitDialog(customerId, u) {
  return new Promise(res => {
    let done = false;
    openDialog(u ? 'Edit unit' : 'New unit', `<form id="uf"><div class="grid3">
      <div class="field"><label for="u1">Unit #</label><input id="u1" name="unit_number" value="${esc(u?.unit_number || '')}"></div>
      <div class="field"><label for="u2">Year</label><input id="u2" name="year" inputmode="numeric" value="${u?.year ?? ''}"></div>
      <div class="field"><label for="u3">Make</label><input id="u3" name="make" value="${esc(u?.make || '')}"></div>
      <div class="field"><label for="u4">Model</label><input id="u4" name="model" value="${esc(u?.model || '')}"></div>
      <div class="field"><label for="u5">Plate</label><input id="u5" name="plate" value="${esc(u?.plate || '')}"></div></div>
      <div class="field"><label for="u6">VIN</label><input id="u6" name="vin" value="${esc(u?.vin || '')}" autocapitalize="characters" spellcheck="false" maxlength="17"></div>
      <div class="field"><label for="u7">Notes</label><textarea id="u7" name="notes">${esc(u?.notes || '')}</textarea></div>
      ${u ? `<label class="check"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> Active</label>` : ''}
      <button class="primary">Save unit</button></form>`, { wide: true, onClose: () => { if (!done) res(null); } });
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
    q(sb.from('work_orders').select('id, status, created_at, complaint, unit_id, units(unit_number, year, make, model), wo_parts(qty, unit_price)').eq('customer_id', id).order('id', { ascending: false }).limit(100)),
  ]);
  if (!live(token)) return;
  if (!c) { main.innerHTML = '<div class="card">That customer wasn’t found. <a href="#customers">Back to customers</a></div>'; return; }
  main.innerHTML = `<div class="bar"><h1>${esc(c.name)}</h1><a class="btn primary" href="#new-wo-${c.id}">New work order</a><button id="cedit">Edit</button></div>
    <p class="muted" style="margin-top:-8px">${esc([c.contact_name, c.phone, c.email].filter(Boolean).join(' · '))}${c.terms ? ' · Terms ' + esc(c.terms) : ''}${c.tax_exempt ? ' · Tax exempt' : ''}</p>
    ${c.address || c.city ? `<p class="muted">${esc([c.address, [c.city, c.state].filter(Boolean).join(', '), c.zip].filter(Boolean).join(' · '))}</p>` : ''}
    ${c.notes ? `<div class="card">${esc(c.notes)}</div>` : ''}
    <div class="card"><div class="bar" style="margin-bottom:8px"><h2 style="margin:0 auto 0 0">Units</h2><button id="unew">New unit</button></div>
      ${units.length ? `<table class="stack"><thead><tr><th>Unit #</th><th>Year / make / model</th><th>VIN</th><th>Plate</th><th></th></tr></thead><tbody>
        ${units.map((u, i) => `<tr><td><b>${esc(u.unit_number || '')}</b>${u.active ? '' : ' <span class="pill">Inactive</span>'}</td><td>${esc([u.year, u.make, u.model].filter(Boolean).join(' '))}</td><td>${esc(u.vin || '')}</td><td>${esc(u.plate || '')}</td><td class="right"><button data-u="${i}">Edit</button></td></tr>`).join('')}</tbody></table>` : '<p class="empty">No units yet.</p>'}</div>
    <div class="card"><h2>Work order history</h2>${wos.length ? `<table class="stack"><thead><tr><th>WO #</th><th>Date</th><th>Unit</th><th>Complaint</th><th>Status</th><th class="right">Parts</th></tr></thead><tbody>
      ${wos.map(w => `<tr class="click" data-wo="${w.id}"><td><b>#${w.id}</b></td><td class="nowrap">${fmtDate(w.created_at)}</td><td>${esc(unitLabel(w.units))}</td><td>${esc((w.complaint || '').slice(0, 80))}</td><td>${pill(w.status)}</td><td class="right">${money(w.wo_parts.reduce((s, p) => s + p.qty * p.unit_price, 0))}</td></tr>`).join('')}</tbody></table>` : '<p class="empty">No work orders yet.</p>'}</div>`;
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
  main.innerHTML = `<div class="bar"><h1>Employees</h1><button class="primary" id="eadd">Add employee</button></div>
    <p class="muted">Each person signs in with their own username and password. An iPad stays signed in until they sign out. <b>Admin</b> can do everything, including employees. <b>Office</b> can see costs, edit items and customers, import, and adjust counts. <b>Tech</b> works work orders, scans parts and receives stock, but doesn't see costs.</p>
    <div class="card" style="padding:0 6px"><table class="stack"><thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>
    ${ppl.map((p, i) => `<tr><td><b>${esc(p.full_name)}</b>${p.id === state.me.id ? ' <span class="pill">You</span>' : ''}</td><td>${esc(p.username)}</td><td>${ROLE[p.role]}</td><td>${p.active ? 'Active' : '<span class="muted">Turned off</span>'}</td>
      <td class="right"><span class="row" style="justify-content:flex-end"><button data-e="${i}">Edit</button><button data-pw="${i}">Reset password</button></span></td></tr>`).join('')}</tbody></table></div>`;
  $('#eadd').onclick = () => {
    openDialog('Add employee', `<form id="ef"><div class="grid2">
      <div class="field"><label for="ea">Full name</label><input id="ea" name="full_name" required></div>
      <div class="field"><label for="eb">Username</label><input id="eb" name="username" autocapitalize="none" spellcheck="false" required placeholder="first name, no spaces"></div>
      <div class="field"><label for="ec">Role</label><select id="ec" name="role"><option value="tech">Tech</option><option value="office">Office</option><option value="admin">Admin</option></select></div>
      <div class="field"><label for="ed">Starting password (8+ characters)</label><input id="ed" name="password" minlength="8" required autocomplete="new-password"></div></div>
      <p class="muted small">Give them their username and starting password. They can change the password under Account.</p><button class="primary">Create login</button></form>`);
    $('#ef', dlg).onsubmit = async e => {
      e.preventDefault();
      const v = fd(e.target);
      await busy(e.submitter, async () => {
        await employeesFn({ action: 'create', full_name: v.full_name, username: v.username.toLowerCase(), role: v.role, password: v.password });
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
        <label class="check"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}> Login is active (uncheck when someone leaves)</label>
        <button class="primary" style="margin-top:10px">Save</button></form>`);
      $('#ef2', dlg).onsubmit = async e => {
        e.preventDefault();
        const f = e.target, v = fd(f);
        await busy(e.submitter, async () => {
          await employeesFn({ action: 'update', user_id: p.id, full_name: v.full_name, role: v.role, active: f.active.checked });
          closeDialog();
          ok('Saved');
          route();
        });
      };
    };
  });
  $$('[data-pw]').forEach(b => {
    b.onclick = () => {
      const p = ppl[+b.dataset.pw];
      openDialog(`New password for ${p.full_name}`, `<form id="pf"><div class="field"><label for="ei">New password (8+ characters)</label><input id="ei" name="password" minlength="8" required autocomplete="new-password"></div><button class="primary">Set password</button></form>`);
      $('#pf', dlg).onsubmit = async e => {
        e.preventDefault();
        const v = fd(e.target);
        await busy(e.submitter, async () => {
          await employeesFn({ action: 'set_password', user_id: p.id, password: v.password });
          closeDialog();
          ok('Password changed');
        });
      };
    };
  });
}

/* ---------- Import from QuickBooks Desktop ---------- */
const ITEM_FIELDS = [
  ['part_number', 'Part number / item name', ['item', 'item name', 'name', 'part number', 'part #', 'part no', 'part', 'sku', 'item number', 'item #']],
  ['description', 'Description', ['description', 'sales description', 'sales desc', 'desc', 'purchase description']],
  ['purchase_description', 'Purchase description (used if Description is empty)', ['purchase description', 'purchase desc']],
  ['cost', 'Cost', ['cost', 'purchase cost', 'avg cost', 'average cost', 'unit cost']],
  ['retail', 'Retail price', ['price', 'sales price', 'rate', 'retail', 'list price']],
  ['qty', 'Quantity on hand', ['quantity on hand', 'qty on hand', 'on hand', 'quantity', 'qty']],
  ['reorder_point', 'Reorder point', ['reorder pt (min)', 'reorder point (min)', 'reorder point', 'reorder pt', 'min']],
  ['vendor', 'Preferred vendor', ['preferred vendor', 'vendor']],
  ['bin', 'Bin / location', ['bin', 'location', 'bin location', 'site']],
  ['barcode', 'Barcode / UPC', ['barcode', 'bar code', 'upc', 'ean']],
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
  main.innerHTML = `<div class="bar"><h1>Import from QuickBooks</h1></div>
    <p class="muted">Bring in your item list and customer list once, then keep QuickBooks running alongside until you trust the new system. Importing again updates items that match by part number and skips customers you already have.</p>
    <div class="grid2">
      <div class="card"><h2>Items</h2><ol class="small"><li>In QuickBooks Desktop, open <b>Lists → Item List</b>.</li><li>Click <b>Excel → Export all items</b>.</li><li>Choose <b>Create a comma separated values (.csv) file</b> and save it.</li><li>Pick that file below.</li></ol>
        <input type="file" id="fitems" accept=".csv,text/csv"></div>
      <div class="card"><h2>Customers</h2><ol class="small"><li>Open the <b>Customer Center</b>.</li><li>Click <b>Excel → Export Customer List</b>.</li><li>Choose <b>Create a comma separated values (.csv) file</b> and save it.</li><li>Pick that file below.</li></ol>
        <input type="file" id="fcust" accept=".csv,text/csv"></div></div>
    <div id="imp"></div>`;
  $('#fitems').onchange = e => { const f = e.target.files[0]; if (f) parseCsv(f, 'items'); };
  $('#fcust').onchange = e => { const f = e.target.files[0]; if (f) parseCsv(f, 'customers'); };
}
function parseCsv(file, kind) {
  window.Papa.parse(file, {
    header: true, skipEmptyLines: 'greedy', transformHeader: h => String(h).trim(),
    complete: res => {
      const headers = (res.meta.fields || []).filter(h => h !== '');
      if (!res.data.length || !headers.length) { toast('That file looks empty', 'err'); return; }
      importScreen(kind, res.data, headers);
    },
    error: err => fail(err),
  });
}
function importScreen(kind, data, headers) {
  const fields = kind === 'items' ? ITEM_FIELDS : CUST_FIELDS;
  const map = guessMap(fields, headers);
  const box = $('#imp');
  const typeCol = () => map.type;
  const types = () => {
    const c = typeCol();
    if (!c) return [];
    const counts = {};
    for (const r of data) { const t = String(r[c] ?? '').trim() || '(blank)'; counts[t] = (counts[t] || 0) + 1; }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  };
  const defaultType = t => /inventory part|non-inventory part|inventory assembly|^part$|^parts$/i.test(t);
  const draw = () => {
    const tlist = types();
    const anyDefault = tlist.some(([t]) => defaultType(t));
    const hasColons = kind === 'items' && map.part_number && data.some(r => String(r[map.part_number] ?? '').includes(':'));
    box.innerHTML = `<div class="card"><h2>${kind === 'items' ? 'Items' : 'Customers'} file: ${qf(data.length)} rows</h2>
      <h3>Match the columns</h3><p class="muted small">I've guessed which column is which. Fix any that are wrong. Leave a box on “Skip” to ignore it.</p>
      <div class="grid3">${fields.map(([key, label]) => `<div class="field"><label for="m-${key}">${esc(label)}</label><select id="m-${key}" data-k="${key}"><option value="">Skip</option>${headers.map(h => `<option ${map[key] === h ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select></div>`).join('')}</div>
      ${tlist.length ? `<h3>Which item types to bring in</h3><div class="row">${tlist.map(([t, n], i) => `<label class="check"><input type="checkbox" data-type="${i}" ${(!anyDefault || defaultType(t)) ? 'checked' : ''}> ${esc(t)} (${n})</label>`).join('')}</div>` : ''}
      ${map.active ? '<label class="check"><input type="checkbox" id="skipinactive" checked> Skip items marked inactive</label>' : ''}
      ${hasColons ? '<label class="check"><input type="checkbox" id="splitc" checked> Names like “Filters:Oil:LF9009” → part # LF9009, category Filters / Oil</label>' : ''}
      ${kind === 'customers' ? '<label class="check"><input type="checkbox" id="skipjobs" checked> Skip jobs (names like “Customer:Job”)</label>' : ''}
      <h3>Preview</h3><div id="prev" class="scroll"></div>
      <div class="row" style="margin-top:12px"><button class="primary" id="go">Import</button><span id="prog" class="muted"></span></div></div>`;
    $$('select[data-k]', box).forEach(s => { s.onchange = () => { if (s.value) map[s.dataset.k] = s.value; else delete map[s.dataset.k]; draw(); }; });
    $$('input[type=checkbox]', box).forEach(c => { c.onchange = preview; });
    $('#go', box).onclick = guard(runImport);
    preview();
  };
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
        let name = val(r, 'name');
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
      ? [['part_number', 'Part #'], ['description', 'Description'], ['category', 'Category'], ['cost', 'Cost', money], ['retail', 'Retail', money], ['qty', 'On hand', v => v === null ? '' : qf(v)], ['vendor', 'Vendor']]
      : [['name', 'Name'], ['contact_name', 'Contact'], ['phone', 'Phone'], ['email', 'Email'], ['city', 'City'], ['state', 'State'], ['terms', 'Terms']];
    $('#prev', box).innerHTML = `<p class="small"><b>${qf(list.length)}</b> ${kind} will be imported. First 8:</p><table><thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}</tr></thead><tbody>
      ${list.slice(0, 8).map(r => `<tr>${cols.map(([k, , f]) => `<td>${esc(f ? f(r[k]) : (r[k] ?? ''))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  };
  const runImport = async () => {
    const list = rows();
    if (!list.length) { toast('Nothing to import with these settings', 'err'); return; }
    if (kind === 'items' && !map.part_number) { toast('Pick the part number column', 'err'); return; }
    if (!await confirmBox('Import', `Import ${qf(list.length)} ${kind}?`, 'Import')) return;
    const btn = $('#go', box), prog = $('#prog', box);
    btn.disabled = true;
    let a = 0, b = 0;
    try {
      for (let i = 0; i < list.length; i += 250) {
        const chunk = list.slice(i, i + 250);
        const res = await q(sb.rpc(kind === 'items' ? 'import_items' : 'import_customers', { p_rows: chunk }));
        a += res.inserted || 0;
        b += (kind === 'items' ? res.updated : res.skipped) || 0;
        prog.textContent = `${qf(Math.min(i + 250, list.length))} of ${qf(list.length)}…`;
      }
      prog.textContent = kind === 'items' ? `Done: ${qf(a)} new items, ${qf(b)} updated.` : `Done: ${qf(a)} new customers, ${qf(b)} already existed.`;
      ok('Import finished');
      if (kind === 'items') await loadLookups();
    } finally { btn.disabled = false; }
  };
  draw();
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ---------- Account ---------- */
async function viewAccount(_, token) {
  if (!live(token)) return;
  const size = store.get('labelSize', '2.25x1.25');
  main.innerHTML = `<div class="bar"><h1>Account</h1><button id="out">Sign out</button></div>
    <div class="grid2"><div class="card"><h2>${esc(state.me.full_name)}</h2><p class="muted">Username <b>${esc(state.me.username)}</b> · ${ROLE[state.me.role]}</p>
      <form id="pwf"><h3>Change your password</h3><div class="field"><label for="a1">New password (8+ characters)</label><input id="a1" name="p1" type="password" minlength="8" required autocomplete="new-password"></div>
      <div class="field"><label for="a2">Type it again</label><input id="a2" name="p2" type="password" minlength="8" required autocomplete="new-password"></div><button class="primary">Change password</button></form></div>
    <div class="card"><h2>This device</h2>
      <div class="field"><label for="a3">Label printer</label><select id="a3">${Object.entries(LABELS).map(([k, v]) => `<option value="${k}" ${k === size ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
      ${isStaff() ? `<div class="field"><label for="a4">Default markup % for new items</label><input id="a4" inputmode="decimal" value="${esc(store.get('defaultMarkup', 40))}"></div>` : ''}
      <h3>Put the app on the home screen</h3><p class="small">On an iPad or iPhone, open this page in Safari, tap the Share button, then <b>Add to Home Screen</b>. It opens full screen like an app.</p></div></div>`;
  $('#out').onclick = guard(async () => { await sb.auth.signOut(); });
  $('#a3').onchange = e => { store.set('labelSize', e.target.value); ok('Saved for this device'); };
  const a4 = $('#a4'); if (a4) a4.onchange = e => { const n = num(e.target.value); if (n !== null) { store.set('defaultMarkup', n); ok('Saved for this device'); } };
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
}

const ROUTES = { scan: viewScan, inventory: viewInventory, item: viewItem, 'new-item': viewNewItem, workorders: viewWorkOrders, wo: viewWO, 'new-wo': viewNewWO, customers: viewCustomers, customer: viewCustomer, employees: viewEmployees, import: viewImport, account: viewAccount };

/* ---------- start ---------- */
sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT' && state.me) showLogin(); });
(async () => {
  document.title = CFG.shopName;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (session) await enter(session); else await showLogin();
  } catch (e) {
    console.error(e);
    await showLogin(friendly(e));
  }
})();
}
