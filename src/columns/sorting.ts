import { itemsViewOf, hostsOf } from "../host/library";
import { createWrapGuard } from "../utils/wrap";
import { emptinessOf } from "./registry";

/**
 * Two things that Zotero's sorting does not do for the columns of a plugin:
 *
 *   - it turns the whole order round, so from high to low the papers without a
 *     value come first. Here they are last either way;
 *   - it remembers a direction only for a column that has an entry among its
 *     column preferences. A column that was never resized, moved or switched on
 *     by hand has none, and every click on its header sorts upwards again.
 *
 * Both are in the methods that compare the rows, and both are for Zest's own
 * columns only. What Zotero itself sorts by is passed through.
 */

const wraps = createWrapGuard("__zestSorting");

interface Patch {
  proto: any;
  name: string;
  wrapper: any;
}
const patched = new Map<Window, Patch[]>();

function wrap(
  proto: any,
  name: string,
  make: (original: (...args: any[]) => any) => (...args: any[]) => any,
): Patch {
  const original = wraps.stripStale(proto[name]);
  const wrapper = make(original);
  wraps.mark(wrapper, original);
  proto[name] = wrapper;
  return { proto, name, wrapper };
}

export function installSorting(win: Window) {
  if (patched.has(win)) return;
  const rows = hostsOf(win)
    .map((host) => itemsViewOf(host)?.rowProvider)
    .find(Boolean);
  // there is no list yet; asked again for each library view
  if (!rows) return;
  const proto = Object.getPrototypeOf(rows);
  if (
    ["_compareField", "_getSortField", "_initSortState"].some(
      (name) => typeof proto[name] !== "function",
    )
  ) {
    ztoolkit.log("[sorting] Zotero compares rows in another way now");
    patched.set(win, []);
    return;
  }
  patched.set(win, [
    wrap(
      proto,
      "_compareField",
      (original) =>
        function (this: any, a: any, b: any, field: string) {
          const empty = emptinessOf(field);
          if (empty) {
            const difference =
              empty(this._getSortField(field, a)) -
              empty(this._getSortField(field, b));
            // Zotero multiplies what it gets by the direction
            if (difference) return difference * (this._sortDirection || 1);
          }
          return original.call(this, a, b, field);
        },
    ),
    wrap(
      proto,
      "_initSortState",
      (original) =>
        function (this: any, ...args: any[]) {
          const result = original.apply(this, args);
          try {
            rememberDirection(this.itemTree);
          } catch (e) {
            ztoolkit.log("[sorting] the direction is not kept", e);
          }
          return result;
        },
    ),
  ]);
}

/** Zotero does the rest once there is an entry, also for the next start. */
function rememberDirection(tree: any) {
  const column = tree?._sortedColumn;
  if (!column?.sortDirection || !emptinessOf(column.dataKey)) return;
  const prefs = tree._getColumnPrefs?.();
  if (prefs && !prefs[column.dataKey])
    prefs[column.dataKey] = {
      hidden: !!column.hidden,
      sortDirection: column.sortDirection,
    };
}

export function uninstallSorting(win: Window) {
  for (const { proto, name, wrapper } of patched.get(win) ?? []) {
    // with another wrapper on top ours stays, and passes everything through
    if (proto[name] !== wrapper) continue;
    const original = wrapper.__zestOriginal;
    // the class inherits it from the list that all others are made of
    if (original === Object.getPrototypeOf(proto)?.[name]) delete proto[name];
    else proto[name] = original;
  }
  patched.delete(win);
}

export function uninstallAllSorting() {
  for (const win of [...patched.keys()]) uninstallSorting(win);
  wraps.retire();
}
