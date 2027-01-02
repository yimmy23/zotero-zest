import { config } from "../../package.json";
import type { FluentMessageId } from "../../typings/i10n";
import { activeHost, type LibraryHost } from "../host/library";
import { keepBelow, stayPut } from "../kit/sections";
import { SECTION_HUES } from "../kit/palette";
import { hueClass } from "../ui/hues";
import { icon, iconButton, iconFile, type IconName } from "../ui/icons";
import { afterPress, type Repaint } from "../ui/press";
import { getLocaleID, getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { clearTimeout, setTimeout } from "../utils/timers";
import { itemIsEditable } from "../utils/items";
import type { CitationContexts } from "../cite/contexts";
import { installInfoCopy } from "./infoCopy";

/**
 * What Zest's item-pane sections share: one state per rendered body, reset
 * when the pane moves to another item, one repaint for all of them, and the
 * buttons in their headers.
 *
 * Zotero shows these sections in a reader tab's context pane as well (same
 * <item-details> element, item = the attachment's parent), so they are
 * reachable beside the PDF without Zest adding anything to the reader. The
 * workbench shows them too, with a header of its own.
 */

export type PaneID = "reading" | "annots" | "info";

/** Settings ▸ 侧栏: whether the item pane shows the section at all. */
const SWITCHES = {
  reading: "reading.section",
  annots: "annots.section",
  info: "info.enable",
} as const satisfies Record<PaneID, string>;

/** Where a pane in a window of our own belongs. */
export interface PaneHome {
  /** the main window */
  main: Window;
  /** the library view that filters act on */
  library(): LibraryHost | undefined;
}

/** A field for one line of the paper, see lineEditor.ts. */
export interface Editor {
  input: HTMLTextAreaElement;
  /** takes in what stands in the field now */
  write(): void;
  /** saves it; false when that failed */
  leave(): Promise<boolean>;
}

export interface SectionState {
  pane: PaneID;
  /** draws the section again, but not while something in it is being clicked */
  refresh: Repaint;
  /** shown inside the workbench, whatever the item-pane preference says */
  embedded?: PaneHome;
  setEnabled?: (enabled: boolean) => void;
  item?: Zotero.Item;
  itemID?: number;
  timer?: number;
  abstractKey?: string;
  abstractBusy?: boolean;
  abstractRequest?: object;
  abstractMessage?: string;
  /** stops listening to the translation that was last drawn */
  translationWatch?: () => void;
  citationRequest?: object;
  citationMessage?: string;
  affiliationsKey?: string;
  affiliationsBusy?: boolean;
  affiliationsRequest?: object;
  affiliationsMessage?: string;
  affiliationsAttempted?: boolean;
  /** what was typed into a field and isn't saved yet */
  drafts?: Map<string, string>;
  /** fields whose text, or choices, could not be saved */
  failed?: Set<string>;
  editors?: Map<string, Editor>;
  /** caret of a focused editor, carried across one repaint */
  editorFocus?: {
    name: string;
    start: number;
    end: number;
    direction: HTMLTextAreaElement["selectionDirection"];
  };
  /** the editor to put the caret in once it has been drawn */
  focusNext?: string;
  /** effective status at the previous repaint of the same paper */
  lastStatus?: string;
  citedBy?: {
    busy?: boolean;
    message?: string;
    value?: CitationContexts;
    all?: boolean;
  };
  ratingMessage?: string;
  /** highlight colours the marks are narrowed to */
  colors?: Set<string>;
  /** what the paint before this one drew is no longer current */
  paint?: object;
  openSections?: Map<string, boolean>;
  disposeCopy?: () => void;
  /** stops keeping what is below in its place */
  letGo?: () => void;
}
export const sections = new Map<HTMLElement, SectionState>();

export function resetTranslation(state: SectionState) {
  state.translationWatch?.();
  state.translationWatch = undefined;
}

export function cancelTopUp(state: SectionState) {
  if (state.timer !== undefined) clearTimeout(state.timer);
  state.timer = undefined;
}

export function disposeCopy(state: SectionState) {
  state.disposeCopy?.();
  state.disposeCopy = undefined;
}

/** A field can go away with the caret still in it, and is then never left. */
function saveTyped(state: SectionState) {
  for (const { leave } of state.editors?.values() ?? []) void leave();
}

/** The section is taken down: nothing waits or listens for it any more. */
function retire(state: SectionState) {
  saveTyped(state);
  cancelTopUp(state);
  disposeCopy(state);
  resetTranslation(state);
  state.letGo?.();
  state.refresh.dispose();
  state.paint = undefined;
}

export function sectionState(
  props: any,
  pane: PaneID,
): SectionState | undefined {
  const body = props?.body as HTMLElement | undefined;
  if (!body) return;
  let state = sections.get(body);
  if (!state && typeof props.refresh === "function") {
    // the buttons in the header belong to it as well
    const area = body.parentElement ?? body;
    state = { pane, refresh: afterPress(area, props.refresh) };
    sections.set(body, state);
  }
  if (state && state.itemID !== props.item?.id) {
    saveTyped(state);
    cancelTopUp(state);
    disposeCopy(state);
    state.paint = undefined;
    state.itemID = props.item?.id;
    state.abstractKey = undefined;
    state.abstractBusy = false;
    state.abstractRequest = undefined;
    state.abstractMessage = "";
    resetTranslation(state);
    state.citationRequest = undefined;
    state.citationMessage = "";
    state.affiliationsKey = undefined;
    state.affiliationsBusy = false;
    state.affiliationsRequest = undefined;
    state.affiliationsMessage = "";
    state.affiliationsAttempted = false;
    state.drafts = undefined;
    state.failed = undefined;
    state.editors = undefined;
    state.editorFocus = undefined;
    state.focusNext = undefined;
    state.lastStatus = undefined;
    state.citedBy = undefined;
    state.ratingMessage = "";
    state.colors = undefined;
    // JCR is a compact pane preference; other disclosures belong to the item.
    const jcrExpanded = state.openSections?.get("jcr");
    state.openSections = new Map(
      jcrExpanded === undefined ? [] : [["jcr", jcrExpanded]],
    );
  }
  if (state) {
    state.item = props.item;
    if (typeof props.setEnabled === "function")
      state.setEnabled = props.setEnabled;
  }
  return state;
}

export function sectionVisible(
  body: HTMLElement,
  state: SectionState,
  item: Zotero.Item,
): boolean {
  return (
    addon.data.alive &&
    sections.get(body) === state &&
    state.itemID === item.id &&
    wantsSection(item, state) &&
    body.isConnected &&
    body.getClientRects().length > 0
  );
}

export function refreshInfoSections(itemID?: number) {
  for (const [body, state] of sections) {
    if (itemID !== undefined && state.itemID !== itemID) continue;
    cancelTopUp(state);
    if (itemID !== undefined && !body.getClientRects().length) continue;
    try {
      // Hidden sections defer refresh until visible. Preference changes must
      // restore visibility first, even if the selected item has not changed.
      if (itemID === undefined)
        state.setEnabled?.(wantsSection(state.item, state));
      state.refresh();
    } catch {
      // stale container
    }
  }
}

/** Whether the item pane has this section, going by the settings. */
export const paneShown = (pane: PaneID) =>
  registered.has(pane) && getPref(SWITCHES[pane]) !== false;

/** Bring a section of the item pane into view, opening the pane if it is shut. */
export function revealPane(win: Window, pane: PaneID) {
  const itemPane = (win as any).ZoteroPane?.itemPane;
  if (!itemPane) return;
  itemPane.collapsed = false;
  void itemPane
    .querySelector("item-details")
    ?.scrollToPane?.(registered.get(pane), "smooth");
}

/** Repaint one kind of section in the item panes, not in the workbench. */
export function refreshPane(pane: PaneID, itemIDs?: number[]) {
  for (const state of sections.values()) {
    if (state.pane !== pane || state.embedded) continue;
    if (itemIDs && !itemIDs.includes(state.itemID!)) continue;
    try {
      state.refresh();
    } catch {
      // stale container
    }
  }
}

export function wantsSection(
  item: unknown,
  state: Pick<SectionState, "pane" | "embedded">,
): boolean {
  return (
    (!!state.embedded || getPref(SWITCHES[state.pane]) !== false) &&
    item instanceof Zotero.Item &&
    item.isRegularItem()
  );
}

export function row(doc: Document, label: string): HTMLElement {
  const el = doc.createElement("div");
  el.className = "zest-info-row";
  const key = doc.createElement("span");
  key.className = "zest-info-key zest-info-copyable";
  key.textContent = label;
  el.appendChild(key);
  return el;
}

/** What a section's renderer gets once the shared bookkeeping is done. */
export interface PaneContext {
  doc: Document;
  body: HTMLElement;
  item: Zotero.Item;
  state: SectionState | undefined;
  /** the main window this pane is in, or whose workbench it is in */
  main: Window;
  /** group libraries and feeds can be read-only: show values, disable controls */
  editable: boolean;
  /** beside an open PDF */
  reader: boolean;
}

/** The library view on which a filter set from this pane acts. */
export const libraryOf = ({ state, main }: PaneContext) =>
  state?.embedded ? state.embedded.library() : activeHost(main);

/** False once the pane has been repainted, moved on or taken down. */
export function paintedNow({ body, state, item }: PaneContext): () => boolean {
  const paint = state?.paint;
  return () =>
    addon.data.alive &&
    body.isConnected &&
    !!paint &&
    sections.get(body) === state &&
    state!.itemID === item.id &&
    state!.paint === paint;
}

/** An icon button in a section's header. */
export interface PaneAction {
  id: string;
  icon: IconName;
  label: FluentMessageId;
  /** absent when there is nothing it could do */
  shown?(context: PaneContext): boolean;
  /** whether its key works, if not just while the button is there */
  keyed?(context: PaneContext): boolean;
  busy?(context: PaneContext): boolean;
  run(context: PaneContext): unknown;
}

interface PaneOptions {
  paneID: PaneID;
  /** Fluent prefix: `<prefix>-header` and `<prefix>-sidenav` */
  l10n: "reading-section" | "anno-section" | "info-section";
  icon: IconName;
  actions: PaneAction[];
  /** answers with what follows the section's name, such as a count */
  render(context: PaneContext): string | void;
}

const registered = new Map<PaneID, string>();
const available = new Map<PaneID, PaneOptions>();
let itemNotifierID: string | undefined;
let notifierEpoch = 0;

/** Zotero also uses this as an event name, and "copy" is one already. */
const buttonType = ({ id }: PaneAction) => `zest-${id}`;

export function registerPane(options: PaneOptions) {
  const { paneID, l10n } = options;
  available.set(paneID, options);
  if (registered.has(paneID)) return;
  const manager = (Zotero as any).ItemPaneManager;
  if (!manager?.registerSection) return;
  const log = (what: string, e: unknown) =>
    ztoolkit.log(`[${paneID}] ${what} failed`, e);
  const result = manager.registerSection({
    paneID,
    pluginID: config.addonID,
    header: {
      l10nID: getLocaleID(`${l10n}-header`),
      // Zotero sets these arguments on every render, given or not
      l10nArgs: JSON.stringify({ count: 0 }),
      icon: iconFile(`${options.icon}.svg`),
    },
    sidenav: {
      l10nID: getLocaleID(`${l10n}-sidenav`),
      l10nArgs: JSON.stringify({ count: 0 }),
      icon: iconFile(`20/${options.icon}.svg`),
    },
    sectionButtons: options.actions.map((action) => ({
      type: buttonType(action),
      icon: iconFile(`${action.icon}.svg`),
      l10nID: getLocaleID(action.label),
      onClick: (props: any) => {
        try {
          const context = contextOf(props, sections.get(props?.body));
          if (context && action.shown?.(context) !== false)
            runAction(action, context);
        } catch (e) {
          log(action.id, e);
        }
      },
    })),
    onInit: (props: any) => {
      try {
        // the item isn't known yet; this only keeps the way to repaint
        const state = sectionState(props, paneID);
        if (state) state.letGo = keepBelow(props.body);
      } catch (e) {
        log("onInit", e);
      }
    },
    onDestroy: (props: any) => {
      try {
        const state = sections.get(props?.body);
        if (state) retire(state);
        sections.delete(props?.body);
      } catch {
        // window gone
      }
    },
    // Zotero skips hidden panes in its render loop, so a section that hid
    // itself inside onRender (attachment selected, multi-select) never renders
    // again; visibility has to be decided here, where every item change lands
    onItemChange: (props: any) => {
      try {
        sectionState(props, paneID);
        props.setEnabled?.(wantsSection(props?.item, { pane: paneID }));
      } catch (e) {
        log("item change", e);
      }
    },
    onRender: (props: any) => {
      try {
        renderPane(props, options);
      } catch (e) {
        log("render", e);
      }
    },
    onToggle: (props: any) => {
      try {
        stayPut(props?.body);
      } catch (e) {
        log("toggle", e);
      }
    },
  });
  if (typeof result !== "string") return;
  registered.set(paneID, result);
  watchItems();
}

function contextOf(
  props: any,
  state: SectionState | undefined,
): PaneContext | undefined {
  const body: HTMLElement = props.body;
  const item: Zotero.Item | undefined = props.item ?? state?.item;
  if (!item || (state && !wantsSection(item, state))) return undefined;
  return {
    doc: props.doc || body.ownerDocument,
    body,
    item,
    state,
    main: state?.embedded?.main ?? body.ownerDocument!.defaultView!,
    editable: props.editable !== false && itemIsEditable(item),
    reader: props.tabType === "reader",
  };
}

function runAction(action: PaneAction, context: PaneContext) {
  const failed = (e: unknown) =>
    ztoolkit.log(`[${action.id}] section button failed`, e);
  if (action.busy?.(context)) return;
  try {
    Promise.resolve(action.run(context)).catch(failed);
  } catch (e) {
    failed(e);
  }
}

/**
 * What a keyboard user stands on, told by its kind and place, so that the next
 * paint can put them back there. Fields with text see to their caret as well.
 */
function focusIn(body: HTMLElement): (() => void) | undefined {
  const node = body.ownerDocument!.activeElement as HTMLElement | null;
  if (!node || node === body || !body.contains(node)) return undefined;
  const [kind] = node.classList;
  const alike = () =>
    [...body.querySelectorAll(kind ? `.${kind}` : node.localName)].filter(
      (one) => one.localName === node.localName,
    ) as HTMLElement[];
  const at = alike().indexOf(node);
  const options = {
    preventScroll: true,
    focusVisible: node.matches(":focus-visible"),
  };
  return () => alike()[at]?.focus(options);
}

function renderPane(
  props: any,
  options: PaneOptions,
): { context: PaneContext; summary: string } | undefined {
  const body: HTMLElement = props.body;
  const doc: Document = props.doc || body.ownerDocument;
  const state = sectionState(props, options.paneID);
  let refocus: ReturnType<typeof focusIn>;
  if (state) {
    cancelTopUp(state);
    disposeCopy(state);
    // another paper starts without the keyboard
    if (state.paint) refocus = focusIn(body);
    state.paint = {};
    state.editorFocus = undefined;
    for (const [name, { input }] of state.editors ?? [])
      if (doc.activeElement === input)
        state.editorFocus = {
          name,
          start: input.selectionStart ?? 0,
          end: input.selectionEnd ?? 0,
          direction: input.selectionDirection ?? "none",
        };
    state.editors = undefined;
  }
  body.textContent = "";
  body.classList.add("zest-info");
  const wanted = wantsSection(props.item, state ?? { pane: options.paneID });
  const context = wanted ? contextOf(props, state) : undefined;
  props.setEnabled?.(!!context);
  if (!context) return undefined;
  const summary = options.render(context) || "";
  if (!body.contains(doc.activeElement)) refocus?.();
  props.setSectionSummary?.(summary);
  for (const action of options.actions)
    props.setSectionButtonStatus?.(buttonType(action), {
      hidden: action.shown?.(context) === false,
      disabled: !!action.busy?.(context),
    });
  if (state) state.disposeCopy = installInfoCopy(body);
  return { context, summary };
}

/** The same section in a page of our own, under a header we draw. */
export function embedPane(paneID: PaneID, host: HTMLElement, home: PaneHome) {
  const doc = host.ownerDocument!;
  const head = doc.createElement("header");
  head.className = "zest-pane-head";
  const body = doc.createElement("div");
  host.append(head, body);
  let item: Zotero.Item | undefined;
  let state: SectionState | undefined;

  function heading(
    options: PaneOptions,
    { context, summary }: { context: PaneContext; summary: string },
  ) {
    const focus = doc.activeElement?.getAttribute("data-action");
    head.textContent = "";
    const name = doc.createElement("h2");
    name.textContent = getString(`${options.l10n}-header`, "label");
    const count = doc.createElement("span");
    count.className = "zest-pane-count";
    // A summary is for a section that is closed; only a number adds to one
    // that is always open.
    if (/^\d+$/.test(summary)) count.textContent = summary;
    const image = icon(doc, options.icon);
    image.classList.add(hueClass(SECTION_HUES[paneID]));
    head.append(image, name, count);
    for (const action of options.actions) {
      if (action.shown?.(context) === false) continue;
      const button = iconButton(
        doc,
        action.icon,
        getString(action.label, "tooltiptext"),
        "zest-btn",
      );
      button.type = "button";
      button.disabled = !!action.busy?.(context);
      button.setAttribute("data-action", `${paneID}-${action.id}`);
      button.addEventListener("click", () => runAction(action, context));
      head.appendChild(button);
      if (focus === `${paneID}-${action.id}`) button.focus();
    }
  }

  const refresh = () => {
    const options = available.get(paneID);
    if (!options || !item) return;
    const drawn = renderPane({ body, doc, item, refresh }, options);
    if (drawn) heading(options, drawn);
  };
  watchItems();
  return {
    show(next: Zotero.Item | undefined) {
      item = next;
      if (!item) {
        head.textContent = body.textContent = "";
        return;
      }
      state = sectionState({ body, item, refresh }, paneID);
      if (state) state.embedded = home;
      try {
        refresh();
      } catch (e) {
        ztoolkit.log(`[${paneID}] render failed`, e);
      }
    },
    /** what the keyboard shortcuts of a page press */
    press(id: string) {
      const action = available.get(paneID)?.actions.find((a) => a.id === id);
      const context = item && contextOf({ body, doc, item }, state);
      if (!action || !context) return;
      const works = action.keyed ?? action.shown;
      if (works?.(context) !== false) runAction(action, context);
    },
    dispose() {
      if (state) retire(state);
      sections.delete(body);
      item = undefined;
    },
  };
}

/**
 * While another tab is in front Zotero only notes that a section has to be
 * drawn again, and it forgets that when the same item comes back.
 */
function catchUp() {
  for (const [body, state] of sections) {
    const section = body.closest("item-pane-custom-section") as
      (Element & { _syncRenderPending?: boolean }) | null;
    if (section?._syncRenderPending) state.refresh();
  }
}

function watchItems() {
  if (itemNotifierID !== undefined) return;
  const epoch = ++notifierEpoch;
  try {
    // Native custom sections cache renders by item ID, so a same-item field
    // save needs the refresh callback supplied by ItemPaneManager.onInit.
    itemNotifierID = Zotero.Notifier.registerObserver(
      {
        notify: (event: string, type: string, ids: Array<number | string>) => {
          if (epoch !== notifierEpoch || !addon.data.alive) return;
          // The section knows only afterwards that it can be seen.
          if (type === "tab" && event === "select") setTimeout(catchUp, 0);
          if (event !== "modify" || type !== "item") return;
          for (const id of new Set(ids.map(Number))) {
            if (Number.isSafeInteger(id) && id > 0) refreshInfoSections(id);
          }
        },
      },
      ["item", "tab"],
      `${config.addonRef}-info-section`,
    );
  } catch (e) {
    ztoolkit.log("[panes] item observer registration failed", e);
  }
}

/** Take down every section registered here, with its observer and timers. */
export function unregisterPanes() {
  notifierEpoch++;
  if (itemNotifierID) {
    try {
      Zotero.Notifier.unregisterObserver(itemNotifierID);
    } catch {
      // notifier already shut down
    }
  }
  itemNotifierID = undefined;
  for (const state of sections.values()) retire(state);
  sections.clear();
  for (const id of registered.values()) {
    try {
      (Zotero as any).ItemPaneManager?.unregisterSection?.(id);
    } catch (e) {
      ztoolkit.log("[panes] unregister failed", e);
    }
  }
  registered.clear();
  available.clear();
}
