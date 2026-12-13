// Makes a backup of every table as a zip of spreadsheets (CSV files).
// Three callers:
//   - the weekly job in the database (POST with the backup key): saves it in the "backups" storage bucket
//   - the Google Drive script (GET with the backup key): sends the zip back so Drive can keep it
//   - the admin's "Back up now" button (POST with their login): saves it like the weekly job
import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { strToU8, zipSync } from "npm:fflate@0.8.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-backup-key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const TABLES: [string, string][] = [
  ["customers", "id"], ["units", "id"], ["vendors", "id"], ["items", "id"], ["item_costs", "item_id"], ["item_barcodes", "barcode"],
  ["inventory_txns", "id"], ["work_orders", "id"], ["wo_parts", "id"], ["wo_labor", "id"], ["wo_photos", "id"], ["invoices", "id"],
  ["invoice_lines", "id"], ["payments", "id"], ["special_orders", "id"], ["purchase_orders", "id"], ["po_lines", "id"],
  ["vendor_bills", "id"], ["vendor_payments", "id"], ["job_templates", "id"], ["job_template_parts", "id"], ["job_template_labor", "id"], ["shop_tasks", "id"], ["receipts", "id"], ["receipt_lines", "id"],
  ["time_punches", "id"], ["job_time", "id"], ["schedule_events", "id"], ["profiles", "id"], ["shop_settings", "id"],
  ["vault_entries", "id"], ["vault_numbers", "id"], ["vault_fits", "id"], ["vault_files", "id"], ["vault_changes", "id"], ["vault_questions", "id"],
];
const KEEP = 12;

const cell = (v: unknown) => {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return "﻿" + [keys.join(","), ...rows.map((r) => keys.map((k) => cell(r[k])).join(","))].join("\r\n");
}
const iowaDate = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(d);
const iowaTime = (d = new Date()) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", hour12: false }).format(d).replace(":", "");

async function buildZip() {
  const files: Record<string, Uint8Array> = {};
  let rowCount = 0;
  for (const [table, key] of TABLES) {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from(table).select("*").order(key).range(from, from + 999);
      if (error) throw new Error(`${table}: ${error.message}`);
      rows.push(...data);
      if (data.length < 1000) break;
    }
    rowCount += rows.length;
    files[`${table}.csv`] = strToU8(toCsv(rows));
  }
  const { data: s } = await admin.from("shop_settings").select("shop_name").eq("id", 1).maybeSingle();
  files["README.txt"] = strToU8(
    `${s?.shop_name ?? "Shop"} data, backed up ${new Date().toLocaleString("en-US", { timeZone: "America/Chicago" })} (Iowa time).\r\n` +
      "Each file is one table and opens in Excel. Rows link to each other by their id columns, for example work_orders.customer_id matches customers.id.\r\n" +
      "Photos and PDFs stay in the app; wo_photos and vault_files list them.\r\n",
  );
  return { zip: zipSync(files, { level: 6 }), rowCount };
}

async function store(zip: Uint8Array, name: string) {
  const { error } = await admin.storage.from("backups").upload(name, zip, { contentType: "application/zip", upsert: true });
  if (error) throw new Error(`Saving the backup: ${error.message}`);
  const { data: list } = await admin.storage.from("backups").list("", { limit: 200, sortBy: { column: "name", order: "desc" } });
  const old = (list ?? []).filter((f) => f.name.endsWith(".zip")).slice(KEEP).map((f) => f.name);
  if (old.length) await admin.storage.from("backups").remove(old);
}

async function caller(req: Request): Promise<"key" | "admin" | null> {
  const key = req.headers.get("x-backup-key");
  if (key) {
    const { data } = await admin.rpc("backup_key_ok", { p_key: key });
    return data === true ? "key" : null;
  }
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return null;
  const { data: p } = await admin.from("profiles").select("role, active").eq("id", u.user.id).maybeSingle();
  return p?.active && p.role === "admin" ? "admin" : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const who = await caller(req);
    if (!who) return json({ error: "Not allowed" }, 401);

    if (req.method === "GET") {
      if (who !== "key") return json({ error: "Not allowed" }, 401);
      const { zip, rowCount } = await buildZip();
      const file = `shop-data-${iowaDate()}.zip`;
      await admin.from("backup_log").insert({ kind: "drive", file, row_count: rowCount, bytes: zip.length });
      return new Response(zip, {
        headers: { ...cors, "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${file}"` },
      });
    }

    const kind = who === "admin" ? "manual" : "weekly";
    const { zip, rowCount } = await buildZip();
    const file = kind === "weekly" ? `shop-data-${iowaDate()}.zip` : `shop-data-${iowaDate()}-${iowaTime()}.zip`;
    await store(zip, file);
    await admin.from("backup_log").insert({ kind, file, row_count: rowCount, bytes: zip.length });
    return json({ file, rows: rowCount, bytes: zip.length });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
