# Vanderbeek Truck Accessories shop app

Shop management for Vanderbeek Truck Accessories. It runs in a web browser on computers, iPads and iPhones.

## What works now (phase 1)

- **Employee sign-ins.** Each person has their own username and password, with one of three roles:
  - **Admin**: everything, including managing employees.
  - **Office**: sees costs, edits items and customers, imports, adjusts counts.
  - **Tech**: works work orders, scans parts and receives stock. Techs never see cost.
- **Inventory**
  - Separate cost and retail, with a markup and margin calculator.
  - Bins, vendors and reorder points.
  - A stock log that records every change to quantity on hand: received, used on a work order, returned, count adjustments.
- **Barcodes**
  - Every item gets its own shop barcode automatically (S000001, S000002 and so on), which prints on labels.
  - Factory barcodes (UPC and others) can be linked to an item, so both scan.
- **Scanning**
  - A Bluetooth or USB scanner works on any screen.
  - The iPad or iPhone camera works too.
  - Scan to check a price, or scan onto an open work order.
- **Labels.** Print on a label printer (2.25×1.25, 2×1 or 3×2 inch) or on Avery 5160 letter sheets.
- **Work orders**
  - Customer and unit, with VIN, unit number and mileage or hours.
  - Complaint, cause and correction.
  - Parts that move stock automatically.
  - Invoiced work orders lock for techs.
- **Customers and units**, with service history.
- **QuickBooks Desktop import.** Brings in the Item List and Customer List exported as CSV.

## Phase 2: dashboard and schedule

- **Dashboard** (the logo always comes back here): today's jobs by tech, time off and drop-offs, open work orders by status, jobs with no day, low stock, and a quick scan box.
- **Schedule board**
  - One week, a row per tech plus Shop and Unassigned.
  - Drag a job to another day or tech with a mouse, or press and hold on an iPad.
  - Jobs can run several days, and estimated hours fill a load bar against the tech's day.
  - Appointments, time off, shop closures and notes sit on the board too.
  - The board updates live on every device.
  - Phones get a list view.
- **Shop settings** (admin): hours per day and the days the shop is open.

## Phase 3: time clock and labor

- **Clocking in and out:** each person clocks in and out from the dashboard or the Time clock page. The server records the time, so nobody can type one in.
- **Job clock:** each person can run a job clock on a work order. Starting one clocks them in, switching jobs stops the last one, and clocking out stops it. A job moves to In progress when the clock starts.
- **Labor on work orders:**
  - Time on the job clock per tech, live.
  - Billed labor lines with hours and rate, using the shop rate by default.
  - "Bill clock time" fills in the unbilled hours.
  - Totals for parts, labor and the whole job.
- **Time clock page:**
  - My time, for everyone.
  - For admin and office only: Who's in, Timesheets (fix or add shifts; changes are marked as edited, with who changed them) and Payroll hours. Techs see only their own clock status and their own hours, everywhere in the app; the database enforces this.
- **Payroll hours:**
  - Regular and overtime per person, with overtime counted per payroll week.
  - Flags shifts with no clock-out.
  - Download as CSV for the accountant, or print.
- **Shop settings:** labor rate, the day the payroll week starts, and the overtime threshold.
- **Polish:**
  - Pages swap in place with a progress line instead of blanking.
  - Loading placeholders.
  - Dialogs slide up as sheets on phones.
  - Press / to jump to search.
  - The dashboard and board show who is on which job.

## Phase 4: billing, parts orders, reports

- **Invoices** (admin and office):
  - Create an invoice from a finished work order. Lines, costs and sales tax are copied onto the invoice, and the work order locks.
  - Record cash, check, card and other payments. Cash over the balance shows the change due. Card payments are recorded here, not charged.
  - Void an invoice with a reason (only when it has no payments). The work order reopens.
  - Unpaid, paid, void and "Who owes" (aging by days past due), with print and CSV.
  - Printable invoices and customer statements. Customer pages show balance and invoices.
  - Counter sales: pick a customer, scan parts, invoice.
- **Estimates:** parts on an estimate stay in stock. "Approved" turns it into a work order and takes the parts out of stock; "Declined" keeps it on file.
- **Photos on work orders:** taken on an iPad or phone, shrunk before upload, stored privately.
- **Parts orders:**
  - Special orders: parts ordered for a customer, with the vendor, vendor order number and expected date. Mark ordered, mark arrived, then move them onto a new work order and drop-off appointment, or onto an open one. Moved orders show crossed off with the work order number. A work order shows parts that have arrived for its customer.
  - Purchase orders to vendors: add parts by scan or search, pull in special orders and low-stock parts, mark ordered, receive (stock goes up, special orders are marked arrived), print.
  - Reorder list by vendor, filling each part back to "Stock up to" (or twice the reorder point).
- **Reports:** sales by month, sales tax collected, money taken in by payment type, parts profit, tech efficiency. CSV downloads.
- **Settings:** sales tax rate, labor taxed by default, shop address and phone on printouts, invoice note, time zone, next invoice, work order and purchase order numbers.
- **Bills from vendors (accounts payable):** enter a vendor's invoice by itself or while receiving a purchase order; due dates come from the vendor's terms; duplicate invoice numbers are blocked. Pay several bills at once with one check per vendor (credits come off the check), then print voucher checks on check paper. Void a payment to put its bills back. Vendors list with terms, address and account number. Check alignment and a test check live under Account.
- **Download everything:** every table as CSV files in one zip (admin, under Account).
- **Look:** sharper corners, firmer buttons with a pressed state, consistent borders.

## Phase 5: switching over from QuickBooks

- **Markup chart** (admin, under Account): cost tiers with a markup for each. Parts with "Price from the markup chart" checked get their retail from the chart, and it follows the cost when parts are received at a new cost. "Reprice parts" previews the changes before applying them, for parts already on the chart or for every part with a cost.
- **Saved jobs** (admin and office): parts and labor for jobs done over and over, like a strobe kit install. Add one to a work order or estimate in one tap, pick one when starting a new work order or estimate, or save a finished work order as a saved job. Stocked parts use their price on the day; labor without a rate uses the shop rate.
- **Bring over open balances** (Import page): unpaid customer invoices from the QuickBooks A/R Aging Detail report and unpaid vendor bills from the A/P Aging Detail report. Each comes over as one line with its open balance, keeps its QuickBooks number, and is skipped if it was already brought over. These balances stay out of sales and sales tax reports.
- **Reports tabs:** Sales tax (gross, tax-exempt, non-taxable and taxable sales, tax collected, by month or quarter, print and CSV) and For the accountant (money in and out by month, plus a zip of every invoice, payment, vendor bill and check in the dates).
- **Weekly backups:** every Sunday at 2 a.m. Iowa time a database job calls the `backup` Edge Function, which saves a zip of every table in the private `backups` storage bucket and keeps the last 12. Admins can download them or back up now under Account. "Set up Google Drive copies" gives a Google Apps Script that pulls a copy into Drive every Sunday. The key it uses is kept in the database vault, never in this repository.

## Phase 6: shop floor

- **Schedule:** "Just me" shows only your own row (techs start there; the office starts on Everyone). Full screen hides the menus and shows just the board with a clock and a large Vanderbeek logo centered at the top, for a TV or an iPad on the wall. It refreshes itself and moves to the new week on Monday.
- **Needs done:** a list of chores and fixes around the shop. Anyone can add to it and check things off; urgent items and anything past due show first. Items can be given to someone, have a due date, and repeat every day, week or month (checking one off puts the next one on the list). Only the office or the person who added an item can delete it. The top five show on the dashboard.
- **Counter sales:** a plain sale screen (who it's sold to, items scanned, total). Check out makes the sale and opens the payment window right away, and it prints as a sales receipt with the payment method instead of an invoice. Arrived special orders for that customer can be added.
- **Billing address** on every customer, including ones added from the customer picker. It prints in the Bill To and Sold To boxes.
- **Printouts** have no browser date, time or web address across the top (the page margin is built into the printout instead), and the printout is named after the document when saved as a PDF.
- **Receiving** (admin and office): a list of every delivery, by vendor. Receive parts: pick the vendor, then scan each box or type its part number (scanning the same part again counts it up). Parts on open purchase orders from that vendor are shown and checked off; Add everything on order fills the list from the open orders. Unknown barcodes can be linked to a part, added as a new part, or received as a one-time item that isn't stocked. Saving puts the parts in stock and, with the vendor's invoice number, enters the bill in Bills. An unfinished delivery stays on that device until it's saved.
- **Sales** (admin and office): pick a quarter and compare it with the quarter before or the same quarter last year (a quarter in progress is compared over the same number of days). Totals with the change, the last eight quarters as a chart, best sellers by sales, quantity or profit, what's selling more and less, parts sales by category, and top customers.
- **Customers** is now admin and office only. Techs still see the customer's name on their work orders and can pick a customer when starting one.
- **My notes** (everyone): private notes that only the person who wrote them can see, not even the admin. Each note has typed text, a sketch pad (finger, Apple Pencil or mouse; five pen colors, three widths, eraser, undo), and photos from the camera. Snap a photo makes a new note straight from the camera. Notes save as you go, can be pinned to the top, and are searchable. They are left out of backups and downloads so they stay private.
- **Look:** Archivo type throughout (narrow for headings and buttons, regular for reading), buttons with a firmer edge, and a one-row schedule toolbar.

### Phase 7: Flag fleet look
- **Look:** navy bar across the top with a red stripe under it, and every page listed down the left side (a narrow menu with small names on iPad portrait). Phones keep the tab bar along the bottom, with "More" for the full menu.
- **Type:** Inter for everything, hosted with the app.
- **Dashboard:** the date and scan box sit in a navy block beside the trucks photo. Office to-do reads like a ledger and only shows for admin and office; the database also refuses money data (invoices, payments, bills, parts orders, money reports) to techs.

### Phase 8: the Vault
The shop's own know-how in one place, on every iPad.

- **Four kinds of entries:** part numbers (with cross-references from other brands), diagrams, fixes (symptom, cause, fix and fault codes) and how-tos. Each can say which trucks it fits (years, make, model, engine) and which system it's for, and can have photos and PDFs.
- **Adding:** anyone can add or edit. Take a photo of a binder page, add photos from the camera roll, upload PDFs, or type (or dictate with the iPad keyboard microphone).
- **Verified or not:** only the vault checker (Caleb, `profiles.vault_verifier`) can mark an entry verified. When anyone else changes a verified entry, or its part numbers, fits or files, it goes back to Not checked yet. Anyone can flag an entry as wrong with a reason; it stays flagged until the checker verifies it or clears the flag. Check entries lists everything waiting, flagged first.
- **History:** every change is logged with who made it, and an edit keeps what the entry said before.
- **Search:** exact part numbers first (dashes and spaces don't matter), then partial part numbers, then words, fault codes and trucks. Filter by kind, system and verified.
- **Photos:** kept up to 3200 pixels so the fine print on wiring diagrams stays readable. Pinch, double-tap or use the buttons to zoom.
- **Ask the vault:** type a question and tap Ask. The AI answers only from vault entries, shows the entries it used (part numbers straight from the entry, never retyped), says when something isn't in the vault or comes from an entry that isn't checked or is flagged, and calls out any number that isn't in the vault word for word. "This answer isn't right" sends feedback. Check entries lists the questions it couldn't answer, so the vault can be filled in.
- **Read with AI:** start from a photo of a page or a PDF, or tap Read with AI on any photo or PDF in an entry. The AI fills in what's empty and marks it in yellow; every part number and truck it filled in has to be ticked "Checked against the page", and nothing saves while a [?] is left. The text it read is kept with the file and is searchable.
- **Galaxy view:** every entry is a dot around its system, colored by kind, with lines between entries that share a part number or a truck. 3D, with a switch to 2D.
- Files live in the private `vault` storage bucket. The vault tables and the questions log are in the weekly backup and in Download everything; the photos and PDFs themselves are not.

### L&J Transport vans
- **Schedule:** an "L&J vans" row on the board (and in the list view) shows each L&J van's number and when it goes out and comes back, from L&J Transport's own app. It's read-only, and nothing else from L&J (customers, drivers, billing) shows here. If L&J's app can't be reached, the row is left off and the board works as usual.

### Every screen keeps itself current
- **30-second refresh:** every computer and iPad redraws the page it's on from the database every 30 seconds, in place: same page, same tab, same scroll spot, no flash. Nobody has to press reload.
- **It waits while you're working:** not while a box is open, a job is being dragged, the phone menu is out, a field has been changed and not saved, the cursor is in a box you tapped, or the screen was touched in the last 10 seconds. New work order, new estimate, new part, receiving, notes, import, the scanner, vault editing and the galaxy view are never redrawn on their own.
- **Bad connection:** if a refresh can't reach the database, the page stays as it was and tries again 30 seconds later.
- **New versions:** every 5 minutes each screen checks for a new version of the app and loads it the same way (when nobody's using it), so you stay signed in on the same page.

## How it's built

If you're picking this up in a new chat with Claude, start with `CLAUDE.md`: where everything lives, the permission rules, how to test (`tests/`) and how to put a fix live.


- `index.html`, `app.js`: the whole app, plain JavaScript with no build step
- `config.js`: the Supabase project address and publishable key
- `vendor/`: pinned copies of supabase-js, JsBarcode, html5-qrcode and PapaParse
- Database and logins: Supabase (Postgres with row-level security). Employee logins are created by the `employees` Edge Function, so the service key never reaches a device.
- `brand/`: logo and photo; `fonts/`: Inter (SIL Open Font License); `vendor/icons.js`: Lucide icons (ISC)
- `supabase/functions/employees`: the employee login function
- `supabase/functions/backup`: the weekly backup function
- Hosting: GitHub Pages from the `main` branch
