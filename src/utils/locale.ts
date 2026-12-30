import { config } from "../../package.json";
import type { FluentMessageId } from "../../typings/i10n";

/** What to read from a message: an attribute, values for its placeables. */
interface Reading {
  branch?: string;
  args?: Record<string, unknown>;
}

/** The scaffold prefixes every file and message with the add-on's short name. */
const prefixed = (name: string) => `${config.addonRef}-${name}`;

/** Zotero looks some messages up itself; this is the ID to hand it. */
export const getLocaleID = (id: FluentMessageId) => prefixed(id);

export function initLocale() {
  const current = new Localization([prefixed("addon.ftl")], true);
  addon.data.locale = { current };
}

/** in each window, the link by which it finds this copy's messages */
const links = new WeakMap<Window, Element>();

/**
 * Zotero looks up the labels of its menus and section headers itself, in what
 * the window has read. When Zest is updated while Zotero runs, the link of the
 * copy before is still there, and with it the window would keep the old texts.
 * A new link makes it read them again.
 */
export function linkMessages(win: Window) {
  if (links.get(win)?.isConnected) return;
  const file = prefixed("addon.ftl");
  const find = () =>
    win.document.querySelector(`link[rel="localization"][href="${file}"]`);
  find()?.remove();
  (win as any).MozXULElement.insertFTLIfNeeded(file);
  const link = find();
  if (link) links.set(win, link);
}

/** The next copy may have its own link there by now; that one stays. */
export function unlinkMessages(win: Window) {
  links.get(win)?.remove();
  links.delete(win);
}

/** "One, two and three", as it is said in Zotero's language. */
export const listed = (parts: string[]): string =>
  new Intl.ListFormat(Zotero.locale || undefined).format(parts);

/**
 * A message from addon.ftl in Zotero's language. A plain string as the second
 * argument names an attribute ("label", "tooltiptext"). A message that is
 * missing shows its ID, so a gap in a translation is visible but harmless.
 */
export function getString(
  id: FluentMessageId,
  reading: string | Reading = {},
): string {
  const { branch, args }: Reading =
    typeof reading === "string" ? { branch: reading } : reading;
  const fullID = prefixed(id);
  const message = addon.data.locale?.current.formatMessagesSync([
    { id: fullID, args },
  ])[0];
  const attributes: { name: string; value: string }[] | null | undefined =
    branch ? message?.attributes : null;
  const text = attributes
    ? attributes.find(({ name }) => name === branch)?.value
    : message?.value;
  return text || fullID;
}
