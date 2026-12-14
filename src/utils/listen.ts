import { guard } from "./guard";

/**
 * Subscribe a guarded callback to one of Zotero's view events
 * (`itemsView.onRefresh`, `collectionsView.onSelect`). Returns the
 * unsubscribe, or undefined when this Zotero does not expose the event.
 */
export function listen(
  target: any,
  name: string,
  fn: () => void,
): (() => void) | undefined {
  if (
    typeof target?.addListener !== "function" ||
    typeof target?.removeListener !== "function"
  )
    return undefined;
  const listener = guard(name, fn);
  target.addListener(listener);
  return () => {
    try {
      target.removeListener(listener);
    } catch {
      // view already gone
    }
  };
}
