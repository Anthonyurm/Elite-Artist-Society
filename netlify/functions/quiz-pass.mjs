// Quiz pass (December 8th 2026). A person who unlocks their Stage Finder results gets the playbooks
// linked in those results opened with no second sign up form (Anthony: "A and opens in a new tab",
// "Only the Ones in Their Results", "No, Just Let Them In"). The quiz page asks for the pass from the
// person's own browser, so the pass cookies land on this site for that browser only.
// Nothing is saved and nothing is sent to MailerLite here. No name or email is asked for or read.
// Signs with the same secret, cookie names and lifetime as netlify/functions/subscribe.mjs, and
// netlify/edge-functions/playbook-lock.js checks the result.
const QUIZ_ORIGIN = "https://quiz.eliteartistsociety.com";
// The six playbooks the quiz can link to. 5 Stages and Connect are not linked from the quiz.
export const QUIZ_KEYS = ["otf", "picasso", "welcome", "multiszn", "types", "storyselling"];
// One result links at most three playbooks.
const MAX_KEYS = 3;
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
// Every playbook name the second cookie may list (the Library reads it to show which are open).
const ALL_KEYS = ["multiszn", "connect", "types", "otf", "stages", "storyselling", "welcome", "picasso"];

function baseHeaders() {
  return new Headers({
    "content-type": "application/json",
    "cache-control": "no-store",
    // The quiz page lives on another address of the same site, so the browser needs these to keep the cookies.
    "access-control-allow-origin": QUIZ_ORIGIN,
    "access-control-allow-credentials": "true",
    vary: "Origin",
  });
}

export function secretFromEnv(env) {
  const base = env.PLAYBOOK_SECRET || env.MAILERLITE_API_KEY || "";
  return base ? "eas-playbook-pass:" + base : "";
}

export default async (req) => {
  const out = (code, body, h = baseHeaders()) => new Response(JSON.stringify(body), { status: code, headers: h });
  // Only the quiz's own page may ask. Checked before anything else, for every method.
  if ((req.headers.get("origin") || "") !== QUIZ_ORIGIN) {
    return new Response(JSON.stringify({ success: false, error: "origin" }), { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  if (req.method === "OPTIONS") {
    const h = baseHeaders();
    h.set("access-control-allow-methods", "POST");
    h.set("access-control-allow-headers", "content-type");
    h.set("access-control-max-age", "600");
    return new Response(null, { status: 204, headers: h });
  }
  if (req.method !== "POST") return out(405, { success: false, error: "method" });
  const secret = secretFromEnv(process.env);
  if (!secret) return out(503, { success: false, error: "not_configured" });
  let b;
  try { b = JSON.parse(await req.text()); } catch { return out(400, { success: false, error: "bad_request" }); }
  const asked = Array.isArray(b && b.p) ? b.p : [];
  const keys = [...new Set(asked.filter((k) => typeof k === "string" && QUIZ_KEYS.includes(k)))].slice(0, MAX_KEYS);
  if (!keys.length) return out(400, { success: false, error: "invalid" });
  const h = baseHeaders();
  const exp = Date.now() + YEAR * 1000;
  for (const pb of keys) {
    h.append("set-cookie", `eas_pb_${pb}=${exp}.${await sign(secret, pb, exp)}; Path=/; Max-Age=${YEAR}; Secure; HttpOnly; SameSite=Lax`);
  }
  const open = new Set(readCookie(req.headers.get("cookie"), "eas_pbs").split(".").filter((k) => ALL_KEYS.includes(k)));
  keys.forEach((k) => open.add(k));
  h.append("set-cookie", `eas_pbs=${[...open].join(".")}; Path=/; Max-Age=${YEAR}; Secure; SameSite=Lax`);
  return out(200, { success: true, opened: keys }, h);
};

// At most 10 asks a minute from one address; more gets a 429 and the playbook shows its sign up form as before.
export const config = { path: "/api/quiz-pass", rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] } };
