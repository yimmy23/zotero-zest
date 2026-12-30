import { STATUS_SLUG } from "../reading/status";

/** Marks that look the same in the item list, the item pane and the workbench. */

/** Hollow, half and full: how far along. Faded: read from the data, not set. */
export function statusDot(
  doc: Document,
  status: string,
  auto: boolean,
): HTMLElement {
  const dot = doc.createElement("span");
  dot.className = `zest-status-dot zest-status-${
    STATUS_SLUG[status] || (status ? "custom" : "none")
  }${auto ? " zest-status-auto" : ""}`;
  return dot;
}

export const MARKS_CSS = `
    .zest-status-dot { flex: 0 0 auto; display: inline-block; box-sizing: border-box; width: 9px; height: 9px; border-radius: 50%; border: 1.5px solid var(--fill-quinary); }
    .zest-status-dot.zest-status-new { border-color: var(--fill-tertiary); }
    .zest-status-dot.zest-status-to-read { border-color: var(--zest-accent); }
    .zest-status-dot.zest-status-in-progress { border-color: var(--zest-accent); background-image: linear-gradient(90deg, var(--zest-accent) 50%, transparent 50%); }
    .zest-status-dot.zest-status-read { border-color: var(--zest-accent); background-color: var(--zest-accent); }
    .zest-status-dot.zest-status-not-reading { border-color: var(--fill-tertiary); border-style: dashed; }
    .zest-status-dot.zest-status-custom { border-color: var(--accent-yellow); background-color: var(--accent-yellow); }
    .zest-status-dot.zest-status-auto { opacity: .6; }
    .zest-badge {
      display: inline-block; padding: 0 5px; border-radius: 4px; line-height: 1.45;
      font-size: calc(var(--zotero-font-size, 13px) * .9); white-space: nowrap;
      background-color: var(--fill-quinary); color: var(--fill-primary);
    }
    .zest-badge.zest-readable-text {
      color: var(--fill-primary); background-color: var(--material-background);
      background-color: color-mix(in srgb, rgb(var(--zest-badge-rgb)) calc(var(--zest-badge-opacity, .16) * 100%), var(--material-background));
    }
`;
