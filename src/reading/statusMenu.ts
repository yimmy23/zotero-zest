import { setStatusForAll } from "../modules/bulk";
import { statusSwatch } from "../ui/marks";
import { openPopup, type PopupPlace } from "../ui/popup";
import { getString } from "../utils/locale";
import {
  READ_STATUSES,
  effectiveStatus,
  getReadStatus,
  statusLabel,
} from "./status";

/**
 * The one status picker every surface opens: the Status column dot, the
 * item-pane section and the workbench. A header says what the status is now
 * and where it came from; the last line hands the paper back to what its
 * reading record says.
 */
export function openStatusMenu(
  win: Window,
  /** more than one: the current selection */
  chosen: Zotero.Item[],
  at: PopupPlace,
  /** called after a status was written or cleared */
  done?: () => void,
): boolean {
  const items = chosen.filter(
    (item) => item instanceof Zotero.Item && item.isRegularItem(),
  );
  if (!items.length) return false;
  const editable = items.some((item) => item.isEditable());
  const now = items.length === 1 ? effectiveStatus(items[0]).status : "";
  const set = (status: string | null) => () =>
    setStatusForAll(items, status).then(() => done?.());
  return openPopup(
    win,
    [
      { label: headerText(items), disabled: true },
      ...READ_STATUSES.map((status) => ({
        label: statusLabel(status),
        image: statusSwatch(status),
        type: "radio" as const,
        checked: status === now,
        disabled: !editable,
        run: set(status),
      })),
      "separator",
      {
        label: getString("status-menu-clear", "label"),
        disabled: !editable || !items.some((item) => getReadStatus(item)),
        run: set(null),
      },
    ],
    at,
  );
}

function headerText(items: Zotero.Item[]): string {
  if (items.length !== 1)
    return getString("status-menu-header-many", {
      args: { count: items.length },
    });
  const { status, source } = effectiveStatus(items[0]);
  if (source === "none") return getString("status-menu-header-none");
  return getString(
    source === "auto"
      ? "status-menu-header-auto"
      : "status-menu-header-manual",
    { args: { status: statusLabel(status) } },
  );
}
