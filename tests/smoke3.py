import os as _os
REPO = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
HERE = _os.path.join(REPO, 'tests')
OUT = _os.path.join(HERE, 'out')
_os.makedirs(OUT, exist_ok=True)
CHROME = _os.environ.get('CHROME', '/usr/bin/google-chrome')
import json, re, base64, time, threading, http.server, socketserver, datetime
from urllib.parse import urlparse, parse_qsl
from playwright.sync_api import sync_playwright

ROOT = REPO
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(('127.0.0.1', 8770), H); threading.Thread(target=srv.serve_forever, daemon=True).start()

def b64(d): return base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip('=')
today = datetime.date.today(); mon = today - datetime.timedelta(days=today.weekday())
D = lambda n: str(mon + datetime.timedelta(days=n))
T = str(today)
ME = {'id': '11111111-1111-1111-1111-111111111111', 'username': 'caleb', 'full_name': 'Caleb Vanderbeek', 'role': 'admin', 'active': True, 'on_schedule': True}
JAKE = {'id': '22222222-2222-2222-2222-222222222222', 'username': 'jake', 'full_name': 'Jake Miller', 'role': 'tech', 'active': True, 'on_schedule': True}
TONY = {'id': '33333333-3333-3333-3333-333333333333', 'username': 'tony', 'full_name': 'Tony Reyes', 'role': 'tech', 'active': True, 'on_schedule': True}
exp = int(time.time()) + 3600
TOKEN = f"{b64({'alg':'HS256','typ':'JWT'})}.{b64({'sub': ME['id'], 'role': 'authenticated', 'exp': exp, 'aud': 'authenticated'})}.sig"
USER = {'id': ME['id'], 'aud': 'authenticated', 'role': 'authenticated', 'email': 'caleb@staff.shop.invalid', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2026-12-01T00:00:00Z'}
SESSION = {'access_token': TOKEN, 'refresh_token': 'r', 'expires_in': 3600, 'expires_at': exp, 'token_type': 'bearer', 'user': USER}
ITEM = {'id': 1, 'part_number': 'LF9009', 'description': 'Lube filter, Fleetguard', 'category': 'Filters', 'bin': 'A3', 'vendor_id': 1, 'retail': 38.5, 'taxable': True, 'qty_on_hand': 6, 'reorder_point': 4, 'low_stock': False, 'active': True, 'notes': None,
        'item_costs': {'cost': 21.4}, 'vendors': {'name': 'FleetPride'}, 'item_barcodes': [{'barcode': 'S000001', 'kind': 'shop', 'created_at': '2026-12-01T00:00:00Z'}, {'barcode': '742235598207', 'kind': 'factory', 'created_at': '2026-12-02T00:00:00Z'}]}
ITEM2 = dict(ITEM, id=2, part_number='FF5488', description='Fuel filter', qty_on_hand=1, low_stock=True, retail=44)
C1 = {'id': 1, 'name': 'Prairie Haulers', 'contact_name': 'Dana', 'phone': '641-555-0100', 'email': None, 'address': '12 Main St', 'city': 'Oskaloosa', 'state': 'IA', 'zip': '52577', 'terms': 'Net 30', 'tax_exempt': False, 'notes': None, 'active': True}
C2 = dict(C1, id=2, name='Mahaska County Roads', terms='Net 30', tax_exempt=True)
C3 = dict(C1, id=3, name='Hoksbergen Farms', terms='Due on receipt')
U1 = {'id': 1, 'customer_id': 1, 'unit_number': '214', 'vin': '1FVACXDT5EHFL1234', 'year': 2014, 'make': 'Freightliner', 'model': 'M2', 'plate': None, 'notes': None, 'active': True}
U2 = dict(U1, id=2, customer_id=2, unit_number='31', vin='1FDUF5HT0KDA00031', year=2019, make='Ford', model='F-550')
U3 = dict(U1, id=3, customer_id=3, unit_number=None, vin=None, year=2022, make='Ram', model='3500')
def wo(i, c, u, st, sd, days, est, who, comp):
    return {'id': i, 'customer_id': c['id'], 'unit_id': u['id'], 'status': st, 'complaint': comp, 'cause': None, 'correction': None, 'mileage': 412000, 'engine_hours': None, 'po_number': None,
            'assigned_to': who, 'scheduled_date': sd, 'sched_days': days, 'est_hours': est, 'notes': None, 'created_at': '2026-12-08T15:00:00Z', 'completed_at': None,
            'customers': c, 'units': u, 'wo_parts': [{'qty': 2, 'unit_price': 38.5}]}
WOS = [wo(1001, C1, U1, 'in_progress', T, 1, 4, JAKE['id'], 'Install service body, wire strobes'),
       wo(1002, C2, U2, 'open', D(0), 3, 18, TONY['id'], 'Build out flatbed with toolboxes and headache rack'),
       wo(1003, C3, U3, 'open', None, 1, 2.5, None, 'Spray-in bedliner'),
       wo(1004, C1, U1, 'waiting_parts', D(1), 1, 3, ME['id'], 'Replace hitch, waiting on receiver'),
       wo(1005, C3, U3, 'complete', D(0), 1, 1.5, JAKE['id'], 'Mount mud flaps'),
       wo(1006, C2, U2, 'open', None, 1, 6, None, 'Plow mount and wiring')]
PART = {'id': 1, 'work_order_id': 1001, 'item_id': 1, 'part_number': 'LF9009', 'description': 'Lube filter', 'qty': 2, 'unit_price': 38.5, 'taxable': True, 'created_at': '2026-12-10T15:00:00Z', 'work_orders': {'id': 1001, 'status': 'open', 'customers': C1}}
TXN = {'id': 1, 'item_id': 1, 'qty': -2, 'kind': 'use', 'unit_cost': 21.4, 'work_order_id': 1001, 'note': None, 'created_by': JAKE['id'], 'created_at': '2026-12-10T15:00:00Z'}
EVS = [{'id': 1, 'kind': 'time_off', 'title': 'Vacation', 'event_date': D(2), 'end_date': D(3), 'start_time': None, 'tech_id': TONY['id'], 'customer_id': None, 'notes': None, 'customers': None},
       {'id': 2, 'kind': 'appointment', 'title': 'Drop-off', 'event_date': T, 'end_date': None, 'start_time': '08:30:00', 'tech_id': None, 'customer_id': 3, 'notes': None, 'customers': {'name': 'Hoksbergen Farms'}}]
def iso(d, h, m=0):
    return datetime.datetime.combine(d, datetime.time(h, m)).astimezone(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
lastmon = mon - datetime.timedelta(days=7)
PUNCHES = []
pid = 1
for i in range(5):
    d = lastmon + datetime.timedelta(days=i)
    PUNCHES.append({'id': pid, 'employee_id': JAKE['id'], 'clock_in': iso(d, 7), 'clock_out': iso(d, 16, 30), 'note': None, 'edited_by': None, 'edited_at': None}); pid += 1
    PUNCHES.append({'id': pid, 'employee_id': TONY['id'], 'clock_in': iso(d, 7), 'clock_out': iso(d, 15), 'note': None, 'edited_by': None, 'edited_at': None}); pid += 1
PUNCHES.append({'id': pid, 'employee_id': TONY['id'], 'clock_in': iso(lastmon + datetime.timedelta(days=5), 8), 'clock_out': None, 'note': None, 'edited_by': None, 'edited_at': None}); pid += 1
PUNCHES.append({'id': pid, 'employee_id': ME['id'], 'clock_in': iso(mon, 6, 45), 'clock_out': iso(mon, 15, 10), 'note': 'Forgot to clock out', 'edited_by': ME['id'], 'edited_at': iso(mon, 16)}); pid += 1
PUNCHES.append({'id': pid, 'employee_id': JAKE['id'], 'clock_in': iso(today, 7, 2), 'clock_out': None, 'note': None, 'edited_by': None, 'edited_at': None}); pid += 1
JOBT = [{'id': 1, 'employee_id': ME['id'], 'work_order_id': 1004, 'started_at': iso(mon, 7), 'ended_at': iso(mon, 10), 'note': None, 'work_orders': {'id': 1004, 'customers': C1}}]
LABOR = [{'id': 1, 'work_order_id': 1001, 'description': 'Install service body, wire strobes', 'hours': 3, 'rate': 125, 'employee_id': JAKE['id'], 'taxable': False}]
TABLES = {'time_punches': PUNCHES, 'job_time': JOBT, 'wo_labor': LABOR, 'profiles': [ME, JAKE, TONY], 'vendors': [{'id': 1, 'name': 'FleetPride'}], 'items': [ITEM, ITEM2], 'item_costs': [{'item_id': 1, 'cost': 21.4}], 'item_barcodes': ITEM['item_barcodes'],
          'customers': [C1, C2, C3], 'units': [U1, U2, U3], 'work_orders': WOS, 'wo_parts': [PART], 'inventory_txns': [TXN], 'schedule_events': EVS,
          'shop_settings': [{'id': 1, 'shop_name': 'Vanderbeek Truck Accessories', 'day_hours': 8, 'work_days': [1, 2, 3, 4, 5], 'labor_rate': 125, 'week_start': 1, 'ot_after': 40}]}
calls = []
def filt(rows, url):
    for k, v in parse_qsl(urlparse(url).query):
        if not rows or k not in rows[0]: continue
        op, _, val = v.partition('.')
        def f(r):
            x = r[k]
            if op == 'eq': return str(x).lower() == val.lower()
            if op == 'neq': return str(x) != val
            if op == 'is': return x is None if val == 'null' else True
            if op in ('gte', 'lte', 'lt', 'gt'):
                if x is None: return False
                a, b = (float(x), float(val)) if re.match(r'^-?[\d.]+$', val) else (str(x), val)
                return {'gte': a >= b, 'lte': a <= b, 'lt': a < b, 'gt': a > b}[op]
            if op == 'in': return str(x) in val.strip('()').split(',')
            return True
        rows = [r for r in rows if f(r)]
    return rows
def handle(route, request):
    url = request.url; m = re.search(r'/(rest/v1|auth/v1|functions/v1|realtime/v1)/([^?]*)', url)
    if not m: return route.abort()
    kind, path = m.group(1), m.group(2)
    calls.append((request.method, kind, path, request.post_data))
    hdr = {'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range'}
    if request.method == 'OPTIONS': return route.fulfill(status=200, headers={**hdr, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
    if kind == 'auth/v1':
        if path.startswith('token'): return route.fulfill(status=200, headers=hdr, body=json.dumps(SESSION))
        if path == 'user': return route.fulfill(status=200, headers=hdr, body=json.dumps(USER))
        return route.fulfill(status=204, headers=hdr, body='')
    if kind != 'rest/v1': return route.fulfill(status=200, headers=hdr, body='{"ok":true}')
    if path.startswith('rpc/'):
        fn = path[4:]
        body = {'shop_status': [{'employee_id': JAKE['id'], 'shift_since': iso(today, 7, 2), 'work_order_id': 1001, 'job_since': iso(today, 7, 10)}], 'wo_time': [{'employee_id': JAKE['id'], 'hours': 2.5, 'running': True}],
                'clock_in': {'id': 99, 'clock_in': iso(today, 8)}, 'start_job': {'id': 9}, 'stop_job': {}, 'clock_out': {}, 'setup_needed': False, 'find_item': [ITEM] if 'NOPE' not in (request.post_data or '') else [], 'receive_stock': 9, 'set_stock_count': 5, 'import_items': {'inserted': 3, 'updated': 0}, 'import_customers': {'inserted': 2, 'skipped': 0}}.get(fn, {})
        return route.fulfill(status=200, headers=hdr, body=json.dumps(body))
    rows = filt(TABLES.get(path, []), url)
    accept = request.headers.get('accept', '')
    if request.method == 'HEAD': return route.fulfill(status=200, headers={**hdr, 'content-range': f'0-0/{len(rows)}'}, body='')
    if request.method in ('PATCH', 'POST', 'DELETE') and 'vnd.pgrst.object' not in accept: return route.fulfill(status=204, headers=hdr, body='')
    if 'vnd.pgrst.object' in accept: return route.fulfill(status=200, headers=hdr, body=json.dumps(rows[0] if rows else None))
    return route.fulfill(status=200, headers={**hdr, 'content-range': f'0-{max(0,len(rows)-1)}/{len(rows)}'}, body=json.dumps(rows))

errors = []
IGN = ('fonts.g', 'ERR_', 'WebSocket', 'realtime', 'net::')
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    for vw, name in [((1180, 820), 'ipad'), ((820, 1180), 'ipadp'), ((390, 844), 'phone')]:
        ctx = b.new_context(viewport={'width': vw[0], 'height': vw[1]}, has_touch=(name != 'ipad'), device_scale_factor=2 if name == 'ipad' else 1)
        pg = ctx.new_page()
        pg.on('console', lambda m, n=name: errors.append(f'{n} console: {m.text[:200]}') if m.type == 'error' and not any(s in m.text for s in IGN) else None)
        pg.on('pageerror', lambda e, n=name: errors.append(f'{n} pageerror: {e}'))
        pg.route(re.compile(r'https://spafeayjscsmfyqcctrh\.supabase\.co/.*'), handle)
        pg.add_init_script('window.print = () => { window.__printed = (window.__printed||0) + 1; };')
        pg.goto('http://127.0.0.1:8770/index.html'); pg.wait_for_selector('#lf2', timeout=8000); pg.wait_for_timeout(300)
        pg.screenshot(path=f'{OUT}/{name}-login.png')
        pg.fill('#lu', 'caleb'); pg.fill('#lp', 'whatever1'); pg.click('#lf2 button')
        pg.wait_for_selector('.dash-top', timeout=8000); pg.wait_for_timeout(400)
        pg.screenshot(path=f'{OUT}/{name}-home.png', full_page=True)
        for h in ['time', 'schedule', 'workorders', 'wo-1001', 'new-wo', 'inventory', 'item-1', 'scan', 'customers', 'customer-1', 'employees', 'import', 'account', 'new-item', 'home']:
            pg.evaluate(f"location.hash = '{h}'"); pg.wait_for_timeout(450)
            txt = pg.inner_text('main')
            if 'didn’t load' in txt or txt.strip().startswith('Loading'): errors.append(f'{name} view {h}: {txt[:200]}')
            if h in ('schedule', 'wo-1001', 'inventory', 'item-1', 'employees', 'time') and name != 'ipadp': pg.screenshot(path=f'{OUT}/{name}-{h}.png', full_page=True)
        # logo goes home
        pg.evaluate("location.hash = 'inventory'"); pg.wait_for_timeout(300)
        pg.click('.topbar .logo'); pg.wait_for_timeout(400)
        if pg.evaluate('location.hash') != '#home': errors.append(f'{name}: logo did not go home')
        if name == 'ipad':
            pg.evaluate("location.hash = 'schedule'"); pg.wait_for_selector('.bgrid'); pg.wait_for_timeout(300)
            n0 = len(calls)
            src = pg.locator('.tray .tk[data-wo="1003"]').bounding_box()
            dst = pg.locator(f'.cell[data-date="{D(2)}"][data-tech="{JAKE["id"]}"]').bounding_box()
            pg.mouse.move(src['x'] + 40, src['y'] + 20); pg.mouse.down()
            for i in range(1, 16): pg.mouse.move(src['x'] + 40 + (dst['x'] + 50 - src['x'] - 40) * i / 15, src['y'] + 20 + (dst['y'] + 40 - src['y'] - 20) * i / 15)
            pg.screenshot(path=_os.path.join(OUT, 'ipad-dragging.png'))
            pg.mouse.up(); pg.wait_for_timeout(500)
            patches = [c for c in calls[n0:] if c[0] == 'PATCH' and c[2] == 'work_orders']
            print('DRAG PATCH:', patches[-1][3] if patches else 'NONE')
            if not patches or D(2) not in patches[-1][3] or JAKE['id'] not in patches[-1][3]: errors.append('drag did not save the right day/tech')
            if not pg.query_selector(f'.cell[data-date="{D(2)}"][data-tech="{JAKE["id"]}"] .tk[data-wo="1003"]'): errors.append('ticket not shown in new cell after drop')
            # multi-day: drag day 2 of 1002 to Thursday -> start should be Wednesday
            n0 = len(calls)
            pg.evaluate("""document.querySelector('.cell .tk[data-wo="1002"]').scrollIntoView({block:'center'})"""); pg.wait_for_timeout(200)
            src = pg.locator(f'.cell[data-date="{D(1)}"] .tk[data-wo="1002"]').bounding_box()
            dst = pg.locator(f'.cell[data-date="{D(3)}"][data-tech="{TONY["id"]}"]').bounding_box()
            pg.mouse.move(src['x'] + 30, src['y'] + 15); pg.mouse.down()
            for i in range(1, 12): pg.mouse.move(src['x'] + 30 + (dst['x'] + 40 - src['x'] - 30) * i / 11, src['y'] + 15 + (dst['y'] + 60 - src['y'] - 15) * i / 11)
            pg.screenshot(path=_os.path.join(OUT, 'ipad-multiday.png')); print('MD SRC', src, 'DST', dst)
            pg.mouse.up(); pg.wait_for_timeout(400)
            patches = [c for c in calls[n0:] if c[0] == 'PATCH' and c[2] == 'work_orders']
            print('MULTIDAY PATCH:', patches[-1][3] if patches else 'NONE')
            if not patches or D(2) not in patches[-1][3]: errors.append('multi-day drag start date wrong')
            # tap opens quick dialog
            pg.click('.tk[data-wo="1001"]'); pg.wait_for_selector('#qf', timeout=3000)
            pg.click('dialog [data-x]'); pg.wait_for_timeout(200)
            # add button opens chooser, then appointment dialog
            pg.hover(f'.cell[data-date="{D(4)}"][data-tech="{JAKE["id"]}"]'); pg.click(f'.cell[data-date="{D(4)}"][data-tech="{JAKE["id"]}"] .add'); pg.wait_for_selector('dialog [data-k=time_off]')
            pg.screenshot(path=_os.path.join(OUT, 'ipad-add.png'))
            pg.click('dialog [data-k=time_off]'); pg.wait_for_selector('#evf'); pg.fill('#v1', 'Doctor'); n0 = len(calls); pg.click('#evf button.primary'); pg.wait_for_timeout(400)
            posts = [c for c in calls[n0:] if c[0] == 'POST' and c[2] == 'schedule_events']
            print('EVENT POST:', posts[-1][3] if posts else 'NONE')
            if not posts: errors.append('event not saved')
            # list mode
            pg.click('#smode button[data-m=list]'); pg.wait_for_timeout(300); pg.screenshot(path=_os.path.join(OUT, 'ipad-schedule-list.png'), full_page=True)
            pg.click('#smode button[data-m=board]'); pg.wait_for_timeout(200)
        if name == 'ipad':
            pg.evaluate("location.hash = 'home'"); pg.wait_for_selector('#clockbox [data-c=in]'); n0 = len(calls)
            pg.click('#clockbox [data-c=in]'); pg.wait_for_timeout(500)
            if not any(c[2] == 'rpc/clock_in' for c in calls[n0:]): errors.append('clock in not called')
            pg.evaluate("location.hash = 'wo-1001'"); pg.wait_for_selector('#jstart'); n0 = len(calls)
            pg.click('#jstart'); pg.wait_for_timeout(500)
            sj = [c for c in calls[n0:] if c[2] == 'rpc/start_job']
            print('START JOB:', sj[-1][3] if sj else 'NONE')
            if not sj or '1001' not in (sj[-1][3] or ''): errors.append('start job not called with WO')
            pg.click('#lbclock'); pg.wait_for_selector('#lbf'); hv = pg.input_value('#l2'); rv = pg.input_value('#l3'); print('BILL CLOCK prefill hours', hv, 'rate', rv)
            pg.fill('#l2', '1.5'); n0 = len(calls); pg.click('#lbf button.primary'); pg.wait_for_timeout(400)
            if not any(c[0] == 'POST' and c[2] == 'wo_labor' for c in calls[n0:]): errors.append('labor not saved')
            pg.screenshot(path=_os.path.join(OUT, 'ipad-wo-labor.png'), full_page=True)
            pg.evaluate("location.hash = 'time'"); pg.wait_for_selector('#ttabs')
            for tb in ['now', 'sheets', 'payroll']:
                pg.click(f'#ttabs [data-t={tb}]'); pg.wait_for_timeout(500)
                pg.screenshot(path=f'{OUT}/ipad-time-{tb}.png', full_page=True)
            print('PAYROLL TEXT:', pg.inner_text('#tpane')[:400].replace('\n', ' | '))
            with pg.expect_download() as dl:
                pg.click('#pcsv')
            path = dl.value.path(); csv = open(path).read(); print('CSV head:', csv[:300].replace('\r\n', ' / '))
            if 'Regular hours' not in csv: errors.append('csv missing summary')
            pg.click('#pprint'); pg.wait_for_timeout(400)
            pg.click('#ttabs [data-t=sheets]'); pg.wait_for_selector('[data-pe]'); pg.click('[data-pe]'); pg.wait_for_selector('#pdf'); n0 = len(calls)
            pg.click('#pdf button.primary'); pg.wait_for_timeout(400)
            if not any(c[0] == 'PATCH' and c[2] == 'time_punches' for c in calls[n0:]): errors.append('punch edit not saved')
        if name == 'phone':
            pg.evaluate("location.hash = 'schedule'"); pg.wait_for_timeout(500); pg.screenshot(path=_os.path.join(OUT, 'phone-schedule.png'), full_page=True)
            pg.click('#more'); pg.wait_for_timeout(300); pg.screenshot(path=_os.path.join(OUT, 'phone-drawer.png'))
        ctx.close()
    b.close()
srv.shutdown()
print('ERRORS:', json.dumps(errors, indent=1) if errors else 'none')
