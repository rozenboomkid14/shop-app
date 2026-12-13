"""Vault AI: Ask the vault, Read with AI (every number has to be ticked as checked), questions the vault
couldn't answer, and the galaxy view in 2D and 3D. Runs the real app against tests/vault_mock.js, whose
vault-ai stand-in returns canned answers."""
import os, json, sys, time, threading, functools, http.server, socketserver, pathlib
from playwright.sync_api import sync_playwright

APP = pathlib.Path(__file__).resolve().parent.parent
TEST = APP / 'tests'
SHOTS = TEST / 'out'
SHOTS.mkdir(exist_ok=True)
PORT = 8778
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
    'vault_questions': [{'id': 1, 'asked_by': 'u-tech', 'question': 'torque on the injector hold down bolts', 'answer': "That isn't in the vault.", 'found': False, 'feedback': None, 'created_at': NOW}],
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
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    ctx, page = new_page(browser)
    page.goto(f'http://127.0.0.1:{PORT}/#vault')
    page.wait_for_selector('.vcard', timeout=8000)
    page.fill('#vq', 'what fuel filter does a 2013 f-650 take')
    page.click('#vask')
    page.wait_for_selector('.vans .vans-a', timeout=5000)
    t = page.inner_text('.vans')
    check('Found in the vault' in t and 'FS1065' in t, 'Ask shows the answer and the source card')
    check(page.locator('.vans a[href="#vitem-1"]').count() >= 1, 'answer links [1] to the entry')
    check(page.locator('.vans .vcard').count() == 1, 'one source card under the answer')
    shot(page, 'ai-01-answer')
    page.evaluate("window.__AI = { ask: { id: 2, found: true, answer: 'Use FS9999 [1].', sources: [1], unmatched: ['FS9999'] } }")
    page.press('#vq', 'Enter')
    page.wait_for_selector('.vbadnum', timeout=5000)
    check('not word for word in the vault' in page.inner_text('.vans'), 'a number not in the vault is called out')
    page.evaluate("window.__AI = { ask: { id: 3, found: false, answer: 'That isn\\'t in the vault.', sources: [], unmatched: [] } }")
    page.click('#vask')
    page.wait_for_timeout(400)
    check('Not in the vault' in page.inner_text('.vans') and page.locator('.vans a[href="#vnew"]').count() == 1, 'not found offers Add it to the vault')
    page.click('.vans [data-wrong]')
    page.fill('#vqn', 'It should know this')
    page.click('#vqf button.primary')
    page.wait_for_timeout(300)
    check('Marked not right' in page.inner_text('.vans'), 'This answer isn’t right sends feedback')
    page.evaluate("window.__AI = { error: 'AI_NOT_SET_UP' }")
    page.click('#vask')
    page.wait_for_timeout(400)
    check('isn’t set up' in page.inner_text('.vans'), 'missing key is explained to the checker')
    page.evaluate("window.__AI = {}")

    go(page, 'vnew')
    page.set_input_files('#vaipick', str(TEST / 'vault_diagram.png'))
    page.wait_for_selector('#vainote .vbar', timeout=6000)
    page.wait_for_timeout(300)
    check(page.locator('[data-kind="diagram"].on').count() == 1, 'reading a page picks the kind')
    check(page.input_value('#vtitle') == 'Lift gate power' and page.eval_on_selector('#vtitle', 'e => e.classList.contains("ai-filled")'), 'AI fills the title and marks it')
    check(page.locator('#vnums [data-ai]').count() == 1 and page.locator('#vfitrows [data-ai]').count() == 1, 'AI part number and truck rows are added')
    check('wasn’t sure' in page.inner_text('#vainote'), 'what the AI wasn’t sure of is shown')
    shot(page, 'ai-02-read-form')
    page.click('#vsave')
    page.wait_for_timeout(300)
    check(page.evaluate('location.hash') == '#vnew', 'can’t save until AI rows are ticked')
    page.check('#vnums [data-ai] [name="ok"]')
    page.check('#vfitrows [data-ai] [name="ok"]')
    page.click('#vsave')
    page.wait_for_timeout(300)
    check(page.evaluate('location.hash') == '#vnew', 'can’t save while a [?] is left')
    page.fill('#vbody', 'Solenoid control: pin 2 of C210, 14 AWG yellow')
    page.click('#vsave')
    page.wait_for_timeout(300)
    check(page.evaluate('location.hash') == '#vnew', 'can’t save until the AI text is ticked as checked')
    page.check('#vaicheck input')
    page.click('#vsave')
    page.wait_for_timeout(1200)
    h = page.evaluate('location.hash')
    check(h.startswith('#vitem-'), f'saves once everything is checked ({h})')
    files = page.evaluate("window.__DB.vault_files.filter(f => f.name === 'vault_diagram.png').map(f => f.ai_text)")
    check(files and 'LIFT GATE POWER' in (files[0] or ''), 'the text the AI read is saved with the photo')
    nums = page.evaluate("window.__DB.vault_numbers.map(n => n.number)")
    check('264400-01' in nums, 'the checked part number is saved')

    go(page, 'vcheck')
    check('injector hold down' in page.inner_text('main'), 'questions the vault couldn’t answer are listed')
    shot(page, 'ai-03-check')

    page.evaluate("localStorage.setItem('shop.vaultGalaxy', JSON.stringify('2d'))")
    go(page, 'vgalaxy')
    page.wait_for_timeout(7000)
    check(page.locator('#gstage canvas').count() >= 1, 'galaxy 2D draws')
    check('Part numbers' in page.inner_text('.g-legend'), 'galaxy legend shows')
    shot(page, 'ai-04-galaxy-2d', full=False)
    page.click('#gmode button[data-m="3d"]')
    page.wait_for_timeout(9000)
    has3d = page.locator('#gstage canvas').count() >= 1
    check(has3d, 'galaxy 3D draws (or falls back to 2D)')
    shot(page, 'ai-05-galaxy-3d', full=False)
    go(page, 'vault')
    page.wait_for_timeout(800)
    check(page.locator('#gstage').count() == 0, 'leaving the galaxy cleans it up')
    ctx.close()

    ctx, page = new_page(browser, size=(390, 844))
    page.goto(f'http://127.0.0.1:{PORT}/#vault')
    page.wait_for_selector('.vcard', timeout=8000)
    page.fill('#vq', 'fs1065')
    page.click('#vask')
    page.wait_for_selector('.vans .vans-a', timeout=5000)
    shot(page, 'ai-06-phone-answer')
    ctx.close()
    browser.close()
srv.shutdown()
print('ERRORS:', json.dumps(problems, indent=1) if problems else 'none')
