// Stand-in for supabase-js in browser tests: an in-memory database with just enough behavior for the vault pages.
(() => {
  const ME = window.__ME || { id: 'u-caleb', username: 'doughboy', full_name: 'Caleb Rozenboom', role: 'admin', active: true, on_schedule: true, vault_verifier: true };
  const now = () => new Date().toISOString();
  const db = window.__DB = Object.assign({
    profiles: [ME, { id: 'u-tech', username: 'mike', full_name: 'Mike T', role: 'tech', active: true, on_schedule: true, vault_verifier: false }],
    vendors: [], shop_settings: [{ id: 1, shop_name: 'Vanderbeek Truck Accessories', day_hours: 8, work_days: [1, 2, 3, 4, 5] }],
    units: [{ id: 1, make: 'Ford', model: 'F-650' }, { id: 2, make: 'Freightliner', model: 'M2 106' }],
    vault_entries: [], vault_numbers: [], vault_fits: [], vault_files: [], vault_changes: [], vault_questions: [],
  }, window.__SEED || {});
  const ids = {};
  for (const [t, rows] of Object.entries(db)) ids[t] = rows.reduce((m, r) => Math.max(m, typeof r.id === 'number' ? r.id : 0), 0);
  window.__CALLS = [];
  const kids = { vault_entries: ['vault_numbers', 'vault_fits', 'vault_files'] };
  function attach(t, rows, sel) {
    return rows.map(r => {
      const o = { ...r };
      for (const k of kids[t] || []) if (sel.includes(k + '(')) o[k] = (db[k] || []).filter(c => c.entry_id === r.id).map(c => ({ ...c }));
      return o;
    });
  }
  function vaultRules(row, old) {
    const ver = !!ME.vault_verifier;
    if (!old) {
      row.created_by = ME.id; row.created_at = now(); row.updated_by = ME.id; row.updated_at = now();
      if (row.status === 'verified' && ver) { row.verified_by = ME.id; row.verified_at = now(); } else { row.status = 'unverified'; }
      return row;
    }
    if (!ver && row.status === 'verified' && old.status !== 'verified') throw new Error('Only the vault checker can mark entries verified');
    if (row.status === 'verified' && old.status !== 'verified') { row.verified_by = ME.id; row.verified_at = now(); }
    if (row.status === 'flagged' && old.status !== 'flagged') { row.flagged_by = ME.id; row.flagged_at = now(); }
    if (row.status !== 'flagged') { row.flag_note = null; }
    row.updated_by = ME.id; row.updated_at = now();
    return row;
  }
  function makeBuilder(t) {
    const st = { t, op: 'select', f: [], sel: '*', opts: {}, single: 0, lim: null, ret: false };
    const api = {
      select(s = '*', o = {}) { st.sel = s; st.opts = o; st.ret = true; return proxy; },
      insert(rows) { st.op = 'insert'; st.rows = [].concat(rows); return proxy; },
      upsert(rows) { st.op = 'insert'; st.rows = [].concat(rows); return proxy; },
      update(p) { st.op = 'update'; st.patch = p; return proxy; },
      delete() { st.op = 'delete'; return proxy; },
      eq(c, v) { st.f.push(r => r[c] == v); return proxy; },
      neq(c, v) { st.f.push(r => r[c] != v); return proxy; },
      in(c, vs) { st.f.push(r => vs.includes(r[c])); return proxy; },
      is(c, v) { st.f.push(r => (r[c] ?? null) === v); return proxy; },
      limit(n) { st.lim = n; return proxy; },
      maybeSingle() { st.single = 1; return proxy; },
      single() { st.single = 2; return proxy; },
      then(res, rej) { return Promise.resolve().then(exec).then(res, rej); },
    };
    function exec() {
      window.__CALLS.push({ t, op: st.op, patch: st.patch, rows: st.rows });
      const tbl = db[t] || (db[t] = []);
      let out;
      try {
        if (st.op === 'insert') {
          out = st.rows.map(r => {
            let row = { ...r };
            if (!('id' in row)) row.id = ++ids[t];
            if (t === 'vault_entries') row = vaultRules({ codes: '', symptom: '', cause: '', correction: '', body: '', tags: [], status: 'unverified', ...row }, null);
            if (t === 'vault_numbers') row.norm = String(row.number).toUpperCase().replace(/[^A-Z0-9]/g, '');
            if (t === 'vault_files') { row.added_by = ME.id; row.created_at = now(); }
            if (t === 'vault_changes') row.changed_at = now();
            tbl.push(row);
            if (t !== 'vault_entries' && row.entry_id) db.vault_changes.push({ id: ++ids.vault_changes, entry_id: row.entry_id, changed_by: ME.id, changed_at: now(), what: `${t} added` });
            if (t === 'vault_entries') db.vault_changes.push({ id: ++ids.vault_changes, entry_id: row.id, changed_by: ME.id, changed_at: now(), what: 'Added' });
            return row;
          });
        } else {
          const hit = tbl.filter(r => st.f.every(fn => fn(r)));
          if (st.op === 'update') {
            out = hit.map(r => { const old = { ...r }; let n = Object.assign(r, st.patch); if (t === 'vault_entries') { n = vaultRules(n, old); if (n.status !== old.status) db.vault_changes.push({ id: ++ids.vault_changes, entry_id: r.id, changed_by: ME.id, changed_at: now(), what: n.status }); } return n; });
          } else if (st.op === 'delete') {
            for (const r of hit) tbl.splice(tbl.indexOf(r), 1);
            if (t === 'vault_entries') for (const k of kids.vault_entries) db[k] = db[k].filter(c => !hit.some(h => h.id === c.entry_id));
            out = hit;
          } else out = hit;
        }
        if (st.opts.head) return { data: null, count: out.length, error: null };
        let data = attach(t, out, st.sel);
        if (st.lim) data = data.slice(0, st.lim);
        if (st.single) { if (st.single === 2 && data.length !== 1) return { data: null, error: { message: 'no single row' } }; data = data[0] ?? null; }
        return { data: st.op === 'select' || st.ret ? data : null, count: out.length, error: null };
      } catch (e) { return { data: null, error: { message: e.message } }; }
    }
    const proxy = new Proxy(api, { get(o, k) { return k in o ? o[k] : () => proxy; } });
    return proxy;
  }
  function vaultSearch(p) {
    const qn = String(p.p_q || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const words = String(p.p_q || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return db.vault_entries.filter(e => (!p.p_kind || e.kind === p.p_kind) && (!p.p_system || e.system === p.p_system)
      && (!p.p_status || (p.p_status === 'verified' ? e.status === 'verified' : e.status !== 'verified')))
      .map(e => {
        const nums = db.vault_numbers.filter(n => n.entry_id === e.id);
        const fits = db.vault_fits.filter(f => f.entry_id === e.id);
        const files = db.vault_files.filter(f => f.entry_id === e.id);
        const hay = [e.title, e.body, e.codes, e.system, ...nums.map(n => n.number + ' ' + n.norm + ' ' + (n.brand || '')), ...fits.map(f => [f.year_from, f.year_to, f.make, f.model, f.engine].join(' '))].join(' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
        const exact = !!qn && nums.some(n => n.norm === qn);
        const ok = !words.length || exact || words.every(w => hay.split(' ').some(x => x.startsWith(w)));
        return ok && { id: e.id, kind: e.kind, title: e.title, system: e.system, status: e.status, codes: e.codes, updated_at: e.updated_at,
          numbers: nums.map(n => ({ number: n.number, brand: n.brand, norm: n.norm })), fits, files: files.length,
          first_photo: (files.find(f => /^image\//.test(f.mime)) || {}).path || null, exact, rank: exact ? 10 : 1 };
      }).filter(Boolean).sort((a, b) => b.rank - a.rank);
  }
  const client = {
    from: t => makeBuilder(t),
    rpc: (fn, p) => ({ then(res, rej) { return Promise.resolve(fn === 'vault_search' ? { data: vaultSearch(p), error: null } : { data: [], error: null }).then(res, rej); } }),
    storage: { from: () => ({
      createSignedUrls: async paths => ({ data: paths.map(p => ({ path: p, signedUrl: /\.pdf$/.test(p) ? 'test/sample.pdf' : 'test/diagram.png' })), error: null }),
      upload: async () => ({ error: null }), remove: async () => ({ data: [], error: null }),
    }) },
    auth: {
      getSession: async () => ({ data: { session: { user: { id: ME.id } } } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signOut: async () => ({}),
    },
    channel: () => { const c = { on: () => c, subscribe: () => c }; return c; },
    removeChannel: () => {},
    // vault-ai: canned answers; a test can set window.__AI = { ask, read, error } to change them
    functions: { invoke: async (name, opts) => {
      const body = (opts || {}).body || {};
      (window.__AI_CALLS = window.__AI_CALLS || []).push({ name, body });
      if (name !== 'vault-ai') return { data: null, error: null };
      const h = window.__AI || {};
      if (h.error) return { data: null, error: { message: 'Edge Function returned a non-2xx status code', context: { json: async () => ({ error: h.error }) } } };
      if (body.action === 'ask') return { data: h.ask || { id: 1, found: true, answer: 'Use FS1065 [1]. WIX 33358 is the cross-reference [1].', sources: [1], unmatched: [] }, error: null };
      if (body.action === 'read') return { data: h.read || {
        kind: 'diagram', title: 'Lift gate power', system: 'Lift gate', codes: '', symptom: '', cause: '', correction: '',
        part_numbers: [{ number: '264400-01', brand: 'Maxon', note: 'Replacement solenoid' }],
        fits: [{ year_from: 2019, year_to: 2019, make: 'International', model: 'MV607', engine: '' }],
        key_facts: 'Solenoid control: pin 2[?] of C210, 14 AWG yellow', transcript: 'LIFT GATE POWER\nSolenoid control: pin 2 of C210', unclear: ['pin 2 on C210'],
      }, error: null };
      return { data: {}, error: null };
    } },
  };
  window.supabase = { createClient: () => client };
})();
