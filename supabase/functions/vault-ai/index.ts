// Vault AI. Three actions, all POST with JSON { action, ... }:
//   ask    { question }                 answers only from vault entries, cites them, checks numbers word for word
//   read   { images | pdf, kind, name } reads a photo or PDF into a draft entry for a tech to check
//   status {}                           says whether the Claude API key is set
// How ask finds entries: the database's word and part-number search, plus a small fast model (PICK_MODEL)
// that reads a one-line index of every entry and picks the ones that could help. Then MODEL answers from
// those entries only. (Supabase's built-in embedding model ran out of CPU time and is being deprecated.)
// Callers: a signed-in active employee (Authorization: Bearer <their login>), or a test with the
// backup key (x-backup-key), which acts as the vault checker. Deployed with verify_jwt off.
import { createClient } from "npm:@supabase/supabase-js@2.120.0";

const MODEL = "claude-sonnet-5-5";
const PICK_MODEL = "claude-haiku-5-5";
const DAILY_QUESTIONS = 300; // per person, so a stuck screen can't run up the bill
const INDEX_LIMIT = 4000; // entries in the one-line index; past this, the most recently changed

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-backup-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const SYSTEMS = ["Engine", "Fuel system", "Air intake and exhaust", "Emissions (DEF, DPF, EGR)", "Cooling", "Electrical and wiring", "Lighting",
  "Charging and starting", "Air brakes", "Hydraulic brakes", "Hydraulics and PTO", "Transmission and driveline", "Axles and suspension",
  "Steering", "HVAC", "Body and upfit", "Lift gate", "Crane", "Other"];
const KIND = { part: "Part number", diagram: "Diagram", fix: "Fix", procedure: "How-to" } as Record<string, string>;
const ENTRY = "id, kind, title, system, codes, symptom, cause, correction, body, tags, status, flag_note, updated_at, " +
  "vault_numbers(id, number, brand, note, sort), vault_fits(id, year_from, year_to, make, model, engine, sort), vault_files(id, name, caption, ai_text, sort)";

type Entry = Record<string, any>;
type Who = { id: string };

async function caller(req: Request): Promise<Who | null> {
  const key = req.headers.get("x-backup-key");
  if (key) {
    const { data } = await admin.rpc("backup_key_ok", { p_key: key });
    if (data !== true) return null;
    const { data: p } = await admin.from("profiles").select("id").eq("vault_verifier", true).eq("active", true).limit(1).maybeSingle();
    return p ? { id: p.id } : null;
  }
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return null;
  const { data: p } = await admin.from("profiles").select("id, active").eq("id", u.user.id).maybeSingle();
  return p?.active ? { id: p.id } : null;
}

const sorted = (a: Entry[] = []) => [...a].sort((x, y) => (x.sort ?? 0) - (y.sort ?? 0) || x.id - y.id);
const years = (a?: number | null, b?: number | null) => (a && b && a !== b ? `${a}-${b}` : String(a || b || ""));
const fitLabel = (f: Entry) => [years(f.year_from, f.year_to), f.make, f.model, f.engine].filter(Boolean).join(" ");
const norm = (s: string) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// One entry written out for the AI, with every number exactly as stored.
function entryBlock(e: Entry) {
  const st = e.status === "verified" ? "VERIFIED"
    : e.status === "flagged" ? `FLAGGED AS WRONG (flag note: ${e.flag_note || ""})` : "NOT CHECKED YET";
  const lines = [`[Entry ${e.id}] ${KIND[e.kind] || e.kind}${e.system ? ` · ${e.system}` : ""} · ${st}`, `Title: ${e.title}`];
  const fits = sorted(e.vault_fits).map(fitLabel).filter(Boolean);
  lines.push(`Fits: ${fits.length ? fits.join("; ") : "not tied to a particular truck"}`);
  const nums = sorted(e.vault_numbers);
  if (nums.length) {
    lines.push("Part numbers:");
    for (const n of nums) lines.push(`  - ${n.number}${n.brand ? ` | brand: ${n.brand}` : ""}${n.note ? ` | note: ${n.note}` : ""}`);
  }
  if (e.codes) lines.push(`Fault codes: ${e.codes}`);
  if (e.symptom) lines.push(`Symptom: ${e.symptom}`);
  if (e.cause) lines.push(`Cause: ${e.cause}`);
  if (e.correction) lines.push(`Fix: ${e.correction}`);
  if (e.body) lines.push(`${e.kind === "procedure" ? "Steps" : e.kind === "diagram" ? "Key facts" : "Notes"}: ${e.body}`);
  if ((e.tags || []).length) lines.push(`Tags: ${e.tags.join(", ")}`);
  const files = sorted(e.vault_files).filter((f) => f.ai_text || f.caption);
  for (const f of files) lines.push(`Text read off the attached file "${f.name || "photo"}"${f.caption ? ` (caption: ${f.caption})` : ""}:\n${String(f.ai_text || "").slice(0, 3000)}`);
  return lines.join("\n").slice(0, 7000);
}

// The key is normally ANTHROPIC_API_KEY. Any capitalization works (Caleb's is saved as Anthropic_API_Key),
// and so do CLAUDE_API_KEY and ANTHROPIC_KEY.
const KEY_NAMES = ["ANTHROPIC_API_KEY", "CLAUDE_API_KEY", "ANTHROPIC_KEY"];
const apiKey = () => {
  const env = Deno.env.toObject();
  for (const want of KEY_NAMES) {
    const name = Object.keys(env).find((n) => n.toUpperCase() === want);
    if (name && env[name].trim()) return env[name].trim();
  }
  return "";
};

// Calls Claude and gets back JSON that follows the schema (structured outputs, output_config.format).
async function claude(schema: Record<string, unknown>, body: Record<string, unknown>) {
  const key = apiKey();
  if (!key) throw new Error("AI_NOT_SET_UP");
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODEL, ...body, output_config: { format: { type: "json_schema", schema } } }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error?.message || `status ${r.status}`;
    if (r.status === 401) throw new Error("The Claude API key was refused. Check the Anthropic_API_Key secret in Supabase.");
    if (/credit balance/i.test(msg)) throw new Error("The Claude API account is out of credits. Add credits in the Claude Console.");
    throw new Error(`The AI couldn't answer (${msg})`);
  }
  const t = (j.content || []).find((c: Entry) => c.type === "text");
  try {
    return JSON.parse(t?.text ?? "") as Entry;
  } catch {
    throw new Error("The AI didn't send an answer back. Try again.");
  }
}

const PICK_RULES = `You help find entries in a truck shop's knowledge vault. Each line of the index is one entry: id | kind | title | system | fits | part numbers | fault codes | start of the text.
Pick the entries that could help answer the tech's question, most useful first, up to 8. Include entries about the same part, job or problem on other trucks too, so the answer can say when a fit is different. If nothing could help, pick none.`;

const PICK_SCHEMA = {
  type: "object",
  properties: { ids: { type: "array", items: { type: "integer" }, description: "Ids of the entries that could help, most useful first" } },
  required: ["ids"],
  additionalProperties: false,
};

const short = (t: unknown, n: number) => String(t ?? "").replace(/\s+/g, " ").trim().slice(0, n);
async function pickEntries(question: string) {
  const { data, error } = await admin.from("vault_entries")
    .select("id, kind, title, system, codes, symptom, body, numbers_text, fits_text")
    .order("updated_at", { ascending: false }).limit(INDEX_LIMIT);
  if (error) throw error;
  const rows = (data ?? []) as Entry[];
  if (!rows.length) return [];
  const index = rows.map((e) => [e.id, KIND[e.kind] || e.kind, short(e.title, 120), e.system || "", short(e.fits_text, 120),
    short(e.numbers_text, 120), short(e.codes, 80), short(e.symptom || e.body, 100)].join(" | ")).join("\n");
  const res = await claude(PICK_SCHEMA, {
    model: PICK_MODEL,
    max_tokens: 300,
    system: PICK_RULES,
    messages: [{ role: "user", content: `Index:\n${index}\n\nQuestion from the tech: ${question}` }],
  });
  const known = new Set(rows.map((e) => e.id));
  return [...new Set((Array.isArray(res.ids) ? res.ids : []).map(Number))].filter((id) => known.has(id)).slice(0, 8);
}

const ASK_RULES = `You answer questions from the techs at Vanderbeek Truck Accessories, a commercial truck shop, using ONLY the vault entries in the message. The vault is the shop's own record of part numbers, diagrams, fixes and how-tos.

Rules:
1. Use only what the entries say. Do not add facts from your own knowledge of trucks, parts, specs or wiring, even if you are sure. If the entries don't answer the question, set found to false and say plainly that it isn't in the vault. You may name related entries.
2. Copy part numbers, fault codes, torque specs, fluid amounts, pin numbers, wire colors and fuse ratings exactly as the entries write them. Never change, shorten, complete or combine them.
3. Check fitment. If the question names a truck (year, make, model or engine), answer only from entries whose "Fits" covers it, or from entries not tied to a truck, and say which. If the only entry fits a different truck, say that instead of answering.
4. If an entry you use is NOT CHECKED YET, say so in the answer. If it is FLAGGED AS WRONG, do not give it as the answer: say it was flagged and include the flag note.
5. Put the id of every entry you used in sources, and refer to entries in the answer as [id], for example [12].
6. If entries disagree, give both with their ids and say they disagree.
7. Be short: a few sentences or a short list, in plain shop words. No greeting.`;

const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    found: { type: "boolean", description: "true only if the entries actually answer the question" },
    answer: { type: "string", description: "The answer, citing entries as [id]" },
    sources: { type: "array", items: { type: "integer" }, description: "Ids of the entries used" },
  },
  required: ["found", "answer", "sources"],
  additionalProperties: false,
};

async function ask(who: Who, raw: unknown) {
  const question = String(raw ?? "").trim().slice(0, 1000);
  if (!question) return { error: "Type a question first." };
  const since = new Date(Date.now() - 86400000).toISOString();
  const { count } = await admin.from("vault_questions").select("id", { count: "exact", head: true }).eq("asked_by", who.id).gte("created_at", since);
  if ((count ?? 0) >= DAILY_QUESTIONS) return { error: `That's ${DAILY_QUESTIONS} questions in a day. Try again tomorrow.` };

  const [kw, picked] = await Promise.all([admin.rpc("vault_ai_keyword", { p_q: question, p_limit: 12 }), pickEntries(question)]);
  if (kw.error) throw kw.error;
  const words = (kw.data ?? []) as Entry[];
  // exact part number matches first, then what the picker chose, then the best word matches
  const ids = [...new Set([...words.filter((r) => r.rank >= 10).map((r) => r.id), ...picked, ...words.slice(0, 4).map((r) => r.id)])].slice(0, 10);

  let out: { found: boolean; answer: string; sources: number[]; unmatched: string[] };
  if (!ids.length) {
    out = { found: false, answer: "Nothing in the vault matches that question.", sources: [], unmatched: [] };
  } else {
    const { data: rows, error } = await admin.from("vault_entries").select(ENTRY).in("id", ids);
    if (error) throw error;
    const found = (rows ?? []) as Entry[];
    const entries = ids.map((id) => found.find((e) => e.id === id)).filter(Boolean) as Entry[];
    const context = entries.map(entryBlock).join("\n\n");
    const res = await claude(ANSWER_SCHEMA, {
      max_tokens: 1200,
      system: ASK_RULES,
      messages: [{ role: "user", content: `Vault entries:\n\n${context}\n\nQuestion from the tech: ${question}` }],
    });
    const allowed = new Set(entries.map((e) => e.id));
    const answer = String(res.answer ?? "").trim();
    const sources = [...new Set((Array.isArray(res.sources) ? res.sources : []).map(Number))].filter((id) => allowed.has(id));
    // Every number-like word in the answer has to appear in the entries (or the question) word for word.
    const hay = norm(context + " " + question);
    const unmatched = [...new Set((answer.replace(/\[\d+\]/g, " ").match(/[A-Za-z0-9][A-Za-z0-9\-\/.]*\d[A-Za-z0-9\-\/.]*/g) ?? [])
      .map((t) => t.replace(/[.\-\/]+$/, ""))
      .filter((t) => norm(t).length >= 3 && !hay.includes(norm(t))))];
    out = { found: !!res.found && sources.length > 0, answer: answer || "No answer came back.", sources, unmatched };
  }
  const { data: logged } = await admin.from("vault_questions").insert({
    asked_by: who.id, question, answer: out.answer, found: out.found, sources: out.sources, unmatched: out.unmatched, model: ids.length ? MODEL : null,
  }).select("id").single();
  return { id: logged?.id ?? null, ...out };
}

const READ_RULES = `You read photos and PDFs for a truck shop's knowledge vault and fill in a draft entry. A tech checks everything you fill in against the page before it is saved, so getting it right matters more than filling every field.

Rules:
1. Copy text exactly as printed: part numbers, fault codes, pin numbers, wire colors, circuit numbers, fuse and relay ratings, torque specs, fluid amounts. Keep dashes, spaces and letters as printed.
2. If you can't read a character for sure, write your best reading with [?] right after it and add it to "unclear".
3. Never fill anything in from your own knowledge. Leave a field empty if it isn't on the page.
4. Wiring diagrams: write out the labels you can read (components, pins, wire colors, circuit numbers, fuses, relays). Say two things connect only when a label or the page says so plainly. Don't trace lines across a crowded drawing.
5. Fits: only model years, makes, models and engines printed on the page.
6. transcript: all readable text on the page, line by line, as printed.
7. When several images are sent, the first is the whole page and the others are zoomed-in pieces of the same page for reading small print. Don't count things twice.`;

const str = (description?: string) => (description ? { type: "string", description } : { type: "string" });
const DRAFT_SCHEMA = {
  type: "object",
  properties: {
    kind: { type: "string", enum: ["part", "diagram", "fix", "procedure"] },
    title: str("Short title, e.g. 'Fuel pump relay wiring' or 'Primary fuel filter'"),
    system: { type: "string", enum: [...SYSTEMS, ""] },
    codes: str("Fault codes printed on the page, comma separated, or empty"),
    part_numbers: {
      type: "array",
      items: { type: "object", properties: { number: str(), brand: str(), note: str() }, required: ["number", "brand", "note"], additionalProperties: false },
    },
    fits: {
      type: "array",
      items: {
        type: "object",
        properties: { year_from: { type: ["integer", "null"] }, year_to: { type: ["integer", "null"] }, make: str(), model: str(), engine: str() },
        required: ["year_from", "year_to", "make", "model", "engine"],
        additionalProperties: false,
      },
    },
    symptom: str(), cause: str(), correction: str(),
    key_facts: str("For diagrams: the labels and facts read off it. For how-tos: the steps, one per line. Otherwise notes."),
    transcript: str("All readable text on the page, line by line, as printed"),
    unclear: { type: "array", items: { type: "string" }, description: "Each spot you weren't sure of" },
  },
  required: ["kind", "title", "system", "codes", "part_numbers", "fits", "symptom", "cause", "correction", "key_facts", "transcript", "unclear"],
  additionalProperties: false,
};

async function read(body: Entry) {
  const content: Entry[] = [];
  if (body.pdf) {
    if (String(body.pdf).length > 14_000_000) return { error: "That PDF is too big for the AI to read. Split it into smaller files (under 10 MB)." };
    content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: body.pdf } });
  } else {
    const imgs = (Array.isArray(body.images) ? body.images : []).slice(0, 6);
    if (!imgs.length) return { error: "No photo or PDF was sent." };
    for (const im of imgs) {
      const mt = ["image/jpeg", "image/png", "image/webp"].includes(im.media_type) ? im.media_type : "image/jpeg";
      content.push({ type: "image", source: { type: "base64", media_type: mt, data: im.data } });
    }
  }
  const hint = KIND[body.kind] ? `The tech is adding a ${KIND[body.kind].toLowerCase()} entry.` : "The tech hasn't picked what kind of entry this is.";
  content.push({ type: "text", text: `${hint} File name: ${String(body.name || "").slice(0, 120)}. Read it and fill in the draft.` });
  const d = await claude(DRAFT_SCHEMA, {
    max_tokens: 6000,
    system: READ_RULES,
    messages: [{ role: "user", content }],
  });
  const s = (v: unknown, max = 4000) => String(v ?? "").trim().slice(0, max);
  const yr = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1950 && (v as number) <= 2100 ? v : null);
  return {
    kind: Object.keys(KIND).find((k) => k === String(d.kind ?? "").toLowerCase()) ?? "diagram",
    title: s(d.title, 200),
    system: SYSTEMS.find((x) => x.toLowerCase() === String(d.system ?? "").toLowerCase()) ?? "",
    codes: s(d.codes, 500),
    part_numbers: (Array.isArray(d.part_numbers) ? d.part_numbers : []).filter((n: Entry) => s(n?.number)).slice(0, 40)
      .map((n: Entry) => ({ number: s(n.number, 80), brand: s(n.brand, 80), note: s(n.note, 200) })),
    fits: (Array.isArray(d.fits) ? d.fits : []).slice(0, 20)
      .map((f: Entry) => ({ year_from: yr(f?.year_from), year_to: yr(f?.year_to), make: s(f?.make, 60), model: s(f?.model, 60), engine: s(f?.engine, 60) }))
      .filter((f: Entry) => f.year_from || f.year_to || f.make || f.model || f.engine),
    symptom: s(d.symptom), cause: s(d.cause), correction: s(d.correction),
    key_facts: s(d.key_facts, 8000),
    transcript: s(d.transcript, 20000),
    unclear: (Array.isArray(d.unclear) ? d.unclear : []).map((u: unknown) => s(u, 200)).filter(Boolean).slice(0, 30),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);
  try {
    const who = await caller(req);
    if (!who) return json({ error: "Not allowed" }, 401);
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "status": // names of key-like settings only, never their values
        return json({ ai: !!apiKey(), model: MODEL, names: Object.keys(Deno.env.toObject()).filter((n) => /anthropic|claude/i.test(n)) });
      case "ask": return json(await ask(who, body.question));
      case "read": return json(await read(body));
      default: return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ error: msg }, msg === "AI_NOT_SET_UP" ? 503 : 500);
  }
});
