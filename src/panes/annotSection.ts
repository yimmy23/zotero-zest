import { activeHost } from "../host/library";
import {
  annotationActionButton,
  annotationCopyText,
  markdownLabels,
  wordless,
} from "../annots/actions";
import { groupColors, type ColorGroup } from "../annots/colorNames";
import { watchSummaries } from "../annots/density";
import { toMarkdown } from "../annots/matrixModel";
import { collectMatrix } from "../annots/matrixSource";
import { onPicksChange, pickID, picksOf, type Picks } from "../annots/picks";
import {
  compileTagBranches,
  type TagBranchSelection,
} from "../tags/branchFilter";
import { tagHue } from "../tags/hue";
import { labelsOf } from "../tags/labels";
import { onTagSelectionChange, selectedTagBranches } from "../tags/nestedTree";
import { hueOf, setHue } from "../ui/hues";
import { iconButton } from "../ui/icons";
import { badge, badgeButton } from "../ui/marks";
import { say } from "../ui/say";
import { syntheses } from "../synthesis/store";
import { guard } from "../utils/guard";
import { openAttachmentAt } from "../utils/items";
import { getString } from "../utils/locale";
import { setTimeout } from "../utils/timers";
import {
  paintedNow,
  refreshPane,
  registerPane,
  sections,
  type PaneContext,
} from "./paneState";

/**
 * 标注 / Annotations: every passage the reader marked in this paper, with the
 * way back to its page. The labels above narrow them to one colour, the tag
 * tree to the branches selected in it, and "+" puts one aside for 证据综合.
 */

export function registerAnnotSection() {
  registerPane({
    paneID: "annots",
    l10n: "anno-section",
    icon: "annots",
    actions: [
      {
        id: "copy",
        icon: "copy",
        label: "annots-action-copy",
        shown: (context) => marksOf(context).shown.length > 0,
        run: copyShown,
      },
    ],
    render,
  });
  unsubscribe ??= [
    onTagSelectionChange(() => refreshPane("annots")),
    onPicksChange(markPicks),
    // Zotero repaints a section for its paper, not for a mark made in the file.
    watchSummaries((ids, fresh) => {
      if (!fresh) refreshPane("annots", ids);
    }),
  ];
}

let unsubscribe: Array<() => void> | undefined;

/** The section itself goes with the others, in unregisterPanes. */
export function unregisterAnnotSection() {
  for (const off of unsubscribe?.splice(0) ?? []) off();
  unsubscribe = undefined;
  for (const state of sections.values())
    if (state.pane === "annots") state.paint = undefined;
}

export interface CardAnnotation {
  annotation: Zotero.Item;
  attachment: Zotero.Item;
  key: string;
  page: string;
  text: string;
  comment: string;
  color: string;
  type: string;
  tags: string[];
}

/** every annotation of the item's attachments, in reading order */
export function collectAnnotations(item: Zotero.Item): CardAnnotation[] {
  const out: CardAnnotation[] = [];
  let attIDs: number[];
  try {
    attIDs = item.getAttachments();
  } catch {
    return out;
  }
  for (const attID of attIDs) {
    let att: Zotero.Item;
    let anns: Zotero.Item[];
    try {
      att = Zotero.Items.get(attID) as Zotero.Item;
      if (!att || typeof (att as any).getAnnotations !== "function") continue;
      // throws for linked-URL attachments
      anns = (att as any).getAnnotations() as Zotero.Item[];
    } catch {
      continue;
    }
    for (const a of anns) {
      try {
        if ((a as any).deleted) continue;
        out.push({
          annotation: a,
          attachment: att,
          key: a.key,
          page: String((a as any).annotationPageLabel || ""),
          text: String((a as any).annotationText || ""),
          comment: String((a as any).annotationComment || ""),
          color: String((a as any).annotationColor || "").toLowerCase(),
          type: String((a as any).annotationType || ""),
          tags: (a.getTags?.() || []).map((t: any) => t.tag),
        });
      } catch {
        // skip broken annotation
      }
    }
  }
  // Zotero already returns annotations ordered by sortIndex inside one
  // attachment; keep that and only stabilise across attachments
  return out;
}

interface Marks {
  /** narrowed by the tag tree, and by colour */
  shown: CardAnnotation[];
  selection: TagBranchSelection | undefined;
  groups: ColorGroup[];
}

function marksOf({ item, state, main, reader }: PaneContext): Marks {
  const all = collectAnnotations(item);
  // The tree is beside the library's list only, and each window has its own.
  const selection =
    state?.embedded || reader
      ? undefined
      : selectedTagBranches(activeHost(main));
  const matches = selection?.branches.length && compileTagBranches(selection);
  const picked = matches ? all.filter((mark) => matches(mark.tags)) : [];
  // When the tag is on the paper and not on its marks, all of them are of use.
  const tagged = picked.length ? picked : all;
  const groups = groupColors(tagged);
  // A colour whose last mark has gone no longer narrows anything.
  const chosen = groups.filter(({ name }) => state?.colors?.has(name));
  const colors = new Set(chosen.flatMap((group) => group.colors));
  return {
    selection: picked.length ? selection : undefined,
    groups,
    shown: chosen.length
      ? tagged.filter(({ color }) => colors.has(color))
      : tagged,
  };
}

/** cards drawn at once; a button brings the rest */
const FIRST = 60;

function render(context: PaneContext): string {
  const { doc, body, item, state } = context;
  body.classList.add("zest-annot-cards");
  const { shown, selection, groups } = marksOf(context);
  const filters = doc.createElement("div");
  filters.className = "zest-annot-filters";
  for (const { path, color } of selection?.branches ?? []) {
    const link = selection!.linkSymbol;
    const leaf = path.split(link).filter(Boolean).at(-1) ?? path;
    filters.appendChild(badge(doc, leaf, tagHue(path, link, color), path));
  }
  if (groups.length > 1)
    for (const group of groups) filters.appendChild(colorLabel(context, group));
  if (filters.childNodes.length) body.appendChild(filters);

  if (!shown.length) {
    const empty = doc.createElement("div");
    empty.className = "zest-annot-empty";
    empty.textContent = getString(
      item.getAttachments().length
        ? "anno-empty-no-annotation"
        : "anno-empty-no-attachment",
    );
    body.appendChild(empty);
    return "";
  }
  const current = paintedNow(context);
  const everything =
    shown.length <= FIRST + 10 || state?.openSections?.get("marks");
  const cards = everything ? shown : shown.slice(0, FIRST);
  for (const card of cards)
    body.appendChild(renderCard(context, card, current));
  if (cards.length < shown.length) {
    const rest = doc.createElement("button");
    rest.type = "button";
    rest.className = "zest-btn zest-annot-rest";
    rest.textContent = getString("anno-rest", {
      args: { count: shown.length - cards.length },
    });
    rest.addEventListener(
      "click",
      guard("annot rest", () => {
        (state!.openSections ??= new Map()).set("marks", true);
        state!.refresh();
      }),
    );
    if (state) body.appendChild(rest);
  }
  return String(shown.length);
}

/** One colour of the reader's marks: shows how many, and only them on click. */
function colorLabel(
  { doc, state }: PaneContext,
  { name, hue, count }: ColorGroup,
): HTMLElement {
  const label = badgeButton(
    doc,
    `${name} ${count}`,
    hue,
    getString("anno-color-filter"),
  );
  label.setAttribute("aria-pressed", String(!!state?.colors?.has(name)));
  label.addEventListener(
    "click",
    guard("annot colour", () => {
      if (!state) return;
      const colors = (state.colors ??= new Set());
      if (!colors.delete(name)) colors.add(name);
      state.refresh();
    }),
  );
  return label;
}

/** What is on show, as Markdown with links back to the pages. */
function copyShown(context: PaneContext) {
  const shown = new Set(marksOf(context).shown.map((mark) => mark.key));
  const rows = collectMatrix([context.item]).filter(({ key }) =>
    shown.has(key),
  );
  Zotero.Utilities.Internal.copyTextToClipboard(
    toMarkdown(rows, markdownLabels()),
  );
}

/* ------------------------------------------------------------------ */
/* one card                                                            */

/** lines a clamped card shows (see .zest-annot-clamped) */
const CLAMP_LINES = 6;
/** Latin characters per line in a pane of ordinary width; a CJK one takes two */
const LINE_UNITS = 46;

function isLong(text: string): boolean {
  let lines = 0;
  for (const line of text.split("\n")) {
    const wide = line.match(
      /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/g,
    );
    lines += Math.max(
      1,
      Math.ceil((line.length + (wide?.length ?? 0)) / LINE_UNITS),
    );
    if (lines > CLAMP_LINES) return true;
  }
  return false;
}

/**
 * A mark as every card shows it: where it is from, in the colour of the mark,
 * runs into the passage; then what was written about it and its tags.
 */
export function annotationCard(
  doc: Document,
  card: CardAnnotation,
  /** the button that goes to the page */
  page: HTMLElement,
  tags?: HTMLElement,
): HTMLElement {
  const el = doc.createElement("div");
  el.className = "zest-annot-card";
  setHue(el, hueOf(card.color));
  // A note has no passage: what the reader wrote is what it says.
  const main = card.text || card.comment;
  const text = doc.createElement("div");
  text.className = "zest-annot-text";
  const passage = doc.createElement("span");
  passage.className = main ? "zest-info-copyable" : "zest-annot-silent";
  passage.textContent = main || wordless(card.type);
  page.classList.add("zest-annot-source");
  text.append(page, doc.createTextNode(" "), passage);
  el.appendChild(text);
  const longComment = isLong(card.comment);
  const more = isLong(card.text) || longComment ? expander(doc, el) : undefined;
  if (card.text && card.comment) {
    const comment = doc.createElement("div");
    comment.className = "zest-annot-comment";
    const words = doc.createElement("span");
    words.className = "zest-info-copyable";
    words.textContent = card.comment;
    comment.append(words);
    // After a comment that is shown whole there is room for the button.
    if (more && !longComment) comment.append(doc.createTextNode(" "), more);
    el.appendChild(comment);
  }
  if (more && !more.parentNode) el.appendChild(more);
  if (tags) el.appendChild(tags);
  return el;
}

function renderCard(
  context: PaneContext,
  card: CardAnnotation,
  current: () => boolean,
): HTMLElement {
  const { doc, item } = context;
  const page = doc.createElement("button");
  page.type = "button";
  page.className = "zest-annot-page";
  const file = titleOf(card.attachment);
  page.textContent = card.page
    ? getString("anno-page", { args: { page: card.page } })
    : getString("matrix-open");
  page.title = [getString("matrix-open"), file].filter(Boolean).join(" · ");
  page.addEventListener(
    "click",
    guard("annot page", () => {
      if (current() && page.isConnected) void openAnnotation(card);
    }),
  );
  let tags: HTMLElement | undefined;
  if (card.tags.length) {
    tags = doc.createElement("div");
    tags.className = "zest-annot-tags";
    for (const { leaf, hue, tag } of labelsOf(item.libraryID, card.tags, true))
      tags.appendChild(badge(doc, leaf, hue, tag));
  }
  const el = annotationCard(doc, card, page, tags);
  el.appendChild(cardActions(context, card, current));
  return el;
}

function titleOf(item: Zotero.Item): string {
  try {
    return String(item.getField("title") || "");
  } catch {
    return "";
  }
}

function expander(doc: Document, el: HTMLElement): HTMLElement {
  el.classList.add("zest-annot-clamped");
  const more = doc.createElement("button");
  more.type = "button";
  more.className = "zest-annot-expand";
  const sync = () => {
    const clamped = el.classList.contains("zest-annot-clamped");
    more.textContent = getString(clamped ? "matrix-expand" : "matrix-collapse");
    more.setAttribute("aria-expanded", String(!clamped));
  };
  more.addEventListener(
    "click",
    guard("annot expand", () => {
      el.classList.toggle("zest-annot-clamped");
      sync();
    }),
  );
  sync();
  return more;
}

/** On the card's corner while the pointer or the keyboard is on it. */
function cardActions(
  { doc, item, main }: PaneContext,
  card: CardAnnotation,
  current: () => boolean,
): HTMLElement {
  const actions = doc.createElement("div");
  actions.className = "zest-annot-actions";
  const id = pickID(item.libraryID, card.key);
  const pick = iconButton(doc, "plus", "", "zest-btn zest-annot-pick");
  pick.setAttribute("data-pick", id);
  showPicked(pick, picksOf(main), id);
  pick.addEventListener(
    "click",
    guard("annot pick", () => {
      if (!current() || !pick.isConnected) return;
      const { trouble } = syntheses;
      if (!picksOf(main).toggle(id) || !trouble) return;
      status.textContent = getString("anno-pick-unsaved");
      status.title = getString(trouble);
      setTimeout(() => (status.textContent = ""), 4000);
    }),
  );
  const status = doc.createElement("span");
  status.className = "zest-annot-action-status";
  status.setAttribute("role", "status");
  const copy = annotationActionButton(doc, "copy", "zest-annot-copy");
  copy.disabled = !annotationCopyText(card);
  copy.addEventListener(
    "click",
    guard("annot copy", () => {
      if (!current() || !copy.isConnected) return;
      try {
        Zotero.Utilities.Internal.copyTextToClipboard(annotationCopyText(card));
        status.textContent = getString("matrix-copied");
        setTimeout(() => (status.textContent = ""), 1600);
      } catch (e) {
        status.textContent = getString("matrix-copy-failed");
        ztoolkit.log("[annots] copy failed", e);
      }
    }),
  );
  const open = annotationActionButton(doc, "open", "zest-annot-open");
  open.addEventListener(
    "click",
    guard("annot locate", () => {
      if (current() && open.isConnected) void openAnnotation(card);
    }),
  );
  actions.append(status, pick, copy, open);
  return actions;
}

function showPicked(button: HTMLElement, picks: Picks, id: string) {
  const picked = picks.has(id);
  button.setAttribute("aria-pressed", String(picked));
  // one that a question has stays there when this is pressed
  button.title =
    picks.filed(id) || getString(picked ? "anno-unpick" : "anno-pick");
  button.setAttribute("aria-label", button.title);
}

/** Another pane, or the synthesis page, picked something. */
function markPicks() {
  for (const [body, state] of sections) {
    if (state.pane !== "annots" || !body.isConnected) continue;
    const main =
      state.embedded?.main ?? (body.ownerDocument!.defaultView as Window);
    const picks = picksOf(main);
    for (const button of body.querySelectorAll<HTMLElement>(".zest-annot-pick"))
      showPicked(button, picks, button.getAttribute("data-pick") ?? "");
  }
}

/** Open (or navigate) the reader at this annotation, and say so if it can't. */
export async function openAnnotation(card: CardAnnotation) {
  // `annotationID` is the item KEY, not the numeric id
  const location = { annotationID: card.key };
  try {
    const readers = (Zotero.Reader as any)._readers as any[] | undefined;
    const open = readers?.find((r) => r.itemID === card.attachment.id);
    if (open?.navigate) {
      await open.navigate(location);
      const tabID = open.tabID;
      if (tabID) {
        // the reader belongs to the main window it was opened in — not
        // necessarily the front-most one
        const win = (open._window || Zotero.getMainWindow()) as any;
        win?.Zotero_Tabs?.select?.(tabID);
        win?.focus?.();
      }
      return;
    }
  } catch (e) {
    ztoolkit.log("[annots] navigate failed, opening instead", e);
  }
  try {
    if ((await openAttachmentAt(card.attachment, location)) !== false) return;
  } catch (e) {
    ztoolkit.log("[annots] open failed", e);
  }
  say("open", {
    kind: "error",
    text: getString("matrix-open-failed"),
    timeout: 8000,
  });
}
