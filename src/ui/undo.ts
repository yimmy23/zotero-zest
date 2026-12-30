import {
  extraOf,
  getExtraLineText,
  mutateExtraText,
  upsertExtraText,
} from "../utils/extra";
import { getString } from "../utils/locale";
import type { Notice } from "./notices";
import { say } from "./say";

/**
 * What an action changed in Extra, so that it can be taken back. The text comes
 * back as it was, byte for byte. If something else has written to the field
 * since, only the lines this action owns go back.
 */
export class ExtraUndo {
  private readonly changes: Array<{
    item: Zotero.Item;
    before: string;
    after: string;
  }> = [];

  constructor(private readonly owned: string[][]) {}

  /** how many papers it changed */
  get count() {
    return this.changes.length;
  }

  async change(item: Zotero.Item, run: () => Promise<unknown>) {
    const before = extraOf(item);
    await run();
    const after = extraOf(item);
    if (after !== before) this.changes.push({ item, before, after });
  }

  async undo() {
    for (const { item, before, after } of this.changes.splice(0)) {
      if (item.deleted || !item.isEditable()) continue;
      await mutateExtraText(item, (now) => {
        if (now === after) return before;
        return this.owned.reduce((text, keys) => {
          const line = getExtraLineText(before, keys);
          // under the name the line had, should it have to be added again
          const names = line ? [line.key, ...keys] : keys;
          return upsertExtraText(text, names, line?.value ?? null) ?? text;
        }, now);
      });
    }
  }
}

/** The button that takes an action back, once. */
export function undoAction(
  name: string,
  undo: { undo(): Promise<unknown> },
): Notice["action"] {
  return {
    label: getString("notice-undo"),
    icon: "undo",
    run: () => {
      undo.undo().then(
        () =>
          say(name, {
            kind: "info",
            text: getString("notice-undone"),
            timeout: 4000,
          }),
        (e) => {
          ztoolkit.log(`[undo] ${name} failed`, e);
          say(name, { kind: "error", text: getString("notice-undo-failed") });
        },
      );
    },
  };
}
