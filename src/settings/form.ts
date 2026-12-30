import { config } from "../../package.json";
import { iconButton } from "../ui/icons";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref, setPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";
import { pageElements } from "../workbench/dom";

/**
 * What the settings are built with: one line per subject, with a switch, what
 * it does and the choice that matters most. The rest is behind its arrow.
 *
 * Every control shows what its preference says at the moment, whoever changed
 * it, and stops listening when the window closes.
 */

type Prefs = _ZoteroTypes.Prefs["PluginPrefsMap"];
export type PrefName = keyof Prefs;
/** the preferences of one type */
export type PrefOf<T> = {
  [Name in PrefName]: Prefs[Name] extends T ? Name : never;
}[PrefName];

export interface RowOptions {
  /** what its checkbox stands for; a row without one can't be switched off */
  pref?: PrefOf<boolean>;
  name: string;
  about?: string | HTMLElement;
  /** at the end of the line */
  main?: HTMLElement;
  details?: HTMLElement[];
  /** the details can't be folded away */
  open?: boolean;
}

export interface SelectOptions<T extends string> {
  label: string;
  prefs: readonly PrefName[];
  /** without this one it has no effect */
  needs?: PrefOf<boolean>;
  options(): Array<readonly [value: T, text: string]>;
  /** undefined: something that isn't on the list */
  get(): T | undefined;
  set(value: T): void;
  /** what to call that; without `custom` it is only shown, not offered */
  other?(): string;
  custom?(): void;
}

/** what is typed counts after this pause, or when the field is left */
const PAUSE = 300;

export type Form = ReturnType<typeof createForm>;

export function createForm(win: Window) {
  const doc = win.document;
  const { el, action } = pageElements(doc);
  const unsaved: Array<() => void> = [];
  const endings: Array<() => void> = [];
  let count = 0;
  const newID = () => `zest-set-${++count}`;

  /** Now, and again whenever one of these preferences changes. */
  const watch = (prefs: readonly PrefName[], run: () => void) => {
    const update = guard("settings update", run);
    for (const name of prefs) {
      const observer = Zotero.Prefs.registerObserver(
        `${config.prefsPrefix}.${name}`,
        () => update(),
        true,
      );
      endings.push(() => Zotero.Prefs.unregisterObserver(observer));
    }
    update();
  };
  const enable = (
    node: HTMLInputElement | HTMLSelectElement,
    needs: PrefOf<boolean> | undefined,
  ) => {
    if (needs)
      watch([needs], () => {
        node.disabled = !getPref(needs);
      });
  };

  const box = (pref: PrefOf<boolean>, needs?: PrefOf<boolean>) => {
    const node = el("input", "zest-set-box");
    node.type = "checkbox";
    node.addEventListener("change", () => setPref(pref, node.checked));
    watch([pref], () => {
      node.checked = getPref(pref) === true;
    });
    enable(node, needs);
    return node;
  };

  const hint = (text = "") => el("p", "zest-set-hint", text);

  /** Unfold what a control is in, and go there. */
  const reveal = (control: HTMLElement) => {
    const row = control.closest(".zest-set-row");
    const more = row?.querySelector<HTMLElement>(".zest-set-more");
    if (more?.getAttribute("aria-expanded") === "false") more.click();
    control.focus();
  };

  const row = (options: RowOptions) => {
    const { pref, name, about = "", main, details, open } = options;
    const node = el("div", "zest-set-row");
    const line = el("div", "zest-set-line");
    const title = el(pref ? "label" : "div", "zest-set-title");
    const words = typeof about === "string" ? el("span", "", about) : about;
    words.classList.add("zest-set-about");
    title.append(
      pref ? box(pref) : el("span"),
      el("span", "zest-set-name", name),
      words,
    );
    line.append(title, main ?? el("span", "zest-set-none"));
    node.append(line);
    if (!details) return node;
    const rest = el("div", "zest-set-details");
    rest.id = newID();
    rest.append(...details);
    node.append(rest);
    if (open) return node;
    const more = iconButton(
      doc,
      "chevron",
      getString("set-more", { args: { name } }),
      "zest-btn zest-set-more",
    );
    more.setAttribute("aria-controls", rest.id);
    const show = (on: boolean) => {
      more.setAttribute("aria-expanded", String(on));
      rest.hidden = !on;
    };
    more.addEventListener("click", () => show(!!rest.hidden));
    show(false);
    line.append(more);
    return node;
  };

  /** One line of the details. */
  const item = (
    text: string,
    control: HTMLElement,
    { note = "", unit = "" } = {},
  ) => {
    const node = el("div", "zest-set-item");
    const label = el("label", "", text);
    control.id ||= newID();
    label.htmlFor = control.id;
    const side = el("span", "zest-set-side");
    side.append(control, unit);
    node.append(label, side);
    if (note) node.append(describe(control, note));
    return node;
  };
  const check = (
    text: string,
    pref: PrefOf<boolean>,
    { note = "", needs }: { note?: string; needs?: PrefOf<boolean> } = {},
  ) => {
    const node = el("div", "zest-set-item");
    const label = el("label", "zest-set-check");
    const control = box(pref, needs);
    label.append(control, text);
    node.append(label);
    if (note) node.append(describe(control, note));
    return node;
  };
  const describe = (control: HTMLElement, text: string) => {
    const node = hint(text);
    node.id = newID();
    control.setAttribute("aria-describedby", node.id);
    return node;
  };

  const select = <T extends string>(options: SelectOptions<T>) => {
    const node = el("select", "zest-select");
    node.setAttribute("aria-label", options.label);
    const draw = () => {
      const value = options.get();
      const lines: Array<readonly [string, string]> = [...options.options()];
      if (value === undefined || options.custom)
        lines.push([
          "",
          (value === undefined && options.other?.()) || getString("set-custom"),
        ]);
      node.textContent = "";
      for (const [id, text] of lines) {
        const option = el("option", "", text);
        option.value = id;
        node.append(option);
      }
      node.value = value ?? "";
    };
    node.addEventListener(
      "change",
      guard("settings select", () => {
        const { value } = node;
        if (value) options.set(value as T);
        // nothing is changed yet: that happens in the field it leads to
        else {
          draw();
          options.custom?.();
        }
      }),
    );
    watch(options.prefs, draw);
    enable(node, options.needs);
    return node;
  };
  /** A preference that is one of a few words. */
  const choice = <Name extends PrefOf<string>>(
    label: string,
    pref: Name,
    options: Array<readonly [value: string, text: string]>,
    needs?: PrefOf<boolean>,
  ) =>
    select({
      label,
      prefs: [pref],
      needs,
      options: () => options,
      get: () => {
        const value = String(getPref(pref) ?? "");
        return options.some(([id]) => id === value) ? value : undefined;
      },
      set: (value) => setPref(pref, value as Prefs[Name]),
      other: () => String(getPref(pref) ?? ""),
    });
  /** A number, usually one of these. */
  const amount = (
    label: string,
    pref: PrefOf<number>,
    usual: readonly number[],
    text: (value: number) => string,
    needs?: PrefOf<boolean>,
  ) =>
    select({
      label,
      prefs: [pref],
      needs,
      options: () =>
        [...new Set([...usual, Number(getPref(pref))])]
          .sort((a, b) => a - b)
          .map((value) => [String(value), text(value)] as const),
      get: () => String(getPref(pref)),
      set: (value) => setPref(pref, Number(value)),
    });

  const typed = <Name extends PrefName>(
    node: HTMLInputElement,
    pref: Name,
    /** undefined: not something to save yet */
    read: (left: boolean) => Prefs[Name] | undefined,
  ) => {
    let timer: number | undefined;
    const show = () => {
      if (timer === undefined) node.value = String(getPref(pref) ?? "");
    };
    const save = (left = false) => {
      clearTimeout(timer);
      timer = undefined;
      const value = read(left);
      if (value !== undefined && value !== getPref(pref)) setPref(pref, value);
      if (left) show();
    };
    node.addEventListener("input", (event) => {
      if ((event as InputEvent).isComposing) return;
      clearTimeout(timer);
      timer = setTimeout(save, PAUSE);
    });
    node.addEventListener("change", () => save(true));
    unsaved.push(() => {
      if (timer !== undefined) save(true);
    });
    watch([pref], show);
    return node;
  };
  const text = (pref: PrefOf<string>, placeholder = "", cls = "") => {
    const node = el("input", `zest-field ${cls}`);
    node.type = "text";
    node.spellcheck = false;
    node.placeholder = placeholder;
    return typed(node, pref, () => node.value);
  };
  const number = (pref: PrefOf<number>, min: number, max: number) => {
    const node = el("input", "zest-field zest-set-number");
    node.type = "number";
    node.min = String(min);
    node.max = String(max);
    return typed(node, pref, (left) => {
      const value = Math.round(node.valueAsNumber);
      if (Number.isNaN(value)) return undefined;
      const near = Math.min(max, Math.max(min, value));
      return left || near === value ? near : undefined;
    });
  };

  const button = (text: string, name: string, run: () => unknown) => {
    const node = action(text, { name, run });
    node.classList.add("zest-btn-fill");
    return node;
  };
  const buttons = (...nodes: Array<Node | string>) => {
    const node = el("div", "zest-set-buttons");
    node.append(...nodes);
    return node;
  };

  return {
    win,
    doc,
    el,
    watch,
    row,
    item,
    check,
    hint,
    describe,
    select,
    choice,
    amount,
    text,
    number,
    button,
    buttons,
    reveal,
    /** something to undo when the window closes */
    ending: (run: () => void) => endings.push(run),
    dispose() {
      for (const save of unsaved.splice(0)) save();
      for (const end of endings.splice(0)) end();
    },
  };
}
