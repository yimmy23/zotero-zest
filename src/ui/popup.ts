import { guard } from "../utils/guard";

/**
 * Native menus built when they are asked for, so ticks and labels are always
 * current. They look and work the same in Zotero's windows and in ours.
 */
export interface MenuLine {
  label: string;
  /** a picture that brings its own colours */
  image?: string;
  type?: "checkbox" | "radio";
  checked?: boolean;
  disabled?: boolean;
  /** does the same without the menu; only shown */
  key?: string;
  run?(): unknown;
  /** opens to the side */
  menu?: MenuLines;
}
export type MenuLines = Array<MenuLine | "separator">;

/** Replace what a popup holds. A line between two groups needs both of them. */
export function fillPopup(popup: Element, lines: MenuLines) {
  const doc = popup.ownerDocument!;
  popup.textContent = "";
  let separate = false;
  for (const line of lines) {
    if (line === "separator") {
      separate = !!popup.lastChild;
      continue;
    }
    if (separate) popup.appendChild(doc.createXULElement("menuseparator"));
    separate = false;
    const { label, image, type, checked, disabled, key, run, menu } = line;
    const item = doc.createXULElement(menu ? "menu" : "menuitem");
    item.setAttribute("label", label);
    if (image) {
      item.className = menu ? "menu-iconic" : "menuitem-iconic";
      item.setAttribute("image", image);
    }
    if (type) item.setAttribute("type", type);
    if (checked) item.setAttribute("checked", "true");
    if (disabled) item.setAttribute("disabled", "true");
    if (key) item.setAttribute("acceltext", key);
    if (run) item.addEventListener("command", guard("zest menu", run));
    if (menu) {
      const inner = doc.createXULElement("menupopup");
      fillPopup(inner, menu);
      item.appendChild(inner);
    }
    popup.appendChild(item);
  }
}

const POPUPSET_ID = "zest-popupset";

export type PopupPlace =
  | { anchor: Element; position?: string; x?: number; y?: number }
  | { screenX: number; screenY: number };

/** Show a menu once. It is gone as soon as it closes. */
export function openPopup(
  win: Window,
  lines: MenuLines,
  at: PopupPlace,
): boolean {
  const doc = win.document;
  let popup: any;
  try {
    let set = doc.getElementById(POPUPSET_ID);
    if (!set) {
      set = doc.createXULElement("popupset") as unknown as HTMLElement;
      set.id = POPUPSET_ID;
      doc.documentElement!.appendChild(set);
    }
    popup = doc.createXULElement("menupopup");
    popup.addEventListener("popuphidden", (event: Event) => {
      // a menu to the side says the same when it closes
      if (event.target === popup) popup.remove();
    });
    fillPopup(popup, lines);
    set.appendChild(popup);
    if ("anchor" in at)
      popup.openPopup(
        at.anchor,
        at.position ?? "after_start",
        at.x ?? 0,
        at.y ?? 0,
        false,
        false,
      );
    else popup.openPopupAtScreen(at.screenX + 1, at.screenY + 1, true);
    return true;
  } catch (e) {
    ztoolkit.log("[menu] popup failed", e);
    popup?.remove();
    return false;
  }
}

/** The window or the plugin is going away. */
export function removePopups(win: Window) {
  try {
    win.document.getElementById(POPUPSET_ID)?.remove();
  } catch {
    // window closing
  }
}
