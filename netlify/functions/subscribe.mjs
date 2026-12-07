// Playbook sign ups (December 6th 2026). MailerLite's form endpoint demands a reCAPTCHA once double
// opt-in is off, so the opt in page sends sign ups here and this adds them through the MailerLite API.
// Needs the Netlify environment variable MAILERLITE_API_KEY. Without it the page falls back to the form.
const GROUP = "205792417887028307"; // MailerLite group: Playbooks
const ALLOWED = /^(eliteartistsociety\.com|www\.eliteartistsociety\.com|[a-z0-9-]+--eliteartistsociety\.netlify\.app|eliteartistsociety\.netlify\.app)$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const clip = (v, n) => String(v || "").trim().slice(0, n);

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
    if (r.ok) return out(200, { success: true });
    const t = await r.text();
    console.log("mailerlite", r.status, t.slice(0, 300));
    return out(r.status === 422 ? 400 : 502, { success: false, error: r.status === 422 ? "invalid" : "upstream" });
  } catch (e) {
    console.log("mailerlite error", String(e).slice(0, 200));
    return out(502, { success: false, error: "upstream" });
  }
};

// At most 5 sign ups a minute from one address; more gets a 429 and the page shows its error line.
export const config = { path: "/api/subscribe", rateLimit: { windowLimit: 5, windowSize: 60, aggregateBy: ["ip", "domain"] } };
