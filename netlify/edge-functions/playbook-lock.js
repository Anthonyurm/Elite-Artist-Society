// Playbook lock (December 7th 2026). The eight playbooks open only for a browser that holds a signed
// pass cookie, which /api/subscribe sets after a sign up. Everyone else, bots included, is sent to
// the sign up page, so the playbook text never leaves the server for them.
// Signs with the same secret as netlify/functions/subscribe.mjs (see secretFrom below).
const PLAYBOOKS = {
  "picasso-method": "picasso",
  "5-stages": "stages",
  "storyselling": "storyselling",
  "welcome-new-fans": "welcome",
  "one-true-fan": "otf",
  "connect": "connect",
  "types": "types",
  "multiszn-case-study": "multiszn",
};

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sign(secret, key, exp) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(key + "." + exp)));
}

export async function validPass(secret, key, value, now = Date.now()) {
  const m = /^(\d{10,13})\.([0-9a-f]{64})$/.exec(value || "");
  if (!m || Number(m[1]) < now) return false;
  const want = await sign(secret, key, m[1]);
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ m[2].charCodeAt(i);
  return diff === 0;
}

export function playbookFor(pathname) {
  const m = /^\/([a-z0-9-]+)(?:\/(?:index\.html)?)?$/.exec(pathname);
  return m ? PLAYBOOKS[m[1]] || null : null;
}

export function readCookie(header, name) {
  for (const part of (header || "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return "";
}

// The signing secret is built from a key the site already holds, so there is no extra secret to manage.
export function secretFrom(get) {
  const base = get("PLAYBOOK_SECRET") || get("MAILERLITE_API_KEY") || "";
  return base ? "eas-playbook-pass:" + base : "";
}

export default async (req, context) => {
  const url = new URL(req.url);
  const key = playbookFor(url.pathname);
  if (!key) return;
  const secret = secretFrom((k) => (globalThis.Netlify ? Netlify.env.get(k) : undefined));
  // Preview builds hold no key: leave the playbooks open there so pages can be reviewed.
  if (!secret && context && context.deploy && context.deploy.context !== "production") return;
  if (secret && (await validPass(secret, key, readCookie(req.headers.get("cookie"), "eas_pb_" + key)))) return;
  return new Response(null, { status: 302, headers: { location: "/playbooks/get/?p=" + key, "cache-control": "no-store", "x-robots-tag": "noindex", "x-eas-lock": secret ? "ready" : "no-secret" } });
};

export const config = {
  path: Object.keys(PLAYBOOKS).flatMap((p) => ["/" + p, "/" + p + "/", "/" + p + "/index.html"]),
  onError: "bypass",
};
