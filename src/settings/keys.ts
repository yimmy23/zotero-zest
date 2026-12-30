import {
  getSecret,
  secretClearPending,
  secretIsInPrefs,
  setSecret,
  type SecretName,
} from "../core/secrets";
import { getString } from "../utils/locale";
import type { Form } from "./form";

/** what a service makes of a key */
export type KeyAnswer = "works" | "refused" | "busy" | "network";

export interface KeyOptions {
  /** what it is for and where to get one */
  note: string;
  /** another key was stored, or this one removed */
  changed?(): void;
  check?(key: string): Promise<KeyAnswer>;
  /** hears whether there is a key, now and after every change */
  known?(stored: boolean): void;
}

/** stands for a stored key, which itself never gets into the window */
const MASK = "••••••••";

/**
 * A key that can be replaced, but not read. A stored one shows as a row of
 * bullets. Going into the field empties it for another key; leaving it as it
 * was brings the bullets back. Only what was typed, or emptied on purpose, is
 * saved. Whether there is a key is also said in words. A key that can't be
 * saved stays in the field for another try.
 */
export function keyField(form: Form, name: SecretName, options: KeyOptions) {
  const { el, item, button, hint } = form;
  const { note, changed, check, known } = options;
  const input = el("input", "zest-field");
  input.autocomplete = "off";
  input.spellcheck = false;
  let stored = false;
  let editing = false;
  let typed = false;

  const status = hint();
  status.setAttribute("role", "status");
  const tell = (text: string, wrong = false) => {
    status.textContent = text;
    status.classList.toggle("zest-set-wrong", wrong);
  };

  const rest = () => {
    input.type = "text";
    input.value = stored ? MASK : "";
    editing = typed = false;
    save.disabled = !secretClearPending(name);
  };
  const edit = () => {
    if (editing) return;
    input.type = "password";
    input.value = "";
    editing = true;
  };
  const refresh = async (keepTyped = false) => {
    stored = !!(await getSecret(name));
    if (!keepTyped) rest();
    if (test) test.disabled = !stored;
    known?.(stored);
    if (secretClearPending(name)) tell(getString("set-key-pending"), true);
    else if (secretIsInPrefs(name)) tell(getString("set-key-plain"), true);
    else tell(stored ? getString("set-key-stored") : "");
  };

  const save = button(getString("set-key-save"), "save key", async () => {
    // an untouched field asks for nothing, unless a key is still to be removed
    if (!typed && !secretClearPending(name)) return;
    const outcome = await setSecret(name, typed ? input.value : "");
    if (outcome === "unsaved") {
      await refresh(true);
      return tell(getString("set-key-unsaved"), true);
    }
    changed?.();
    await refresh();
    if (outcome === "saved") test?.focus();
    if (outcome !== "clear-pending") tell(getString(`set-key-${outcome}`));
  });
  const test =
    check &&
    button(getString("set-key-check"), "check key", async () => {
      const key = await getSecret(name);
      if (!key) return tell(getString("set-key-none"));
      tell(getString("set-key-checking"));
      const answer = await check(key).catch((e): KeyAnswer => {
        ztoolkit.log("[settings] key check failed", e);
        return "network";
      });
      tell(getString(`set-key-${answer}`), answer !== "works");
    });

  input.addEventListener("focus", edit);
  // the field can have the keyboard already when the bullets come back
  input.addEventListener("click", edit);
  input.addEventListener("input", () => {
    if (!editing) {
      // a key was dropped between the bullets
      const dropped = input.value.replaceAll(MASK[0], "");
      edit();
      input.value = dropped;
    }
    typed = true;
    save.disabled = false;
  });
  input.addEventListener("blur", () => {
    // going into the field by accident must not read as "remove my key"
    if (!typed) rest();
  });
  input.addEventListener("keydown", (event) => {
    const { key } = event as KeyboardEvent;
    if (key === "Enter" && typed) {
      event.preventDefault();
      // out of the field, which is about to show bullets again
      save.focus();
      save.click();
    } else if (key === "Escape" && editing) {
      event.preventDefault();
      event.stopPropagation();
      typed = false;
      input.blur();
    }
  });

  const node = item(getString("set-key"), input, { note });
  input.after(save, ...(test ? [test] : []));
  node.append(status);
  void refresh();
  return node;
}
