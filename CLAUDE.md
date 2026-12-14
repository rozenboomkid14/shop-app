# Notes for Claude: how this app is put together and how to fix it

Caleb owns Vanderbeek Truck Accessories (Oskaloosa, Iowa). This app replaces QuickBooks Desktop
(inventory, billing, customers) and Google Calendar (scheduling) for the shop. About 8 people use it,
mostly on iPads. Caleb tests; Claude writes the code. Read this file first when you pick the work up in
a new chat, then README.md for what each feature does.

## Where everything lives

| Piece | Where |
|---|---|
| Code | GitHub `rozenboomkid14/shop-app`, branch `main`. Public repo. |
| Website | GitHub Pages from `main`, custom domain `vanderbeekteam.com` (`CNAME` file). DNS is at Squarespace. No build step: what's in the repo is what's served. |
| Database, logins, files | Supabase project `shop-software`, id `spafeayjscsmfyqcctrh`, region us-east-2. Use the Supabase connector (execute_sql, apply_migration, deploy_edge_function, get_advisors). |
| Server code | Supabase edge functions in `supabase/functions/`: `employees` (bootstrap, create, set_password, update logins), `backup` (zip of CSVs) and `vault-ai` (Vault AI: ask, read). All deploy with verify_jwt off and check the caller themselves. |
| File storage | Supabase buckets, all private: `wo-photos`, `notes` (one folder per user), `backups`, `vault`. |
| Tests | `tests/`. See Testing below. |

The cloud workspace's shell usually can't reach supabase.co or vanderbeekteam.com. Use the Supabase
connector for the database and WebFetch for the live site.

## Front end

- `index.html`: all the CSS plus the page shell: navy top bar `#topbar` (logo, clock, name) and the page
  menu `#side` docked down the left (Caleb asked 2026-12-13 for every page to show there). From 1000px wide
  it shows icons and names (212px); iPad portrait (700-999px wide and 600px+ tall) gets a 92px menu with small
  names under the icons. Rows shrink to fit the screen height (`--items` set in `renderShell`, clamped
  30-44px) so the whole list shows without scrolling. Phones keep the bottom tab bar `#tabbar`, and "More"
  slides `#side` in. `--tb` (top bar height) and `--sidew` (menu width) are CSS variables.
- `app.js`: one big function, plain JavaScript, no framework. Hash routes: `ROUTES` near the bottom maps
  `#name` to a `viewX()` function. `NAV()` is the menu (every page, by role), `STAFF_ONLY` lists routes techs can't open, `navGroup()`
  says which menu item lights up.
- `config.js`: Supabase URL and the publishable key (fine to be public; RLS protects the data).
- `vendor/`: supabase-js, JsBarcode, html5-qrcode, PapaParse, Lucide icons (`vendor/icons.js` holds only
  the icons the app uses).
- Helpers worth knowing in `app.js`: `q` (query wrapper), `guard`, `busy`, `openDialog`/`closeDialog`/
  `confirmBox`, `money`, `esc`, `icon`, `store` (localStorage, prefix `shop.`), `fmtDate`, `todayStr`,
  `pickCustomer`, `pickItem`, `cameraScan`, `printDoc` (all letter-size printouts), `download`, `makeZip`,
  `isStaff`/`isAdmin`, `live` (realtime).

## Look ("Flag fleet", picked by Caleb on 2026-12-12)

Navy `#1B2259` top bar with a 4px red `#C5090E` stripe under it. Panels have navy `#262B5C` heading bars;
sections inside a document (`.sheet`) keep light gray bars. Square corners (`--r: 2px`), flat buttons.
Font: Inter everywhere (Caleb asked 2026-12-13), hosted in `fonts/inter-latin-variable.woff2` (weights 100-900
plus optical sizes). `--disp` (headings, big numbers, weight 700), `--cond` (buttons, labels, job cards) and
`--sans` (reading) all point at it. Fixed-width digits only on `.num`, totals and big numbers: Inter's tabular
setting also widens hyphens ("F - 550"). The QuickBooks-style invoice printout and the voucher checks stay in
Arial on purpose (QuickBooks look; check paper positions). Full-screen schedule (`body.tv`): no band (Caleb took it out
2026-12-13); the logo (`.tvbar`, pre-sized `brand/logo-tv-1x/2x/3x.png` via srcset so the TV doesn't shrink the
900px file and go jagged) sits centered in the header row from 1500px wide, 88px tall, and on its own row above
the header when narrower. `main` is a flex column at 100dvh so the board takes whatever height is left; `.sched` needs
`align-items:stretch` there or the board shrinks to its cards' width on a wide TV (smoke6 checks 2560px).
Caleb dislikes anything that looks like generic AI design: no gradients, rounded bubbles, emoji, or
decoration that doesn't mean something. Write screen text in plain shop words.

## People and permissions

`profiles.role` is `admin`, `office` or `tech`. Database helpers: `private.is_active()`,
`private.is_staff()` (admin or office), `private.is_admin()`. Every table has row-level security.

Rules Caleb set; keep them true in both the app and the database:
- Techs never see money the shop is owed or owes: invoices, payments, vendor bills, parts orders,
  special orders, the money reports, Customers, Sales, Receiving. The report functions return no rows
  unless `private.is_staff()`.
- Only admin and office see who's clocked in, timesheets and hours; techs see their own.
- My notes are private to their owner and are left out of backups and exports.
- Vault: anyone can add or edit, but only the vault checker (`profiles.vault_verifier`, Caleb alone,
  not every admin) can mark an entry verified. When anyone else changes a verified entry or its part
  numbers, fits or files, the database puts it back to unverified. Flags need a reason and stay until the
  checker verifies or clears them. Techs can delete only their own unverified entries.

Secrets: the Claude API key is the edge function secret `Anthropic_API_Key` (Caleb's capitalization; `vault-ai` accepts any
capitalization of ANTHROPIC_API_KEY). It is billed to Caleb's Claude Console account. The service role key lives only inside edge functions. The backup key is in Supabase Vault
(`backup_key`); the app shows it only to an admin inside the Google Drive setup dialog. Never put either
in this repo or in chat.

## Changing the database

- Make changes with `apply_migration`, one named migration per change. Avoid `DROP` on anything that
  holds data. The migration history is in `supabase_migrations.schema_migrations` (read the
  `statements` column to see past SQL).
- Test permissions inside a `do $$ ... $$` block: `set local role authenticated`, set
  `request.jwt.claims` to a real profile id with the role you want, run the checks, then
  `raise exception 'RESULTS ...'` so everything rolls back and you read the results from the error.
- Sequences (invoice, work order, customer numbers) don't roll back. If a test used numbers, put them
  back with `setval` in a small migration.
- Run `get_advisors` (security) after changes. Expected warnings: intentional SECURITY DEFINER
  functions, leaked-password protection, unused indexes.
- Vault tables: `vault_entries` (kind part/diagram/fix/procedure, status unverified/verified/flagged,
  `fts` search column), `vault_numbers` (part numbers, `norm` = letters and digits only), `vault_fits`
  (years, make, model, engine, optional unit), `vault_files` (photos and PDFs in the `vault` bucket) and
  `vault_changes` (history, written only by triggers, kept after an entry is deleted). The status rules live
  in `private.vault_entries_before()` and `private.vault_child_changed()`; search is `vault_search()`.
- Vault AI tables: `vault_files.ai_text` (text the AI read off a photo or PDF, searchable through `files_text`),
  `vault_questions` (every question asked, the answer, its sources, numbers that didn't match, and "not right"
  feedback; askers see their own, the checker sees all; only `vault-ai` writes it). `vault_ai_keyword()` is for the
  function only. `vault_entries.embedding` and `vault_ai_match()` are unused: Supabase's built-in gte-small model ran
  out of CPU time and is being deprecated, so the function picks entries with a small Claude model instead.
- New tables here don't get grants automatically: add `grant select, insert, update, delete ... to
  authenticated` (and `grant execute` on new functions) or the app gets "permission denied".

## Testing

`tests/` has Playwright smoke tests that run the real `index.html`/`app.js` against a fake Supabase
(each script serves the repo on its own port and answers the API calls itself), so nothing touches
live data.

```
pip install playwright        # uses Chrome at /usr/bin/google-chrome; set CHROME=... to change
python3 tests/smoke3.py       # every page at iPad and phone sizes, schedule dragging, time and job clocks, payroll CSV
python3 tests/smoke4.py       # estimates, invoices, payments, printing
python3 tests/smoke5.py       # markup chart, repricing, backups, saved jobs, QuickBooks open balances
python3 tests/smoke6.py       # needs done list, schedule "Just me" and full screen
python3 tests/smoke7.py       # counter sale, sales receipts, billing address, printouts
python3 tests/smoke8.py       # receiving, quarterly sales, what techs can't see
python3 tests/smoke9.py       # My notes (typing, drawing, photos)
python3 tests/smoke10.py      # Vault: search, entries, photo zoom, add/edit, verify and flag, tech limits
python3 tests/smoke11.py      # Vault AI: Ask, Read with AI and its checks, unanswered questions, galaxy view 2D/3D
python3 tests/smoke12.py      # L&J vans row on the schedule (board, list, phone), and the board still works when L&J is down
python3 tests/smoke13.py      # refresh stays signed in, page/program version mismatch repairs itself, start-error screen,
                              # libraries load on demand, every page under fast switching (office and tech)
python3 tests/smoke14.py      # 30-second refresh: every page redraws itself, holds still while in use, survives a dropped
                              # connection, new version loads on its own (uses Playwright's fake clock)
python3 tests/version.py check  # version stamps agree and were bumped (see Putting a fix live)
python3 tests/shots.py home,schedule ipad,phone   # screenshots into tests/out/; ROLE=tech for a tech, VIEW=1 for
                                                  # one screen instead of the whole page; also checks the menu fits
```

Each prints `ERRORS: none` when it passes. Run them all before pushing, and look at screenshots after
any change to the look.

## Putting a fix live

```
git pull --ff-only origin main    # Caleb's GitHub Pages settings sometimes add commits
python3 tests/version.py bump     # every push that changes index.html, app.js, config.js or vendor/icons.js
git add -A && git commit -m "..." && git push origin main
gh api "repos/rozenboomkid14/shop-app/actions/runs?per_page=1" --jq '.workflow_runs[0] | [.head_sha[0:7], .status, .conclusion]'
```

GitHub Pages is usually live within a couple of minutes. Check the run: on 2026-12-13 one deploy failed on GitHub's
side ("Deployment failed, try again later") and the site stayed on the old version; the next push fixed it (or
re-run the failed job).

Version stamp: `index.html` has `<meta name="app-version">` and loads `config.js`, `vendor/icons.js` and `app.js`
with the same `?v=`; `app.js` has `APP_VERSION`. GitHub Pages caches every file for 10 minutes on its own, so
without the stamp a browser could run the new page with the old app.js. That is what signed Caleb out on every
refresh on 2026-12-13 ("Cannot set properties of null"). If the stamps still differ at start, `versionsMatch()`
refetches the files once and reloads. Startup only shows the sign-in page when there's no session or the
sign-in itself failed; any other start error shows "The app didn't start" with Try again (`showStartError`).
Camera scanner, barcode maker and CSV reader load only when used (`loadScript`, `LIB`).

## 30-second refresh (Caleb asked 2026-12-14)

Every screen redraws itself every 30 seconds so all computers and iPads stay current. The code is under
"keep every screen current" right after `route()` in app.js.

- `freshen()` runs `route(true)` (quiet: no progress bar, no scroll to top) inside `document.startViewTransition`,
  so the old page stays on screen until the new one is drawn and then swaps with no fade (`html.quiet` CSS).
  Without view transitions the gray loading bars are hidden (`html.quiet .skel`). Scroll spots of the window and of
  any scrolled element with an id are put back.
- Pages with their own in-place reload set `state.refresh` (schedule, Needs done); `route()` clears it on every page.
- `canFreshen()` holds off while: a dialog is open, dragging, the phone drawer is out, the page is hidden, the
  screen was touched in the last 10 s, the cursor is in a text box touched since the page was drawn
  (`state.drawnAt`; the Vault focuses its own search box), or any field differs from what the page drew
  (`changedField()`: value vs defaultValue, checked vs defaultChecked, select vs defaultSelected). A page that sets
  a field's value in code after drawing would never refresh; smoke14 checks every page does.
- `HOLD_STILL` lists pages never redrawn on their own (work built up in the browser before it's saved). Add new
  pages like that there.
- If the quiet redraw throws (bad connection), the old page's nodes, route token and scan handler are put back
  (`tokenSeq` keeps route tokens from being reused). Views that catch their own errors show them inline until
  the next refresh.
- Every 5 minutes `newerVersion()` fetches `index.html` (no-store) and compares `app-version` with `APP_VERSION`;
  if newer and the screen is idle, `hardReload()`.

## Backups

- Weekly: pg_cron job `weekly-backup` (`0 8 * * 0`, Sunday 2 AM Central) calls the `backup` function,
  which saves `backups/shop-data-YYYY-MM-DD.zip` (CSVs of every table except notes) and keeps the newest 12.
- Admin can click Back up now (Account, Backups) and set up a Google Drive copy with an Apps Script the
  app writes out.
- The zip holds data, not the database structure. If the Supabase project were ever lost, rebuild the
  structure from the migration history first, then load the CSVs.

## Open items (as of 2026-12-13)

- Supabase is on the Free plan: it pauses after a week with no use and has no daily backups. Pro
  ($25/month) fixes both. Recommended, not done.
- Card payments are recorded, not processed. Caleb uses Square and is weighing other processors.
- Vault phase 3 (planned with Caleb): links to units, inventory and work orders, and a "what was the fix?"
  prompt when a work order closes.

## Vault AI (`supabase/functions/vault-ai`)

- ask: the database word and part-number search (`vault_ai_keyword`) plus `claude-haiku-5-5` reading a one-line
  index of every entry pick up to 10 entries; `claude-sonnet-5-5` answers from those entries only, citing them as
  [id]. Rules in the prompt: nothing from its own knowledge, copy numbers exactly, check fitment, say when an
  entry isn't checked or is flagged. Afterwards every number-like word in the answer has to appear word for word
  in the entries or the question, or it's returned in `unmatched` and the app flags it. Nothing found means no AI
  call at all. 300 questions per person per day.
- read: a photo (sent as the whole page plus four zoomed quarters) or a PDF (under 10 MB) comes back as a draft
  entry. In the app every AI part number and truck row needs "Checked against the page" ticked, text it filled in
  needs one overall tick, and nothing saves while a [?] is left.
- Uses structured outputs (`output_config.format` json_schema). Forced `tool_choice` is refused by these models.
- Testing the live function from here: the shell can't reach supabase.co, so call it through the database with
  `net.http_post` and the backup key (`x-backup-key`, from `vault.decrypted_secrets`), then read
  `net._http_response`. The backup key acts as the vault checker. Each ask costs about a cent or two.
- Galaxy view (`#vgalaxy`): `vendor/3d-force-graph-1.80.3.min.js` (1.5 MB, loaded only on that page) and
  `vendor/force-graph-1.52.1.min.js` for 2D (MIT, `vendor/force-graph-LICENSE.txt`). Choice is remembered per iPad.

## L&J Transport vans on the schedule

L&J Transport (Caleb's rental business) has its own copy of this app: repo `rozenboomkid14/lj-app`, its own
Supabase project `lj-transport` (`kghpyzmhvmenpoaqzwpr`), its own logins, customers, billing and paperwork.
Caleb wants the two kept separate. The one link: Vanderbeek's schedule shows an "L&J vans" row with the van
number and when each van goes out and comes back, nothing else.

- `loadLjVans()` in app.js POSTs `{from, to}` to L&J's `van-schedule` edge function (`CFG.ljVans` in
  config.js) with this employee's own access token. L&J's function checks that token with this project
  (`/auth/v1/user` plus an active `profiles` row) and returns `{trips: [{van, out, back}]}`.
- Read-only: the chips (`ljChip`, class `ev-lj`) don't open anything. If L&J doesn't answer, the row is
  left off and the rest of the board works. L&J changes aren't live; the board picks them up on reload,
  week change, or the 30-second refresh, which reuses L&J's last answer for up to 2 minutes (`ljLast`) so
  wall screens don't call L&J's function twice a minute.
- Nothing from this project goes to L&J except the sign-in check. Don't add L&J data beyond van, out and back.
