"""Vault: search, entries, zoom viewer, adding and editing, checking and flagging, as Caleb and as a tech.
Runs the real index.html/app.js against tests/vault_mock.js, an in-memory stand-in for Supabase."""
import os, json, sys, time, threading, functools, http.server, socketserver, pathlib
from playwright.sync_api import sync_playwright

APP = pathlib.Path(__file__).resolve().parent.parent
TEST = APP / 'tests'
SHOTS = TEST / 'out'
SHOTS.mkdir(exist_ok=True)
PORT = 8777
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
(SHOTS / 'vault_sample.pdf').write_bytes(b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')

handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(APP))
class Quiet(handler.func):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', PORT), functools.partial(Quiet, directory=str(APP)))
threading.Thread(target=srv.serve_forever, daemon=True).start()

NOW = '2026-12-10T15:00:00Z'
SEED = {
    'vault_entries': [
        {'id': 1, 'kind': 'part', 'title': 'Primary fuel filter', 'system': 'Fuel system', 'codes': '', 'symptom': '', 'cause': '', 'correction': '',
         'body': 'Prime with the hand pump after changing.\nUse the Fleetguard, the cheap ones collapse.', 'tags': ['filters'], 'status': 'verified',
         'verified_by': 'u-caleb', 'verified_at': NOW, 'created_by': 'u-tech', 'created_at': NOW, 'updated_by': 'u-tech', 'updated_at': NOW},
        {'id': 2, 'kind': 'diagram', 'title': 'Fuel pump relay wiring', 'system': 'Electrical and wiring', 'codes': 'P0230', 'symptom': '', 'cause': '', 'correction': '',
         'body': 'Relay pin 86 from PCM pin 23, light green/red.\nFuse F12, 20 amp.', 'tags': [], 'status': 'unverified',
         'created_by': 'u-tech', 'created_at': NOW, 'updated_by': 'u-tech', 'updated_at': NOW},
        {'id': 3, 'kind': 'fix', 'title': 'Cranks, no start when hot', 'system': 'Fuel system', 'codes': 'SPN 157 FMI 18', 'symptom': 'Cranks fine cold. Hot restart cranks and won’t fire.',
         'cause': 'Lift pump weak when hot, rail pressure under 5,000 psi cranking.', 'correction': 'Replaced lift pump and primary filter.', 'body': '', 'tags': [],
         'status': 'flagged', 'flag_note': 'We saw the same thing on unit 14 and it was the relay', 'flagged_by': 'u-tech', 'flagged_at': NOW,
         'created_by': 'u-caleb', 'created_at': NOW, 'updated_by': 'u-tech', 'updated_at': NOW},
    ],
    'vault_numbers': [
        {'id': 1, 'entry_id': 1, 'number': 'FS1065', 'norm': 'FS1065', 'brand': 'Fleetguard', 'note': 'Use this one', 'sort': 0},
        {'id': 2, 'entry_id': 1, 'number': '33358', 'norm': '33358', 'brand': 'WIX', 'note': 'Cross-reference', 'sort': 1},
    ],
    'vault_fits': [
        {'id': 1, 'entry_id': 1, 'year_from': 2011, 'year_to': 2015, 'make': 'Ford', 'model': 'F-650', 'engine': 'Cummins 6.7', 'sort': 0},
        {'id': 2, 'entry_id': 3, 'year_from': 2011, 'year_to': None, 'make': 'Ford', 'model': 'F-650', 'engine': 'Cummins 6.7', 'sort': 0},
    ],
    'vault_files': [
        {'id': 1, 'entry_id': 2, 'path': '2/a.jpg', 'name': 'relay.jpg', 'mime': 'image/jpeg', 'sort': 0},
        {'id': 2, 'entry_id': 2, 'path': '2/b.pdf', 'name': 'Body builder wiring.pdf', 'mime': 'application/pdf', 'sort': 1},
    ],
    'vault_changes': [{'id': 1, 'entry_id': 1, 'changed_by': 'u-tech', 'changed_at': NOW, 'what': 'Edited', 'before': {'kind': 'part', 'title': 'Fuel filter', 'body': 'Old text'}}],
}
TECH = {'id': 'u-tech', 'username': 'mike', 'full_name': 'Mike T', 'role': 'tech', 'active': True, 'on_schedule': True, 'vault_verifier': False}

problems = []
def check(cond, msg):
    print(('PASS ' if cond else 'FAIL ') + msg)
    if not cond: problems.append(msg)

def new_page(browser, me=None, size=(820, 1180)):
    ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, device_scale_factor=1, has_touch=True)
    init = f"window.__SEED = {json.dumps(SEED)};" + (f"window.__ME = {json.dumps(me)};" if me else '')
    ctx.add_init_script(init)
    ctx.route('**/vendor/supabase-2.119.2.js', lambda r: r.fulfill(path=str(TEST / 'vault_mock.js'), content_type='application/javascript'))
    ctx.route('**/test/diagram.png', lambda r: r.fulfill(path=str(TEST / 'vault_diagram.png'), content_type='image/png'))
    ctx.route('**/test/sample.pdf', lambda r: r.fulfill(path=str(SHOTS / 'vault_sample.pdf'), content_type='application/pdf'))
    page = ctx.new_page()
    page.on('pageerror', lambda e: problems.append(f'page error: {e}'))
    page.on('console', lambda m: m.type == 'error' and problems.append(f'console error: {m.text}'))
    return ctx, page

def go(page, hash_):
    page.evaluate(f"location.hash = '{hash_}'")
    page.wait_for_timeout(450)

def shot(page, name, full=True):
    page.screenshot(path=str(SHOTS / f'vault-{name}.png'), full_page=full)

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx, page = new_page(browser)
    page.goto(f'http://127.0.0.1:{PORT}/#vault')
    page.wait_for_selector('.vcard', timeout=8000)
    check(page.locator('#nav a[data-r="vault"]').count() == 1, 'Vault is in the menu')
    check(page.locator('.vcard').count() == 3, 'vault list shows 3 entries')
    check('Check entries' in page.inner_text('.ph'), 'checker sees Check entries button')
    shot(page, '01-vault-list')
    page.fill('#vq', 'fs-1065')
    page.wait_for_timeout(500)
    check(page.locator('.vcard').count() == 1 and 'Exact part number match' in page.inner_text('#vres'), 'search fs-1065 finds the exact part number')
    shot(page, '02-search-number', full=False)
    page.fill('#vq', 'zzzz')
    page.wait_for_timeout(500)
    check('Nothing in the vault matches' in page.inner_text('#vres'), 'no-match message shows')
    page.fill('#vq', '')
    page.wait_for_timeout(400)
    page.click('#vkind button[data-k="fix"]')
    page.wait_for_timeout(400)
    check(page.locator('.vcard').count() == 1, 'Fixes filter shows only the fix')
    page.click('#vkind button[data-k=""]')
    page.wait_for_timeout(300)

    go(page, 'vitem-1')
    check('FS1065' in page.inner_text('main') and 'Verified' in page.inner_text('.vbar'), 'part entry shows numbers and verified bar')
    check(page.locator('#vok').count() == 0 and page.locator('#vun').count() == 1, 'verified entry offers Mark not checked, not Verify')
    shot(page, '03-part-entry')
    page.click('.vhist summary')
    page.click('[data-before]')
    page.wait_for_timeout(200)
    check('Fuel filter' in page.inner_text('#dlg'), 'history shows the text before an edit')
    page.click('#dlg [data-x]')

    go(page, 'vitem-2')
    check('Not checked yet' in page.inner_text('.vbar'), 'unverified bar on the diagram')
    check(page.locator('.pdf-t').count() == 1, 'PDF tile shows')
    shot(page, '04-diagram-entry')
    page.click('[data-zv="0"]')
    page.wait_for_selector('.zv img', timeout=4000)
    page.wait_for_timeout(400)
    box = page.locator('.zv-stage').bounding_box()
    page.mouse.move(box['x'] + box['width'] * 0.45, box['y'] + box['height'] * 0.35)
    for _ in range(6): page.mouse.wheel(0, -200); page.wait_for_timeout(40)
    page.wait_for_timeout(200)
    tf = page.eval_on_selector('.zv img', 'e => e.style.transform')
    check('scale(' in tf and float(tf.split('scale(')[1].rstrip(')')) > 2, f'zoom viewer zooms in ({tf})')
    shot(page, '05-zoom', full=False)
    page.keyboard.press('Escape')
    page.wait_for_timeout(200)
    check(page.locator('.zv').count() == 0, 'Escape closes the zoom viewer')

    go(page, 'vitem-3')
    check('Flagged as wrong' in page.inner_text('.vbar') and 'unit 14' in page.inner_text('.vbar'), 'flagged bar shows the note')
    check(page.locator('#vok').count() == 1 and page.locator('#vclear').count() == 1, 'checker can verify or clear a flag')
    shot(page, '06-flagged-fix')
    page.click('#vok')
    page.click('#dlg [data-ok]')
    page.wait_for_timeout(500)
    check('Verified' in page.inner_text('.vbar'), 'Verify turns the entry verified')

    go(page, 'vnew')
    check(page.locator('#vrest').is_hidden(), 'new entry asks what kind first')
    shot(page, '07-new-pick-kind', full=False)
    page.click('[data-kind="fix"]')
    page.fill('#vtitle', 'Air dryer purge valve sticks')
    page.select_option('#vsys2', 'Air brakes')
    page.fill('#vcodes', 'SPN 1086')
    page.fill('#vsym', 'Air dryer spits constantly')
    page.fill('#vcause', 'Purge valve O-ring torn')
    page.fill('#vcorr', 'Rebuilt purge valve with kit')
    page.click('#vaddnum')
    page.fill('#vnums [data-row]:last-child input[name="number"]', '109495')
    page.fill('#vnums [data-row]:last-child input[name="brand"]', 'Bendix')
    page.click('#vaddfit')
    page.fill('#vfitrows [data-row]:last-child input[name="year_from"]', '2018')
    page.fill('#vfitrows [data-row]:last-child input[name="make"]', 'Freightliner')
    page.fill('#vfitrows [data-row]:last-child input[name="model"]', 'M2 106')
    page.set_input_files('#vpick', [str(TEST / 'vault_diagram.png'), str(SHOTS / 'vault_sample.pdf')])
    page.wait_for_timeout(300)
    check(page.locator('#vfiles .vf-t.new').count() == 2, 'two new files are listed before saving')
    shot(page, '08-new-fix-form')
    page.click('#vsave')
    page.wait_for_timeout(1200)
    check(page.evaluate('location.hash') == '#vitem-4', f'saving goes to the new entry ({page.evaluate("location.hash")})')
    body = page.inner_text('main')
    check('Purge valve O-ring torn' in body and '109495' in body and 'Freightliner' in body, 'new entry shows what was typed')
    check('Verified' in page.inner_text('.vbar'), 'checker’s new entry is verified')
    files = page.evaluate('window.__DB.vault_files.filter(f => f.entry_id === 4).map(f => f.mime)')
    check(sorted(files) == ['application/pdf', 'image/jpeg'], f'files saved with the right types {files}')
    shot(page, '09-new-fix-saved')

    go(page, 'vedit-1')
    page.wait_for_selector('#vnums [data-row]')
    calls_before = len(page.evaluate('window.__CALLS'))
    page.fill('#vnums [data-row]:nth-child(2) input[name="note"]', 'Cross-reference, same size')
    page.click('#vsave')
    page.wait_for_timeout(800)
    calls = page.evaluate('window.__CALLS')[calls_before:]
    num_writes = [c for c in calls if c['t'] == 'vault_numbers' and c['op'] != 'select']
    check(len(num_writes) == 1 and num_writes[0]['op'] == 'update' and num_writes[0]['patch'] == {'note': 'Cross-reference, same size'}, f'editing one note changes only that row {num_writes}')
    fit_writes = [c for c in calls if c['t'] == 'vault_fits' and c['op'] != 'select']
    check(not fit_writes, f'untouched fits are left alone {fit_writes}')

    go(page, 'vcheck')
    check('Fuel pump relay wiring' in page.inner_text('main'), 'check list shows the unverified diagram')
    shot(page, '10-check-list')
    ctx.close()

    # a tech
    ctx, page = new_page(browser, me=TECH)
    page.goto(f'http://127.0.0.1:{PORT}/#vitem-1')
    page.wait_for_selector('.vbar', timeout=8000)
    check(page.locator('#vok').count() == 0 and page.locator('#vun').count() == 0, 'tech sees no verify buttons')
    check(page.locator('#vdel').count() == 0, 'tech cannot delete a verified entry')
    page.click('#vflag')
    page.fill('#vfn', 'WIX number does not fit 2014')
    page.click('#vff button.danger')
    page.wait_for_timeout(600)
    check('Flagged as wrong' in page.inner_text('.vbar'), 'tech can flag an entry')
    go(page, 'vcheck')
    check('Check vault entries' not in page.inner_text('main'), 'tech is sent to the vault instead of the check list')
    go(page, 'vnew')
    page.click('[data-kind="part"]')
    check(page.locator('#vnums [data-row]').count() == 1, 'part entry starts with a number row')
    check(page.locator('#vver').count() == 0, 'tech has no Verified checkbox')
    page.fill('#vtitle', 'Test part')
    page.click('#vsave')
    page.wait_for_timeout(400)
    check(page.evaluate('location.hash') == '#vnew', 'a part with no number is not saved')
    shot(page, '11-tech-new-part', full=False)
    ctx.close()

    # phone size
    ctx, page = new_page(browser, size=(390, 844))
    page.goto(f'http://127.0.0.1:{PORT}/#vitem-1')
    page.wait_for_selector('.vbar', timeout=8000)
    shot(page, '12-phone-entry')
    go(page, 'vedit-1')
    shot(page, '13-phone-edit')
    ctx.close()
    browser.close()
srv.shutdown()
print('ERRORS:', json.dumps(problems, indent=1) if problems else 'none')
