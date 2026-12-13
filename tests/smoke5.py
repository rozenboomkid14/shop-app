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
srv = socketserver.TCPServer(('127.0.0.1', 8771), H); threading.Thread(target=srv.serve_forever, daemon=True).start()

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
# ---- new mock data: markup chart, saved jobs, opening balances, tax and accountant reports ----
for it in TABLES['items']: it['auto_price'] = False
TABLES['shop_settings'][0]['price_matrix'] = []
JT = {'id': 1, 'name': 'Whelen strobe kit install', 'complaint': 'Install strobe kit', 'correction': 'Installed and tested strobes', 'active': True, 'updated_at': dago(2) + 'T12:00:00Z',
      'job_template_parts': [{'id': 1, 'item_id': 1, 'part_number': 'LF9009', 'description': 'Lube filter', 'qty': 2, 'unit_price': None, 'sort': 0, 'items': {'part_number': 'LF9009', 'description': 'Lube filter, Fleetguard', 'retail': 38.5, 'active': True}},
                             {'id': 2, 'item_id': None, 'part_number': 'MISC', 'description': 'Wire loom and connectors', 'qty': 1, 'unit_price': 24.5, 'sort': 1, 'items': None}],
      'job_template_labor': [{'id': 1, 'description': 'Install strobe kit, wire to switch panel', 'hours': 2.5, 'rate': None, 'taxable': None, 'sort': 0}]}
TABLES['job_templates'] = [JT]
RPC_EXTRA.update({
    'reprice_items': {'count': 2, 'samples': [{'part_number': 'LF9009', 'description': 'Lube filter', 'old': 38.5, 'new': 37.45}, {'part_number': 'FF5488', 'description': 'Fuel filter', 'old': 44, 'new': 37.45}]},
    'apply_job_template': {'parts': 2, 'labor': 1}, 'save_job_template': 7, 'backup_drive_key': 'k' * 48,
    'import_open_invoices': {'added': 3, 'skipped': 0, 'credits': 1, 'customers_added': 1, 'next_invoice': 5006},
    'import_open_bills': {'added': 2, 'skipped': 0, 'vendors_added': 0},
    'report_tax': [{'month': str(today.replace(day=1)), 'invoices': 14, 'gross': 21000, 'exempt': 4200, 'nontaxable': 6100, 'taxable': 10700, 'tax': 749}],
    'report_ap': [{'month': str(today.replace(day=1)), 'bills_count': 6, 'bills': 8800.5, 'payments_count': 3, 'paid_out': 6100}],
})
AR = ''',,Type,Date,Num,P. O. #,Name,Terms,Due Date,Aging,Open Balance
Current,,,,,,,,,,
,,Invoice,12/01/2026,4321,,Prairie Haulers:Unit 214 body,Net 30,12/31/2026,,"1,234.56"
,,Invoice,12/05/2026,4330,PO-88,Hoksbergen Farms,Due on receipt,12/05/2026,7,289.00
Total Current,,,,,,,,,,"1,523.56"
1 - 30,,,,,,,,,,
,,Credit Memo,11/20/2026,CM-12,,Prairie Haulers,,,,-50.00
,,Invoice,11/02/2026,4290,,Mahaska County Roads,Net 30,12/02/2026,10,960.00
Total 1 - 30,,,,,,,,,,910.00
TOTAL,,,,,,,,,,"2,433.56"
'''
AP = ''',,Type,Date,Num,Name,Due Date,Aging,Open Balance
Current,,,,,,,,
,,Bill,12/03/2026,FP-90112,FleetPride,01/02/2027,,412.18
,,Credit,11/28/2026,,FleetPride,,,-20.00
Total Current,,,,,,,,392.18
TOTAL,,,,,,,,392.18
'''
open(_os.path.join(HERE, 'ar.csv'), 'w').write(AR); open(_os.path.join(HERE, 'ap.csv'), 'w').write(AP)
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
def login(b, vw, name, touch):
    ctx = b.new_context(viewport={'width': vw[0], 'height': vw[1]}, has_touch=touch, device_scale_factor=2 if name == 'ipad' else 1, accept_downloads=True)
    pg = ctx.new_page()
    pg.on('console', lambda m, n=name: errors.append(f'{n} console: {m.text[:300]}') if m.type == 'error' and not any(s in m.text for s in IGN) else None)
    pg.on('pageerror', lambda e, n=name: errors.append(f'{n} pageerror: {e}'))
    pg.route(re.compile(r'https://spafeayjscsmfyqcctrh\.supabase\.co/.*'), handle)
    pg.add_init_script('window.print = () => { window.__printed = (window.__printed||0) + 1; };')
    pg.goto('http://127.0.0.1:8771/index.html'); pg.wait_for_selector('#lf2', timeout=8000)
    pg.fill('#lu', 'caleb'); pg.fill('#lp', 'whatever1'); pg.click('#lf2 button')
    pg.wait_for_selector('.dash-top', timeout=8000); pg.wait_for_timeout(400)
    return ctx, pg
import zipfile
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx, pg = login(b, (1180, 820), 'ipad', False)
    # ---- markup chart: starter tiers, save, reprice ----
    ev(pg, 'account', 900)
    mt = pg.inner_text('#mxf'); print('CHART:', mt[:300].replace('\n', ' | ')); need('Not set up yet' in mt and 'Over $500.00' in mt, 'starter chart not shown')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-account.png'), full_page=True)
    pg.click('#mxadd'); pg.wait_for_timeout(100); rows = pg.query_selector_all('#mxbox [data-m]'); need(len(rows) == 7, f'add tier gave {len(rows)} rows')
    pg.click('#mxbox [data-x="5"]'); pg.wait_for_timeout(100)
    n0 = len(calls); pg.click('#mxf button.primary'); pg.wait_for_timeout(600)
    body = last(n0, 'PATCH', 'shop_settings'); print('SAVE CHART:', body); need(body and '"up_to":10' in body and '"up_to":null' in body and '"markup":30' in body, 'chart save wrong')
    need(len(TABLES['shop_settings'][0]['price_matrix']) == 6, 'chart not stored')
    pg.click('#mxrep'); pg.wait_for_selector('#rpf'); pg.wait_for_timeout(400); rt = pg.inner_text('#rpout'); print('REPRICE:', rt.replace('\n', ' | ')); need('2 prices will change' in rt, 'reprice preview wrong')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-reprice.png'))
    n0 = len(calls); pg.click('#rpgo'); pg.wait_for_timeout(500)
    rp = [c for c in calls[n0:] if c[2] == 'rpc/reprice_items']; print('REPRICE APPLY:', rp[-1][3] if rp else None); need(rp and '"p_apply":true' in rp[-1][3], 'reprice apply not sent')
    # backups
    bt = pg.inner_text('#bkp'); print('BACKUPS:', bt[:300].replace('\n', ' | ')); need('Dec 6, 2026' in bt and 'Not set up yet' in bt, 'backups panel wrong')
    n0 = len(calls); pg.click('#bknow'); pg.wait_for_timeout(700); need(any(c[1] == 'functions/v1' and c[2] == 'backup' for c in calls[n0:]), 'back up now not called')
    pg.click('#bkdrive'); pg.wait_for_selector('#drvs'); dv = pg.input_value('#drvs'); need("BACKUP_KEY = '" + 'k' * 48 in dv and 'functions/v1/backup' in dv and 'function setup()' in dv, 'drive script wrong')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-drive.png')); pg.click('dialog [data-x]'); pg.wait_for_timeout(200)
    with pg.expect_download() as dl: pg.click('#bkp [data-bk="0"]')
    print('BACKUP DOWNLOAD:', dl.value.suggested_filename)
    # ---- new part priced from the chart ----
    ev(pg, 'new-item', 600)
    need(pg.is_checked('[name=auto_price]'), 'chart not on by default for new part')
    pg.fill('#n1', 'WH-ION4'); pg.fill('#pc', '5'); pg.wait_for_timeout(50); r1 = pg.input_value('#pr2'); pg.fill('#pc', '60'); pg.wait_for_timeout(50); r2 = pg.input_value('#pr2'); mk = pg.input_value('#pm')
    print('NEW PART PRICES:', r1, r2, mk, pg.inner_text('.tierhint')); need(r1 == '10.00' and r2 == '96.00' and mk == '60', 'chart pricing wrong on new part')
    need(pg.evaluate("document.querySelector('#pr2').readOnly"), 'retail editable with chart on')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-newitem.png'), full_page=True)
    n0 = len(calls); pg.click('#nf button[value=open]'); pg.wait_for_timeout(600)
    body = last(n0, 'POST', 'items'); print('NEW ITEM:', body); need(body and '"auto_price":true' in body and '"retail":96' in body, 'new item not on chart')
    # ---- existing part: turn chart on ----
    ev(pg, 'home', 300); pg.evaluate("localStorage.setItem('shop.itemTab', JSON.stringify('pricing'))"); ev(pg, 'item-1', 700)
    need(not pg.is_checked('[name=auto_price]'), 'chart on for manual part'); need(pg.input_value('#pr2') == '38.50', 'manual retail changed')
    pg.check('[name=auto_price]'); pg.wait_for_timeout(50); print('ITEM ON CHART:', pg.input_value('#pr2')); need(pg.input_value('#pr2') == '37.45', 'chart price on item wrong')
    n0 = len(calls); pg.click('#ipf button.primary'); pg.wait_for_timeout(600)
    body = last(n0, 'PATCH', 'items'); print('ITEM PATCH:', body); need(body and '"auto_price":true' in body and '37.45' in body, 'item patch wrong')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-item-pricing.png'), full_page=True)
    # ---- saved jobs ----
    ev(pg, 'workorders', 600); need(pg.query_selector('a[href="#jobs"]') is not None, 'no saved jobs link')
    jt = ev(pg, 'jobs', 700); print('JOBS:', pg.inner_text('#jlist').replace('\n', ' | ')); need('Whelen strobe kit install' in jt and '$414.00' in jt, 'jobs list wrong')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-jobs.png'), full_page=True)
    ev(pg, 'job-1', 700); jp = pg.inner_text('main'); need('$125.00 shop rate' in jp and 'Wire loom' in jp and '$414.00' in jp, 'job page wrong')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-job.png'), full_page=True)
    pg.click('#jladd'); pg.wait_for_selector('#jlf'); pg.fill('#jl2', '0.5'); n0 = len(calls); pg.click('#jlf button.primary'); pg.wait_for_timeout(500)
    body = last(n0, 'POST', 'job_template_labor'); print('JOB LABOR:', body); need(body and '"hours":0.5' in body and '"rate":null' in body, 'job labor add wrong')
    n0 = len(calls); pg.fill('#j2', 'Customer wants strobes'); pg.dispatch_event('#j2', 'change'); pg.wait_for_timeout(400); body = last(n0, 'PATCH', 'job_templates'); need(body and 'Customer wants strobes' in body, 'job autosave wrong')
    ev(pg, 'wo-1003', 700); pg.click('#wpjob'); pg.wait_for_selector('#ajl tr'); pg.screenshot(path=_os.path.join(OUT, 'm-ipad-applyjob.png'))
    n0 = len(calls); pg.click('#ajl tr >> nth=0'); pg.wait_for_timeout(700)
    ap = [c for c in calls[n0:] if c[2] == 'rpc/apply_job_template']; print('APPLY:', ap[-1][3] if ap else None); need(ap and '"p_work_order_id":1003' in ap[-1][3], 'apply job wrong')
    pg.click('#wsavejob'); pg.wait_for_selector('#njf'); pg.fill('#nj1', 'Bedliner prep'); n0 = len(calls); pg.click('#njf button'); pg.wait_for_timeout(500)
    sj = [c for c in calls[n0:] if c[2] == 'rpc/save_job_template']; print('SAVE JOB:', sj[-1][3] if sj else None); need(sj and 'Bedliner prep' in sj[-1][3], 'save job wrong')
    ev(pg, 'new-est', 700); pg.click('#cpick'); pg.wait_for_selector('#cr .list-item'); pg.click('#cr .list-item >> nth=0'); pg.wait_for_timeout(400)
    pg.select_option('#wj', '1'); n0 = len(calls); pg.click('#wf button.primary'); pg.wait_for_timeout(800)
    need(any(c[2] == 'rpc/apply_job_template' for c in calls[n0:]) and last(n0, 'POST', 'work_orders'), 'new estimate from saved job wrong')
    # ---- opening balances from QuickBooks ----
    ev(pg, 'import', 600); pg.set_input_files('#fopeninv', _os.path.join(HERE, 'ar.csv')); pg.wait_for_selector('#prev table'); pg.wait_for_timeout(300)
    it = pg.inner_text('#imp'); print('AR PREVIEW:', it[:700].replace('\n', ' | ')); need('3 invoices totaling $2,483.56' in it and 'Credit Memo (1)' in it, 'AR preview wrong')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-import-ar.png'), full_page=True)
    n0 = len(calls); pg.click('#go'); pg.wait_for_selector('dialog [data-ok]'); pg.click('dialog [data-ok]'); pg.wait_for_timeout(700)
    body = [c for c in calls[n0:] if c[2] == 'rpc/import_open_invoices']; body = body[-1][3] if body else ''; print('AR IMPORT:', body[:400])
    need('"customer":"Prairie Haulers"' in body and '"date":"2026-12-01"' in body and '"balance":1234.56' in body and 'CM-12' not in body and '"po":"PO-88"' in body, 'AR import rows wrong')
    print('AR RESULT:', pg.inner_text('#prog')); need('New invoices start at #5006' in pg.inner_text('#prog'), 'AR result text wrong')
    pg.set_input_files('#fopenbill', _os.path.join(HERE, 'ap.csv')); pg.wait_for_selector('#prev table'); pg.wait_for_timeout(300)
    it = pg.inner_text('#imp'); print('AP PREVIEW:', it[:400].replace('\n', ' | ')); need('2 bills totaling $392.18' in it, 'AP preview wrong')
    n0 = len(calls); pg.click('#go'); pg.wait_for_selector('dialog [data-ok]'); pg.click('dialog [data-ok]'); pg.wait_for_timeout(700)
    body = [c for c in calls[n0:] if c[2] == 'rpc/import_open_bills']; body = body[-1][3] if body else ''; print('AP IMPORT:', body[:300]); need('"balance":-20' in body and '"due":"2027-01-02"' in body, 'AP import wrong')
    # ---- reports: sales tax, accountant ----
    pg.evaluate("localStorage.setItem('shop.repTab', JSON.stringify('tax')); localStorage.setItem('shop.repRange', JSON.stringify('quarter'))"); ev(pg, 'reports', 900)
    rt = pg.inner_text('main'); print('TAX:', rt[:600].replace('\n', ' | ')); need('Sales tax collected' in rt and '$749.00' in rt and '$10,700.00' in rt and 'This quarter' in rt, 'tax report wrong')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-tax.png'), full_page=True)
    with pg.expect_download() as dl: pg.click('#txcsv')
    print('TAX CSV:', open(dl.value.path(), encoding='utf-8-sig').read()[:300].replace('\r\n', ' / '))
    pg.click('#txprint'); pg.wait_for_timeout(400); need('Sales tax' in pg.inner_text('#print-area') and '$749.00' in pg.inner_text('#print-area'), 'tax print wrong')
    pg.click('#rtabs [data-t=accountant]'); pg.wait_for_timeout(800)
    at = pg.inner_text('#rpane'); print('ACCOUNTANT:', at[:600].replace('\n', ' | ')); need('Paid to vendors' in at and '$6,100.00' in at and '$8,800.50' in at, 'accountant report wrong')
    pg.screenshot(path=_os.path.join(OUT, 'm-ipad-accountant.png'), full_page=True)
    with pg.expect_download(timeout=20000) as dl: pg.click('#acczip')
    z = zipfile.ZipFile(dl.value.path()); names = z.namelist(); print('ACC ZIP:', dl.value.suggested_filename, names)
    need(z.testzip() is None and 'Invoices.csv' in names and 'Paid to vendors.csv' in names and 'Summary by month.csv' in names, 'accountant zip wrong')
    print('ACC INVOICES:', z.read('Invoices.csv').decode('utf-8-sig')[:300].replace('\r\n', ' / '))
    pg.click('#rtabs [data-t=overview]'); pg.wait_for_timeout(800); need('Sales by month' in pg.inner_text('#rpane'), 'overview tab broken')
    ctx.close()
    # ---- phone views ----
    ctx, pg = login(b, (390, 844), 'phone', True)
    for h in ['account', 'jobs', 'job-1', 'reports', 'import']:
        ev(pg, h, 800); pg.screenshot(path=f'{OUT}/m-phone-{h}.png', full_page=True)
    pg.evaluate("localStorage.setItem('shop.repTab', JSON.stringify('accountant'))"); ev(pg, 'reports', 900); pg.screenshot(path=_os.path.join(OUT, 'm-phone-accountant.png'), full_page=True)
    ctx.close()
    # ---- tech ----
    ME['role'] = 'tech'
    ctx, pg = login(b, (390, 844), 'tech', True)
    ev(pg, 'jobs', 500); need(pg.query_selector('.dash-top') is not None, 'tech not bounced from saved jobs')
    ev(pg, 'wo-1003', 600); need(pg.query_selector('#wpjob') is None and pg.query_selector('#wsavejob') is None, 'tech sees saved job buttons')
    ev(pg, 'account', 600); need(pg.query_selector('#mxf') is None and pg.query_selector('#bkp') is None, 'tech sees chart or backups')
    ev(pg, 'new-wo', 600); need(pg.query_selector('#wj') is None, 'tech sees saved job picker')
    ctx.close()
    b.close()
srv.shutdown()
print('ERRORS:', json.dumps(errors, indent=1) if errors else 'none')
