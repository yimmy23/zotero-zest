import { config } from "../../package.json";
import type { LibraryHost } from "../host/library";
import { getLocaleID } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { clearTimeout } from "../utils/timers";
import { itemIsEditable } from "../utils/items";
import type { CitationContexts } from "../cite/contexts";
import { installInfoCopy } from "./infoCopy";

/**
 * What Zest's item-pane sections share: one state per rendered body, reset
 * when the pane moves to another item, and one repaint for all of them.
 *
 * Zotero shows these sections in a reader tab's context pane as well (same
 * <item-details> element, item = the attachment's parent), so they are
 * reachable beside the PDF without Zest adding anything to the reader.
 */

export interface SectionState {
  refresh: () => void;
  /** shown inside the workbench, whatever the item-pane preference says */
  embedded?: boolean;
  /** the library view its filters act on, when the pane is in another window */
  library?: () => LibraryHost | undefined;
  setEnabled?: (enabled: boolean) => void;
  item?: Zotero.Item;
  itemID?: number;
  timer?: number;
  abstractKey?: string;
  abstractBusy?: boolean;
  abstractRequest?: object;
  abstractMessage?: string;
  translationKey?: string;
  translationText?: string;
  translationSource?: string;
  translationVisible?: boolean;
  translationBusy?: boolean;
  translationRequest?: object;
  translationMessage?: string;
  citationRequest?: object;
  citationMessage?: string;
  affiliationsKey?: string;
  affiliationsBusy?: boolean;
  affiliationsRequest?: object;
  affiliationsMessage?: string;
  affiliationsAttempted?: boolean;
  /** unsaved text and save errors of the one-line editors, by field */
  drafts?: Map<string, string>;
  draftMessages?: Map<string, string>;
  editors?: Map<string, HTMLTextAreaElement>;
  /** caret of a focused editor, carried across one repaint */
  editorFocus?: {
    name: string;
    start: number;
    end: number;
    direction: HTMLTextAreaElement["selectionDirection"];
  };
  /** effective status at the previous repaint of the same paper */
  lastStatus?: string;
  citedBy?: {
    busy?: boolean;
    message?: string;
    value?: CitationContexts;
    all?: boolean;
  };
  ratingMessage?: string;
  openSections?: Map<string, boolean>;
  disposeCopy?: () => void;
}
export const sections = new Map<HTMLElement, SectionState>();

export function resetTranslation(state: SectionState) {
  state.translationKey = undefined;
  state.translationText = undefined;
  state.translationSource = undefined;
  state.translationVisible = false;
  state.translationBusy = false;
  state.translationRequest = undefined;
  state.translationMessage = "";
}

export function cancelTopUp(state: SectionState) {
  if (state.timer !== undefined) clearTimeout(state.timer);
  state.timer = undefined;
}

export function disposeCopy(state: SectionState) {
  state.disposeCopy?.();
  state.disposeCopy = undefined;
}

export function sectionState(props: any): SectionState | undefined {
  const body = props?.body as HTMLElement | undefined;
  if (!body) return;
  let state = sections.get(body);
  if (!state && typeof props.refresh === "function") {
    state = { refresh: props.refresh };
    sections.set(body, state);
  }
  if (state && state.itemID !== props.item?.id) {
    cancelTopUp(state);
    disposeCopy(state);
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
    state.draftMessages = undefined;
    state.editors = undefined;
    state.editorFocus = undefined;
    state.lastStatus = undefined;
    state.citedBy = undefined;
    state.ratingMessage = "";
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

export function wantsSection(item: unknown, state?: SectionState): boolean {
  return (
    (!!state?.embedded || !!getPref("info.enable")) &&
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
  /** group libraries and feeds can be read-only: show values, disable controls */
  editable: boolean;
}

interface PaneOptions {
  paneID: string;
  /** Fluent prefix: `<prefix>-header` and `<prefix>-sidenav` */
  l10n: "reading-section" | "info-section";
  icon: string;
  render(context: PaneContext): void;
}

const registered = new Map<string, string>();
const available = new Map<string, PaneOptions>();
let itemNotifierID: string | undefined;
let notifierEpoch = 0;

export function registerPane(options: PaneOptions) {
  const { paneID, l10n, icon } = options;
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
      l10nArgs: JSON.stringify({ count: 0 }),
      icon: `chrome://${config.addonRef}/content/icons/${icon}.svg`,
    },
    sidenav: {
      l10nID: getLocaleID(`${l10n}-sidenav`),
      l10nArgs: JSON.stringify({ count: 0 }),
      icon: `chrome://${config.addonRef}/content/icons/20/${icon}.svg`,
    },
    onInit: (props: any) => {
      try {
        sectionState(props);
      } catch (e) {
        log("onInit", e);
      }
    },
    onDestroy: (props: any) => {
      try {
        const state = sections.get(props?.body);
        if (state) {
          cancelTopUp(state);
          disposeCopy(state);
        }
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
        sectionState(props);
        props.setEnabled?.(wantsSection(props?.item));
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
  });
  if (typeof result !== "string") return;
  registered.set(paneID, result);
  watchItems();
}

function renderPane(props: any, options: PaneOptions) {
  const body: HTMLElement = props.body;
  const doc: Document = props.doc || body.ownerDocument;
  const item: Zotero.Item | undefined = props.item;
  const state = sectionState(props);
  if (state) {
    cancelTopUp(state);
    disposeCopy(state);
    state.editorFocus = undefined;
    for (const [name, editor] of state.editors ?? [])
      if (doc.activeElement === editor)
        state.editorFocus = {
          name,
          start: editor.selectionStart ?? 0,
          end: editor.selectionEnd ?? 0,
          direction: editor.selectionDirection ?? "none",
        };
    state.editors = undefined;
  }
  body.textContent = "";
  body.classList.add("zest-info");
  if (!wantsSection(item, state) || !item) {
    props.setEnabled?.(false);
    return;
  }
  props.setEnabled?.(true);
  options.render({
    doc,
    body,
    item,
    state,
    editable: props.editable !== false && itemIsEditable(item),
  });
  if (state) state.disposeCopy = installInfoCopy(body);
}

/** The same section in a page of our own: no header, no Zotero callbacks. */
export function embedPane(
  paneID: "reading" | "info",
  body: HTMLElement,
  library: () => LibraryHost | undefined,
) {
  let item: Zotero.Item | undefined;
  let state: SectionState | undefined;
  const refresh = () => {
    const options = available.get(paneID);
    if (options && item)
      renderPane({ body, doc: body.ownerDocument, item, refresh }, options);
  };
  watchItems();
  return {
    show(next: Zotero.Item | undefined) {
      item = next;
      if (!item) {
        body.textContent = "";
        return;
      }
      state = sectionState({ body, item, refresh });
      if (state) Object.assign(state, { embedded: true, library });
      try {
        refresh();
      } catch (e) {
        ztoolkit.log(`[${paneID}] render failed`, e);
      }
    },
    dispose() {
      if (state) {
        cancelTopUp(state);
        disposeCopy(state);
      }
      sections.delete(body);
      item = undefined;
    },
  };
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
          if (
            epoch !== notifierEpoch ||
            !addon.data.alive ||
            event !== "modify" ||
            type !== "item"
          )
            return;
          for (const id of new Set(ids.map(Number))) {
            if (Number.isSafeInteger(id) && id > 0) refreshInfoSections(id);
          }
        },
      },
      ["item"],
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
  for (const state of sections.values()) {
    cancelTopUp(state);
    disposeCopy(state);
  }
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
