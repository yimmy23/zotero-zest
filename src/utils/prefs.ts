import { config } from "../../package.json";

/** Zest's own preferences with their types, generated from addon/prefs.js. */
type Values = _ZoteroTypes.Prefs["PluginPrefsMap"];
type Name = keyof Values;

/** The full name; `true` below tells Zotero not to put its own in front. */
const full = (name: Name) => `${config.prefsPrefix}.${name}`;

export const getPref = <N extends Name>(name: N) =>
  Zotero.Prefs.get(full(name), true) as Values[N];

export const setPref = <N extends Name>(name: N, value: Values[N]) =>
  Zotero.Prefs.set(full(name), value, true);

/** Tells of every change, whoever makes it. Returns what stops it. */
export function onPref(name: Name, run: () => void): () => void {
  const observer = Zotero.Prefs.registerObserver(full(name), run, true);
  return () => Zotero.Prefs.unregisterObserver(observer);
}

/**
 * Numeric pref with explicit-zero support: `Number(v) || dflt` treats a
 * deliberate 0 as "unset", which silently re-enables delays the user
 * turned off. NaN / negative fall back to the default.
 */
export function getNumPref(name: Name, dflt: number): number {
  const v = Number(getPref(name));
  return Number.isFinite(v) && v >= 0 ? v : dflt;
}
