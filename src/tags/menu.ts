import { config } from "../../package.json";
import { runBatch } from "../ui/batch";
import { confirmAction } from "../ui/confirm";
import { HUE_NAMES } from "../ui/hueNames";
import { hueOf, HUES, hueSwatch, SAVED_COLORS } from "../ui/hues";
import { say } from "../ui/say";
import { undoAction } from "../ui/undo";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { getPref } from "../utils/prefs";
import { parseTagRule } from "./match";
import { planTagRenames } from "./rename";
import { copyTagRules, ownRule, setTagRule, shortEmoji } from "./rules";
import type { TagNode } from "./tree";

/**
 * Context menu of a nested-tag row: rename the whole branch, copy its name,
 * colour it, give it an emoji, delete it.
 *
 * Renaming a branch rewrites the prefix of every tag under it. A name that is
 * free can be given back afterwards. Zotero MERGES a tag into one that already
 * has the new name, and nothing takes that apart again, so that is asked first.
 */

/** renaming and deleting say how it went in one place */
const NOTICE = "tags";

export interface TagMenuContext {
  node: TagNode;
  realNames: string[];
  libraryID: number;
  linkSymbol: string;
  screenX: number;
  screenY: number;
  onChanged: () => void;
}

export function showTagContextMenu(win: Window, ctx: TagMenuContext) {
  const doc = win.document;
  const id = `${config.addonRef}-tag-menu`;
  let popup = doc.getElementById(id) as any;
  if (!popup) {
    popup = doc.createXULElement("menupopup");
    popup.id = id;
    (doc.getElementById("mainPopupSet") || doc.documentElement)?.appendChild(
      popup,
    );
  }
  while (popup.firstChild) popup.firstChild.remove();

  const add = (
    label: string,
    run: () => void,
    { into = popup, disabled = false, image = "", checked = false } = {},
  ) => {
    const item = doc.createXULElement("menuitem");
    item.setAttribute("label", label);
    if (image) {
      item.className = "menuitem-iconic";
      item.setAttribute("image", image);
      item.setAttribute("type", "radio");
      if (checked) item.setAttribute("checked", "true");
    }
    if (disabled) item.setAttribute("disabled", "true");
    else item.addEventListener("command", guard("tag menu", run));
    into.appendChild(item);
  };
  const separator = (into = popup) =>
    into.appendChild(doc.createXULElement("menuseparator"));
  const { name, segment } = ctx.node;
  const style = (rule: Parameters<typeof setTagRule>[1]) => {
    setTagRule(name, rule);
    ctx.onChanged();
  };

  add(getString("tags-menu-rename"), () => void renameBranch(win, ctx), {
    disabled: !ctx.realNames.length,
  });
  const colors = doc.createXULElement("menu");
  colors.setAttribute("label", getString("tags-menu-color"));
  const colorPopup = doc.createXULElement("menupopup");
  colors.appendChild(colorPopup);
  const current = hueOf(ownRule(name)?.color);
  for (const hue of HUES)
    add(
      getString(HUE_NAMES[hue]),
      () => style({ color: SAVED_COLORS[hue], textColor: undefined }),
      { into: colorPopup, image: hueSwatch(hue), checked: current === hue },
    );
  separator(colorPopup);
  // only the colour: the branch may carry an emoji as well
  add(
    getString("tags-menu-color-clear"),
    () => style({ color: undefined, textColor: undefined }),
    { into: colorPopup, disabled: !current },
  );
  popup.appendChild(colors);
  add(getString("tags-menu-emoji"), () => void setEmoji(win, ctx));
  separator();
  if (segment !== name)
    add(getString("tags-menu-copy"), () => copy(segment));
  add(getString("tags-menu-copy-full"), () => copy(name));
  separator();
  add(getString("tags-menu-delete"), () => void deleteBranch(win, ctx), {
    disabled: !ctx.realNames.length,
  });

  try {
    popup.openPopupAtScreen(ctx.screenX, ctx.screenY, true);
  } catch (e) {
    ztoolkit.log("[tags] menu failed", e);
  }
}

function copy(text: string) {
  try {
    (Zotero.Utilities.Internal as any).copyTextToClipboard(text);
  } catch (e) {
    ztoolkit.log("[tags] copy failed", e);
  }
}

function ask(win: Window, title: string, label: string, value: string) {
  const out = { value };
  const ok = Services.prompt.prompt(
    win as any,
    title,
    label,
    out,
    null as any,
    { value: false },
  );
  return ok ? out.value : null;
}

export async function renameBranch(win: Window, ctx: TagMenuContext) {
  const names = ctx.realNames;
  if (!names.length) return;
  const next = ask(
    win,
    getString("tags-rename-title"),
    getString("tags-rename-label", { args: { count: names.length } }),
    ctx.node.name,
  );
  if (next === null) return;
  const target = next.trim();
  if (!target || target === ctx.node.name) return;

  // The tree shows DISPLAY names (the #Tags rule strips its prefix: real
  // "#Method/Cohort" is shown as Method ▸ Cohort), while `names` are the real
  // tags. Map each real tag to what the tree shows, rewrite that part, and put
  // the rest of the real tag back — so every tag under the branch keeps its
  // prefix and its suffix.
  const from = ctx.node.name;
  const matcher = parseTagRule(getPref("textTags.match") as string);
  const pairs: Array<[string, string]> = [];
  let unrewritable = 0;
  for (const tag of names) {
    const shown = matcher.test(tag) ?? tag;
    let rewritten: string | null = null;
    if (shown === from) rewritten = target;
    else if (shown.startsWith(from + ctx.linkSymbol))
      rewritten = target + shown.slice(from.length);
    if (rewritten === null) continue;
    const real = tag.endsWith(shown)
      ? tag.slice(0, tag.length - shown.length) + rewritten
      : // a function, because "$&" in a string replacement is a pattern
        tag.replace(shown, () => rewritten);
    if (real !== tag) pairs.push([tag, real]);
    // a multi-capture-group rule can display text that is not a substring of
    // the real tag — such a tag cannot be rewritten mechanically, and
    // dropping it silently made the whole action look broken
    else unrewritable++;
  }
  if (!pairs.length) {
    if (unrewritable)
      say(NOTICE, {
        kind: "error",
        text: getString("tags-rename-skipped", {
          args: { count: unrewritable },
        }),
      });
    return;
  }

  const existing = new Set(
    ((await Zotero.Tags.getAll(ctx.libraryID)) as Array<{ tag: string }>).map(
      (t) => t.tag,
    ),
  );
  let plan: ReturnType<typeof planTagRenames>;
  try {
    plan = planTagRenames(pairs, existing);
  } catch (e) {
    ztoolkit.log("[tags] rename plan rejected", e);
    say(NOTICE, { kind: "error", text: getString("tags-rename-invalid") });
    return;
  }
  const { ordered, merges } = plan;
  if (
    merges &&
    !confirmAction(
      win,
      getString("tags-rename-merge-title"),
      getString("tags-rename-confirm-merge", { args: { merges } }),
      getString("tags-rename-merge-button"),
    )
  )
    return;

  const renamed: Array<[string, string]> = [];
  const undo = {
    async undo() {
      for (const [oldName, newName] of renamed.splice(0).reverse())
        if (Zotero.Tags.getID(newName))
          await Zotero.Tags.rename(ctx.libraryID, newName, oldName);
      ctx.onChanged();
    },
  };
  await runBatch(
    NOTICE,
    ordered,
    async ([oldName, newName]) => {
      // the menu context is a snapshot; a sync or another client may have
      // removed the tag while the dialog was open
      if (!Zotero.Tags.getID(oldName)) return;
      await Zotero.Tags.rename(ctx.libraryID, oldName, newName);
      renamed.push([oldName, newName]);
    },
    {
      busy: getString("tags-rename-busy"),
      stopOnError: true,
      done: ({ fail, stopped }) => {
        const whole = !fail && !stopped;
        if (whole) copyTagRules(from, target, ctx.linkSymbol);
        return {
          kind: fail ? "error" : "done",
          text: whole
            ? getString("tags-rename-done", {
                args: { count: renamed.length, skipped: unrewritable },
              })
            : getString("tags-rename-failed", {
                args: { count: renamed.length },
              }),
          timeout: 12_000,
          action:
            renamed.length && !merges ? undoAction(NOTICE, undo) : undefined,
        };
      },
    },
  );
  ctx.onChanged();
}

async function deleteBranch(win: Window, ctx: TagMenuContext) {
  const names = ctx.realNames;
  if (
    !names.length ||
    !confirmAction(
      win,
      getString("tags-delete-title", { args: { count: names.length } }),
      getString("tags-delete-text", { args: { path: ctx.node.name } }),
      getString("tags-delete-button"),
    )
  )
    return;
  await runBatch(
    NOTICE,
    names,
    async (tag) => {
      const tagID = Zotero.Tags.getID(tag) as number | false;
      if (tagID)
        await (Zotero.Tags as any).removeFromLibrary(ctx.libraryID, [tagID]);
    },
    {
      busy: getString("tags-delete-busy"),
      done: ({ ok, fail }) => ({
        kind: fail ? "error" : "done",
        text: fail
          ? getString("tags-delete-failed", { args: { count: fail } })
          : getString("tags-delete-done", { args: { count: ok } }),
        timeout: 6000,
      }),
    },
  );
  ctx.onChanged();
}

async function setEmoji(win: Window, ctx: TagMenuContext) {
  const current = ownRule(ctx.node.name)?.emoji || "";
  const next = ask(
    win,
    getString("tags-emoji-title"),
    getString("tags-emoji-label"),
    current,
  );
  if (next === null) return;
  const emoji = shortEmoji(next);
  setTagRule(ctx.node.name, { emoji: emoji || undefined });
  ctx.onChanged();
}
