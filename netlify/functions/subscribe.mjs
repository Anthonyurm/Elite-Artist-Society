// Playbook sign ups (December 6th 2026). MailerLite's form endpoint demands a reCAPTCHA once double
// opt-in is off, so the opt in page sends sign ups here and this adds them through the MailerLite API.
// Needs the Netlify environment variable MAILERLITE_API_KEY. Without it the page falls back to the form.
const GROUP = "205792417887028307"; // MailerLite group: Playbooks
const ALLOWED = /^(eliteartistsociety\.com|www\.eliteartistsociety\.com|[a-z0-9-]+--eliteartistsociety\.netlify\.app|eliteartistsociety\.netlify\.app)$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clip = (v, n) => String(v || "").trim().slice(0, n);

// Playbook pass (December 7th 2026): a signed cookie the edge function netlify/edge-functions/playbook-lock.js checks.
const KEYS = ["multiszn", "connect", "types", "otf", "stages", "storyselling", "welcome", "picasso"];
const YEAR = 31536000;
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
async function sign(secret, key, exp) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(key + "." + exp)));
}
function readCookie(header, name) {
  for (const part of (header || "").split(/;\s*/)) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1); }
  return "";
}
// The pass itself cannot be read by scripts. The second cookie only lists which playbooks are open, so the Library can say so.
async function passHeaders(req, pb) {
  const h = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  const base = process.env.PLAYBOOK_SECRET || process.env.MAILERLITE_API_KEY || "";
  const secret = base ? "eas-playbook-pass:" + base : "";
  if (!secret || !KEYS.includes(pb)) return h;
  const exp = Date.now() + YEAR * 1000;
  h.append("set-cookie", `eas_pb_${pb}=${exp}.${await sign(secret, pb, exp)}; Path=/; Max-Age=${YEAR}; Secure; HttpOnly; SameSite=Lax`);
  const open = new Set(readCookie(req.headers.get("cookie"), "eas_pbs").split(".").filter((k) => KEYS.includes(k)));
  open.add(pb);
  h.append("set-cookie", `eas_pbs=${[...open].join(".")}; Path=/; Max-Age=${YEAR}; Secure; SameSite=Lax`);
  return h;
}

export default async (req) => {
  const out = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  if (req.method !== "POST") return out(405, { success: false, error: "method" });
  // Only this site's own pages may sign someone up (December 7th 2026).
  const from = req.headers.get("origin") || req.headers.get("referer") || "";
  let host = "";
  try { host = new URL(from).hostname; } catch {}
  if (!ALLOWED.test(host)) return out(403, { success: false, error: "origin" });
  const key = process.env.MAILERLITE_API_KEY;
  if (!key) return out(503, { success: false, error: "not_configured" });
  let b;
  try { b = await req.json(); } catch { return out(400, { success: false, error: "bad_request" }); }
  if (b.website) return out(200, { success: true }); // the hidden box only bots fill in
  const email = clip(b.email, 254).toLowerCase(), name = clip(b.name, 80), instagram = clip(b.instagram, 60).replace(/^@+/, ""), magnet = clip(b.lead_magnet, 120);
  const pb = clip(b.p, 20);
  const pass = async (body) => new Response(JSON.stringify(body), { status: 200, headers: await passHeaders(req, pb) });
  if (!EMAIL.test(email) || !name || !instagram) return out(400, { success: false, error: "invalid" });
  const ip = req.headers.get("x-nf-client-connection-ip") || "";
  const body = { email, fields: { name, instagram, lead_magnet: magnet }, groups: [GROUP], opted_in_at: new Date().toISOString().slice(0, 19).replace("T", " ") };
  if (ip) body.optin_ip = ip;
  try {
    const r = await fetch("https://connect.mailerlite.com/api/subscribers", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: "Bearer " + key },
      body: JSON.stringify(body),
    });
    if (r.ok) return pass({ success: true, saved: true });
    const t = await r.text();
    console.log("mailerlite", r.status, t.slice(0, 300));
    if (r.status === 422) return out(400, { success: false, error: "invalid" });
    // MailerLite is down or refusing: let the visitor in anyway and say the sign up was not saved, so the page can try the backup form.
    console.log("playbook pass given without a saved sign up");
    return pass({ success: true, saved: false });
  } catch (e) {
    console.log("mailerlite error", String(e).slice(0, 200));
    console.log("playbook pass given without a saved sign up");
    return pass({ success: true, saved: false });
  }
};

// At most 5 sign ups a minute from one address; more gets a 429 and the page shows its error line.
export const config = { path: "/api/subscribe", rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] } };
