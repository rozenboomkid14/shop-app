# Shop app

Shop management for a diesel and fleet repair shop. It runs in a web browser on computers, iPads and iPhones.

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

## Coming next

1. Time clock: clock in and out of shifts and jobs, labor on work orders, hours report for payroll
2. Weekly schedule board
3. Invoices, payments (cash, check, card, account terms) and sales tax

## How it's built

- `index.html`, `app.js`: the whole app, plain JavaScript with no build step
- `config.js`: the Supabase project address and publishable key
- `vendor/`: pinned copies of supabase-js, JsBarcode, html5-qrcode and PapaParse
- Database and logins: Supabase (Postgres with row-level security). Employee logins are created by the `employees` Edge Function, so the service key never reaches a device.
- Hosting: GitHub Pages from the `main` branch
