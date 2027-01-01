/** a press this old was let go outside the window, or over a menu */
const FORGOTTEN = 1000;

export interface Repaint {
  (): void;
  /** nothing waits any more, and nothing listens */
  dispose(): void;
}

/**
 * Between press and release nothing may move, or the click is lost: the
 * repaint this answers with waits until the button is up. It also waits for a
 * character that is being composed, which would be cut off.
 */
export function afterPress(node: Element, paint: () => void): Repaint {
  const doc = node.ownerDocument!;
  const win = doc.defaultView!;
  let pressed = 0;
  let composing: Element | undefined;
  let waiting = false;
  let timer: number | undefined;
  const later = (ms: number) => {
    win.clearTimeout(timer);
    timer = win.setTimeout(run, ms);
  };
  function run() {
    win.clearTimeout(timer);
    timer = undefined;
    const left = pressed + FORGOTTEN - Date.now();
    // a field that went away while it was typed in never says that it is done
    waiting = left > 0 || !!composing?.isConnected;
    if (!waiting) paint();
    else if (left > 0) later(left);
  }
  const on = {
    // only the main button's press has a click after it
    mousedown: (event: Event) => {
      if (!(event as MouseEvent).button) pressed = Date.now();
    },
    compositionstart: (event: Event) => {
      composing = event.target as Element;
    },
    compositionend: () => {
      composing = undefined;
      if (waiting) later(0);
    },
  };
  const released = () => {
    pressed = 0;
    if (waiting) later(0);
  };
  for (const [type, listener] of Object.entries(on))
    node.addEventListener(type, listener, true);
  doc.addEventListener("mouseup", released, true);
  return Object.assign(run, {
    dispose() {
      win.clearTimeout(timer);
      waiting = false;
      for (const [type, listener] of Object.entries(on))
        node.removeEventListener(type, listener, true);
      doc.removeEventListener("mouseup", released, true);
    },
  });
}
