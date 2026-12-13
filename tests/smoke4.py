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
srv = socketserver.TCPServer(('127.0.0.1', 8769), H); threading.Thread(target=srv.serve_forever, daemon=True).start()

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
            'customers': c, 'units': u, 'wo_parts': [{'qty': 2, 'unit_price': 38.5}], 'kind': 'job', 'counter_sale': False}
WOS = [wo(1001, C1, U1, 'in_progress', T, 1, 4, JAKE['id'], 'Install service body, wire strobes'),
       wo(1002, C2, U2, 'open', D(0), 3, 18, TONY['id'], 'Build out flatbed with toolboxes and headache rack'),
       wo(1003, C3, U3, 'open', None, 1, 2.5, None, 'Spray-in bedliner'),
       wo(1004, C1, U1, 'waiting_parts', D(1), 1, 3, ME['id'], 'Replace hitch, waiting on receiver'),
       wo(1005, C3, U3, 'complete', D(0), 1, 1.5, JAKE['id'], 'Mount mud flaps'),
       wo(1006, C2, U2, 'open', None, 1, 6, None, 'Plow mount and wiring'),
       dict(wo(1007, C1, U1, 'open', None, 1, 4, None, 'Quote: LED light bar and switch panel'), kind='estimate')]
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
BACKUP_FILES = [{'name': 'shop-data-2026-12-06.zip', 'id': 'a', 'metadata': {'size': 48211}}, {'name': 'shop-data-2026-11-29.zip', 'id': 'b', 'metadata': {'size': 47002}}]
TABLES['backup_log'] = [{'id': 2, 'made_at': '2026-12-06T08:00:04Z', 'kind': 'weekly', 'file': 'shop-data-2026-12-06.zip', 'row_count': 1200, 'bytes': 48211}]
TABLES['job_templates'] = []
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
    url = request.url; m = re.search(r'/(rest/v1|auth/v1|functions/v1|realtime/v1|storage/v1)/([^?]*)', url)
    if not m: return route.abort()
    kind, path = m.group(1), m.group(2)
    try: pdata = request.post_data
    except Exception: pdata = 'BINARY:' + str(len(request.post_data_buffer or b''))
    calls.append((request.method, kind, path, pdata))
    hdr = {'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range'}
    if request.method == 'OPTIONS': return route.fulfill(status=200, headers={**hdr, 'access-control-allow-headers': '*', 'access-control-allow-methods': '*'})
    if kind == 'auth/v1':
        if path.startswith('token'): return route.fulfill(status=200, headers=hdr, body=json.dumps(SESSION))
        if path == 'user': return route.fulfill(status=200, headers=hdr, body=json.dumps(USER))
        return route.fulfill(status=204, headers=hdr, body='')
    if kind == 'storage/v1':
        if path.startswith('object/list/'):
            return route.fulfill(status=200, headers=hdr, body=json.dumps(BACKUP_FILES if path.endswith('backups') else []))
        if path.startswith('object/backups/') and request.method == 'GET':
            return route.fulfill(status=200, headers={'content-type': 'application/zip', 'access-control-allow-origin': '*'}, body=b'PK\x05\x06' + b'\x00' * 18)
        if path.startswith('object/sign/') and request.method == 'GET':
            return route.fulfill(status=200, headers={'content-type': 'image/jpeg', 'access-control-allow-origin': '*'}, path=_os.path.join(REPO, 'brand/trucks-login.jpg'))
        if path.startswith('object/sign/'):
            paths = json.loads(pdata or '{}').get('paths', [])
            return route.fulfill(status=200, headers=hdr, body=json.dumps([{'path': p_, 'signedURL': '/object/sign/wo-photos/' + p_ + '?token=x', 'error': None} for p_ in paths]))
        if request.method == 'DELETE': return route.fulfill(status=200, headers=hdr, body='[]')
        return route.fulfill(status=200, headers=hdr, body=json.dumps({'Key': path, 'Id': 'x'}))
    if kind == 'functions/v1' and path == 'backup': return route.fulfill(status=200, headers=hdr, body=json.dumps({'file': 'shop-data-x.zip', 'rows': 1234, 'bytes': 52000}))
    if kind != 'rest/v1': return route.fulfill(status=200, headers=hdr, body='{"ok":true}')
    if request.method == 'PATCH' and path == 'shop_settings' and pdata:
        TABLES['shop_settings'][0].update(json.loads(pdata))
    if path.startswith('rpc/'):
        fn = path[4:]
        body = {'shop_status': [{'employee_id': JAKE['id'], 'shift_since': iso(today, 7, 2), 'work_order_id': 1001, 'job_since': iso(today, 7, 10)}], 'wo_time': [{'employee_id': JAKE['id'], 'hours': 2.5, 'running': True}],
                'clock_in': {'id': 99, 'clock_in': iso(today, 8)}, 'start_job': {'id': 9}, 'stop_job': {}, 'clock_out': {}, 'setup_needed': False, 'find_item': [ITEM] if 'NOPE' not in (pdata or '') else [], 'receive_stock': 9, 'set_stock_count': 5, 'import_items': {'inserted': 3, 'updated': 0}, 'import_customers': {'inserted': 2, 'skipped': 0}}.get(fn, {})
        if fn in RPC_EXTRA: body = RPC_EXTRA[fn]
        return route.fulfill(status=200, headers=hdr, body=json.dumps(body))
    rows = filt(TABLES.get(path, []), url)
    accept = request.headers.get('accept', '')
    if request.method == 'HEAD': return route.fulfill(status=200, headers={**hdr, 'content-range': f'0-0/{len(rows)}'}, body='')
    if request.method in ('PATCH', 'POST', 'DELETE') and 'vnd.pgrst.object' not in accept: return route.fulfill(status=204, headers=hdr, body='')
    if 'vnd.pgrst.object' in accept: return route.fulfill(status=200, headers=hdr, body=json.dumps(rows[0] if rows else None))
    return route.fulfill(status=200, headers={**hdr, 'content-range': f'0-{max(0,len(rows)-1)}/{len(rows)}'}, body=json.dumps(rows))

# Extra mock data for invoices, orders, photos, reports
V2 = {'id': 2, 'name': 'Knapheide'}
TABLES['vendors'] = [{'id': 1, 'name': 'FleetPride'}, V2]
for it in TABLES['items']: it.setdefault('max_qty', 0)
TABLES['shop_settings'][0].update({'tax_rate': 7, 'labor_taxable': False, 'shop_address': '1205 A Ave E\nOskaloosa, IA 52577', 'shop_phone': '641-628-9350', 'invoice_note': 'Thank you for your business.', 'time_zone': 'America/Chicago'})
dago = lambda n: str(today - datetime.timedelta(days=n))
def inv(i, c, wo_id, st, idate, due, total, paid, extra={}):
    r = {'id': i, 'work_order_id': wo_id, 'customer_id': c['id'], 'invoice_date': idate, 'due_date': due, 'terms': c['terms'], 'status': st, 'tax_rate': 7, 'tax_exempt': c['tax_exempt'],
         'parts_total': round(total * 0.6, 2), 'labor_total': round(total * 0.4, 2), 'taxable_total': round(total * 0.6, 2), 'tax': 0, 'total': total, 'paid': paid, 'balance': round(total - paid, 2),
         'po_number': 'PO-4471' if i == 5001 else None, 'unit_label': 'Unit 214, 2014 Freightliner M2', 'notes': None, 'created_at': idate + 'T15:00:00Z', 'voided_at': None, 'void_reason': None, 'customers': c}
    r.update(extra); return r
INVS = [inv(5001, C3, 1005, 'open', T, T, 120.37, 0), inv(5002, C1, 1001, 'open', dago(45), dago(15), 1850, 500), inv(5003, C2, 1002, 'paid', dago(20), dago(20), 960, 960),
        inv(5004, C1, 1004, 'void', dago(10), dago(10), 300, 0, {'voided_at': dago(9) + 'T10:00:00Z', 'void_reason': 'Wrong unit'}), inv(5005, C2, 1006, 'open', dago(100), dago(95), 4200, 0)]
LINES = [{'id': 1, 'invoice_id': 5001, 'kind': 'part', 'part_number': 'LF9009', 'description': 'Lube filter, Fleetguard', 'qty': 2, 'unit_price': 38.5, 'unit_cost': 21.4, 'taxable': True, 'item_id': 1, 'employee_id': None, 'line_total': 77, 'sort': 1},
         {'id': 2, 'invoice_id': 5001, 'kind': 'labor', 'part_number': None, 'description': 'Mount mud flaps', 'qty': 0.3, 'unit_price': 125, 'unit_cost': None, 'taxable': False, 'item_id': None, 'employee_id': JAKE['id'], 'line_total': 37.5, 'sort': 1000000002}]
PAYS = [{'id': 1, 'invoice_id': 5002, 'amount': 500, 'method': 'check', 'reference': '10442', 'paid_on': dago(30), 'received_by': ME['id'], 'created_at': dago(30) + 'T15:00:00Z'}]
def so(i, c, v, st, desc, **k):
    r = {'id': i, 'customer_id': c['id'], 'unit_id': 1 if c['id'] == 1 else None, 'vendor_id': v['id'], 'item_id': None, 'part_number': k.get('pn'), 'description': desc, 'qty': k.get('qty', 1), 'unit_cost': k.get('cost'), 'unit_price': k.get('price'),
         'deposit': None, 'status': st, 'vendor_ref': k.get('ref'), 'expected_date': k.get('exp'), 'ordered_at': k.get('oat'), 'arrived_at': None, 'work_order_id': k.get('wo'), 'notes': None, 'created_at': dago(5) + 'T15:00:00Z',
         'customers': {'id': c['id'], 'name': c['name']}, 'vendors': {'name': v['name']}, 'units': U1 if c['id'] == 1 else None}
    return r
F1 = {'id': 1, 'name': 'FleetPride'}
SOS = [so(1, C1, F1, 'to_order', 'Aluminum underbody toolbox 36in', pn='BUY-1702405', qty=2, cost=240, price=349),
       so(2, C1, V2, 'ordered', 'Headache rack, black', pn='KN-HR84', cost=610, price=899, ref='SO-88231', exp=D(3), oat=dago(3) + 'T14:00:00Z'),
       so(3, C3, F1, 'arrived', 'Whelen strobe kit', pn='WH-ION4', qty=1, cost=180, price=289, oat=dago(6) + 'T14:00:00Z'),
       so(4, C2, V2, 'on_wo', 'Flatbed side rails', pn='KN-SR12', qty=2, cost=150, price=225, wo=1002, oat=dago(12) + 'T14:00:00Z')]
POS = [{'id': 2001, 'vendor_id': 1, 'status': 'draft', 'vendor_ref': None, 'ordered_at': None, 'expected_date': None, 'notes': None, 'created_at': dago(1) + 'T15:00:00Z', 'vendors': {'id': 1, 'name': 'FleetPride', 'phone': '641-555-0199', 'email': 'orders@example.com'}, 'po_lines': [{'qty': 4, 'qty_received': 0, 'unit_cost': 20}]},
       {'id': 2002, 'vendor_id': 2, 'status': 'ordered', 'vendor_ref': 'SO-88231', 'ordered_at': dago(3) + 'T14:00:00Z', 'expected_date': D(3), 'notes': None, 'created_at': dago(3) + 'T14:00:00Z', 'vendors': {'id': 2, 'name': 'Knapheide', 'phone': None, 'email': None}, 'po_lines': [{'qty': 1, 'qty_received': 0, 'unit_cost': 610}]}]
POL = [{'id': 1, 'po_id': 2001, 'item_id': 2, 'special_order_id': None, 'part_number': 'FF5488', 'description': 'Fuel filter', 'qty': 4, 'qty_received': 0, 'unit_cost': 20, 'items': {'part_number': 'FF5488', 'description': 'Fuel filter', 'qty_on_hand': 1, 'bin': 'A4'}, 'special_orders': None},
       {'id': 2, 'po_id': 2002, 'item_id': None, 'special_order_id': 2, 'part_number': 'KN-HR84', 'description': 'Headache rack, black', 'qty': 1, 'qty_received': 0, 'unit_cost': 610, 'items': None, 'special_orders': {'id': 2, 'customer_id': 1, 'customers': {'name': C1['name']}}, 'purchase_orders': {'status': 'ordered'}},
       {'id': 3, 'po_id': 2002, 'item_id': 1, 'special_order_id': None, 'part_number': 'LF9009', 'description': 'Lube filter', 'qty': 6, 'qty_received': 2, 'unit_cost': 21, 'items': {'part_number': 'LF9009', 'description': 'Lube filter', 'qty_on_hand': 6, 'bin': 'A3'}, 'special_orders': None}]
PHOTOS = [{'id': 1, 'work_order_id': 1001, 'path': '1001/1-a.jpg', 'caption': 'Driver side before', 'taken_by': JAKE['id'], 'created_at': dago(1) + 'T15:00:00Z'},
          {'id': 2, 'work_order_id': 1001, 'path': '1001/2-b.jpg', 'caption': None, 'taken_by': ME['id'], 'created_at': dago(1) + 'T16:00:00Z'}]
TABLES['wo_parts'].append(dict(PART, id=2, work_order_id=1003, item_id=2, part_number='FF5488', description='Fuel filter', qty=1, unit_price=44, taxable=True))
TABLES['vendors'] = [{'id': 1, 'name': 'FleetPride', 'terms': 'Net 30', 'phone': '641-555-0199', 'email': 'orders@example.com', 'address': 'PO Box 847\nWichita, KS 67201', 'account_no': 'VTA-2210', 'notes': None, 'created_at': dago(90) + 'T00:00:00Z'},
                     {'id': 2, 'name': 'Knapheide', 'terms': 'Net 15', 'phone': None, 'email': None, 'address': None, 'account_no': None, 'notes': None, 'created_at': dago(90) + 'T00:00:00Z'}]
TABLES['shop_settings'][0]['next_check'] = 10501
VB = lambda i, v, num, amt, bdate, due, st='open', pid=None, po=None: {'id': i, 'vendor_id': v['id'], 'bill_number': num, 'bill_date': bdate, 'due_date': due, 'amount': amt, 'po_id': po, 'memo': None, 'status': st, 'payment_id': pid,
    'created_at': bdate + 'T12:00:00Z', 'vendors': {'id': v['id'], 'name': v['name'], 'terms': v['terms']}}
TABLES['vendor_bills'] = [VB(1, TABLES['vendors'][0], 'FP-88213', 412.18, dago(25), D(1), po=2001), VB(2, TABLES['vendors'][0], 'CM-4410', -20, dago(10), dago(10)),
                          VB(3, TABLES['vendors'][1], 'K-55102', 610, dago(5), D(8)), VB(4, TABLES['vendors'][0], 'FP-87001', 1200, dago(40), dago(10), 'paid', 1)]
TABLES['vendor_payments'] = [{'id': 1, 'vendor_id': 1, 'paid_on': dago(3), 'method': 'check', 'reference': '10500', 'amount': 1200, 'memo': None, 'voided_at': None, 'void_reason': None, 'created_at': dago(3) + 'T12:00:00Z',
                              'vendors': {'name': 'FleetPride', 'address': 'PO Box 847\nWichita, KS 67201', 'account_no': 'VTA-2210'}, 'vendor_bills': [{'id': 4}]}]
TABLES.update({'invoices': INVS, 'invoice_lines': LINES, 'payments': PAYS, 'special_orders': SOS, 'purchase_orders': POS, 'po_lines': POL, 'wo_photos': PHOTOS})
def month_rows():
    out = []; d = today.replace(day=1)
    for i in range(12):
        m = d.month - i; y = d.year
        while m <= 0: m += 12; y -= 1
        p = 9000 + (i * 1373 % 7000); l = 5200 + (i * 911 % 4000)
        out.append({'month': f'{y}-{m:02d}-01', 'invoices': 20 + i % 9, 'parts': p, 'labor': l, 'tax': round(p * .07, 2), 'total': round(p + l + p * .07, 2)})
    return out
RPC_EXTRA = {'create_invoice': 5001, 'void_invoice': None, 'special_arrived': 1, 'special_to_wo': 1, 'po_mark_ordered': None, 'po_receive': 2, 'set_next_number': None,
             'next_numbers': {'invoice': 5006, 'work_order': 1008, 'purchase_order': 2003},
             'reorder_list': [{'item_id': 2, 'part_number': 'FF5488', 'description': 'Fuel filter', 'vendor_id': 1, 'qty_on_hand': 1, 'reorder_point': 4, 'max_qty': 0, 'on_order': 0, 'cost': 20},
                              {'item_id': 7, 'part_number': 'GRM-55', 'description': 'Grommet kit', 'vendor_id': None, 'qty_on_hand': 0, 'reorder_point': 3, 'max_qty': 10, 'on_order': 0, 'cost': 4}],
             'report_sales': month_rows(), 'report_payments': [{'month': str(today.replace(day=1)), 'method': 'check', 'amount': 18200}, {'month': str(today.replace(day=1)), 'method': 'card', 'amount': 6400}, {'month': str(today.replace(day=1)), 'method': 'cash', 'amount': 820}],
             'report_parts': [{'part_number': 'LF9009', 'description': 'Lube filter', 'qty': 40, 'revenue': 1540, 'cost': 856, 'missing_cost': 0}, {'part_number': '', 'description': 'Custom headache rack', 'qty': 1, 'revenue': 1150, 'cost': 0, 'missing_cost': 1}],
             'report_techs': [{'employee_id': JAKE['id'], 'shift_hours': 172, 'job_hours': 150, 'billed_hours': 161}, {'employee_id': TONY['id'], 'shift_hours': 160, 'job_hours': 131, 'billed_hours': 118}]}

RPC_EXTRA.update({'pay_bills': [1], 'void_vendor_payment': None})
errors = []
IGN = ('fonts.g', 'ERR_', 'WebSocket', 'realtime', 'net::')
def ev(pg, h, wait=500):
    pg.evaluate(f"location.hash = '{h}'"); pg.wait_for_timeout(wait)
    txt = pg.inner_text('main')
    if 'didn’t load' in txt: errors.append(f'view {h}: {txt[:300]}')
    return txt
def last(n0, method, path):
    c = [x for x in calls[n0:] if x[0] == method and x[2] == path]
    return c[-1][3] if c else None
def need(cond, msg):
    if not cond: errors.append(msg)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    for vw, name in [((1180, 820), 'ipad'), ((390, 844), 'phone')]:
        ctx = b.new_context(viewport={'width': vw[0], 'height': vw[1]}, has_touch=(name != 'ipad'), device_scale_factor=2 if name == 'ipad' else 1, accept_downloads=True)
        pg = ctx.new_page()
        pg.on('console', lambda m, n=name: errors.append(f'{n} console: {m.text[:300]}') if m.type == 'error' and not any(s in m.text for s in IGN) else None)
        pg.on('pageerror', lambda e, n=name: errors.append(f'{n} pageerror: {e}'))
        pg.route(re.compile(r'https://spafeayjscsmfyqcctrh\.supabase\.co/.*'), handle)
        pg.add_init_script('window.print = () => { window.__printed = (window.__printed||0) + 1; };')
        pg.goto('http://127.0.0.1:8769/index.html'); pg.wait_for_selector('#lf2', timeout=8000)
        pg.fill('#lu', 'caleb'); pg.fill('#lp', 'whatever1'); pg.click('#lf2 button')
        pg.wait_for_selector('.dash-top', timeout=8000); pg.wait_for_timeout(500)
        need(pg.query_selector('.todo') is not None, f'{name}: office to-do missing'); print('TODO:', pg.inner_text('.todo').replace('\n', ' | '))
        pg.screenshot(path=f'{OUT}/n-{name}-home.png', full_page=True)
        for h in ['invoices', 'invoice-5001', 'invoice-5002', 'invoice-5004', 'orders', 'po-2001', 'po-2002', 'reports', 'wo-1001', 'wo-1005', 'wo-1007', 'customer-1', 'workorders', 'account', 'new-est', 'item-1', 'schedule', 'scan', 'time']:
            ev(pg, h, 650)
            if h in ('invoices', 'invoice-5002', 'orders', 'po-2001', 'reports', 'wo-1001', 'wo-1007', 'customer-1', 'account', 'po-2002', 'invoice-5004'):
                pg.screenshot(path=f'{OUT}/n-{name}-{h}.png', full_page=True)
        if name == 'ipad':
            # estimate approve
            ev(pg, 'wo-1007'); need(pg.query_selector('#eappr') is not None, 'no approve button on estimate')
            need(pg.query_selector('#wlabor .jobclock[hidden]') is not None, 'job clock shown on estimate')
            n0 = len(calls); pg.click('#eappr'); pg.wait_for_selector('dialog [data-ok]'); pg.click('dialog [data-ok]'); pg.wait_for_timeout(500)
            body = last(n0, 'PATCH', 'work_orders'); print('APPROVE:', body); need(body and '"kind":"job"' in body, 'approve did not set kind job')
            # estimates tab
            pg.evaluate("localStorage.setItem('shop.woFilter', JSON.stringify({tab:'estimates'}))"); ev(pg, 'workorders', 700)
            need('1007' in pg.inner_text('#wlist'), 'estimate not in Estimates tab'); need('1001' not in pg.inner_text('#wlist'), 'job in Estimates tab')
            pg.screenshot(path=_os.path.join(OUT, 'n-ipad-estimates.png'), full_page=True)
            # create invoice from complete WO
            ev(pg, 'wo-1005'); need(pg.query_selector('#winv') is None and 'Invoice #5001' in pg.inner_text('main'), 'invoiced WO should link to its invoice')
            ev(pg, 'wo-1003'); need(pg.query_selector('#winv') is not None, 'no create invoice button')
            tot = pg.inner_text('#wtotal'); print('WO TOTALS:', tot.replace('\n', ' | ')); need('Sales tax 7%' in tot, 'tax not shown on WO totals')
            n0 = len(calls); pg.click('#winv'); pg.wait_for_selector('dialog [data-ok]'); print('CONFIRM:', pg.inner_text('dialog p')); pg.click('dialog [data-ok]'); pg.wait_for_timeout(800)
            need(any(c[2] == 'rpc/create_invoice' and '1003' in (c[3] or '') for c in calls[n0:]), 'create_invoice not called'); need(pg.evaluate('location.hash') == '#invoice-5001', 'did not open invoice')
            # payment: check
            pg.wait_for_selector('#ipay'); pg.click('#ipay'); pg.wait_for_selector('#payf'); pg.click('#payf [data-m=check]'); pg.fill('#pr', '20991'); pg.fill('#pa', '100')
            n0 = len(calls); pg.click('#payf button.primary'); pg.wait_for_timeout(500)
            body = last(n0, 'POST', 'payments'); print('PAYMENT:', body); need(body and '"method":"check"' in body and '"amount":100' in body and '20991' in body, 'payment wrong')
            # cash overpay -> change
            ev(pg, 'invoice-5001'); pg.click('#ipay'); pg.wait_for_selector('#payf'); pg.fill('#pa', '200'); pg.wait_for_timeout(100)
            print('CHANGE:', pg.inner_text('#pchg')); need('Change due' in pg.inner_text('#pchg'), 'no change due shown')
            n0 = len(calls); pg.click('#payf button.primary'); pg.wait_for_timeout(500)
            body = last(n0, 'POST', 'payments'); print('CASH PAYMENT:', body); need(body and '"amount":120.37' in body, 'cash overpay not capped at balance')
            # print invoice
            ev(pg, 'invoice-5001'); pg.click('#iprint'); pg.wait_for_timeout(500); need(pg.evaluate('window.__printed') >= 1, 'print not triggered')
            pt = pg.inner_text('#print-area'); print('PRINT:', pt[:600].replace('\n', ' | ')); need('Invoice #' in pt and '5001' in pt and 'Sales Tax (7%)' in pt and 'Balance Due' in pt and 'P.O. No.' in pt and 'PO-4471' in pt, 'invoice print missing info'); pg.emulate_media(media='print'); pg.screenshot(path=_os.path.join(OUT, 'n-print-invoice.png'), full_page=True); pg.emulate_media(media='screen')
            # void
            pg.click('#ivoid'); pg.wait_for_selector('#vf'); pg.fill('#vr', 'Test'); n0 = len(calls); pg.click('#vf button'); pg.wait_for_timeout(500)
            need(any(c[2] == 'rpc/void_invoice' for c in calls[n0:]), 'void not called')
            # aging
            ev(pg, 'home', 400); pg.evaluate("localStorage.setItem('shop.invTab', JSON.stringify('aging'))"); ev(pg, 'invoices', 700)
            at = pg.inner_text('#ipane2'); print('AGING:', at[:400].replace('\n', ' | ')); need('Over 90' in at and 'Mahaska' in at, 'aging wrong')
            pg.screenshot(path=_os.path.join(OUT, 'n-ipad-aging.png'), full_page=True)
            with pg.expect_download() as dl: pg.click('#acsv')
            print('AGING CSV:', open(dl.value.path()).read()[:200].replace('\r\n', ' / '))
            # special orders: arrive the ordered one, then move to new WO with appointment
            pg.evaluate("localStorage.setItem('shop.ordersTab', JSON.stringify('special')); localStorage.setItem('shop.soFilter', JSON.stringify({f:'waiting'}))"); ev(pg, 'orders', 700)
            st = pg.inner_text('#solist'); print('SO LIST:', st[:500].replace('\n', ' | ')); need('Knapheide' in st and 'FleetPride' in st, 'vendor missing on special orders')
            n0 = len(calls); pg.click('[data-one=arrived][data-id="2"]'); pg.wait_for_selector('dialog [data-ok]', timeout=3000)
            need(any(c[2] == 'rpc/special_arrived' for c in calls[n0:]), 'special_arrived not called')
            pg.click('dialog [data-ok]'); pg.wait_for_selector('#mvf', timeout=3000)
            pg.screenshot(path=_os.path.join(OUT, 'n-ipad-move.png'))
            pg.fill('#mv1', D(4)); pg.fill('#mv2', '08:00'); pg.select_option('#mv3', JAKE['id']); pg.fill('#mv4', '3')
            n0 = len(calls); pg.click('#mvf button.primary'); pg.wait_for_timeout(800)
            wob = last(n0, 'POST', 'work_orders'); evb = last(n0, 'POST', 'schedule_events'); print('MOVE WO:', wob); print('MOVE EVENT:', evb)
            need(wob and D(4) in wob and JAKE['id'] in wob and 'Headache rack' in wob, 'move: new WO wrong')
            need(evb and '08:00' in evb and 'appointment' in evb, 'move: appointment not created')
            need(any(c[2] == 'rpc/special_to_wo' for c in calls[n0:]), 'special_to_wo not called'); print('AFTER MOVE HASH:', pg.evaluate('location.hash'))
            # new special order
            ev(pg, 'home', 400); ev(pg, 'orders', 700); pg.click('#onewso'); pg.wait_for_selector('#sof2'); pg.click('#socp'); pg.wait_for_selector('#cr .list-item'); pg.click('#cr .list-item >> nth=0'); pg.wait_for_selector('#sof2')
            pg.fill('#so2', 'Knapheide'); pg.fill('#so3', 'KN-TB60'); pg.fill('#so4', 'Crossover toolbox'); pg.fill('#so5', '1'); pg.fill('#so8', '520')
            n0 = len(calls); pg.click('#sof2 button.primary'); pg.wait_for_timeout(600)
            body = last(n0, 'POST', 'special_orders'); print('NEW SO:', body); need(body and '"vendor_id":2' in body and '"customer_id":1' in body, 'new special order wrong')
            # mark ordered bulk
            ev(pg, 'home', 400); pg.evaluate("localStorage.setItem('shop.soFilter', JSON.stringify({f:'waiting'}))"); ev(pg, 'orders', 700); pg.check('[data-pick="1"]'); pg.wait_for_timeout(100); need(not pg.is_hidden('#sobulk'), 'bulk bar hidden'); pg.click('[data-b=ordered]'); pg.wait_for_selector('#mof'); pg.fill('#mo1', 'FP-551'); n0 = len(calls); pg.click('#mof button'); pg.wait_for_timeout(500)
            body = last(n0, 'PATCH', 'special_orders'); print('MARK ORDERED:', body); need(body and 'FP-551' in body and '"status":"ordered"' in body, 'mark ordered wrong')
            # PO draft: mark ordered, scan add
            ev(pg, 'po-2001', 700); n0 = len(calls); pg.fill('#pocode', 'LF9009'); pg.press('#pocode', 'Enter'); pg.wait_for_timeout(500)
            need(any(c[0] == 'POST' and c[2] == 'po_lines' for c in calls[n0:]), 'scan add to PO failed')
            ev(pg, 'po-2001', 700); pg.click('#pomark'); pg.wait_for_selector('#pmf'); pg.fill('#pm1', 'WEB-9921'); n0 = len(calls); pg.click('#pmf button'); pg.wait_for_timeout(500)
            need(any(c[2] == 'rpc/po_mark_ordered' and 'WEB-9921' in (c[3] or '') for c in calls[n0:]), 'po_mark_ordered not called')
            # PO receive
            ev(pg, 'po-2002', 700); pg.click('#porecv'); pg.wait_for_selector('#rpf'); pg.screenshot(path=_os.path.join(OUT, 'n-ipad-receive.png'))
            n0 = len(calls); pg.click('#rpf button.primary'); pg.wait_for_timeout(600)
            body = [c for c in calls[n0:] if c[2] == 'rpc/po_receive']; print('RECEIVE:', body[-1][3] if body else None); need(body and '"qty":4' in body[-1][3] and '"qty":1' in body[-1][3], 'receive quantities wrong')
            if pg.query_selector('dialog[open] [data-ok]'): pg.click('dialog [data-ok]'); pg.wait_for_timeout(500)
            print('AFTER RECEIVE HASH:', pg.evaluate('location.hash'))
            # reorder -> create PO
            ev(pg, 'home', 400); pg.evaluate("localStorage.setItem('shop.ordersTab', JSON.stringify('reorder'))"); ev(pg, 'orders', 700)
            pg.screenshot(path=_os.path.join(OUT, 'n-ipad-reorder.png'), full_page=True)
            print('REORDER:', pg.inner_text('#opane')[:400].replace('\n', ' | '))
            n0 = len(calls); pg.click('[data-mk="1"]'); pg.wait_for_timeout(700)
            body = last(n0, 'POST', 'po_lines'); print('REORDER PO LINES:', body); need(body and '"qty":7' in body and '"special_order_id":1' in body, 'reorder PO lines wrong')
            # reports chart hover
            ev(pg, 'reports', 900); pg.hover('.chart .col >> nth=3'); pg.wait_for_timeout(200); print('TIP:', pg.inner_text('.chart .tip').replace('\n', ' | '))
            pg.screenshot(path=_os.path.join(OUT, 'n-ipad-reports-hover.png'))
            # photos upload
            ev(pg, 'wo-1001', 900); need(len(pg.query_selector_all('.photos .ph-t img')) == 2, 'photos not shown')
            n0 = len(calls); pg.set_input_files('#phfile', _os.path.join(REPO, 'brand/trucks-band.jpg')); pg.wait_for_timeout(1500)
            up = [c for c in calls[n0:] if c[1] == 'storage/v1' and c[0] == 'POST' and c[2].startswith('object/wo-photos/1001/')]
            need(up, 'photo upload not sent'); need(any(c[0] == 'POST' and c[2] == 'wo_photos' for c in calls[n0:]), 'photo row not saved')
            if up: print('UPLOAD:', up[-1][3][:40])
            pg.click('.photos .ph-t >> nth=0'); pg.wait_for_selector('.lightbox img'); pg.screenshot(path=_os.path.join(OUT, 'n-ipad-photo.png')); pg.click('dialog [data-x]')
            need('arrived for this customer' not in pg.inner_text('#wso') if pg.query_selector('#wso:not([hidden])') else True, 'n/a')
            # special order panel on WO for C3 (arrived strobe)
            ev(pg, 'wo-1005', 800); so_txt = pg.inner_text('#wso') if pg.query_selector('#wso') else ''; print('WO SO PANEL:', so_txt[:200].replace('\n', ' | '))
            # account: numbers + export
            ev(pg, 'account', 800); pg.fill('#c1n', '7001'); n0 = len(calls); pg.click('#numf button'); pg.wait_for_timeout(500)
            need(any(c[2] == 'rpc/set_next_number' and '7001' in (c[3] or '') for c in calls[n0:]), 'set_next_number not called')
            ev(pg, 'account', 800)
            with pg.expect_download(timeout=20000) as dl: pg.click('#dlall')
            import zipfile; z = zipfile.ZipFile(dl.value.path()); names = z.namelist(); print('ZIP:', dl.value.suggested_filename, len(names), names[:5])
            need(z.testzip() is None and 'invoices.csv' in names and 'customers.csv' in names, 'zip bad')
            print('INVOICES CSV:', z.read('invoices.csv').decode('utf-8-sig')[:160].replace('\r\n', ' / '))
            # bills: pay, print checks, enter bill, vendor edit, receive with invoice, test check
            ev(pg, 'home', 300); pg.evaluate("localStorage.setItem('shop.billsTab', JSON.stringify('topay'))"); ev(pg, 'bills', 700)
            bt = pg.inner_text('#blist'); print('BILLS:', bt[:300].replace('\n', ' | ')); need('FP-88213' in bt and 'Credit' in bt and 'Knapheide' in bt, 'bills list wrong')
            pg.screenshot(path=_os.path.join(OUT, 'n-ipad-bills.png'), full_page=True)
            pg.check('[data-grp="1"]'); pg.check('[data-pick="3"]'); pg.wait_for_timeout(100); print('BULK:', pg.inner_text('#bcnt'))
            pg.click('#bpay'); pg.wait_for_selector('#pbf'); refs = [pg.input_value(x) for x in ['[data-ref="1"]', '[data-ref="2"]']]; print('CHECK NUMBERS:', refs); need(refs == ['10501', '10502'], 'check numbers not prefilled in order')
            pg.screenshot(path=_os.path.join(OUT, 'n-ipad-paybills.png'))
            n0 = len(calls); pg.click('#pbf button.primary'); pg.wait_for_selector('dialog [data-ok]'); pg.click('dialog [data-ok]'); pg.wait_for_timeout(900)
            pb = [c for c in calls[n0:] if c[2] == 'rpc/pay_bills']; print('PAY:', pb[-1][3] if pb else None); need(pb and '10501' in pb[-1][3] and '"p_method":"check"' in pb[-1][3], 'pay_bills wrong')
            pa = pg.inner_text('#print-area'); need('One thousand two hundred and 00/100' in pa and 'FleetPride' in pa and 'FP-87001' in pa, 'check print wrong'); print('CHECK PRINT words ok:', 'One thousand two hundred and 00/100' in pa)
            pg.emulate_media(media='print'); pg.set_viewport_size({'width': 816, 'height': 1056}); pg.screenshot(path=_os.path.join(OUT, 'n-print-check.png')); pg.set_viewport_size({'width': 1180, 'height': 820}); pg.emulate_media(media='screen')
            ev(pg, 'home', 300); ev(pg, 'bills', 700); pg.click('#bnew'); pg.wait_for_selector('#bdf'); pg.fill('#bd1', 'FleetPride'); pg.dispatch_event('#bd1', 'change'); pg.fill('#bd2', 'FP-90001'); pg.fill('#bd5', '88.40')
            due = pg.input_value('#bd4'); print('AUTO DUE:', due); need(due == str(today + datetime.timedelta(days=30)), 'due date not from terms')
            n0 = len(calls); pg.click('#bdf button.primary'); pg.wait_for_timeout(500); body = last(n0, 'POST', 'vendor_bills'); print('NEW BILL:', body); need(body and '"vendor_id":1' in body and '88.4' in body, 'new bill wrong')
            pg.click('#btabs [data-t=vendors]'); pg.wait_for_timeout(600); pg.click('tr[data-v="2"]'); pg.wait_for_selector('#vdf'); pg.fill('#vd2', 'Net 30'); n0 = len(calls); pg.click('#vdf button.primary'); pg.wait_for_timeout(500)
            body = last(n0, 'PATCH', 'vendors'); print('VENDOR:', body); need(body and 'Net 30' in body, 'vendor edit wrong')
            pg.click('#btabs [data-t=paid]'); pg.wait_for_timeout(600); pg.click('tr[data-p="1"]'); pg.wait_for_selector('#pdvoid'); pg.click('#pdvoid'); pg.wait_for_selector('#pvf'); pg.fill('#pv1', 'Jammed'); n0 = len(calls); pg.click('#pvf button'); pg.wait_for_timeout(500)
            need(any(c[2] == 'rpc/void_vendor_payment' for c in calls[n0:]), 'void payment not called')
            ev(pg, 'po-2002', 700); pg.click('#porecv'); pg.wait_for_selector('#rpf'); print('RECV AMOUNT:', pg.input_value('#rb3')); pg.fill('#rb1', 'KN-7781')
            n0 = len(calls); pg.click('#rpf button.primary'); pg.wait_for_timeout(700); body = last(n0, 'POST', 'vendor_bills'); print('RECV BILL:', body); need(body and 'KN-7781' in body and '"po_id":2002' in body and '"vendor_id":2' in body, 'bill from receiving wrong')
            if pg.query_selector('dialog[open] [data-ok]'): pg.click('dialog [data-x]'); pg.wait_for_timeout(300)
            ev(pg, 'home', 300); ev(pg, 'account', 700); pg.fill('#a10', '0.1'); pg.dispatch_event('#a10', 'change'); pg.click('#testchk'); pg.wait_for_timeout(500); need('Sample Vendor Supply' in pg.inner_text('#print-area'), 'test check not printed')
            # counter sale
            ev(pg, 'workorders', 600); pg.click('#wcounter'); pg.wait_for_selector('#cr .list-item'); n0 = len(calls); pg.click('#cr .list-item >> nth=0'); pg.wait_for_timeout(600)
            body = last(n0, 'POST', 'work_orders'); print('COUNTER:', body); need(body and '"counter_sale":true' in body, 'counter sale not created')
        ctx.close()
    # tech view on phone: no office, no invoices
    ME['role'] = 'tech'
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
    pg = ctx.new_page()
    pg.on('pageerror', lambda e: errors.append(f'tech pageerror: {e}'))
    pg.route(re.compile(r'https://spafeayjscsmfyqcctrh\.supabase\.co/.*'), handle)
    pg.goto('http://127.0.0.1:8769/index.html'); pg.wait_for_selector('#lf2'); pg.fill('#lu', 'caleb'); pg.fill('#lp', 'x12345678'); pg.click('#lf2 button'); pg.wait_for_selector('.dash-top'); pg.wait_for_timeout(400)
    need(pg.query_selector('.todo') is None, 'tech sees office panel')
    need('on the clock' not in pg.inner_text('.dash-top'), 'tech sees shop clock count')
    need('Invoices' not in pg.inner_text('#nav'), 'tech sees invoices nav')
    ev(pg, 'invoices', 500); need(pg.evaluate('location.hash') in ('#invoices',) and pg.query_selector('.dash-top') is not None, 'tech not bounced from invoices')
    ev(pg, 'wo-1001', 600); jt = pg.inner_text('#wlabor .jt'); print('TECH JOB CLOCK:', jt.replace('\n', ' | ')); need('Your time on this job' in jt and 'Total' not in jt, 'tech sees others job hours')
    ev(pg, 'time', 600); need('Who’s in' not in pg.inner_text('#ttabs') and 'Timesheets' not in pg.inner_text('#ttabs') and 'Payroll' not in pg.inner_text('#ttabs'), 'tech sees staff time tabs')
    ev(pg, 'wo-1005', 600); need(pg.query_selector('#winv') is None, 'tech sees create invoice'); need(pg.query_selector('#wso') is None, 'tech sees special orders panel')
    pg.screenshot(path=_os.path.join(OUT, 'n-tech-wo.png'), full_page=True)
    ctx.close()
    b.close()
srv.shutdown()
print('ERRORS:', json.dumps(errors, indent=1) if errors else 'none')
