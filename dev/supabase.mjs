// A local stand-in for the small part of Supabase that Eden uses: guest
// sign-in, database functions and private broadcast channels. Real Postgres
// runs our real migrations; only the HTTP and WebSocket front is imitated.
// For development and tests only. It does not verify token signatures.
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import pg from "pg";
import { WebSocketServer } from "ws";
import { startPostgres } from "./postgres.mjs";

export const SECRET_KEY = "local-secret";

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const readToken = (token) => {
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    return claims.sub ? claims : null;
  } catch {
    return null;
  }
};
const userOf = (id) => ({
  id, aud: "authenticated", role: "authenticated", is_anonymous: true,
  app_metadata: {}, user_metadata: {}, identities: [], created_at: new Date(0).toISOString(),
});
const sessionFor = (id) => {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const claims = { sub: id, exp, role: "authenticated", is_anonymous: true };
  return {
    access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64(claims)}.bG9jYWw`,
    token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: id, user: userOf(id),
  };
};

/** @param {number} port @param {{ savedIn?: string }} [options] */
export async function startSupabase(port, options) {
  const database = await startPostgres(options);
  const pool = new pg.Pool({ connectionString: database.url, max: 20 });
  pool.on("error", () => {}); // Postgres going first at shutdown is fine.

  async function asCaller(claims, role, topic, work) {
    const client = await pool.connect();
    try {
      await client.query("begin");
      await client.query(
        "select set_config('request.jwt.claims', $1, true), set_config('realtime.topic', $2, true)",
        [JSON.stringify(claims ?? {}), topic],
      );
      return await work(client, () => client.query(`set local role ${role}`));
    } catch (error) {
      await client.query("rollback");
      throw error;
    } finally {
      client.release();
    }
  }

  const exists = async (id) =>
    (await pool.query("select 1 from auth.users where id::text = $1", [id])).rows.length > 0;

  const callFunction = (claims, role, name, args) =>
    asCaller(claims, role, "", async (client, becomeCaller) => {
      const { rows: found } = await client.query(
        "select proretset from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace",
        [name],
      );
      if (!found[0]) throw Object.assign(new Error(`no function ${name}`), { status: 404 });
      await becomeCaller();
      const keys = Object.keys(args);
      for (const key of [name, ...keys]) if (!/^[a-z_]+$/.test(key)) throw new Error("bad name");
      const list = keys.map((key, i) => `${key} => $${i + 1}`).join(", ");
      const { rows } = await client.query(
        found[0].proretset
          ? `select to_jsonb(t) as result from public.${name}(${list}) t`
          : `select to_jsonb(public.${name}(${list})) as result`,
        keys.map((key) => args[key]),
      );
      await client.query("commit");
      return found[0].proretset ? rows.map((row) => row.result) : rows[0].result;
    });

  const mayListen = (claims, topic) =>
    asCaller(claims, "authenticated", topic, async (client, becomeCaller) => {
      await client.query("insert into realtime.messages (topic, extension) values ($1, 'broadcast')", [topic]);
      await becomeCaller();
      const { rows } = await client.query("select 1 from realtime.messages");
      await client.query("rollback");
      return rows.length > 0;
    });

  const server = createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, {
        "content-type": "application/json",
        "access-control-allow-origin": "*",
        "access-control-allow-headers": "*",
        "access-control-allow-methods": "*",
      });
      response.end(JSON.stringify(body));
    };
    try {
      if (request.method === "OPTIONS") return send(200, {});
      let raw = "";
      for await (const chunk of request) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      const { pathname } = new URL(request.url, "http://localhost");
      const token = request.headers.authorization?.replace(/^Bearer /, "") ?? "";
      const claims = readToken(token);

      // Lets the browser tests reach the database, for example to make an admin.
      if (pathname === "/local/database-url") return send(200, database.url);
      if (pathname === "/auth/v1/signup") {
        const id = randomUUID();
        await pool.query("insert into auth.users (id) values ($1)", [id]);
        return send(200, sessionFor(id));
      }
      // A browser can remember someone from before the data was reset.
      if (pathname === "/auth/v1/token") {
        return (await exists(body.refresh_token))
          ? send(200, sessionFor(body.refresh_token))
          : send(400, { code: "refresh_token_not_found", message: "Invalid Refresh Token" });
      }
      if (pathname === "/auth/v1/user") {
        return claims && (await exists(claims.sub))
          ? send(200, userOf(claims.sub))
          : send(403, { code: "user_not_found", message: "User not found" });
      }
      if (pathname.startsWith("/rest/v1/rpc/")) {
        const secret = token === SECRET_KEY || request.headers.apikey === SECRET_KEY;
        const role = secret ? "service_role" : claims ? "authenticated" : "anon";
        return send(200, await callFunction(claims, role, pathname.slice(13), body));
      }
      send(404, { message: "not imitated here" });
    } catch (error) {
      send(error.status ?? 400, { message: error.message, code: error.code });
    }
  });

  /** @type {Set<{ socket: import("ws").WebSocket, topics: Map<string, string> }>} */
  const listeners = new Set();
  // Supabase cleans up every ten minutes; so do we.
  const cleaning = setInterval(() => pool.query("select public.clean_up()").catch(() => {}), 600_000);

  const sockets = new WebSocketServer({ server });
  sockets.on("connection", (socket) => {
    const listener = { socket, topics: new Map() };
    listeners.add(listener);
    socket.on("close", () => listeners.delete(listener));
    socket.on("message", async (data, isBinary) => {
      if (isBinary) return;
      const [joinRef, ref, topic, event, payload] = JSON.parse(data.toString());
      const reply = (status, response = {}) =>
        socket.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status, response }]));
      if (event === "heartbeat") return reply("ok");
      if (event === "phx_leave") {
        listener.topics.delete(topic);
        return reply("ok");
      }
      if (event !== "phx_join") return;
      const claims = readToken(payload.access_token ?? "");
      const allowed = payload.config?.private && claims
        && (await mayListen(claims, topic.replace(/^realtime:/, "")).catch(() => false));
      if (!allowed) return reply("error", { reason: "Unauthorized" });
      listener.topics.set(topic, joinRef);
      reply("ok", { postgres_changes: [] });
    });
  });

  const notifications = new pg.Client({ connectionString: database.url });
  notifications.on("error", () => {});
  await notifications.connect();
  await notifications.query("listen realtime");
  notifications.on("notification", ({ payload }) => {
    const { topic, event, payload: data } = JSON.parse(payload);
    const name = `realtime:${topic}`;
    for (const { socket, topics } of listeners) {
      if (!topics.has(name)) continue;
      socket.send(JSON.stringify([null, null, name, "broadcast", { type: "broadcast", event, payload: data }]));
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(undefined));
  });

  return {
    url: `http://127.0.0.1:${port}`,
    databaseUrl: database.url,
    async stop() {
      clearInterval(cleaning);
      for (const { socket } of listeners) socket.terminate();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await notifications.end();
      await pool.end();
      await database.stop();
    },
  };
}
