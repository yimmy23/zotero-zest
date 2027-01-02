import { rename } from "../synthesis/model";
import { syntheses } from "../synthesis/store";
import { confirmAction } from "../ui/confirm";
import { icon } from "../ui/icons";
import { openPopup, type MenuLines } from "../ui/popup";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { pageElements } from "./dom";
import { editLine } from "./editLine";

/**
 * The name of the synthesis that a main window looks at, as the title of the
 * page. It opens the list of them: another one, a new one, rename, delete.
 */
export function createChooser(
  win: Window,
  main: Window,
  title: HTMLElement,
  {
    switched,
    written,
    removed,
  }: {
    /** another one is looked at now */
    switched(): void;
    /** its name is no longer being written */
    written(): void;
    /** it is gone, and `restore` brings it back */
    removed(name: string, restore: () => void): void;
  },
) {
  const doc = win.document;
  const { el } = pageElements(doc);
  const now = () => syntheses.of(main);
  const called = (name = now().name) => name || getString("matrix-title");
  let field: HTMLElement | undefined;

  const button = el("button", "zest-synthesis-name");
  button.type = "button";
  button.dataset.focus = "synthesis-name";
  button.setAttribute("aria-haspopup", "menu");
  const words = el("span");
  button.append(words, icon(doc, "chevron", 14));
  button.addEventListener(
    "click",
    guard(
      "syntheses menu",
      () => void openPopup(win, lines(), { anchor: button }),
    ),
  );
  title.replaceChildren(button);

  function update() {
    words.textContent = button.title = called();
  }

  function lines(): MenuLines {
    const { list } = syntheses;
    const current = now();
    return [
      ...(list.length ? list : [current]).map(({ id, name }) => ({
        label: called(name),
        type: "radio" as const,
        checked: id === current.id,
        run() {
          if (id === now().id) return;
          syntheses.view(main, id);
          switched();
        },
      })),
      "separator",
      { label: getString("synthesis-new"), run: add },
      { label: getString("synthesis-name-edit"), run: () => reword() },
      {
        label: getString("synthesis-delete"),
        disabled: !list.length,
        run: remove,
      },
    ];
  }

  /** With a name that no other one has, which can be written over at once. */
  function add() {
    const base = getString("matrix-title");
    const names = new Set(syntheses.list.map(({ name }) => name));
    let name = base;
    for (let n = 2; names.has(name); n++) name = `${base} ${n}`;
    syntheses.add(main, name);
    switched();
    reword();
  }

  function reword() {
    if (!button.isConnected) return;
    const { id, name } = now();
    const step = Symbol("name");
    const save = (text: string, as?: symbol) =>
      syntheses.change(id, (one) => rename(one, text.trim() || name), as);
    const line = editLine(doc, {
      value: called(name),
      label: getString("synthesis-name"),
      typed: (text) => save(text, step),
      // a step of its own: what was typed can be had back
      cancel: () => save(name),
      done(here) {
        field = undefined;
        line.node.replaceWith(button);
        update();
        if (here) button.focus();
        written();
      },
    });
    field = line.input;
    button.replaceWith(line.node);
    line.focus();
    line.input.select?.();
  }

  function remove() {
    const { id, name, questions } = now();
    if (
      questions.length &&
      !confirmAction(
        win.top ?? win,
        getString("synthesis-delete-title", { args: { name: called(name) } }),
        getString("synthesis-delete-text"),
        getString("synthesis-delete-button"),
      )
    )
      return;
    const putBack = syntheses.remove(id);
    if (!putBack) return;
    switched();
    removed(called(name), () => {
      putBack();
      syntheses.view(main, id);
      switched();
      button.focus();
    });
  }

  update();
  const stop = syntheses.onChange((change) => {
    if (change !== "file") update();
  });
  return {
    /** the keyboard is in the name */
    get writing() {
      return !!field && doc.activeElement === field;
    },
    dispose: stop,
  };
}
