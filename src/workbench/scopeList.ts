import { config } from "../../package.json";
import { USE_LABELS } from "../panes/useLabels";
import { USES } from "../reading/notes";
import { icon, type IconName } from "../ui/icons";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import type { WorkScope } from "./scope";

/** 范围 and 用处 in the sidebar: which papers every page looks at. */
export function createScopeList(
  doc: Document,
  scope: () => WorkScope,
  choose: (next: WorkScope) => void,
) {
  const node = doc.createElement("nav");
  node.className = "zest-wb-scopes";
  node.setAttribute("aria-label", getString("workbench-scope"));
  let buttons: HTMLButtonElement[] = [];

  function heading(text: string) {
    const line = doc.createElement("h2");
    line.textContent = text;
    node.append(line);
  }

  function entry(
    text: string,
    options: {
      name: string;
      on: boolean;
      icon?: IconName;
      level?: number;
      pick(): WorkScope;
    },
  ) {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "zest-wb-nav";
    button.dataset.scope = options.name;
    button.title = text;
    button.setAttribute("aria-pressed", String(options.on));
    if (options.level)
      button.style.setProperty("--zest-level", String(options.level));
    if (options.icon) button.append(icon(doc, options.icon, 15));
    const label = doc.createElement("span");
    label.textContent = text;
    button.append(label);
    button.addEventListener(
      "click",
      guard("workbench scope", () => choose(options.pick())),
    );
    button.addEventListener("keydown", (event) =>
      move(button, event as KeyboardEvent),
    );
    buttons.push(button);
    node.append(button);
  }

  function move(from: HTMLButtonElement, event: KeyboardEvent) {
    const at = buttons.indexOf(from);
    const next =
      event.key === "ArrowDown"
        ? at + 1
        : event.key === "ArrowUp"
          ? at - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? buttons.length - 1
              : -1;
    if (!buttons[next]) return;
    event.preventDefault();
    stop(buttons[next]);
    buttons[next].focus();
  }

  function stop(target: HTMLButtonElement | undefined) {
    for (const button of buttons) button.tabIndex = button === target ? 0 : -1;
  }

  function render() {
    const now = scope();
    const focused = buttons.find((button) => button === doc.activeElement);
    const name = focused?.dataset.scope;
    const top = node.scrollTop;
    node.textContent = "";
    buttons = [];
    const { libraryID, use } = now;
    heading(getString("workbench-scope"));
    entry(getString("works-scope-view"), {
      name: "view",
      icon: "list",
      on: now.kind === "view",
      pick: () => ({ kind: "view", libraryID, use }),
    });
    entry(getString("workbench-scope-selected"), {
      name: "selected",
      icon: "selection",
      on: now.kind === "selected",
      pick: () => ({ kind: "selected", libraryID, use }),
    });
    const libraries = (Zotero.Libraries.getAll() as any[]).filter(
      ({ libraryType }) => libraryType !== "feed",
    );
    for (const library of libraries) {
      entry(library.name, {
        name: `library-${library.libraryID}`,
        icon: "library",
        on: now.kind === "library" && libraryID === library.libraryID,
        pick: () => ({ kind: "library", libraryID: library.libraryID, use }),
      });
      // One library is open at a time: the others stay one line each.
      if (library.libraryID !== libraryID) continue;
      const collections = Zotero.Collections.getByLibrary(
        libraryID,
        true,
      ) as Array<Zotero.Collection & { level?: number }>;
      for (const collection of collections)
        entry(collection.name, {
          name: `collection-${collection.id}`,
          icon: "folder",
          level: (collection.level || 0) + 1,
          on: now.kind === "collection" && now.collectionID === collection.id,
          pick: () => ({
            kind: "collection",
            libraryID,
            collectionID: collection.id,
            use,
          }),
        });
    }
    heading(getString("notes-use"));
    for (const each of USES)
      entry(getString(USE_LABELS[each]), {
        name: `use-${each}`,
        on: use === each,
        // The same button takes the filter off again.
        pick: () => ({ ...scope(), use: use === each ? undefined : each }),
      });
    node.scrollTop = top;
    const again = buttons.find((button) => button.dataset.scope === name);
    stop(
      again ??
        buttons.find(
          (button) => button.getAttribute("aria-pressed") === "true",
        ) ??
        buttons[0],
    );
    if (name) again?.focus();
  }

  let notifierID: string | undefined;
  try {
    notifierID = Zotero.Notifier.registerObserver(
      { notify: guard("workbench collections", () => render()) },
      ["collection", "group"],
      `${config.addonRef}-workbench-scope`,
    );
  } catch (e) {
    ztoolkit.log("[workbench] collection observer unavailable", e);
  }
  render();
  return {
    node,
    render,
    dispose() {
      if (notifierID) Zotero.Notifier.unregisterObserver(notifierID);
      notifierID = undefined;
    },
  };
}
