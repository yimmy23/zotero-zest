import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { guard } from "../utils/guard";
import { readingStore, formatDuration, pagesSeen } from "../reading/store";
import { heatAlphas, heatLevel, hexToRgb } from "../reading/heat";
import { heatColor, heatOpacity } from "../columns/reading";
import { statusDot } from "../ui/marks";
import { HEAT_LEVELS } from "../ui/palette";
import { effectiveStatus, statusLabel } from "../reading/status";
import { openStatusMenu } from "../reading/statusMenu";
import { getRating, setRating } from "../columns/rating";
import { questionOf, setQuestion } from "../reading/notes";
import { openAttachmentAt, recordedAttachment } from "../utils/items";
import { buildLocate } from "./aiReading";
import { buildCitedBy } from "./citedBy";
import { lineEditor, restoreEditor } from "./lineEditor";
import { buildNotes, buildNotesOpen } from "./notesForm";
import {
  refreshInfoSections,
  registerPane,
  sections,
  sectionVisible,
  type PaneContext,
} from "./paneState";

/**
 * 阅读 / Reading: where am I with this paper. The question it is read
 * for, reading time with the clickable per-page heat, read status, rating, the
 * reading notes and, on request, how later papers cite it. Reading time comes
 * from zest.sqlite; the rest are the user's own Extra lines and tags.
 */

export function registerReadingSection() {
  registerPane({
    paneID: "reading",
    l10n: "reading-section",
    icon: "reading-stats",
    render,
  });
}

function render(context: PaneContext) {
  const { doc, body, item, state, editable } = context;
  const workspace = doc.createElement("div");
  workspace.className = "zest-info-card zest-info-workspace";
  body.appendChild(workspace);

  /* ---------- reading ---------- */
  const rec = readingStore.getForItem(item);
  const readValue = doc.createElement("span");
  readValue.className = "zest-info-value zest-info-copyable";
  readValue.textContent = rec
    ? getString("info-reading-value", {
        args: {
          time: formatDuration(rec.total),
          pages: pagesSeen(rec, 1),
          total: rec.pages || 0,
        },
      })
    : getString("info-reading-none");
  const strip = rec && buildHeatStrip(doc, item, rec);
  if (strip) workspace.appendChild(strip);

  /* ---------- status / rating / notes ---------- */
  const stateControls = doc.createElement("div");
  stateControls.className = "zest-info-state";
  const eff = effectiveStatus(item);
  const statusBtn = doc.createElement("button");
  statusBtn.type = "button";
  statusBtn.className = `zest-info-btn zest-info-status${
    eff.source === "auto" ? " zest-status-auto-text" : ""
  }`;
  const statusText =
    eff.source === "none"
      ? getString("info-status-none")
      : eff.source === "auto"
        ? getString("status-auto-label", {
            args: { status: statusLabel(eff.status) },
          })
        : statusLabel(eff.status);
  if (eff.source !== "none")
    statusBtn.appendChild(statusDot(doc, eff.status, eff.source === "auto"));
  statusBtn.appendChild(doc.createTextNode(statusText));
  statusBtn.title = getString("status-set-tip");
  statusBtn.disabled = !editable;
  statusBtn.addEventListener(
    "click",
    guard("info status", () => {
      const win = doc.defaultView as Window | null;
      if (!win) return;
      openStatusMenu({
        win,
        items: [item],
        anchor: statusBtn,
        onDone: () => refreshInfoSections(item.id),
      });
    }),
  );
  stateControls.append(statusBtn, readValue);

  const stars = doc.createElement("span");
  stars.className = editable ? "zest-info-stars" : "zest-info-stars disabled";
  const rating = getRating(item) || 0;
  // same symbols and colour as the Rating column — two places showing the same
  // value must not disagree about what it looks like
  const mark = (getPref("rating.mark") as string) || "★";
  const option = (getPref("rating.option") as string) || mark;
  const starColor = (getPref("rating.color") as string) || "";
  if (starColor) stars.style.setProperty("--zest-star-color", starColor);
  for (let i = 1; i <= 5; i++) {
    const star = doc.createElement("button");
    star.type = "button";
    star.className = `zest-info-star${i <= rating ? " on" : ""}`;
    star.textContent = i <= rating ? mark : option;
    star.disabled = !editable;
    star.setAttribute(
      "aria-label",
      getString("info-rating-set", {
        args: { rating: i === rating ? i - 1 : i },
      }),
    );
    star.setAttribute("aria-pressed", String(i === rating));
    star.addEventListener(
      "click",
      guard("info rating", () => {
        if (!editable) return;
        if (state) state.ratingMessage = "";
        void setRating(item, i === rating ? i - 1 : i)
          .then(() => refreshInfoSections(item.id))
          .catch((e) => {
            ztoolkit.log("[info] rating save failed", e);
            if (
              state &&
              sections.get(body) === state &&
              state.itemID === item.id
            ) {
              state.ratingMessage = getString("info-rating-save-failed");
              if (sectionVisible(body, state, item))
                refreshInfoSections(item.id);
            }
          });
      }),
    );
    stars.appendChild(star);
  }
  stateControls.appendChild(stars);
  workspace.appendChild(stateControls);
  const ratingFeedback = doc.createElement("span");
  ratingFeedback.className = "zest-info-feedback zest-info-rating-feedback";
  ratingFeedback.setAttribute("role", "status");
  ratingFeedback.textContent = state?.ratingMessage || "";
  workspace.appendChild(ratingFeedback);
  const longest = rec ? longestPages(rec.page) : [];
  if (longest.length) {
    const note = doc.createElement("span");
    note.className = "zest-info-feedback zest-info-longest";
    note.textContent = getString("info-reading-longest", {
      args: { pages: longest.map((page) => page + 1).join(", ") },
    });
    workspace.appendChild(note);
  }

  workspace.appendChild(
    lineEditor(context, {
      name: "question",
      label: "reading-question",
      placeholder: "reading-question-hint",
      failed: "reading-question-save-failed",
      value: questionOf(item),
      save: (value) => setQuestion(item, value),
    }),
  );

  workspace.appendChild(buildNotes(context));
  const tools = doc.createElement("div");
  tools.className = "zest-info-tools";
  for (const tool of [buildLocate(context), buildNotesOpen(context)])
    if (tool) tools.appendChild(tool);
  if (tools.childNodes.length) workspace.appendChild(tools);
  const citedBy = buildCitedBy(context);
  if (citedBy) {
    const card = doc.createElement("div");
    card.className = "zest-info-card";
    card.appendChild(citedBy);
    body.appendChild(card);
  }
  restoreEditor(state);
}

/** Up to three pages (0-based, in page order) that held the reader longest. */
export function longestPages(pages: Map<number, number>): number[] {
  const read = [...pages].filter(([page, s]) => page >= 0 && s >= 30);
  // With so few pages read, "longest" would only repeat the strip.
  if (read.length < 4) return [];
  return read
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([page]) => page)
    .sort((a, b) => a - b);
}

/** clickable per-page heat: each segment opens the reader at that page */
function buildHeatStrip(
  doc: Document,
  item: Zotero.Item,
  rec: ReturnType<typeof readingStore.getForItem>,
): HTMLElement | null {
  if (!rec) return null;
  const alphas = heatAlphas(rec, 60);
  if (!alphas.length) return null;
  const wrap = doc.createElement("div");
  wrap.className = "zest-info-heat";
  const rgb = hexToRgb(heatColor()) || [102, 173, 255];
  const opacity = heatOpacity();
  const pages = Math.max(rec.pages || 0, alphas.length);
  alphas.forEach((t, i) => {
    const seg = doc.createElement("button");
    seg.type = "button";
    seg.tabIndex = i === 0 ? 0 : -1;
    seg.className = "zest-info-heat-seg";
    const level = heatLevel(t);
    const alpha = level ? HEAT_LEVELS[level - 1] * opacity : 0;
    if (alpha) {
      seg.style.setProperty(
        "--zest-heat-color",
        `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`,
      );
      seg.style.setProperty("--zest-heat", `${Math.round(22 + t * 78)}%`);
    }
    const pageIndex = Math.round((i / alphas.length) * pages);
    seg.title = getString("info-heat-tip", { args: { page: pageIndex + 1 } });
    seg.setAttribute("aria-label", seg.title);
    seg.addEventListener("keydown", (ev: KeyboardEvent) => {
      const next =
        ev.key === "ArrowRight"
          ? i + 1
          : ev.key === "ArrowLeft"
            ? i - 1
            : ev.key === "Home"
              ? 0
              : ev.key === "End"
                ? alphas.length - 1
                : -1;
      if (next < 0 || next >= alphas.length) return;
      ev.preventDefault();
      const target = wrap.children[next] as HTMLButtonElement;
      for (const child of Array.from(wrap.children))
        (child as HTMLButtonElement).tabIndex = -1;
      target.tabIndex = 0;
      target.focus();
    });
    seg.addEventListener(
      "click",
      guard("info heat jump", () =>
        openAtPage(item, pageIndex, rec.primaryAtt),
      ),
    );
    wrap.appendChild(seg);
  });
  return wrap;
}

async function openAtPage(item: Zotero.Item, pageIndex: number, attKey = "") {
  try {
    // the heat belongs to ONE attachment — open that one, not whichever
    // attachment happens to sort first
    const attachment = recordedAttachment(item, attKey);
    if (!attachment) return;
    await openAttachmentAt(attachment, { pageIndex });
  } catch (e) {
    ztoolkit.log("[info] open at page failed", e);
  }
}
