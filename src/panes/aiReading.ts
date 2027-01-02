import {
  aiCard,
  AIStop,
  newSession,
  pressAI,
  stopSession,
  type AISession,
} from "../ai/card";
import { aiEnabled } from "../ai/service";
import {
  checkOmissions,
  checkPassages,
  locatePrompt,
  omissionPrompt,
  type Omission,
  type Passage,
} from "../ai/tasks";
import { readPages } from "../reading/pageText";
import { questionOf } from "../reading/notes";
import { guard } from "../utils/guard";
import { openAttachmentAt } from "../utils/items";
import { getString } from "../utils/locale";
import {
  collectAnnotations,
  openAnnotation,
  type CardAnnotation,
} from "./annotSection";
import type { PaneContext } from "./paneState";

/** The AI parts of the reading section. Absent until AI is turned on. */

interface Located {
  attachment: Zotero.Item;
  passages: Passage[];
}
interface Compared {
  marks: CardAnnotation[];
  missing: Omission[];
}

// By paper, for this session: moving to another paper and back keeps results.
const located = new Map<number, AISession<Located>>();
const compared = new Map<number, AISession<Compared>>();

const sessionOf = <T>(map: Map<number, AISession<T>>, id: number) => {
  let session = map.get(id);
  if (!session) map.set(id, (session = newSession<T>()));
  return session;
};

/** Reading other papers' marks would take this check out of its source. */
const marksOf = (item: Zotero.Item) =>
  collectAnnotations(item).filter((mark) => mark.text || mark.comment);

export function forgetAIReading() {
  for (const map of [located, compared]) {
    for (const session of map.values()) stopSession(session);
    map.clear();
  }
}

function link(doc: Document, text: string, run: () => unknown) {
  const node = doc.createElement("button");
  node.type = "button";
  node.className = "zest-link";
  node.textContent = text;
  node.addEventListener("click", guard("ai source", run as () => void));
  return node;
}

function line(doc: Document, cls: string, text: string) {
  const node = doc.createElement("div");
  node.className = cls;
  node.textContent = text;
  return node;
}

/** 定位证据: where this paper speaks to the research question. */
async function prepareLocate(item: Zotero.Item) {
  const question = questionOf(item);
  if (!question) throw new AIStop(getString("ai-need-question"));
  const { attachment, pages } = await readPages(item);
  return {
    prompt: locatePrompt(question, pages),
    what: getString("ai-what-pages", { args: { pages: pages.length } }),
    doing: getString("ai-doing-locate"),
    check: (reply: unknown): Located => ({
      attachment,
      passages: checkPassages(reply, pages),
    }),
  };
}

export const pressLocate = (item: Zotero.Item) =>
  pressAI(sessionOf(located, item.id), () => prepareLocate(item));

/** What the button in the section's header brings up. */
export function buildLocate({ doc, item }: PaneContext): HTMLElement | null {
  if (!aiEnabled()) return null;
  return aiCard(doc, sessionOf(located, item.id), {
    headless: true,
    button: getString("ai-locate"),
    tip: getString("ai-locate-tip"),
    prepare: () => prepareLocate(item),
    show: ({ attachment, passages }, box) => {
      box.append(
        line(
          doc,
          "zest-ai-tag",
          getString(passages.length ? "ai-locate-found" : "ai-locate-none"),
        ),
      );
      const list = doc.createElement("ol");
      for (const { pageIndex, quote, reason } of passages) {
        const entry = doc.createElement("li");
        entry.append(
          line(doc, "zest-ai-quote", quote),
          line(doc, "zest-ai-note", reason),
          link(
            doc,
            getString("ai-open-page", { args: { page: pageIndex + 1 } }),
            () => openAttachmentAt(attachment, { pageIndex }),
          ),
        );
        list.append(entry);
      }
      if (passages.length) box.append(list);
    },
  });
}

/** 对照批注: what the reader's own marks stress and the notes leave out. */
export function buildOmissions(
  { doc, item }: PaneContext,
  notes: () => { finding: string; value: string },
  add: (point: string) => void,
): HTMLElement | null {
  if (!aiEnabled()) return null;
  return aiCard(doc, sessionOf(compared, item.id), {
    button: getString("ai-omissions"),
    tip: getString("ai-omissions-tip"),
    prepare: async () => {
      const written = notes();
      if (!written.finding.trim() && !written.value.trim())
        throw new AIStop(getString("ai-need-notes"));
      const marks = marksOf(item);
      if (!marks.length) throw new AIStop(getString("ai-need-marks"));
      return {
        prompt: omissionPrompt(written, marks),
        what: getString("ai-what-marks", { args: { count: marks.length } }),
        doing: getString("ai-doing-omissions"),
        check: (reply) => ({ marks, missing: checkOmissions(reply, marks) }),
      };
    },
    show: ({ marks, missing }, box) => {
      box.append(
        line(
          doc,
          "zest-ai-tag",
          getString(
            missing.length ? "ai-omissions-found" : "ai-omissions-none",
          ),
        ),
      );
      const list = doc.createElement("ol");
      for (const { mark, point } of missing) {
        const source = marks[mark];
        const entry = doc.createElement("li");
        const actions = doc.createElement("div");
        actions.className = "zest-ai-sources";
        actions.append(
          link(
            doc,
            source.page
              ? getString("ai-open-mark", { args: { page: source.page } })
              : getString("matrix-open"),
            () => openAnnotation(source),
          ),
          link(doc, getString("ai-omissions-add"), () => add(point)),
        );
        entry.append(line(doc, "zest-ai-quote", point), actions);
        list.append(entry);
      }
      if (missing.length) box.append(list);
    },
  });
}
