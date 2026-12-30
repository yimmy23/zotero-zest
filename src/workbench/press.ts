/** a press this old was let go outside the window, or over a menu */
const FORGOTTEN = 1000;

/**
 * Between press and release nothing may move, or the click is lost: the
 * repaint this answers with waits until the button is up.
 */
export function afterPress(node: HTMLElement, paint: () => void): () => void {
  const doc = node.ownerDocument!;
  const win = doc.defaultView!;
  let pressed = 0;
  let timer: number | undefined;
  const later = (ms: number) => {
    win.clearTimeout(timer);
    timer = win.setTimeout(run, ms);
  };
  function run() {
    win.clearTimeout(timer);
    timer = undefined;
    const left = pressed + FORGOTTEN - Date.now();
    if (left > 0) later(left);
    else paint();
  }
  node.addEventListener(
    "mousedown",
    // only the main button's press has a click after it
    (event: MouseEvent) => {
      if (!event.button) pressed = Date.now();
    },
    true,
  );
  doc.addEventListener(
    "mouseup",
    () => {
      pressed = 0;
      if (timer !== undefined) later(0);
    },
    true,
  );
  return run;
}
