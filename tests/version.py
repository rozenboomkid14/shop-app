"""Keep the app's version stamp in step, so a browser never runs a new page with an old app.js.

  python3 tests/version.py bump    # new version in index.html (meta + ?v= on scripts) and app.js
  python3 tests/version.py check   # all stamps agree, and were bumped if the app files changed vs origin/main

Run bump before every push that changes index.html, app.js, config.js or vendor/icons.js.
"""
import datetime, os, re, subprocess, sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ['index.html', 'app.js', 'config.js', 'vendor/icons.js']
SCRIPTS = ['config.js', 'vendor/icons.js', 'app.js']


def read(p):
    with open(os.path.join(REPO, p), encoding='utf-8') as f:
        return f.read()


def write(p, s):
    with open(os.path.join(REPO, p), 'w', encoding='utf-8') as f:
        f.write(s)


def stamps(html, js):
    meta = re.search(r'<meta name="app-version" content="([^"]+)">', html)
    code = re.search(r"const APP_VERSION = '([^']+)';", js)
    tags = {f: re.search(r'<script src="%s\?v=([^"]+)"></script>' % re.escape(f), html) for f in SCRIPTS}
    return (meta and meta.group(1), code and code.group(1), {f: m and m.group(1) for f, m in tags.items()})


def bump():
    html, js = read('index.html'), read('app.js')
    old = stamps(html, js)[0] or ''
    today = datetime.date.today().isoformat()
    n = int(old.split('.')[-1]) + 1 if old.startswith(today + '.') else 1
    new = f'{today}.{n}'
    html = re.sub(r'(<meta name="app-version" content=")[^"]+(">)', r'\g<1>%s\g<2>' % new, html)
    for f in SCRIPTS:
        html = re.sub(r'(<script src="%s)(\?v=[^"]*)?("></script>)' % re.escape(f), r'\g<1>?v=%s\g<3>' % new, html)
    js = re.sub(r"const APP_VERSION = '[^']+';", "const APP_VERSION = '%s';" % new, js)
    write('index.html', html)
    write('app.js', js)
    print('version', old, '->', new)


def check():
    errors = []
    meta, code, tags = stamps(read('index.html'), read('app.js'))
    if not meta: errors.append('index.html has no <meta name="app-version">')
    if not code: errors.append('app.js has no APP_VERSION')
    if meta and code and meta != code: errors.append(f'index.html says {meta}, app.js says {code}')
    for f, v in tags.items():
        if v != meta: errors.append(f'<script src="{f}"> has ?v={v}, expected {meta}')
    try:
        base = subprocess.run(['git', 'show', 'origin/main:index.html'], cwd=REPO, capture_output=True, text=True, check=True).stdout
        live = stamps(base, '')[0]
        changed = subprocess.run(['git', 'diff', '--name-only', 'origin/main', '--', *FILES], cwd=REPO, capture_output=True, text=True).stdout.split()
        changed = [f for f in changed if f in FILES]
        if live and changed and meta == live:
            errors.append(f'{", ".join(changed)} changed but the version is still {live}: run python3 tests/version.py bump')
    except subprocess.CalledProcessError:
        pass  # no origin/main to compare with
    print('ERRORS:', errors if errors else 'none')
    return not errors


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'check'
    if cmd == 'bump':
        bump()
    sys.exit(0 if check() else 1)
