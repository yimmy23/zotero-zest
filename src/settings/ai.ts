import type { FluentMessageId } from "../../typings/i10n";
import { cancelSignIn, chatgptAccount, signIn, signOut } from "../ai/chatgpt";
import { AIError, listModels } from "../ai/client";
import {
  currentService,
  isLocal,
  KEYED,
  modelOf,
  SERVICE_LABELS,
  SERVICES,
  type RemoteService,
  type Service,
} from "../ai/service";
import { openPopup } from "../ui/popup";
import { getString } from "../utils/locale";
import { setPref } from "../utils/prefs";
import type { Form } from "./form";
import { keyField } from "./keys";

/** AI help: whether, through which service, and what each task would send. */
export function aiRows(form: Form): HTMLElement[] {
  const { row, select } = form;
  return [
    row({
      pref: "ai.enable",
      name: getString("set-ai"),
      about: getString("set-ai-about"),
    }),
    row({
      name: getString("set-ai-service"),
      main: select<Service>({
        label: getString("set-ai-service"),
        prefs: ["ai.service"],
        options: () =>
          SERVICES.map((id) => [id, getString(SERVICE_LABELS[id])] as const),
        get: currentService,
        set: (value) => setPref("ai.service", value),
      }),
      details: services(form),
      open: true,
    }),
    row({
      name: getString("set-ai-sends"),
      about: getString("set-ai-sends-about"),
    }),
  ];
}

/** One block for each service; only that of the chosen one is there to see. */
function services(form: Form) {
  const blocks = SERVICES.map((service) => {
    const node = form.el("div", "zest-set-service");
    node.append(
      ...(service === "paste"
        ? [form.hint(getString("set-ai-paste-hint"))]
        : connection(form, service)),
    );
    return node;
  });
  form.watch(["ai.service"], () => {
    const chosen = currentService();
    blocks.forEach((node, index) => {
      // Zotero's settings search passes over what is hidden in this spelling
      if (SERVICES[index] === chosen) node.removeAttribute("hidden");
      else node.setAttribute("hidden", "true");
    });
  });
  return blocks;
}

function connection(form: Form, service: RemoteService): HTMLElement[] {
  const { win, item, text, button, buttons } = form;
  const { status, tell } = statusLine(form);
  /** Asks for the list of models: that proves key and address, and is free. */
  const look = async () => {
    tell(getString("set-ai-checking"));
    try {
      const models = await listModels(service);
      const model = modelOf(service);
      const known =
        !model || models.includes(model) || models.includes(`${model}:latest`);
      if (!models.length) tell(getString("set-ai-no-models"), true);
      else if (!known)
        tell(getString("set-ai-wrong-model", { args: { model } }), true);
      else tell(getString("set-ai-works"));
      return models;
    } catch (e) {
      tell(failure(e), true);
      return [];
    }
  };
  const model = text(`ai.model.${service}`, getString("set-ai-model-first"));
  const pick = button(getString("set-ai-pick"), "choose model", async () => {
    const models = await look();
    if (!models.length || !pick.isConnected) return;
    openPopup(
      win,
      models.map((id) => ({
        label: id,
        type: "radio" as const,
        checked: id === modelOf(service),
        run: () => {
          setPref(`ai.model.${service}`, id);
          tell(getString("set-ai-works"));
        },
      })),
      { anchor: pick },
    );
  });
  pick.setAttribute("aria-haspopup", "menu");
  const modelLine = item(getString("set-ai-model"), model);
  model.after(pick);
  const secret = KEYED[service];
  const first = secret
    ? keyField(form, secret, {
        note: getString(`set-ai-${secret}-hint` as FluentMessageId),
      })
    : isLocal(service)
      ? item(
          getString("set-ai-address"),
          text(`ai.url.${service as "ollama" | "lmstudio"}`),
          { note: getString("set-ai-local-hint") },
        )
      : account(form);
  return [
    first,
    modelLine,
    buttons(button(getString("set-ai-check"), "check connection", look)),
    status,
  ];
}

function statusLine({ hint }: Form) {
  const status = hint();
  status.setAttribute("role", "status");
  return {
    status,
    tell(text: string, wrong = false) {
      status.textContent = text;
      status.classList.toggle("zest-set-wrong", wrong);
    },
  };
}

const failure = (e: unknown) =>
  e instanceof AIError
    ? `${getString(`ai-error-${e.kind}`)} ${e.detail}`.trim()
    : getString("ai-error-server");

/** The reader's own ChatGPT plan, through OpenAI's sign-in in the browser. */
function account(form: Form) {
  const { el, hint, button, buttons } = form;
  const { status, tell } = statusLine(form);
  const enter = button(getString("set-ai-signin"), "sign in", async () => {
    show("busy");
    tell(getString("ai-signing-in"));
    try {
      const name = await signIn();
      show("in");
      tell(getString("ai-signed-in", { args: { account: name } }));
    } catch (e) {
      show("out");
      tell(failure(e), !(e instanceof AIError && e.kind === "cancelled"));
    }
  });
  const stop = button(getString("ai-cancel"), "stop sign-in", cancelSignIn);
  const leave = button(getString("set-ai-signout"), "sign out", async () => {
    const confirmed = await signOut();
    show("out");
    tell(
      getString(confirmed ? "ai-signed-out" : "ai-signed-out-unconfirmed"),
      !confirmed,
    );
  });
  const show = (state: "in" | "out" | "busy") => {
    enter.hidden = state !== "out";
    stop.hidden = state !== "busy";
    leave.hidden = state !== "in";
  };
  show("out");
  void chatgptAccount().then((name) => {
    if (!name) return;
    show("in");
    tell(getString("ai-signed-in", { args: { account: name } }));
  });
  const node = el("div");
  node.append(
    buttons(enter, stop, leave),
    status,
    hint(getString("set-ai-chatgpt-hint")),
  );
  return node;
}
