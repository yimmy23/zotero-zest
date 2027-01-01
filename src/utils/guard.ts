/**
 * Exception-proof wrappers for callbacks that Zotero invokes WITHOUT any
 * try/catch of its own (ItemPaneManager hooks, MenuManager callbacks…).
 * A throw from a plugin hook aborts Zotero's whole item-pane render loop
 * and takes the native sections down with it — so plugin hooks must never
 * throw. Errors are logged to both the plugin log and Zotero's error
 * console instead.
 */

export function guard<T extends (...args: any[]) => any>(
  name: string,
  fn: T,
): T {
  const failed = (e: unknown) => {
    ztoolkit.log(`[guard] ${name} failed`, e);
    try {
      Zotero.logError(e as any);
    } catch {
      // logging must never throw either
    }
  };
  return ((...args: any[]) => {
    try {
      const result = fn(...args);
      // nobody waits for what a click started
      if (typeof result?.catch === "function") result.catch(failed);
      return result;
    } catch (e) {
      failed(e);
      return undefined;
    }
  }) as T;
}
