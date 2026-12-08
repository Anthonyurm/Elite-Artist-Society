// Run: node --test netlify/tests/quiz-pass.test.mjs
// The quiz pass (netlify/functions/quiz-pass.mjs) against the real lock (netlify/edge-functions/playbook-lock.js).
import test from "node:test";
import assert from "node:assert/strict";
import handler, { QUIZ_KEYS, secretFromEnv } from "../functions/quiz-pass.mjs";
import lock, { validPass, secretFrom } from "../edge-functions/playbook-lock.js";

const ORIGIN = "https://quiz.eliteartistsociety.com";
const URL_ = "https://eliteartistsociety.com/api/quiz-pass";
process.env.MAILERLITE_API_KEY = "test-key-not-real";
delete process.env.PLAYBOOK_SECRET;
const ask = (body, { origin = ORIGIN, method = "POST", cookie } = {}) => {
  const headers = { "content-type": "text/plain" };
  if (origin) headers.origin = origin;
  if (cookie) headers.cookie = cookie;
  return handler(new Request(URL_, { method, headers, body: method === "POST" ? (typeof body === "string" ? body : JSON.stringify(body)) : undefined }));
};
const cookies = (res) => res.headers.getSetCookie().map((c) => ({ raw: c, name: c.split("=")[0], value: c.split(";")[0].slice(c.indexOf("=") + 1) }));

test("the two sides build the same secret", () => {
  assert.equal(secretFromEnv(process.env), secretFrom((k) => process.env[k]));
  process.env.PLAYBOOK_SECRET = "other";
  assert.equal(secretFromEnv(process.env), secretFrom((k) => process.env[k]));
  delete process.env.PLAYBOOK_SECRET;
});

test("a quiz ask opens exactly the playbooks asked for, and the lock accepts each pass", async () => {
  const res = await ask({ p: ["picasso", "welcome"] });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { success: true, opened: ["picasso", "welcome"] });
  assert.equal(res.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(res.headers.get("access-control-allow-credentials"), "true");
  const set = cookies(res);
  assert.deepEqual(set.map((c) => c.name), ["eas_pb_picasso", "eas_pb_welcome", "eas_pbs"]);
  const secret = secretFromEnv(process.env);
  for (const c of set.slice(0, 2)) {
    assert.match(c.raw, /; Path=\/; Max-Age=31536000; Secure; HttpOnly; SameSite=Lax$/);
    assert.equal(await validPass(secret, c.name.slice(7), c.value), true);
  }
  // A pass for one playbook does not open another.
  assert.equal(await validPass(secret, "types", set[0].value), false);
  assert.equal(set[2].value, "picasso.welcome");
});

test("the lock lets that browser into the playbook and still turns away a browser with no pass", async () => {
  globalThis.Netlify = { env: { get: (k) => process.env[k] } };
  const set = cookies(await ask({ p: ["picasso"] }));
  const open = await lock(new Request("https://eliteartistsociety.com/picasso-method/", { headers: { cookie: set[0].name + "=" + set[0].value } }), {});
  assert.equal(open, undefined);
  const shut = await lock(new Request("https://eliteartistsociety.com/picasso-method/"), {});
  assert.equal(shut.status, 302);
  const other = await lock(new Request("https://eliteartistsociety.com/types/", { headers: { cookie: set[0].name + "=" + set[0].value } }), {});
  assert.equal(other.status, 302);
  delete globalThis.Netlify;
});

test("any other page is refused, with no pass and no cross site permission", async () => {
  for (const origin of ["https://evil.example", "https://eliteartistsociety.com", "https://quiz.eliteartistsociety.com.evil.example", ""]) {
    const res = await ask({ p: ["picasso"] }, { origin });
    assert.equal(res.status, 403, origin);
    assert.equal(res.headers.getSetCookie().length, 0);
    assert.equal(res.headers.get("access-control-allow-origin"), null);
  }
});

test("playbooks the quiz does not link, junk and empty asks open nothing", async () => {
  for (const body of [{ p: ["stages"] }, { p: ["connect", "nope"] }, { p: [] }, { p: "picasso" }, {}, "not json", { p: [1, null, {}] }]) {
    const res = await ask(body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(res.headers.getSetCookie().length, 0);
  }
  const mixed = await ask({ p: ["stages", "types", "types"] });
  assert.deepEqual((await mixed.json()).opened, ["types"]);
});

test("one ask opens at most three", async () => {
  const res = await ask({ p: QUIZ_KEYS });
  assert.equal((await res.json()).opened.length, 3);
  assert.equal(res.headers.getSetCookie().length, 4);
});

test("the open list keeps what the browser already had", async () => {
  const res = await ask({ p: ["types"] }, { cookie: "eas_pbs=stages.connect.bogus" });
  assert.equal(cookies(res).at(-1).value, "stages.connect.types");
});

test("only POST gives a pass; the browser's check ahead of time is answered", async () => {
  assert.equal((await ask(null, { method: "GET" })).status, 405);
  const pre = await ask(null, { method: "OPTIONS" });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-methods"), "POST");
  assert.equal(pre.headers.getSetCookie().length, 0);
});

test("with no key on the site, nothing is handed out", async () => {
  const keep = process.env.MAILERLITE_API_KEY; delete process.env.MAILERLITE_API_KEY;
  const res = await ask({ p: ["picasso"] });
  assert.equal(res.status, 503);
  assert.equal(res.headers.getSetCookie().length, 0);
  process.env.MAILERLITE_API_KEY = keep;
});
