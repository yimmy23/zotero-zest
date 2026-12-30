/**
 * Asked only before something that can't be taken back. The button says what it
 * does; Cancel is the other one, and Escape.
 */
export function confirmAction(
  win: Window | null,
  title: string,
  message: string,
  button: string,
): boolean {
  const prompt = Services.prompt as any;
  const flags =
    prompt.BUTTON_POS_0 * prompt.BUTTON_TITLE_IS_STRING +
    prompt.BUTTON_POS_1 * prompt.BUTTON_TITLE_CANCEL;
  return (
    prompt.confirmEx(
      win,
      title,
      message,
      flags,
      button,
      null,
      null,
      null,
      {},
    ) === 0
  );
}
