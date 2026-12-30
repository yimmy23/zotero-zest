/**
 * A set of controls with one tab stop: the arrow keys, Home and End move
 * between them. Answers with the control that got focus.
 */
export function rove<T extends HTMLElement>(
  event: KeyboardEvent,
  controls: T[],
  axis: "x" | "y",
): T | undefined {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  const at = controls.indexOf(event.currentTarget as T);
  const [back, on] =
    axis === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
  const next =
    event.key === on
      ? at + 1
      : event.key === back
        ? at - 1
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? controls.length - 1
            : -1;
  const target = at < 0 ? undefined : controls[next];
  if (!target) return;
  event.preventDefault();
  tabStop(controls, target);
  target.focus();
  return target;
}

/** Make one control the way into the set. */
export function tabStop<T extends HTMLElement>(
  controls: T[],
  target: T | undefined,
) {
  for (const control of controls)
    control.tabIndex = control === target ? 0 : -1;
}
