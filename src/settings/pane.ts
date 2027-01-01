import type { FluentMessageId } from "../../typings/i10n";
import { carryAccent } from "../ui/accent";
import { releaseBadgeRows } from "../ui/marks";
import { NoticeStack } from "../ui/notices";
import { removePopups } from "../ui/popup";
import { rove, tabStop } from "../ui/roving";
import { setNoticePage } from "../ui/say";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { aiRows } from "./ai";
import { colorRows } from "./colors";
import { dataRows } from "./data";
import { createForm, type Form } from "./form";
import { listRows } from "./list";
import { createPreview } from "./preview";
import { narrowBySearch } from "./search";
import { sideRows } from "./side";
import { settingsCSS } from "./styles";
import { workbenchRows } from "./workbench";

/**
 * Zest's pane in Zotero's settings: six groups behind tabs, and above them a
 * sample that shows what a change does. preferences.xhtml only holds the six
 * boxes. While Zotero's own search is on, they stand below each other, with
 * only the lines in them that it is about (see search.ts).
 */

const GROUPS = {
  list: { label: "set-group-list", rows: listRows, sample: true },
  side: { label: "set-group-side", rows: sideRows },
  workbench: { label: "set-group-workbench", rows: workbenchRows },
  colors: { label: "set-group-colors", rows: colorRows, sample: true },
  data: { label: "set-group-data", rows: dataRows },
  ai: { label: "set-group-ai", rows: aiRows },
} as const satisfies Record<
  string,
  {
    label: FluentMessageId;
    rows(form: Form): HTMLElement[];
    sample?: true;
  }
>;
export type SettingsGroup = keyof typeof GROUPS;

/** the group that was open last; the next window starts there */
let last: SettingsGroup = "list";
const open = new Map<
  Window,
  { show(group: SettingsGroup): void; dispose(): void }
>();

export function openSettings(win: Window) {
  open.get(win)?.dispose();
  const doc = win.document;
  const root = doc.getElementById("zest-prefs") as HTMLElement | null;
  if (!root) return;
  const form = createForm(win);
  const { el, watch } = form;
  const style = el("style");
  style.textContent = settingsCSS();
  doc.documentElement!.append(style);
  // on the window's root, where the palette says how much of it a theme takes
  watch(["ui.accent"], () => carryAccent(doc.documentElement as HTMLElement));

  const head = el("div", "zest-set-head");
  const tabs = el("div", "zest-seg zest-set-tabs");
  tabs.setAttribute("role", "tablist");
  tabs.setAttribute("aria-label", getString("set-groups"));
  const messages = el("div");
  const notices = new NoticeStack(messages, () =>
    tabs.querySelector<HTMLElement>('[tabindex="0"]')?.focus(),
  );
  const sample = createPreview(form);
  head.append(tabs, messages, sample);
  root.prepend(head);

  const ids = Object.keys(GROUPS) as SettingsGroup[];
  const boxes = new Map<SettingsGroup, HTMLElement>();
  const buttons = ids.map((id) => {
    const { label, rows } = GROUPS[id];
    const name = getString(label);
    const box = root.querySelector<HTMLElement>(`[data-group="${id}"]`)!;
    box.id = `zest-set-group-${id}`;
    box.setAttribute("role", "tabpanel");
    box.setAttribute("aria-label", name);
    const list = el("div", "zest-set-list");
    try {
      list.append(...rows(form));
    } catch (e) {
      // one group's trouble must not take the other five with it
      ztoolkit.log("[settings] group failed", id, e);
      list.append(el("p", "zest-set-caption", getString("set-group-failed")));
    }
    box.append(el("h2", "zest-set-name-of-group", `Zest · ${name}`), list);
    boxes.set(id, box);
    const tab = el("button", "", name);
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", box.id);
    tab.addEventListener(
      "click",
      guard("settings group", () => show(id)),
    );
    tab.addEventListener("keydown", (event) =>
      rove(event as KeyboardEvent, buttons, "x")?.click(),
    );
    return tab;
  });
  tabs.append(...buttons);

  const show = (group: SettingsGroup) => {
    last = group;
    ids.forEach((id, index) => {
      const on = id === group;
      boxes.get(id)!.classList.toggle("zest-set-open", on);
      buttons[index].setAttribute("aria-selected", String(on));
      if (on) tabStop(buttons, buttons[index]);
    });
    sample.hidden = !("sample" in GROUPS[group]);
  };
  show(last);
  setNoticePage(win, notices);
  const leaveSearch = narrowBySearch(win, [...boxes.values()]);

  const dispose = guard("settings close", () => {
    if (open.get(win) === entry) open.delete(win);
    win.removeEventListener("unload", dispose);
    leaveSearch();
    setNoticePage(win, undefined);
    notices.dispose();
    form.dispose();
    releaseBadgeRows(win);
    removePopups(win);
    head.remove();
    style.remove();
    for (const box of boxes.values()) box.textContent = "";
  });
  const entry = { show, dispose };
  win.addEventListener("unload", dispose);
  open.set(win, entry);
}

/** For the next settings window, and for the one that is open. */
export function showSettingsGroup(group: SettingsGroup) {
  last = group;
  for (const { show } of open.values()) show(group);
}

/** The plugin is going away. */
export function disposeSettings() {
  for (const { dispose } of [...open.values()]) dispose();
}
