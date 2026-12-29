import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { guard } from "../utils/guard";
import { readingStore, formatDuration, pagesSeen } from "../reading/store";
import { heatAlphas, heatLevel, hexToRgb } from "../reading/heat";
import { heatColor, heatOpacity } from "../columns/reading";
import { HEAT_LEVELS } from "../ui/palette";
import { effectiveStatus, statusLabel } from "../reading/status";
import { openStatusMenu } from "../reading/statusMenu";
import { getRating, setRating } from "../columns/rating";
import { remarkOf, setRemark } from "../columns/remark";
import {
  itemIsEditable,
  openAttachmentAt,
  recordedAttachment,
} from "../utils/items";
import {
  refreshInfoSections,
  registerPane,
  row,
  sections,
  sectionVisible,
  type PaneContext,
} from "./paneState";

/**
 * 阅读 / Reading: where am I with this paper. Reading time with the clickable
 * per-page heat, read status, rating and the remark. Reading time comes from
 * zest.sqlite; status, rating and remark are the user's own Extra lines.
 */

export function registerReadingSection() {
  registerPane({
    paneID: "reading",
    l10n: "reading-section",
    icon: "reading-stats",
    render,
  });
}

function render({ doc, body, item, state, editable }: PaneContext) {
  const selection = state?.remarkSelection;
  const workspace = doc.createElement("div");
  workspace.className = "zest-info-card zest-info-workspace";
  body.appendChild(workspace);

  /* ---------- reading ---------- */
  const rec = readingStore.getForItem(item);
  const readRow = row(doc, getString("info-reading"));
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
  readRow.appendChild(readValue);
  workspace.appendChild(readRow);

  if (rec) {
    const strip = buildHeatStrip(doc, item, rec);
    if (strip) workspace.appendChild(strip);
  }

  /* ---------- status / rating / remark ---------- */
  const stateRow = row(doc, getString("info-status"));
  const stateControls = doc.createElement("div");
  stateControls.className = "zest-info-value zest-info-controls";
  const eff = effectiveStatus(item);
  const statusBtn = doc.createElement("button");
  statusBtn.type = "button";
  statusBtn.className = `zest-info-btn zest-info-status${
    eff.source === "auto" ? " zest-status-auto-text" : ""
  }`;
  statusBtn.textContent =
    eff.source === "none"
      ? getString("info-status-none")
      : eff.source === "auto"
        ? getString("status-auto-label", {
            args: { status: statusLabel(eff.status) },
          })
        : statusLabel(eff.status);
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
  stateControls.appendChild(statusBtn);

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
  stateRow.appendChild(stateControls);
  workspace.appendChild(stateRow);
  const ratingFeedback = doc.createElement("span");
  ratingFeedback.className = "zest-info-feedback";
  ratingFeedback.setAttribute("role", "status");
  ratingFeedback.textContent = state?.ratingMessage || "";
  workspace.appendChild(ratingFeedback);

  const remarkRow = row(doc, getString("column-remark"));
  const input = doc.createElement("textarea");
  input.className = "zest-info-input";
  input.rows = 2;
  input.value = state?.remarkDraft ?? remarkOf(item);
  input.placeholder = getString("remark-prompt");
  input.setAttribute("aria-label", getString("column-remark"));
  input.disabled = !editable;
  if (state) state.remarkEditor = input;
  const draftCurrent = () =>
    !!state && sections.get(body) === state && state.itemID === item.id;
  input.addEventListener("input", () => {
    if (draftCurrent()) {
      state!.remarkDraft = input.value;
      state!.remarkMessage = "";
      remarkFeedback.textContent = "";
    }
  });
  const remarkFeedback = doc.createElement("span");
  remarkFeedback.className = "zest-info-feedback zest-info-remark-feedback";
  remarkFeedback.setAttribute("role", "status");
  remarkFeedback.textContent = state?.remarkMessage || "";
  input.addEventListener(
    "change",
    guard("info remark", async () => {
      if (!editable || !itemIsEditable(item) || !draftCurrent()) return;
      // The editor wraps visually, but Remark remains one owned Extra line.
      input.value = input.value.replace(/\r\n?|\n/g, " ");
      const value = input.value;
      state!.remarkDraft = value;
      try {
        await setRemark(item, value);
        if (draftCurrent() && state!.remarkDraft === value) {
          state!.remarkDraft = undefined;
          state!.remarkMessage = "";
          remarkFeedback.textContent = "";
        }
      } catch (e) {
        ztoolkit.log("[info] remark save failed", e);
        if (draftCurrent() && state!.remarkDraft === value) {
          state!.remarkMessage = getString("info-remark-save-failed");
          remarkFeedback.textContent = state!.remarkMessage;
          if (sectionVisible(body, state!, item)) refreshInfoSections(item.id);
        }
      }
    }),
  );
  remarkRow.appendChild(input);
  remarkRow.appendChild(remarkFeedback);
  workspace.appendChild(remarkRow);
  if (selection) {
    input.focus?.({ preventScroll: true });
    const [start, end, direction] = selection;
    input.setSelectionRange?.(start, end, direction ?? undefined);
  }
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
    seg.style.backgroundColor = alpha
      ? `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`
      : "transparent";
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
