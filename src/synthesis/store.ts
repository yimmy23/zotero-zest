import { config } from "../../package.json";
import { newId } from "../core/config";
import { textOf, UNREAD } from "../core/files";
import { getString } from "../utils/locale";
import { clearTimeout, setTimeout } from "../utils/timers";
import {
  emptyFile,
  readFile,
  type Synthesis,
  type SynthesisFile,
} from "./model";

/**
 * `<dataDir>/zest-synthesis.json`: what the reader has put together in 证据综合,
 * one copy for all windows. Nothing here can be fetched again, so the file is
 * never given up: one that is damaged is set aside, and `.bak` is what was
 * read when Zotero last started. One that the disk doesn't hand out is not
 * damaged: it stays where it is, and nothing is written over it.
 */

/** nothing new for so long, and it is written */
const SETTLE = 600;
const STEPS = 50;

/** how the file is; the page says it as long as it is so */
export type Trouble =
  | "synthesis-unsaved"
  /** a later Zest wrote it: neither read nor written */
  | "synthesis-file-newer"
  /** the disk doesn't hand it out: it may be whole, and isn't written */
  | "synthesis-file-unread"
  /** it is damaged and can't be set aside: not written either */
  | "synthesis-file-stuck";

/** what happened while it was read; kept until a page has shown it */
export interface News {
  id:
    "synthesis-file-restored" | "synthesis-file-empty" | "synthesis-file-lost";
  /** the file as it was is here; "" when there was none */
  name: string;
}

/** "typing" goes on until the reader leaves the field; "file" is its trouble */
export type Change = "data" | "typing" | "file";

interface History {
  past: Synthesis[];
  future: Synthesis[];
  step?: symbol;
}

export class SynthesisStore {
  private data = emptyFile();
  /** what is shown before there is any; it is kept with its first change */
  private blank?: Synthesis;
  private path = "";
  private ready?: Promise<void>;
  private ending?: Promise<void>;
  private closed = false;
  /** the file was read, and is not yet copied to `.bak` */
  private sound = false;
  private dirty = false;
  private timer?: number;
  private queue = Promise.resolve();
  private readonly histories = new Map<string, History>();
  private viewed = new WeakMap<Window, string>();
  private readonly listeners = new Set<(change: Change) => void>();
  trouble?: Trouble;
  news?: News;

  /** where the file is, or will be */
  get place() {
    return PathUtils.join(
      Zotero.DataDirectory.dir,
      `${config.addonRef}-synthesis.json`,
    );
  }

  /** Called again, it is the same reading. */
  init(): Promise<void> {
    if (!this.ending) this.ready ??= this.load();
    return this.ready ?? Promise.resolve();
  }

  /* ---- reading ---- */

  private async load() {
    const path = this.place;
    /** where the unreadable ones went */
    const aside: string[] = [];
    const keep = async (from: string, how: "move" | "copy") => {
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      const to = `${from}.damaged-${stamp}`;
      try {
        await IOUtils[how](from, to);
        aside.push(PathUtils.filename(to));
      } catch (e) {
        ztoolkit.log("[synthesis] could not set the file aside", e);
        this.trouble = "synthesis-file-stuck";
      }
    };
    const read = async (from: string) => {
      const text = await textOf(from);
      if (text === undefined || text === UNREAD) return text;
      try {
        return readFile(JSON.parse(text));
      } catch (e) {
        ztoolkit.log(`[synthesis] damaged: ${from}`, e);
        await keep(from, "move");
        return undefined;
      }
    };
    const own = await read(path);
    this.sound = !!own && own !== UNREAD;
    const found = own ?? (await read(`${path}.bak`));
    if (found === UNREAD) this.trouble = "synthesis-file-unread";
    else if (found === "newer") this.trouble = "synthesis-file-newer";
    else if (found) {
      this.data = found.file;
      if (found.lost) await keep(own ? path : `${path}.bak`, "copy");
    }
    this.path = path;
    const [name = ""] = aside;
    if (this.trouble || found === "newer" || found === UNREAD) return;
    if (!found) {
      if (name) this.news = { id: "synthesis-file-empty", name };
      return;
    }
    if (!own) this.news = { id: "synthesis-file-restored", name };
    else if (found.lost) this.news = { id: "synthesis-file-lost", name };
    // now: a good copy must not wait for the next change, and by then be gone
    if (this.news) this.schedule(0);
  }

  /* ---- what there is ---- */

  get list(): readonly Synthesis[] {
    return this.data.list;
  }

  /**
   * The one that a main window looks at. One that has looked at none yet
   * follows the others, also when something of it is drawn in its item pane.
   */
  of(main: Window): Synthesis {
    const { list, last } = this.data;
    return (
      this.find(this.viewed.get(main)) ??
      this.find(last) ??
      list.at(0) ??
      (this.blank ??= {
        id: newId("s"),
        name: getString("matrix-title"),
        questions: [],
        loose: [],
      })
    );
  }

  /** Its page is open there: it stays with this one, whatever the others do. */
  stay(main: Window) {
    const { id } = this.of(main);
    if (this.find(id)) this.viewed.set(main, id);
  }

  view(main: Window, id: string) {
    if (!this.find(id)) return;
    this.viewed.set(main, id);
    this.put({ ...this.data, last: id });
  }

  private find(id: string | undefined): Synthesis | undefined {
    return this.data.list.find((one) => one.id === id);
  }

  /** Told after every change, in any window. */
  onChange(listener: (change: Change) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private tell(change: Change) {
    for (const listener of [...this.listeners])
      try {
        listener(change);
      } catch (e) {
        ztoolkit.log("[synthesis] listener failed", e);
      }
  }

  /* ---- changes ---- */

  private put(data: SynthesisFile, change: Change = "data") {
    this.data = data;
    this.schedule();
    this.tell(change);
  }

  private replace(after: Synthesis, change?: Change) {
    const { list } = this.data;
    const known = this.find(after.id);
    this.put(
      {
        ...this.data,
        last: known ? this.data.last : after.id,
        list: known
          ? list.map((one) => (one === known ? after : one))
          : [...list, after],
      },
      change,
    );
  }

  /**
   * `step` is one piece of editing, from its first letter to its end: it is
   * undone as a whole, and the page isn't drawn anew for it. The answers of a
   * model to several requests are one step as well, and are "data".
   */
  change(
    id: string,
    edit: (one: Synthesis) => Synthesis,
    step?: symbol,
    news: Change = step ? "typing" : "data",
  ) {
    const before =
      this.find(id) ?? (this.blank?.id === id ? this.blank : undefined);
    const after = before && edit(before);
    if (!after || after === before) return;
    this.blank = undefined;
    const history = this.histories.get(id) ?? { past: [], future: [] };
    this.histories.set(id, history);
    if (!step || step !== history.step) {
      history.past.push(before);
      history.past.splice(0, history.past.length - STEPS);
    }
    history.future = [];
    history.step = step;
    this.replace(after, news);
  }

  /** false when there is nothing to take back */
  undo = (id: string) => this.turn(id, "past", "future");
  redo = (id: string) => this.turn(id, "future", "past");

  private turn(id: string, from: "past" | "future", to: "past" | "future") {
    const history = this.histories.get(id);
    const now = this.find(id);
    const then = now && history?.[from].pop();
    if (!then) return false;
    history![to].push(now);
    history!.step = undefined;
    this.replace(then);
    return true;
  }

  /** A synthesis of its own for this window. */
  add(main: Window, name: string): Synthesis {
    const one = { id: newId("s"), name, questions: [], loose: [] };
    this.viewed.set(main, one.id);
    const { list } = this.data;
    this.put({ ...this.data, last: one.id, list: [...list, one] });
    return one;
  }

  /** Answers with what brings it back, and its steps with it. */
  remove(id: string): (() => void) | undefined {
    const one = this.find(id);
    if (!one) return undefined;
    const at = this.data.list.indexOf(one);
    const history = this.histories.get(id);
    const list = this.data.list.filter((other) => other !== one);
    this.histories.delete(id);
    const last = this.data.last === id ? list.at(-1)?.id : this.data.last;
    this.put({ ...this.data, last, list });
    return () => {
      if (this.find(id)) return;
      if (history) this.histories.set(id, history);
      const now = [...this.data.list];
      now.splice(at, 0, one);
      this.put({ ...this.data, list: now });
    };
  }

  /* ---- writing ---- */

  private schedule(delay = SETTLE) {
    this.dirty = true;
    clearTimeout(this.timer);
    if (!this.closed) this.timer = setTimeout(() => void this.flush(), delay);
  }

  /** One after the other, and always what is newest. */
  flush = (): Promise<void> => (this.queue = this.queue.then(this.save));

  private save = async () => {
    const before = this.trouble;
    if (!this.dirty || !this.path) return;
    if (before && before !== "synthesis-unsaved") return;
    this.dirty = false;
    try {
      if (this.sound)
        await IOUtils.copy(this.path, `${this.path}.bak`).catch((e) =>
          ztoolkit.log("[synthesis] no backup", e),
        );
      this.sound = false;
      await Zotero.File.putContentsAsync(
        this.path,
        JSON.stringify(this.data, null, 1),
      );
      this.trouble = undefined;
    } catch (e) {
      ztoolkit.log("[synthesis] could not be saved", e);
      this.dirty = true;
      this.trouble = "synthesis-unsaved";
    }
    if (this.trouble !== before) this.tell("file");
  };

  /**
   * Once it has been read, what is not on the disk yet is written, and nothing
   * after that. Zotero and the plugin both ask for it.
   */
  shutdown(): Promise<void> {
    return (this.ending ??= (async () => {
      await this.ready;
      clearTimeout(this.timer);
      this.closed = true;
      // one that is under way has to end first, as it may fail
      await this.queue;
      await this.flush();
      this.path = "";
      this.listeners.clear();
    })());
  }
}

export const syntheses = new SynthesisStore();
