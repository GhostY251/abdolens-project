// Quick check of the login API. Start the server first (npm run dev), then: npm run smoke
// Add --rate-limit to also test the "too many failed attempts" block (restart the server after).
import "dotenv/config";
import assert from "node:assert/strict";
import { ageSession, expireSession, resetSessions } from "./sessions.js";

const BASE = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 4000}`;
const PASSWORD = process.env.SEED_PASSWORD ?? "Abdolens#2026";
const BAD_LOGIN = "Staff ID or password is incorrect.";

type Reply = { status: number; json: any; text: string };

async function call(
  method: string,
  path: string,
  options: { body?: unknown; rawBody?: string; token?: string } = {},
): Promise<Reply> {
  const headers: Record<string, string> = {};
  let body: string | undefined;
  if (options.rawBody !== undefined) {
    headers["Content-Type"] = "application/json";
    body = options.rawBody;
  } else if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  if (options.token) headers["Authorization"] = `Bearer ${options.token}`;

  const res = await fetch(BASE + path, { method, headers, body });
  const text = await res.text();
  let json: any = {};
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, json, text };
}

const login = (staffCode: string, password = PASSWORD) =>
  call("POST", "/auth/login", { body: { staffCode, password } });

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (error) {
    failed++;
    console.log(`  FAIL  ${name}\n        ${(error as Error).message.split("\n")[0]}`);
  }
}

const accounts = [
  { code: "N-1001", role: "NURSE", dashboard: "/nurse", name: "Sarah Jenkins" },
  { code: "L-2001", role: "LAB", dashboard: "/lab", name: "Omar Ben Salah" },
  { code: "R-3001", role: "RADIOLOGY", dashboard: "/radiology", name: "Dr. Elena Vance" },
  { code: "D-4001", role: "DOCTOR", dashboard: "/doctor", name: "Dr. Amira Khelifi" },
];

async function main() {
  console.log(`Testing ${BASE}\n`);
  await resetSessions(); // every run starts with nobody signed in

  await check("server is up and reaches the database (GET /health)", async () => {
    const r = await call("GET", "/health");
    assert.equal(r.status, 200);
    assert.equal(r.json.status, "ok");
  });

  const tokens: Record<string, string> = {};
  for (const a of accounts) {
    await check(`${a.role} can sign in and is sent to ${a.dashboard}`, async () => {
      const r = await login(a.code);
      assert.equal(r.status, 200, `status ${r.status}: ${r.text}`);
      assert.equal(r.json.staff.role, a.role);
      assert.equal(r.json.staff.fullName, a.name);
      assert.equal(r.json.dashboard, a.dashboard);
      assert.equal(typeof r.json.token, "string");
      assert.ok(!r.text.includes("passwordHash"), "response leaks passwordHash");
      tokens[a.code] = r.json.token;
    });
  }

  await check("Staff ID is not case sensitive and spaces are ignored", async () => {
    // N-1001 is already signed in (above), so the right password gets the 409
    // "already signed in" answer. That can only happen if the ID was found
    // in spite of the capitals and the spaces.
    const r = await login("  n-1001 ");
    assert.equal(r.status, 409);
    assert.equal(r.json.details.code, "ALREADY_SIGNED_IN");
  });

  await check("wrong password -> 401 with the generic message", async () => {
    const r = await login("N-1001", "wrong-password");
    assert.equal(r.status, 401);
    assert.equal(r.json.error, BAD_LOGIN);
  });

  await check("unknown Staff ID -> 401 with the SAME message", async () => {
    const r = await login("X-0000");
    assert.equal(r.status, 401);
    assert.equal(r.json.error, BAD_LOGIN);
  });

  await check("deactivated account cannot sign in (same message)", async () => {
    const r = await login("N-9999");
    assert.equal(r.status, 401);
    assert.equal(r.json.error, BAD_LOGIN);
  });

  await check("missing fields -> 400 with the list of problems", async () => {
    const r = await call("POST", "/auth/login", { body: {} });
    assert.equal(r.status, 400);
    const fields = r.json.details.map((d: any) => d.field).sort();
    assert.deepEqual(fields, ["password", "staffCode"]);
  });

  await check("body that is not valid JSON -> 400", async () => {
    const r = await call("POST", "/auth/login", { rawBody: "{not json" });
    assert.equal(r.status, 400);
  });

  await check("GET /auth/me with a valid token -> who I am", async () => {
    const r = await call("GET", "/auth/me", { token: tokens["L-2001"] });
    assert.equal(r.status, 200);
    assert.equal(r.json.staff.fullName, "Omar Ben Salah");
    assert.equal(r.json.dashboard, "/lab");
  });

  await check("GET /auth/me without a token -> 401", async () => {
    const r = await call("GET", "/auth/me");
    assert.equal(r.status, 401);
  });

  await check("GET /auth/me with a garbage token -> 401", async () => {
    const r = await call("GET", "/auth/me", { token: "not.a.token" });
    assert.equal(r.status, 401);
  });

  await check("GET /auth/me with a tampered token -> 401", async () => {
    const t = tokens["D-4001"]!;
    const tampered = t.slice(0, -3) + (t.endsWith("AAA") ? "BBB" : "AAA");
    const r = await call("GET", "/auth/me", { token: tampered });
    assert.equal(r.status, 401);
  });

  await check("a second sign-in while the first session is open -> 409, and the first keeps working", async () => {
    const again = await login("L-2001");
    assert.equal(again.status, 409);
    assert.equal(again.json.details.code, "ALREADY_SIGNED_IN");
    assert.equal(typeof again.json.error, "string");
    assert.equal(again.json.token, undefined, "no token may be handed out");
    const stillWorks = await call("GET", "/auth/me", { token: tokens["L-2001"] });
    assert.equal(stillWorks.status, 200);
  });

  await check("the 409 is only for a RIGHT password: a wrong one still gets the generic 401", async () => {
    const r = await login("L-2001", "wrong-password");
    assert.equal(r.status, 401);
    assert.equal(r.json.error, BAD_LOGIN);
    assert.equal(r.json.details, undefined);
  });

  await check("many blocked sign-ins are not counted as failed guesses (never a 429)", async () => {
    for (let i = 0; i < 12; i++) {
      const r = await login("D-4001");
      assert.equal(r.status, 409, `attempt ${i + 1} gave ${r.status}`);
    }
  });

  await check("logout ends the session, frees the account, and the old token is dead", async () => {
    const before = await call("GET", "/auth/me", { token: tokens["R-3001"] });
    assert.equal(before.status, 200, "token should work before logout");
    assert.equal((await call("POST", "/auth/logout", { token: tokens["R-3001"] })).status, 204);
    assert.equal((await call("GET", "/auth/me", { token: tokens["R-3001"] })).status, 401, "logged-out token must stop working");
    const fresh = await login("R-3001");
    assert.equal(fresh.status, 200, "after a logout the person can sign in again at once");
    tokens["R-3001"] = fresh.json.token;
  });

  await check("logout without a token -> 401", async () => {
    const r = await call("POST", "/auth/logout");
    assert.equal(r.status, 401);
  });

  await check("logging out twice with the same token: 2nd call is rejected cleanly, no crash", async () => {
    const t = tokens["R-3001"]!;
    const first = await call("POST", "/auth/logout", { token: t });
    assert.equal(first.status, 204);
    const second = await call("POST", "/auth/logout", { token: t });
    assert.equal(second.status, 401, "an already-revoked token must be rejected, not accepted again");
    assert.notEqual(second.status, 500, "must fail cleanly, never a server crash");
  });

  await check("two sign-ins at the same moment: exactly one wins, the other gets 409", async () => {
    const [a, b] = await Promise.all([login("R-3001"), login("R-3001")]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
    tokens["R-3001"] = (a.status === 200 ? a : b).json.token;
    assert.equal((await call("GET", "/auth/me", { token: tokens["R-3001"] })).status, 200);
  });

  await check("isActive (admin) and logout (session) are independent", async () => {
    await call("POST", "/auth/logout", { token: tokens["D-4001"] });
    const freshLogin = await login("D-4001");
    assert.equal(freshLogin.status, 200, "account must still be able to log in after a logout");
    tokens["D-4001"] = freshLogin.json.token;
  });

  // The server and this script read the same .env, so they agree on the idle window.
  const idleMinutes = Number(process.env.SESSION_ABANDONED_MINUTES ?? 30);

  await check(
    idleMinutes > 0
      ? `a session silent for more than ${idleMinutes} min counts as abandoned: a new sign-in takes it over`
      : "SESSION_ABANDONED_MINUTES=0: even a very old session still blocks (no takeover)",
    async () => {
      await ageSession("L-2001", (idleMinutes || 30) + 1);
      const next = await login("L-2001");
      if (idleMinutes === 0) {
        assert.equal(next.status, 409);
        return;
      }
      assert.equal(next.status, 200);
      assert.equal((await call("GET", "/auth/me", { token: tokens["L-2001"] })).status, 401, "the old token must stop working");
      assert.equal((await call("GET", "/auth/me", { token: next.json.token })).status, 200);
      tokens["L-2001"] = next.json.token;
    },
  );

  await check("using a session keeps it alive: silent for a long time, then used again -> not abandoned", async () => {
    await ageSession("N-1001", (idleMinutes || 30) + 1);
    assert.equal((await call("GET", "/auth/me", { token: tokens["N-1001"] })).status, 200);
    const r = await login("N-1001");
    assert.equal(r.status, 409, "the session was just used, so it must block again");
  });

  await check("a session whose token expired by itself frees the account", async () => {
    await expireSession("D-4001");
    const next = await login("D-4001");
    assert.equal(next.status, 200);
    assert.equal((await call("GET", "/auth/me", { token: tokens["D-4001"] })).status, 401, "the old token must stop working");
    tokens["D-4001"] = next.json.token;
  });

  await check("unknown address -> 404 as JSON", async () => {
    const r = await call("GET", "/does-not-exist");
    assert.equal(r.status, 404);
    assert.equal(typeof r.json.error, "string");
  });

  if (process.argv.includes("--rate-limit")) {
    await check("too many failed logins -> 429 (restart the server after this)", async () => {
      let last = 0;
      for (let i = 0; i < 15; i++) {
        last = (await login("N-1001", "wrong-password")).status;
        if (last === 429) break;
      }
      assert.equal(last, 429);
    });
  }

  await resetSessions(); // leave nobody signed in
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("Could not reach the API. Is the server running? (npm run dev)\n", error.message);
  process.exit(1);
});