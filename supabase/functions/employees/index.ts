// Creates and manages employee logins. Only an admin can call it,
// except the one-time first-admin setup, which needs the setup code.
// A login only gets access once this function writes its employee record.
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const EMAIL_DOMAIN = "staff.shop.invalid";
const ROLES = ["admin", "office", "tech"];

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...cors, "Content-Type": "application/json" } });

function cleanUsername(u: unknown): string {
  const s = String(u ?? "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,32}$/.test(s)) {
    throw new Error("Username must be 2 to 32 letters or numbers (dots, dashes and underscores are OK, no spaces)");
  }
  return s;
}
function checkPassword(p: unknown): string {
  const s = String(p ?? "");
  if (s.length < 8) throw new Error("Password must be at least 8 characters");
  return s;
}
function checkRole(r: unknown): string {
  const s = String(r ?? "tech");
  if (!ROLES.includes(s)) throw new Error("Role must be admin, office or tech");
  return s;
}

async function callerAdmin(req: Request) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  const { data: p } = await admin.from("profiles").select("id, role, active").eq("id", data.user.id).maybeSingle();
  return p && p.active && p.role === "admin" ? p : null;
}

async function createLogin(username: string, password: string, full_name: string, role: string, on_schedule: boolean) {
  const { data: taken } = await admin.from("profiles").select("id").eq("username", username).maybeSingle();
  if (taken) throw new Error("That username is already taken");
  const { data, error } = await admin.auth.admin.createUser({
    email: `${username}@${EMAIL_DOMAIN}`,
    password,
    email_confirm: true,
    app_metadata: { username, role },
  });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) throw new Error("That username is already taken");
    throw new Error(error.message);
  }
  const id = data.user!.id;
  const { error: pe } = await admin.from("profiles").insert({ id, username, full_name, role, on_schedule });
  if (pe) {
    await admin.auth.admin.deleteUser(id);
    throw new Error(pe.code === "23505" ? "That username is already taken" : pe.message);
  }
  return id;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json();
    const action = String(body.action ?? "");

    if (action === "bootstrap") {
      const { data: ok, error } = await admin.rpc("verify_setup_code", { p_code: String(body.setup_code ?? "") });
      if (error) throw new Error(error.message);
      if (!ok) return json({ error: "That setup code is wrong, or setup has already been done" });
      const username = cleanUsername(body.username);
      const password = checkPassword(body.password);
      const full_name = String(body.full_name ?? "").trim() || username;
      const id = await createLogin(username, password, full_name, "admin", true);
      return json({ ok: true, id });
    }

    const me = await callerAdmin(req);
    if (!me) return json({ error: "Only an admin can manage employees" });

    if (action === "create") {
      const username = cleanUsername(body.username);
      const password = checkPassword(body.password);
      const full_name = String(body.full_name ?? "").trim();
      if (!full_name) throw new Error("Enter the employee's name");
      const role = checkRole(body.role);
      const on_schedule = body.on_schedule === undefined ? role !== "office" : Boolean(body.on_schedule);
      const id = await createLogin(username, password, full_name, role, on_schedule);
      return json({ ok: true, id });
    }

    if (action === "set_password") {
      const id = String(body.user_id ?? "");
      const password = checkPassword(body.password);
      const { error } = await admin.auth.admin.updateUserById(id, { password });
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }

    if (action === "update") {
      const id = String(body.user_id ?? "");
      const { data: target } = await admin.from("profiles").select("id, role, active").eq("id", id).maybeSingle();
      if (!target) throw new Error("Employee not found");
      const role = body.role === undefined ? target.role : checkRole(body.role);
      const active = body.active === undefined ? target.active : Boolean(body.active);
      const full_name = body.full_name === undefined ? undefined : String(body.full_name).trim();
      if (target.role === "admin" && target.active && (role !== "admin" || !active)) {
        const { count } = await admin.from("profiles").select("id", { count: "exact", head: true })
          .eq("role", "admin").eq("active", true).neq("id", id);
        if (!count) throw new Error("You need at least one active admin. Make someone else an admin first.");
      }
      const patch: Record<string, unknown> = { role, active };
      if (full_name) patch.full_name = full_name;
      if (body.on_schedule !== undefined) patch.on_schedule = Boolean(body.on_schedule);
      const { error } = await admin.from("profiles").update(patch).eq("id", id);
      if (error) throw new Error(error.message);
      if (active !== target.active) {
        const { error: e2 } = await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
        if (e2) throw new Error(e2.message);
      }
      return json({ ok: true });
    }

    return json({ error: "Unknown action" });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) });
  }
});
