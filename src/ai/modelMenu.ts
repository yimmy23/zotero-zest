import { icon } from "../ui/icons";
import { rove, tabStop } from "../ui/roving";
import { guard } from "../utils/guard";
import { getString } from "../utils/locale";
import { lacksKey, modelsOf, type Model } from "./client";
import {
  isHere,
  KEYED,
  localURL,
  modelOf,
  serviceName,
  SERVICES,
  type Choice,
  type RemoteService,
} from "./service";

/**
 * The services that are set up and their models, as a menu under the button
 * that names the current one. Only when it is opened are they asked what they
 * have; one that doesn't answer shows the model of the settings.
 */

interface Group {
  service: RemoteService;
  models: Model[];
}

/** An account may offer a hundred; the rest can be written in the settings. */
const MOST = 6;
/** what can answer a question in words, without the names of single editions */
const CHATS = /^(gpt-|chatgpt|o\d)/;
const OTHERS =
  /audio|realtime|image|tts|transcribe|search|instruct|codex|\d{4}-\d\d-\d\d$/;

const configured = (service: RemoteService, current: Choice) =>
  modelOf(service) || (current.service === service ? current.model : "");

function groupOf(
  service: RemoteService,
  current: Choice,
  offered: Model[],
): Group {
  const models =
    service === "openai"
      ? offered.filter(({ id }) => CHATS.test(id) && !OTHERS.test(id))
      : offered;
  const some = KEYED[service] ? models.slice(0, MOST) : [...models];
  const own = configured(service, current);
  const known = ({ id }: Model) => id === own || id === `${own}:latest`;
  if (own && !some.some(known))
    some.unshift(models.find(known) ?? { id: own, away: false });
  return { service, models: some };
}

export function openModelMenu(
  button: HTMLButtonElement,
  current: Choice,
  verbs: { choose(choice: Choice): void; settings(): void },
) {
  const doc = button.ownerDocument!;
  const win = doc.defaultView!;
  let menu: HTMLElement | undefined;

  function close(refocus = false) {
    const open = menu;
    if (!open) return;
    menu = undefined;
    doc.removeEventListener("scroll", scrolled, true);
    button.setAttribute("aria-expanded", "false");
    if (refocus) button.focus();
    open.remove();
  }
  const scrolled = (event: Event) => {
    if (!menu?.contains(event.target as Node)) close();
  };

  function item(
    text: string,
    run: () => void,
    { note = "", checked }: { note?: string; checked?: boolean } = {},
  ) {
    const node = doc.createElement("button");
    node.type = "button";
    node.className = "zest-ai-choice";
    node.tabIndex = -1;
    node.setAttribute(
      "role",
      checked === undefined ? "menuitem" : "menuitemradio",
    );
    if (checked !== undefined)
      node.setAttribute("aria-checked", String(checked));
    const name = doc.createElement("span");
    name.textContent = text;
    node.append(icon(doc, "check", 14), name);
    if (note) node.append(remark(note));
    node.addEventListener(
      "click",
      guard("ai model", () => {
        close(true);
        run();
      }),
    );
    node.addEventListener("keydown", (e: Event) => {
      const event = e as KeyboardEvent;
      if (event.key === "Escape" || event.key === "Tab") {
        event.preventDefault();
        event.stopPropagation();
        close(true);
      } else if (rove(event, items(), "y")) event.stopPropagation();
    });
    return node;
  }
  function remark(text: string) {
    const node = doc.createElement("span");
    node.className = "zest-ai-note";
    node.textContent = text;
    return node;
  }
  const items = () => [
    ...menu!.querySelectorAll<HTMLButtonElement>(".zest-ai-choice"),
  ];

  function fill(groups: Group[]) {
    if (!menu) return;
    const held = items().indexOf(doc.activeElement as HTMLButtonElement);
    const name = items()[held]?.textContent;
    menu.textContent = "";
    for (const { service, models } of groups) {
      const box = doc.createElement("div");
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", serviceName(service));
      const head = doc.createElement("p");
      head.textContent = serviceName(service);
      const near = !KEYED[service] && localURL(service as "ollama");
      if (near)
        head.append(
          remark(
            !isHere(near)
              ? new URL(near).host
              : // another computer may do it, and LM Studio doesn't say
                getString(
                  service === "lmstudio" ? "ai-local" : "ai-stays-here",
                ),
          ),
        );
      box.append(
        head,
        ...models.map(({ id, away }) =>
          item(id, () => verbs.choose({ service, model: id }), {
            checked:
              service === current.service &&
              (id === current.model || id === `${current.model}:latest`),
            note: away ? getString("ai-goes-away") : "",
          }),
        ),
      );
      menu.append(box);
    }
    const rest = doc.createElement("div");
    rest.append(
      item(
        getString("ai-elsewhere"),
        () => verbs.choose({ service: "paste", model: "" }),
        { checked: current.service === "paste" },
      ),
      item(getString("ai-settings"), () => verbs.settings()),
    );
    menu.append(rest);
    const all = items();
    const at =
      (held >= 0 && all.find(({ textContent }) => textContent === name)) ||
      all.find((one) => one.getAttribute("aria-checked") === "true") ||
      all[0];
    tabStop(all, at);
    place();
    at.focus();
  }

  /** under the button, or over it where there is more room */
  function place() {
    const from = button.getBoundingClientRect();
    // beside an edge it would be measured narrower than it gets
    Object.assign(menu!.style, { left: "0", maxHeight: "" });
    const size = menu!.getBoundingClientRect();
    const edge = 6;
    const below = win.innerHeight - from.bottom - edge;
    const up = size.height > below && from.top > below;
    const room = (up ? from.top : below) - edge;
    const left = Math.min(from.left, win.innerWidth - size.width - edge);
    Object.assign(menu!.style, {
      left: `${Math.max(edge, left)}px`,
      maxHeight: `${room}px`,
      top: up
        ? `${Math.max(edge, from.top - Math.min(size.height, room) - 4)}px`
        : `${from.bottom + 4}px`,
    });
  }

  async function open() {
    const mine = (menu = doc.createElement("div"));
    mine.className = "zest-ai-menu";
    mine.setAttribute("role", "menu");
    mine.setAttribute("aria-label", getString("ai-model-change"));
    // above everything and cut off by nothing
    mine.setAttribute("popover", "manual");
    button.after(mine);
    mine.showPopover?.();
    button.setAttribute("aria-expanded", "true");
    doc.addEventListener("scroll", scrolled, true);
    // a press that takes the keyboard away would close it before the click
    mine.addEventListener("mousedown", (event: Event) =>
      event.preventDefault(),
    );
    mine.addEventListener("focusout", (event: FocusEvent) => {
      const to = event.relatedTarget as Node | null;
      // drawn again: the keyboard comes back by itself
      if (!filling && !mine.contains(to) && menu === mine) close();
    });
    const services = (
      await Promise.all(
        SERVICES.map(async (service) =>
          service === "paste" || (await lacksKey(service)) ? [] : [service],
        ),
      )
    ).flat();
    const paint = (groups: Group[]) => {
      if (menu !== mine) return;
      filling = true;
      fill(groups.filter(({ models }) => models.length));
      filling = false;
    };
    paint(services.map((service) => groupOf(service, current, [])));
    // all at once: lines that come one by one would move under the pointer
    paint(
      await Promise.all(
        services.map(async (service) =>
          groupOf(service, current, await modelsOf(service).catch(() => [])),
        ),
      ),
    );
  }
  let filling = false;

  // else the press takes the keyboard out of the menu, and the click that
  // should close it opens it again
  button.addEventListener("mousedown", (event) => {
    if (menu) event.preventDefault();
  });
  button.addEventListener(
    "click",
    guard("ai models", () => (menu ? close(true) : open())),
  );
}
