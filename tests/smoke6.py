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
srv = socketserver.TCPServer(('127.0.0.1', 8772), H); threading.Thread(target=srv.serve_forever, daemon=True).start()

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

TABLES['shop_tasks'] = [
    {'id': 1, 'title': 'Sweep the shop', 'notes': None, 'urgent': False, 'assigned_to': None, 'due_date': D(4), 'repeat': 'weekly', 'status': 'open', 'done_by': None, 'done_at': None, 'created_by': ME['id'], 'created_at': dago(5) + 'T12:00:00Z'},
    {'id': 2, 'title': 'Fix the bay 2 overhead door', 'notes': 'Opener chain slips. Call Overhead Door Co. if it is the opener board.', 'urgent': True, 'assigned_to': JAKE['id'], 'due_date': dago(1), 'repeat': 'none', 'status': 'open', 'done_by': None, 'done_at': None, 'created_by': JAKE['id'], 'created_at': dago(3) + 'T12:00:00Z'},
    {'id': 3, 'title': 'Restock shop towels', 'notes': None, 'urgent': False, 'assigned_to': ME['id'], 'due_date': None, 'repeat': 'none', 'status': 'open', 'done_by': None, 'done_at': None, 'created_by': ME['id'], 'created_at': dago(2) + 'T12:00:00Z'},
    {'id': 4, 'title': 'Empty used oil drum', 'notes': None, 'urgent': False, 'assigned_to': None, 'due_date': None, 'repeat': 'none', 'status': 'done', 'done_by': TONY['id'], 'done_at': dago(1) + 'T20:00:00Z', 'created_by': ME['id'], 'created_at': dago(6) + 'T12:00:00Z'}]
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
    ctx = b.new_context(viewport={'width': vw[0], 'height': vw[1]}, has_touch=touch, device_scale_factor=2 if name == 'ipad' else 1)
    pg = ctx.new_page()
    pg.on('console', lambda m, n=name: errors.append(f'{n} console: {m.text[:300]}') if m.type == 'error' and not any(s in m.text for s in IGN) else None)
    pg.on('pageerror', lambda e, n=name: errors.append(f'{n} pageerror: {e}'))
    pg.route(re.compile(r'https://spafeayjscsmfyqcctrh\.supabase\.co/.*'), handle)
    pg.goto('http://127.0.0.1:8772/index.html'); pg.wait_for_selector('#lf2', timeout=8000)
    pg.fill('#lu', 'caleb'); pg.fill('#lp', 'whatever1'); pg.click('#lf2 button')
    pg.wait_for_selector('.dash-top', timeout=8000); pg.wait_for_timeout(400)
    return ctx, pg
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    ctx, pg = login(b, (1180, 820), 'ipad', False)
    hc = pg.inner_text('#hchores'); print('HOME CHORES:', hc.replace('\n', ' | ')); need(hc.index('bay 2') < hc.index('Sweep'), 'urgent not first on dashboard')
    pg.screenshot(path=_os.path.join(OUT, 's-ipad-home.png'), full_page=True)
    # schedule: just me, full screen
    pg.evaluate("localStorage.setItem('shop.schedMode', JSON.stringify('board'))"); ev(pg, 'schedule', 900)
    need(pg.is_visible('.tray') and 'Unassigned' in pg.inner_text('#board'), 'everyone view wrong')
    pg.click('#swho [data-w=me]'); pg.wait_for_timeout(300)
    bt = pg.inner_text('#board'); print('JUST ME ROWS:', [x.inner_text().split('\n')[0] for x in pg.query_selector_all('.bgrid .rh')])
    need('Jake Miller' not in bt and 'Unassigned' not in bt and 'Caleb Vanderbeek' in bt and pg.query_selector('.tray') is None, 'just me wrong')
    need('1004' in bt and '1001' not in bt, 'just me shows wrong jobs')
    pg.screenshot(path=_os.path.join(OUT, 's-ipad-justme.png'), full_page=True)
    pg.click('#swho [data-w=all]'); pg.wait_for_timeout(300)
    pg.click('#sfull'); pg.wait_for_timeout(500)
    need(pg.evaluate("document.body.classList.contains('tv')") and not pg.is_visible('#topbar') and pg.is_visible('#tvclock') and not pg.is_visible('.tray') and 'Exit full screen' == pg.get_attribute('#sfull', 'aria-label'), 'full screen wrong')
    print('TV CLOCK:', pg.inner_text('#tvclock'))
    pg.screenshot(path=_os.path.join(OUT, 's-ipad-tv.png'))
    # Full screen at TV and iPad sizes: no navy band, logo centered and clear of the buttons, board fills the screen
    for (w, h, shot) in ((2560, 1440, 's-tv-1440.png'), (1920, 1080, 's-tv-1080.png'), (1366, 1024, 's-tv-1366.png'), (1180, 820, 's-ipad-tv.png')):
        pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(400); pg.screenshot(path=_os.path.join(OUT, shot))
        m = pg.evaluate("""(() => { const img = document.querySelector('.tvbar img'), bar = document.querySelector('.tvbar'); const r = img.getBoundingClientRect();
          const boxes = [...document.querySelectorAll('.shead .ph, .shead #stool > *')].filter(e => e.offsetParent && e.className !== 'grow').map(e => e.getBoundingClientRect());
          const hit = boxes.some(b => b.width && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top);
          const board = document.querySelector('.board').getBoundingClientRect();
          return { shown: !!img.offsetParent, h: Math.round(r.height), off: Math.abs(r.left + r.width / 2 - innerWidth / 2), hit,
                   bg: getComputedStyle(bar).backgroundColor, scroll: document.documentElement.scrollHeight - innerHeight, gap: Math.round(innerHeight - board.bottom),
                   src: img.currentSrc.split('/').pop(), right: Math.round(innerWidth - board.right), wide: Math.round(board.width),
                   cols: Math.round(document.querySelector('.bgrid').getBoundingClientRect().right - board.right) } })()""")
        need(m['shown'] and m['off'] < 2, f'{w}x{h} full screen: logo missing or off center {m}')
        need(m['h'] >= (88 if w >= 1500 else 72), f'{w}x{h} full screen: logo too small {m}')
        need(not m['hit'], f'{w}x{h} full screen: logo overlaps the header buttons {m}')
        need(m['bg'] in ('rgba(0, 0, 0, 0)', 'transparent'), f'{w}x{h} full screen: band still has a background {m}')
        need(m['scroll'] <= 1 and m['gap'] <= 30, f'{w}x{h} full screen: board does not fill the screen {m}')
        need(m['src'].startswith('logo-tv-'), f'{w}x{h} full screen: not using the sized logo {m}')
        need(m['right'] <= 30 and m['cols'] >= -2, f'{w}x{h} full screen: board does not reach the right edge {m}')
        spread = pg.evaluate("(() => { const c = [...document.querySelectorAll('.shead #stool > *')].filter(e => e.offsetParent && e.getBoundingClientRect().width).map(e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2 }); return Math.round(Math.max(...c) - Math.min(...c)) })()")
        need(spread < 12, f'{w}x{h} full screen: header buttons wrap onto a second row (spread {spread}px)')
    pg.set_viewport_size({'width': 1180, 'height': 820})
    pg.click('#sfull'); pg.wait_for_timeout(400); need(not pg.evaluate("document.body.classList.contains('tv')") and pg.is_visible('#topbar'), 'exit full screen wrong')
    pg.click('#sfull'); pg.wait_for_timeout(300); ev(pg, 'home', 400); need(not pg.evaluate("document.body.classList.contains('tv')"), 'tv mode stuck after leaving')
    # needs done
    nt = ev(pg, 'needs', 800); print('NEEDS:', pg.inner_text('#nlist').replace('\n', ' | ')[:400])
    need('Was due' in nt and 'Every week' in nt and 'Urgent' in nt, 'needs list details missing')
    need(pg.inner_text('#ntabs').replace('\n', ' ').startswith('To do 3'), 'tab counts wrong: ' + pg.inner_text('#ntabs'))
    pg.screenshot(path=_os.path.join(OUT, 's-ipad-needs.png'), full_page=True)
    pg.fill('#nqt', 'Replace burnt out light in bay 1'); pg.check('#nqu'); n0 = len(calls); pg.press('#nqt', 'Enter'); pg.wait_for_timeout(600)
    body = last(n0, 'POST', 'shop_tasks'); print('ADD:', body); need(body and 'burnt out light' in body and '"urgent":true' in body, 'quick add wrong')
    n0 = len(calls); pg.click('[data-tick="1"]'); pg.wait_for_timeout(600)
    body = last(n0, 'PATCH', 'shop_tasks'); print('TICK:', body, pg.inner_text('#toasts')); need(body == '{"status":"done"}', 'tick wrong'); need('next week' in pg.inner_text('#toasts'), 'repeat toast missing')
    pg.click('[data-open="2"]'); pg.wait_for_selector('#tkf'); need(pg.query_selector('#tkdel') is not None, 'admin cannot delete'); print('DIALOG:', pg.inner_text('#tkf')[-160:].replace('\n', ' | '))
    pg.select_option('#tk5', 'monthly'); n0 = len(calls); pg.click('#tkf button.primary'); pg.wait_for_timeout(500)
    body = last(n0, 'PATCH', 'shop_tasks'); print('EDIT:', body); need(body and '"repeat":"monthly"' in body and JAKE['id'] in body, 'edit wrong')
    pg.click('#nqmore'); pg.wait_for_selector('#tkf'); pg.fill('#tk1', 'Clean the parts washer'); pg.select_option('#tk5', 'weekly'); n0 = len(calls); pg.click('#tkf button.primary'); pg.wait_for_timeout(500)
    body = last(n0, 'POST', 'shop_tasks'); print('DETAIL ADD:', body); need(body and '"repeat":"weekly"' in body and '"due_date":"' + T + '"' in body, 'detail add wrong')
    pg.click('#ntabs [data-t=done]'); pg.wait_for_timeout(300); dt = pg.inner_text('#nlist'); print('DONE TAB:', dt.replace('\n', ' | ')); need('Done by Tony Reyes' in dt, 'done tab wrong')
    pg.click('#ntabs [data-t=mine]'); pg.wait_for_timeout(300); need('Restock shop towels' in pg.inner_text('#nlist') and 'Sweep' not in pg.inner_text('#nlist'), 'mine tab wrong')
    ctx.close()
    ctx, pg = login(b, (390, 844), 'phone', True)
    ev(pg, 'needs', 700); pg.screenshot(path=_os.path.join(OUT, 's-phone-needs.png'), full_page=True)
    ev(pg, 'schedule', 900); pg.screenshot(path=_os.path.join(OUT, 's-phone-schedule.png'), full_page=True)
    ctx.close()
    ME['role'] = 'tech'
    ctx, pg = login(b, (1180, 820), 'tech', False)
    ev(pg, 'schedule', 900); need(pg.query_selector('#swho [data-w=me].on') is not None, 'tech not defaulted to just me')
    ev(pg, 'needs', 700); pg.click('[data-open="2"]'); pg.wait_for_selector('#tkf'); need(pg.query_selector('#tkdel') is None, 'tech can delete someone else’s task')
    ctx.close()
    b.close()
srv.shutdown()
print('ERRORS:', json.dumps(errors, indent=1) if errors else 'none')
