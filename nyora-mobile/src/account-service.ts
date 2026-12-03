import {
  toSyncRows,
  mergeSyncRows,
  type Snapshot,
  type SyncRows,
} from "./portable.ts";
import { syncContract } from "./sync-contract.ts";
export type Credentials = {
  get: (key: string) => Promise<string | null>;
  set: (key: string, value: string) => Promise<void>;
  remove: (key: string) => Promise<unknown>;
};
type Session = {
  access_token?: string;
  refresh_token?: string;
  user_id?: string;
  email?: string;
  last_sync?: string;
};
type Options = {
  credentials: Credentials;
  snapshot: () => Snapshot;
  merge: (snapshot: Snapshot) => void;
  fetch?: typeof fetch;
  endpoint?: string;
  onOwner?: (owner: string) => void;
  onClockOffset?: (offset: number) => void;
};
export function createAccount(options: Options) {
  const request = options.fetch || fetch,
    endpoint = (options.endpoint || "https://sync.nyora.xyz").replace(
      /\/+$/,
      "",
    ),
    key = "nyora.account";
  let session: Session = {},
    revision = 0,
    lastError = "",
    syncing = false,
    flight: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  const changed = () => {
    revision++;
    listeners.forEach((f) => f());
    options.onOwner?.(session.user_id || "");
  };
  const persist = async () => {
    await options.credentials.set(key, JSON.stringify(session));
    changed();
  };
  const status = () => ({
    isAuthenticated: !!session.access_token,
    email: session.email || "",
    userId: session.user_id || "",
    lastSync: session.last_sync || "",
    syncing,
    error: lastError,
  });
  async function json(response: Response) {
    const at = Date.parse(response.headers.get("date") || "");
    if (Number.isFinite(at)) options.onClockOffset?.(at - Date.now());
    const data = await response.json().catch(() => ({}));
    return data as Record<string, unknown>;
  }
  function message(data: Record<string, unknown>, code: number) {
    return String(
      data.detail ||
        data.error_description ||
        data.error ||
        "Request failed (" + code + ").",
    );
  }
  async function token(fields: Record<string, string>) {
    const response = await request(endpoint + "/auth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
    });
    const data = await json(response);
    if (!response.ok || !data.access_token) {
      const error = Object.assign(Error(message(data, response.status)), {
        status: response.status,
      });
      throw error;
    }
    return data as Session;
  }
  async function edge(
    body: Record<string, unknown>,
    retry = false,
  ): Promise<Record<string, unknown>> {
    const response = await request(endpoint + "/functions/v1/nyora-sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + session.access_token,
      },
      body: JSON.stringify(body),
    });
    if (response.status === 401 && !retry) {
      try {
        if (!session.refresh_token)
          throw Object.assign(Error("Session expired. Sign in again."), {
            status: 401,
          });
        const fresh = await token({
          grant_type: "refresh_token",
          refresh_token: session.refresh_token,
        });
        session = { ...session, ...fresh };
        await persist();
        return edge(body, true);
      } catch (e) {
        if (
          [400, 401, 403].includes(Number((e as { status?: number }).status))
        ) {
          session = {};
          await options.credentials.remove(key);
          changed();
          throw Error("Session expired. Sign in again.");
        }
        throw Error(
          "Could not reach the sync service. You are still signed in; retry when connected.",
        );
      }
    }
    const data = await json(response);
    if (!response.ok || data.error) throw Error(message(data, response.status));
    return data;
  }
  async function sync() {
    if (flight) return flight;
    if (!session.access_token) throw Error("Sign in first.");
    syncing = true;
    lastError = "";
    changed();
    flight = (async () => {
      try {
        const rows = toSyncRows(options.snapshot(), session.user_id || "");
        for (const table of Object.keys(syncContract)) {
          for (let i = 0; i < rows[table].length; i += 200)
            await edge({
              action: "upsert",
              table,
              rows: rows[table].slice(i, i + 200),
            });
        }
        const remote: SyncRows = {};
        const start = Date.now();
        let serverStart = start;
        for (const table of Object.keys(syncContract)) {
          const data = await edge({
            action: "select",
            table,
            since: "1970-01-01T00:00:00Z",
          });
          remote[table] = Array.isArray(data.data) ? data.data : [];
        }
        options.merge(
          mergeSyncRows(options.snapshot(), remote, session.user_id || ""),
        );
        session.last_sync = new Date(serverStart).toISOString();
        await persist();
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        throw e;
      } finally {
        syncing = false;
        flight = undefined;
        changed();
      }
    })();
    return flight;
  }
  async function signIn(email: string, password: string) {
    const clean = email.trim();
    if (!clean || !password) throw Error("Enter your email and password.");
    const fresh = await token({
      grant_type: "password",
      username: clean,
      password,
    });
    let user = fresh.user_id;
    try {
      user ||= JSON.parse(
        atob(
          (fresh.access_token || "")
            .split(".")[1]
            .replace(/-/g, "+")
            .replace(/_/g, "/"),
        ),
      ).sub;
    } catch {
      /* use server user id */
    }
    session = { ...fresh, user_id: user || "", email: clean };
    lastError = "";
    await persist();
    try {
      await sync();
    } catch {
      /* retain valid sign-in and surface sync error through status */
    }
    return status();
  }
  return {
    status,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    snapshot: () => revision,
    load: async () => {
      try {
        session = JSON.parse((await options.credentials.get(key)) || "{}");
      } catch {
        session = {};
      }
      changed();
    },
    signIn,
    register: async (email: string, password: string) => {
      const response = await request(endpoint + "/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await json(response);
      if (!response.ok) throw Error(message(data, response.status));
      return signIn(email, password);
    },
    signOut: async () => {
      await options.credentials.remove(key);
      session = {};
      lastError = "";
      changed();
    },
    sync,
  };
}
