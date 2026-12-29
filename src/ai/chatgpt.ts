import { sendPrivately } from "../core/http";
import { getSecret, setSecret } from "../core/secrets";
import { getPref, setPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";
import { AIError } from "./client";

/**
 * "Sign in with ChatGPT" for open-source apps on the user's own computer: the
 * reader's plan pays for the request, and Zest never sees a password.
 * https://developers.openai.com/siwc/token-sharing-open-source
 *
 * OAuth in the system browser with PKCE and a one-shot listener on 127.0.0.1.
 * Tokens live in the login manager only; the issued client ID and this
 * installation's host ID are not credentials and are kept as preferences.
 */

const ISSUER = "https://auth.openai.com";
const AUTHORIZE = `${ISSUER}/api/accounts/authorize`;
const TOKEN = `${ISSUER}/api/accounts/oauth/token`;
const RESOURCE = "https://api.openai.com/v1";
const PLAN_SCOPE = "chatgpt.tokens.use.direct";
const SCOPE = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
const NEW_CLIENT = "dynamic_agent_client";
const APP_NAME = "Zest for Zotero";
const CALLBACK = "/auth/callback";
const WAIT = 5 * 60_000;

interface Session {
  client: string;
  subject: string;
  email: string;
  access: string;
  refresh: string;
  /** ms */
  expires: number;
}

let attempt: { cancel(): void } | undefined;
let refreshing: Promise<string> | undefined;

async function readSession(): Promise<Session | undefined> {
  try {
    const value = JSON.parse((await getSecret("chatgpt")) || "null");
    return value?.refresh && value.client ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Tokens are never left in a preference, not even as a fallback. */
async function writeSession(session: Session) {
  const where = await setSecret("chatgpt", JSON.stringify(session));
  if (where === "login-manager") return;
  await setSecret("chatgpt", "");
  throw new AIError("signin");
}

export async function chatgptAccount(): Promise<string | undefined> {
  const session = await readSession();
  return session && (session.email || session.subject);
}

/** A valid access token. Refresh tokens rotate, so refreshes never overlap. */
export async function chatgptToken(): Promise<string> {
  const session = await readSession();
  if (!session) throw new AIError("signin");
  if (session.expires - Date.now() > 60_000) return session.access;
  refreshing ??= refresh(session).finally(() => (refreshing = undefined));
  return refreshing;
}

async function refresh(session: Session): Promise<string> {
  const reply = await post(TOKEN, {
    grant_type: "refresh_token",
    client_id: session.client,
    refresh_token: session.refresh,
    resource: RESOURCE,
  });
  if (reply.status !== 200) {
    // Only a refusal ends the session; an outage must not sign anyone out.
    if (reply.status >= 400 && reply.status < 500 && reply.status !== 429) {
      if (/invalid_client/.test(reply.text)) throw new AIError("signin");
      await setSecret("chatgpt", "");
      throw new AIError("signin");
    }
    throw new AIError(reply.status ? "server" : "network");
  }
  const data = JSON.parse(reply.text);
  const next = {
    ...session,
    access: String(data.access_token || ""),
    refresh: String(data.refresh_token || session.refresh),
    expires: Date.now() + (Number(data.expires_in) || 0) * 1000,
  };
  if (!next.access) throw new AIError("signin");
  await writeSession(next);
  return next.access;
}

export function cancelSignIn() {
  attempt?.cancel();
}

/** Opens the browser and resolves to the account once it came back. */
export async function signIn(): Promise<string> {
  cancelSignIn();
  const saved = String(getPref("ai.token.client") || "");
  let host = String(getPref("ai.token.host") || "");
  if (!host) {
    host = `urn:uuid:${Services.uuid.generateUUID().toString().slice(1, -1)}`;
    setPref("ai.token.host", host);
  }
  const [state, nonce, verifier] = [random(), random(), random()];
  const listener = listen(state);
  attempt = listener;
  try {
    const redirect = `http://127.0.0.1:${listener.port}${CALLBACK}`;
    const query = new URLSearchParams({
      client_id: saved || NEW_CLIENT,
      ...(!saved && { agent_name_hint: APP_NAME }),
      ext_agent_host_id: host,
      response_type: "code",
      redirect_uri: redirect,
      scope: SCOPE,
      resource: RESOURCE,
      state,
      nonce,
      code_challenge_method: "S256",
      code_challenge: base64url(await sha256(verifier)),
    });
    Zotero.launchURL(`${AUTHORIZE}?${query}`);
    const answer = await listener.answer;
    const client = answer.get("client_id") || saved;
    const code = answer.get("code");
    if (!code || !client || (saved && client !== saved))
      throw new AIError("signin");
    const reply = await post(TOKEN, {
      grant_type: "authorization_code",
      client_id: client,
      code,
      code_verifier: verifier,
      redirect_uri: redirect,
      resource: RESOURCE,
    });
    if (reply.status !== 200)
      throw new AIError(reply.status ? "signin" : "network");
    const data = JSON.parse(reply.text);
    const claims = await verifyIDToken(String(data.id_token), client, nonce);
    setPref("ai.token.client", client);
    const granted = String(data.scope || answer.get("scope") || SCOPE);
    if (!granted.split(/\s+/).includes(PLAN_SCOPE))
      throw new AIError("eligible");
    const session: Session = {
      client,
      subject: String(claims.sub),
      email: String(claims.email || ""),
      access: String(data.access_token || ""),
      refresh: String(data.refresh_token || ""),
      expires: Date.now() + (Number(data.expires_in) || 0) * 1000,
    };
    if (!session.access || !session.refresh) throw new AIError("signin");
    await writeSession(session);
    return session.email || session.subject;
  } finally {
    listener.cancel();
    if (attempt === listener) attempt = undefined;
  }
}

/** false when OpenAI did not confirm; the local copy is gone either way. */
export async function signOut(): Promise<boolean> {
  const session = await readSession();
  let confirmed = !session;
  if (session) {
    try {
      const url = (await discovery()).revocation_endpoint;
      const reply = await post(trusted(url), {
        token: session.refresh,
        token_type_hint: "refresh_token",
        client_id: session.client,
      });
      confirmed = reply.status === 200;
    } catch {
      confirmed = false;
    }
  }
  await setSecret("chatgpt", "");
  return confirmed;
}

/* ---------- plumbing ---------- */

const post = (url: string, fields: Record<string, string>) =>
  sendPrivately("POST", url, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });

async function discovery(): Promise<any> {
  const reply = await sendPrivately(
    "GET",
    `${ISSUER}/.well-known/openid-configuration`,
  );
  if (reply.status !== 200)
    throw new AIError(reply.status ? "server" : "network");
  return JSON.parse(reply.text);
}

/** Addresses named by the discovery document stay with the issuer. */
function trusted(url: unknown): string {
  const parsed = new URL(String(url));
  if (parsed.protocol !== "https:" || !/(^|\.)openai\.com$/.test(parsed.host))
    throw new AIError("signin");
  return parsed.href;
}

const web = () => (Zotero.getMainWindow() as any).crypto as Crypto;
const bytes = (text: string) => new TextEncoder().encode(text);
const sha256 = async (text: string) =>
  new Uint8Array(await web().subtle.digest("SHA-256", bytes(text)));

function random(): string {
  const data = new Uint8Array(32);
  web().getRandomValues(data);
  return base64url(data);
}

function base64url(data: Uint8Array): string {
  return btoa(String.fromCharCode(...data))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  const raw = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

export async function verifyIDToken(
  token: string,
  client: string,
  nonce: string,
): Promise<Record<string, unknown>> {
  const [head, body, signature] = token.split(".");
  if (!signature) throw new AIError("signin");
  const decode = (part: string) =>
    JSON.parse(new TextDecoder().decode(fromBase64url(part)));
  const header = decode(head);
  const claims = decode(body);
  const now = Date.now() / 1000;
  if (
    header.alg !== "RS256" ||
    claims.iss !== ISSUER ||
    ![claims.aud].flat().includes(client) ||
    claims.nonce !== nonce ||
    !claims.sub ||
    !(claims.exp > now - 60)
  )
    throw new AIError("signin");
  const keys = await sendPrivately(
    "GET",
    trusted((await discovery()).jwks_uri),
  );
  if (keys.status !== 200)
    throw new AIError(keys.status ? "server" : "network");
  const jwk = JSON.parse(keys.text).keys?.find(
    (key: any) => key.kid === header.kid && key.kty === "RSA",
  );
  if (!jwk) throw new AIError("signin");
  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await web().subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n, e: jwk.e },
    algorithm,
    false,
    ["verify"],
  );
  const valid = await web().subtle.verify(
    algorithm.name,
    key,
    fromBase64url(signature),
    bytes(`${head}.${body}`),
  );
  if (!valid) throw new AIError("signin");
  return claims;
}

/** Waits for the browser to come back to this computer, once. */
function listen(state: string) {
  const { classes: Cc, interfaces: Ci } = Components as any;
  const socket = Cc["@mozilla.org/network/server-socket;1"].createInstance(
    Ci.nsIServerSocket,
  );
  socket.init(-1, true, -1);
  let settle!: (answer: URLSearchParams) => void;
  let reject!: (error: AIError) => void;
  const answer = new Promise<URLSearchParams>((resolve, no) => {
    settle = resolve;
    reject = no;
  });
  // Cancelling before anyone waits must not surface as an unhandled error.
  answer.catch(() => undefined);
  let closed = false;
  const cancel = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    try {
      socket.close();
    } catch {
      // already closed
    }
    reject(new AIError("cancelled"));
  };
  const timer = setTimeout(cancel, WAIT);
  socket.asyncListen({
    onSocketAccepted(_socket: any, transport: any) {
      const input = transport.openInputStream(0, 0, 0);
      const output = transport.openOutputStream(1, 0, 0);
      const reader = Cc["@mozilla.org/scriptableinputstream;1"].createInstance(
        Ci.nsIScriptableInputStream,
      );
      reader.init(input);
      let received = "";
      const read = () =>
        input.asyncWait(
          {
            onInputStreamReady() {
              try {
                received += reader.read(Math.min(reader.available(), 16_384));
              } catch {
                output.close();
                return;
              }
              if (!/\r?\n\r?\n/.test(received) && received.length < 65_536)
                return read();
              const query = callbackQuery(received, state);
              const page = query
                ? "<p>Zest: you can close this page and return to Zotero.</p><p>可以关闭此页，回到 Zotero。</p>"
                : "";
              const text = `HTTP/1.1 ${query ? "200 OK" : "404 Not Found"}\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n${page}`;
              const raw = String.fromCharCode(...bytes(text));
              try {
                output.write(raw, raw.length);
              } finally {
                output.close();
              }
              if (!query) return;
              if (query.get("error")) reject(new AIError("signin"));
              else settle(query);
            },
          },
          0,
          0,
          Services.tm.mainThread,
        );
      read();
    },
    onStopListening() {},
  });
  return { port: socket.port as number, answer, cancel };
}

/** The callback's parameters, or nothing when this is some other request. */
export function callbackQuery(
  request: string,
  state: string,
): URLSearchParams | undefined {
  const target = /^GET (\S+) HTTP\/1\.[01]\r?\n/.exec(request)?.[1];
  if (!target?.startsWith(`${CALLBACK}?`)) return;
  const query = new URLSearchParams(target.slice(CALLBACK.length + 1));
  return query.get("state") === state ? query : undefined;
}
