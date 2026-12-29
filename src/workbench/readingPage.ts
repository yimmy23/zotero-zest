import { config } from "../../package.json";
import { remarkOf } from "../columns/remark";
import { recentReading, resumeItem, type ResumeEntry } from "../reading/resume";
import { formatDuration, pagesSeen, readingStore } from "../reading/store";
import { isoDay } from "../reading/statistics";
import { guard } from "../utils/guard";
import { openAttachment, recordedAttachment } from "../utils/items";
import { getString } from "../utils/locale";
import type { WorkbenchContext, WorkbenchPage } from "./page";
import { pageCSS } from "./styles";

/** 在读 / Reading: the papers in progress, each one click from where it stopped. */
export function mountReadingPage(
  win: Window,
  context: WorkbenchContext,
): WorkbenchPage {
  const doc = win.document;
  let active = true;
  let dirty = false;
  let disposed = false;
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    cls = "",
    text = "",
  ) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  };
  const style = el("style");
  style.textContent = pageCSS();
  const root = el("main", "zest-page zest-page-reading");
  doc.body!.append(style, root);
  const status = el("p", "zest-page-status");
  status.setAttribute("role", "status");

  function render() {
    if (disposed) return;
    if (!active) {
      dirty = true;
      return;
    }
    dirty = false;
    const focus = doc.activeElement?.getAttribute("data-focus");
    root.textContent = "";
    status.textContent = "";
    const header = el("header", "zest-page-header");
    const heading = el("div");
    heading.append(
      el("h1", "", getString("workbench-reading")),
      el("p", "zest-page-subtitle", getString("workbench-reading-subtitle")),
    );
    header.append(heading);
    root.append(header);
    const entries = recentReading();
    if (!entries.length) {
      root.append(
        el(
          "p",
          "zest-page-empty",
          getString(
            readingStore.loaded ? "workbench-reading-empty" : "stats-not-ready",
          ),
        ),
      );
      return;
    }
    const list = el("ol", "zest-cards");
    for (const entry of entries) list.append(card(entry));
    root.append(list, status);
    if (focus)
      doc.querySelector<HTMLElement>(`[data-focus="${focus}"]`)?.focus();
  }

  function card({ key, item, title, record }: ResumeEntry) {
    const node = el("li", "zest-card");
    const meta = [
      String(item.getField("firstCreator") || ""),
      String(item.getField("year") || ""),
    ].filter(Boolean);
    node.append(el("div", "zest-card-title", title));
    if (meta.length) node.append(el("div", "zest-card-meta", meta.join(" · ")));
    const remark = remarkOf(item);
    if (remark) node.append(el("p", "zest-card-remark", remark));
    const footer = el("div", "zest-card-footer");
    const seen = pagesSeen(record, 1);
    if (record.pages > 0) {
      const progress = el("progress");
      progress.max = record.pages;
      progress.value = Math.min(seen, record.pages);
      const text = getString("workbench-reading-pages", {
        args: { pages: seen, total: record.pages },
      });
      progress.setAttribute("aria-label", text);
      footer.append(progress, el("span", "", text));
    }
    footer.append(
      el("span", "", formatDuration(record.total)),
      el(
        "span",
        "",
        getString("stats-resume-last", {
          args: { date: isoDay(new Date(record.lastRead * 1000)) },
        }),
      ),
    );
    const actions = el("div", "zest-card-actions");
    actions.append(
      button("stats-resume-locate", "", `locate-${item.id}`, async () => {
        const target = resumeItem(key);
        const pane = (context.host as any).ZoteroPane;
        if (!target || context.host.closed || !pane) return false;
        const done = await pane.selectItem?.(target.id);
        if (done === false) return false;
        context.host.focus();
      }),
      button(
        "workbench-reading-continue",
        "zest-primary-btn",
        `continue-${item.id}`,
        async () => {
          const target = resumeItem(key);
          const attachment =
            target &&
            (target.isAttachment()
              ? target
              : recordedAttachment(target, record.primaryAtt));
          if (!attachment || context.host.closed) return false;
          await openAttachment(attachment);
          context.host.focus();
        },
      ),
    );
    footer.append(actions);
    node.append(footer);
    return node;
  }

  function button(
    id: "stats-resume-locate" | "workbench-reading-continue",
    cls: string,
    focus: string,
    run: () => Promise<boolean | void>,
  ) {
    const node = el("button", `zest-flat-btn ${cls}`.trim(), getString(id));
    node.type = "button";
    node.dataset.focus = focus;
    node.addEventListener(
      "click",
      guard(`workbench ${id}`, async () => {
        if (disposed || node.disabled) return;
        node.disabled = true;
        status.textContent = "";
        let ok = false;
        try {
          ok = (await run()) !== false;
        } catch (e) {
          ztoolkit.log("[workbench] cannot open paper", e);
        }
        if (disposed) return;
        node.disabled = false;
        if (!ok) status.textContent = getString("stats-resume-unavailable");
      }),
    );
    return node;
  }

  const unsubscribe = readingStore.onChange(() => {
    // Samples arrive every few seconds while reading: repaint on return only.
    const first = !root.querySelector(".zest-card");
    dirty = true;
    if (first && readingStore.loaded) render();
  });
  const settle = () => {
    if (dirty) render();
  };
  win.addEventListener("focus", settle);
  let notifierID: string | undefined;
  try {
    notifierID = Zotero.Notifier.registerObserver(
      {
        notify: (event: string) => {
          if (["modify", "trash", "delete"].includes(event)) dirty = true;
        },
      },
      ["item"],
      `${config.addonRef}-workbench-reading`,
    );
  } catch (e) {
    ztoolkit.log("[workbench] item observer unavailable", e);
  }
  render();
  return {
    refresh: render,
    setActive(value) {
      active = value;
      if (active && dirty) render();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      win.removeEventListener("focus", settle);
      if (notifierID) Zotero.Notifier.unregisterObserver(notifierID);
      root.remove();
      style.remove();
    },
  };
}
