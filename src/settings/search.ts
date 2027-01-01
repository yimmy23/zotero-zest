import { guard } from "../utils/guard";

/**
 * Zotero's search in its settings goes through every pane and hides the ones
 * without a match. Zest is one pane, so what is found in it is narrowed here:
 * only the lines with the word stay, unfolded where it stands inside. This
 * marks them; the marks count while a search is on (see styles.ts).
 */

/** Zotero's search field */
const FIELD = "prefs-search";
/** a line or a group without the word */
export const LOST = "zest-set-lost";
/** a line that has it behind its arrow */
export const WITHIN = "zest-set-within";

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/**
 * What can be read in it, the choices of a list and the examples in a field
 * included. What was typed into a field is left out: that can be a key.
 */
const wordsOf = (node: Element) =>
  plain(
    [
      node.textContent,
      ...[...node.querySelectorAll<HTMLInputElement>("[placeholder]")].map(
        (field) => field.placeholder,
      ),
    ].join(" "),
  );

interface Line {
  node: Element;
  found: boolean;
  within: boolean;
}

/** The lines of a group. What stands above some of them speaks for those. */
function linesOf(box: HTMLElement, has: (node: Element) => boolean): Line[] {
  const all = has(box.querySelector(".zest-set-name-of-group")!);
  let above: Line | undefined;
  let named = false;
  return [...box.querySelector(".zest-set-list")!.children].map((node) => {
    const line = { node, found: all || has(node), within: false };
    if (node.classList.contains("zest-set-caption")) {
      above = line;
      named = line.found;
      return line;
    }
    const rest = node.querySelector(":scope > .zest-set-details");
    line.within = !!rest && has(rest);
    line.found ||= named;
    if (above && line.found) above.found = true;
    return line;
  });
}

/** Narrow the groups to what is looked for, now and whenever that changes. */
export function narrowBySearch(win: Window, boxes: HTMLElement[]): () => void {
  const field = win.document.getElementById(FIELD) as HTMLInputElement | null;
  const narrow = guard("settings search", () => {
    const word = plain(field?.value ?? "");
    const groups = boxes.map((box) => ({
      box,
      lines: linesOf(box, (node) => !!word && wordsOf(node).includes(word)),
    }));
    const lost = (lines: Line[]) => !lines.some(({ found }) => found);
    // a word that is nowhere here takes nothing away
    const any = groups.some(({ lines }) => !lost(lines));
    for (const { box, lines } of groups) {
      box.classList.toggle(LOST, any && lost(lines));
      for (const line of lines) {
        line.node.classList.toggle(LOST, any && !line.found);
        line.node.classList.toggle(WITHIN, line.within);
      }
    }
  });
  const events = ["input", "command"];
  for (const type of events) field?.addEventListener(type, narrow);
  narrow();
  return () => {
    for (const type of events) field?.removeEventListener(type, narrow);
  };
}
