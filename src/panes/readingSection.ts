import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { guard } from "../utils/guard";
import { aiEnabled } from "../ai/service";
import { getRating, setRating } from "../columns/rating";
import { durationText } from "../reading/duration";
import { heatBuckets, UNREAD, type HeatBucket } from "../reading/heat";
import { questionOf, setQuestion } from "../reading/notes";
import { effectiveStatus, statusLabel } from "../reading/status";
import { openStatusMenu } from "../reading/statusMenu";
import { pagesSeen, readingStore, type ItemReading } from "../reading/store";
import { chosenHue } from "../ui/accent";
import { setHue } from "../ui/hues";
import { statusDot } from "../ui/marks";
import { rove, tabStop } from "../ui/roving";
import {
  hasReadableAttachment,
  lastPageOf,
  openAttachment,
  openAttachmentAt,
  recordedAttachment,
} from "../utils/items";
import { buildLocate, pressLocate } from "./aiReading";
import { lineEditor, restoreEditor } from "./lineEditor";
import { buildNotes, notesOpen, openNotes } from "./notesForm";
import {
  refreshInfoSections,
  registerPane,
  sections,
  sectionVisible,
  type PaneContext,
} from "./paneState";

/**
 * 阅读 / Reading: where am I with this paper. Reading time by page, read
 * status, rating, the question it is read for and what was kept of it. Time
 * comes from zest.sqlite; the rest are the user's own Extra lines and tags.
 */

export function registerReadingSection() {
  registerPane({
    paneID: "reading",
    l10n: "reading-section",
    icon: "book",
    actions: [
      {
        id: "resume",
        icon: "open",
        label: "reading-action-resume",
        shown: ({ item, reader }) => !reader && hasReadableAttachment(item),
        run: async ({ item }) => {
          const attachment = recordedAttachment(
            item,
            readingStore.getForItem(item)?.primaryAtt,
          );
          if (attachment) await openAttachment(attachment);
        },
      },
      {
        id: "locate",
        icon: "ai",
        label: "reading-action-locate",
        shown: ({ item }) => aiEnabled() && hasReadableAttachment(item),
        run: ({ item }) => pressLocate(item),
      },
      {
        id: "notes",
        icon: "note",
        label: "reading-action-notes",
        shown: ({ item, editable }) => editable && !notesOpen(item.id),
        run: openNotes,
      },
    ],
    render,
  });
}

function render(context: PaneContext): string {
  const { doc, body, item, state } = context;
  const rec = readingStore.getForItem(item) || undefined;
  const heat = rec && buildHeat(context, rec);
  if (heat) body.appendChild(heat);

  const line = doc.createElement("div");
  line.className = "zest-info-state";
  const progress = doc.createElement("span");
  progress.className = "zest-info-value zest-info-copyable";
  progress.textContent = progressText(rec);
  line.append(buildStatus(context, rec), progress, buildStars(context));
  body.appendChild(line);
  const feedback = doc.createElement("span");
  feedback.className = "zest-info-feedback zest-info-rating-feedback";
  feedback.setAttribute("role", "status");
  feedback.textContent = state?.ratingMessage || "";
  body.appendChild(feedback);

  const kept = doc.createElement("div");
  kept.className = "zest-info-kept";
  kept.append(
    lineEditor(context, {
      name: "question",
      label: "reading-question",
      placeholder: "reading-question-hint",
      failed: "reading-question-save-failed",
      value: questionOf(item),
      save: (value) => setQuestion(item, value),
    }),
    buildNotes(context),
  );
  body.appendChild(kept);
  const found = buildLocate(context);
  if (found) body.appendChild(found);
  restoreEditor(state);
  const { status } = effectiveStatus(item);
  return [status && statusLabel(status), rec && progressText(rec)]
    .filter(Boolean)
    .join(" · ");
}

/** "15/22 pages · 48 min" */
export function progressText(rec: ItemReading | undefined): string {
  if (!rec) return getString("info-reading-none");
  const time = durationText(rec.total);
  const pages = pagesSeen(rec, 1);
  if (!pages) return time;
  return rec.pages
    ? getString("info-reading-value", {
        args: { time, pages, total: rec.pages },
      })
    : getString("info-reading-pages", { args: { time, pages } });
}

function buildStatus(
  { doc, item, editable }: PaneContext,
  rec: ItemReading | undefined,
): HTMLElement {
  const { status, source } = effectiveStatus(item);
  const button = doc.createElement("button");
  button.type = "button";
  button.className = `zest-btn zest-info-status${
    source === "auto" ? " zest-status-auto-text" : ""
  }`;
  const name = doc.createElement("span");
  name.textContent = status
    ? statusLabel(status)
    : getString("info-status-none");
  button.append(statusDot(doc, status, rec), name);
  button.title =
    source === "auto"
      ? getString("status-auto-tip", { args: { status: statusLabel(status) } })
      : getString("status-set-tip");
  button.setAttribute("aria-haspopup", "menu");
  button.disabled = !editable;
  button.addEventListener(
    "click",
    guard("info status", () => {
      const win = doc.defaultView as Window | null;
      if (!win) return;
      openStatusMenu({
        win,
        items: [item],
        anchor: button,
        onDone: () => refreshInfoSections(item.id),
      });
    }),
  );
  return button;
}

/** The symbols and colour of the Rating column: one value, one look. */
function buildStars({
  doc,
  body,
  item,
  state,
  editable,
}: PaneContext): HTMLElement {
  const stars = doc.createElement("span");
  stars.className = editable ? "zest-info-stars" : "zest-info-stars disabled";
  setHue(stars, chosenHue("rating.color"));
  const rating = getRating(item) || 0;
  const mark = (getPref("rating.mark") as string) || "★";
  const option = (getPref("rating.option") as string) || mark;
  for (let i = 1; i <= 5; i++) {
    const star = doc.createElement("button");
    star.type = "button";
    star.className = `zest-info-star${i <= rating ? " on" : ""}`;
    star.textContent = i <= rating ? mark : option;
    star.disabled = !editable;
    star.title =
      i === rating
        ? getString("info-rating-clear")
        : getString("info-rating-set", { args: { rating: i } });
    star.setAttribute("aria-label", star.title);
    star.setAttribute("aria-pressed", String(i === rating));
    star.addEventListener(
      "click",
      guard("info rating", () => {
        if (!editable) return;
        if (state) state.ratingMessage = "";
        void setRating(item, i === rating ? 0 : i)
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
  return stars;
}

/* ------------------------------------------------------------------ */
/* page heat                                                           */

/** wide enough to hit in a narrow pane; most papers get a bar per page */
const BARS = 40;

/** Reading time by page. A bar opens the pages it stands for. */
function buildHeat(
  { doc, item }: PaneContext,
  rec: ItemReading,
): HTMLElement | null {
  const buckets = heatBuckets(rec, BARS);
  if (!buckets.length) return null;
  const wrap = doc.createElement("div");
  wrap.className = "zest-info-heat";
  wrap.setAttribute("role", "group");
  wrap.setAttribute("aria-label", getString("info-heat-label"));
  setHue(wrap, chosenHue("heat.color"));
  const attachment = recordedAttachment(item, rec.primaryAtt);
  const last = attachment && lastPageOf(attachment);
  let start: HTMLButtonElement | undefined;
  const bars = buckets.map((bucket) => {
    const here = last !== undefined && last >= bucket.from && last <= bucket.to;
    const bar = doc.createElement("button");
    bar.type = "button";
    bar.className = "zest-info-heat-seg";
    if (here) bar.classList.add("zest-heat-last");
    if (bucket.heat > UNREAD) {
      bar.classList.add("zest-heat-read");
      bar.style.setProperty(
        "--zest-heat",
        `${Math.round(18 + bucket.heat * 82)}%`,
      );
    }
    bar.title = describe(bucket, here);
    bar.setAttribute("aria-label", bar.title);
    bar.addEventListener("keydown", (event) => rove(event, bars, "x"));
    bar.addEventListener(
      "click",
      guard("info heat jump", async () => {
        // the heat belongs to ONE attachment: open that one, not whichever
        // attachment happens to sort first
        if (attachment)
          await openAttachmentAt(attachment, { pageIndex: bucket.from });
      }),
    );
    if (here) start = bar;
    return bar;
  });
  tabStop(bars, start ?? bars[0]);
  wrap.append(...bars);
  return wrap;
}

/** "Pages 4–6 · 6 min" */
function describe({ from, to, seconds, heat }: HeatBucket, here: boolean) {
  return [
    from === to
      ? getString("info-heat-page", { args: { page: from + 1 } })
      : getString("info-heat-pages", { args: { from: from + 1, to: to + 1 } }),
    heat > UNREAD ? durationText(seconds) : getString("info-heat-unread"),
    here && getString("info-heat-last"),
  ]
    .filter(Boolean)
    .join(" · ");
}
