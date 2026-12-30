/** a press this old was let go outside the window */
const FORGOTTEN = 1000;

/**
 * Between press and release nothing may move, or the click is lost: the
 * repaint this answers with waits until the button is up.
 */
export function afterPress(node: HTMLElement, paint: () => void): () => void {
  const doc = node.ownerDocument!;
  let pressed = 0;
  let waiting = false;
  const run = () => {
    waiting = Date.now() - pressed < FORGOTTEN;
    if (!waiting) paint();
  };
  node.addEventListener("mousedown", () => (pressed = Date.now()), true);
  doc.addEventListener(
    "mouseup",
    () => {
      pressed = 0;
      if (waiting) doc.defaultView?.setTimeout(run);
    },
    true,
  );
  return run;
}
