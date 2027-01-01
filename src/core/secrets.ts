import { config } from "../../package.json";

/**
 * API keys, in Firefox's login manager and nowhere else. Preferences are plain
 * text in prefs.js, get copied into bug reports and into backups, so a key that
 * the login manager doesn't take is not saved at all, and the settings say so.
 *
 * Nothing here is ever logged, and requests that carry a key must go through
 * `core/http.ts` with `secret: true`.
 */

const ORIGIN = `chrome://${config.addonRef}`;

const NAMES = [
  "easyscholar",
  "semanticscholar",
  "openai",
  "claude",
  "deepseek",
] as const;
export type SecretName = (typeof NAMES)[number];

/** "clear-pending": not used any more, but the login manager still has it */
export type SecretOutcome = "saved" | "removed" | "unsaved" | "clear-pending";

const turns = new Map<SecretName, Promise<unknown>>();
const revisions = new Map<SecretName, number>();

/** One after the other, whatever became of the one before. */
function inTurn<T>(name: SecretName, task: () => Promise<T>): Promise<T> {
  const turn = (turns.get(name) ?? Promise.resolve()).then(task, task);
  turns.set(name, turn);
  return turn;
}

/* ---- the login manager ---- */

async function stored(name: SecretName): Promise<any[]> {
  const found = await Services.logins.searchLoginsAsync({
    origin: ORIGIN,
    httpRealm: name,
  });
  return (found || []).filter((login: any) => login.username === name);
}

/** Zotero 10 has only the second of the two, Zotero 11 only the first. */
async function removeLogin(login: unknown) {
  const manager = Services.logins as any;
  if (manager.removeLoginAsync) await manager.removeLoginAsync(login);
  else await manager.removeLogin(login);
}

/** Afterwards the login manager has this key, or none. Throws if not. */
async function store(name: SecretName, key: string) {
  for (const login of await stored(name)) await removeLogin(login);
  if (key) {
    const LoginInfo = Components.Constructor(
      "@mozilla.org/login-manager/loginInfo;1",
      Ci.nsILoginInfo,
      "init",
    ) as any;
    await Services.logins.addLoginAsync(
      new LoginInfo(ORIGIN, null, name, name, key, "", ""),
    );
  }
  // some managers fail without a word
  const [now, ...more] = await stored(name);
  if (more.length || (now?.password ?? "") !== key)
    throw new Error("The login manager did not do as it was told");
}

/* ---- what older versions left behind ---- */

/**
 * Up to 1.7.4 a key went into a preference when the login manager refused it.
 * The mark says that the preference is the newer one of the two. A mark with no
 * key beside it still has a use: the key was removed, and the login manager has
 * yet to forget it.
 */
const plainPref = (name: SecretName) =>
  `${config.prefsPrefix}.secret.${name}` as const;
const markPref = (name: SecretName) => `${plainPref(name)}PrefWins` as const;

function leftover(name: SecretName) {
  const key = String(Zotero.Prefs.get(plainPref(name), true) || "");
  const marked = !!Zotero.Prefs.get(markPref(name), true);
  return key || marked ? { key, marked } : undefined;
}

function dropLeftover(name: SecretName) {
  Zotero.Prefs.clear(plainPref(name), true);
  Zotero.Prefs.clear(markPref(name), true);
}

/** Into the login manager with it; it stays for another try if that fails. */
async function settle(name: SecretName) {
  const rest = leftover(name);
  if (!rest) return;
  // without the mark, a key in the login manager is the newer one
  const newer = rest.marked ? [] : await stored(name);
  if (!newer.length) await store(name, rest.key);
  dropLeftover(name);
}

/** At start, so that no key waits in the clear until it is used. */
export async function tidySecrets() {
  await Promise.all(
    NAMES.map((name) =>
      inTurn(name, () => settle(name)).catch(() => undefined),
    ),
  );
}

/* ---- reading and writing ---- */

async function read(name: SecretName): Promise<string> {
  const rest = leftover(name);
  if (rest?.marked) return rest.key;
  const [login] = await stored(name).catch(() => []);
  return String(login?.password || rest?.key || "");
}

export async function getSecret(name: SecretName): Promise<string> {
  // A read that had to wait for a locked manager must not bring back a key
  // that was replaced or removed in the meantime.
  for (;;) {
    const revision = revisions.get(name);
    await inTurn(name, () => settle(name)).catch(() => undefined);
    if (revision !== revisions.get(name)) continue;
    const key = await read(name);
    if (revision === revisions.get(name)) return key;
  }
}

/** Saves this key in place of the one before; an empty one removes that. */
export function setSecret(
  name: SecretName,
  value: string,
): Promise<SecretOutcome> {
  revisions.set(name, (revisions.get(name) ?? 0) + 1);
  return inTurn(name, () => write(name, value.trim()));
}

async function write(name: SecretName, key: string): Promise<SecretOutcome> {
  // what is thrown here could contain the key, so none of it gets out
  try {
    await store(name, key);
    dropLeftover(name);
    return key ? "saved" : "removed";
  } catch {
    if (key) return "unsaved";
  }
  try {
    Zotero.Prefs.set(plainPref(name), "", true);
    Zotero.Prefs.set(markPref(name), true, true);
    return "clear-pending";
  } catch {
    throw new Error("Could not update secret storage");
  }
}

/** An older version left it in the clear, and it can't be moved for now. */
export const secretIsInPrefs = (name: SecretName) => !!leftover(name)?.key;

/** Not used any more, but the login manager still has to forget it. */
export const secretClearPending = (name: SecretName) =>
  leftover(name)?.key === "";
