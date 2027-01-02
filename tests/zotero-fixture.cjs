const fs = require("node:fs");
const path = require("node:path");
const { setTimeout } = require("node:timers");
const vm = require("node:vm");
const { config } = require("../package.json");
const { windowFixture } = require("./dialog-fixture.cjs");
const { LoginInfo, loginManager } = require("./logins.cjs");
const { shippedWords, words } = require("./strings.cjs");

/** What a fresh installation has, from the file that ships. */
const DEFAULTS = (() => {
  const found = {};
  const file = path.resolve(path.dirname(module.filename), "../addon/prefs.js");
  vm.runInNewContext(fs.readFileSync(file, "utf8"), {
    pref: (name, value) => (found[`${config.prefsPrefix}.${name}`] = value),
  });
  return found;
})();

const { structuredClone } = globalThis;
const listOf = (value) => (Array.isArray(value) ? value : [value]);

/** the type of an item that has no field for a DOI */
const BOOK = 7;
const FIELDS = { 1: "title", 22: "extra", 26: "DOI" };

/** Let everything that is already on its way arrive. */
const settle = async (ms = 0) => {
  await new Promise((resolve) => setTimeout(resolve, ms));
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/**
 * Time that passes only when a test says so, for the plugin and its windows.
 * With a date to start at, the calendar goes by it as well.
 */
function clock(at) {
  const waiting = new Map();
  const start = at && new Date(at).getTime();
  let now = 0;
  let serial = 0;
  const set = (fn, delay = 0, every = undefined) => {
    waiting.set(++serial, { fn, at: now + Math.max(0, delay), every });
    return serial;
  };
  class Calendar extends Date {
    constructor(...parts) {
      if (parts.length) super(...parts);
      else super(start + now);
    }
    static now = () => start + now;
  }
  return {
    waiting,
    Date: at && Calendar,
    setTimeout: (fn, delay) => set(fn, delay),
    setInterval: (fn, delay) => set(fn, delay, delay),
    clearTimeout: (id) => waiting.delete(id),
    clearInterval: (id) => waiting.delete(id),
    async pass(ms = 0) {
      const end = now + ms;
      for (;;) {
        await settle();
        const [due] = [...waiting]
          .filter(([, { at }]) => at <= end)
          .sort(([a, one], [b, two]) => one.at - two.at || a - b);
        if (!due) break;
        const [id, timer] = due;
        now = Math.max(now, timer.at);
        if (timer.every) timer.at = now + timer.every;
        else waiting.delete(id);
        timer.fn();
      }
      now = end;
    },
  };
}

/** Zotero's own events: onSelect, onRefresh. */
function hostEvent() {
  const listeners = new Set();
  return {
    listeners,
    addListener: (fn) => listeners.add(fn),
    removeListener: (fn) => listeners.delete(fn),
    fire: (...args) => [...listeners].forEach((fn) => fn(...args)),
  };
}

/**
 * A pretend Zotero with a small library, for tests that run a whole pane or
 * page of Zest. What is done to it can be read back from `did`.
 */
function zoteroHost({
  prefs = {},
  papers = [],
  collections = [],
  tagColors = {},
  globals = {},
  mocks = {},
  /** a clock(); otherwise time passes by itself */
  time,
} = {}) {
  const did = {
    copied: [],
    opened: [],
    saved: [],
    logged: [],
    launched: [],
    asked: [],
    picked: [],
  };
  /**
   * What the reader answers when asked: yes or no, or the number of a button; a
   * text (null: Cancel); and the file to read or write (false: Cancel).
   */
  const answers = { confirm: true, prompt: null, file: false };
  /** what is on the disk, by path */
  const files = new Map();
  let serial = 0;

  /* preferences */
  const values = new Map(Object.entries(DEFAULTS));
  for (const [name, value] of Object.entries(prefs))
    values.set(`${config.prefsPrefix}.${name}`, value);
  const prefObservers = new Map();
  const full = (name, global) => (global ? name : `extensions.zotero.${name}`);
  const told = (name) => {
    for (const [, one] of [...prefObservers])
      if (one.name === name) one.callback(values.get(name));
  };
  const Prefs = {
    get: (name, global) => values.get(full(name, global)),
    set(name, value, global) {
      const key = full(name, global);
      if (values.get(key) === value) return;
      values.set(key, value);
      told(key);
    },
    clear(name, global) {
      const key = full(name, global);
      values.set(key, DEFAULTS[key]);
      told(key);
    },
    prefHasUserValue: (name, global) =>
      values.get(full(name, global)) !== DEFAULTS[full(name, global)],
    registerObserver(name, callback, global) {
      const id = Symbol(name);
      prefObservers.set(id, { name: full(name, global), callback });
      return id;
    },
    unregisterObserver: (id) => prefObservers.delete(id),
  };

  /* events of the library */
  const observers = new Map();
  const Notifier = {
    registerObserver(observer, types, name) {
      const id = `${name ?? "observer"}_${++serial}`;
      observers.set(id, { observer, types });
      return id;
    },
    unregisterObserver: (id) => observers.delete(id),
  };
  async function notify(event, type, ids, extra = {}) {
    for (const { observer, types } of [...observers.values()])
      if (!types || types.includes(type))
        await observer.notify(event, type, listOf(ids), extra);
  }

  /* items */
  const items = new Map();
  class Item {
    constructor(kind, data = {}) {
      this.id = ++serial;
      this.kind = kind;
      this.libraryID = 1;
      this.key = `KEY${String(this.id).padStart(5, "0")}`;
      this.version = 1;
      this.deleted = false;
      this.fields = {};
      this.creators = [];
      this.tags = [];
      this.kids = [];
      this.collections = [];
      this.isFeedItem = false;
      Object.assign(this, data);
      items.set(this.id, this);
    }
    isRegularItem() {
      return this.kind === "paper";
    }
    isAttachment() {
      return this.kind === "file";
    }
    isFileAttachment() {
      return this.kind === "file";
    }
    isNote() {
      return this.kind === "note";
    }
    isAnnotation() {
      return this.kind === "mark";
    }
    isTopLevelItem() {
      return !this.parentID;
    }
    isInTrash() {
      return this.deleted || !!this.parentItem?.isInTrash();
    }
    isEditable() {
      return !this.readOnly;
    }
    get itemType() {
      return { paper: "journalArticle", file: "attachment" }[this.kind];
    }
    get itemTypeID() {
      return this.book ? BOOK : 22;
    }
    get parentItem() {
      return items.get(this.parentID);
    }
    get parentItemID() {
      return this.parentID;
    }
    get topLevelItem() {
      return this.parentItem?.topLevelItem ?? this;
    }
    getField(name) {
      if (name === "year") return String(this.fields.date ?? "").slice(0, 4);
      if (name === "firstCreator") return this.creators[0]?.lastName ?? "";
      return this.fields[name] ?? "";
    }
    setField(name, value) {
      this.fields[name] = value;
    }
    getDisplayTitle() {
      return this.fields.title ?? "";
    }
    getCreators() {
      return this.creators;
    }
    getTags() {
      return this.tags.map((tag) => ({ ...tag }));
    }
    getItemsListTags() {
      return this.tags
        .filter(({ tag }) => colors.has(tag))
        .map(({ tag }) => ({ tag, color: colors.get(tag).color }));
    }
    hasTag(name) {
      return this.tags.some(({ tag }) => tag === name);
    }
    addTag(tag, type) {
      if (this.hasTag(tag)) return false;
      this.tags.push(type ? { tag, type } : { tag });
      return true;
    }
    removeTag(name) {
      this.tags = this.tags.filter(({ tag }) => tag !== name);
      return true;
    }
    setTags(tags) {
      this.tags = tags.map((tag) => ({ ...tag }));
    }
    kidsOf(kind) {
      return this.kids.filter((id) => items.get(id)?.kind === kind);
    }
    getAttachments() {
      return this.kidsOf("file");
    }
    getNotes() {
      return this.kidsOf("note");
    }
    getAnnotations() {
      return this.kidsOf("mark").map((id) => items.get(id));
    }
    getCollections() {
      return this.collections;
    }
    getItemLastRead() {
      return this.lastRead;
    }
    getAttachmentLastPageIndex() {
      return this.lastPage;
    }
    getNote() {
      return this.note ?? "";
    }
    setNote(note) {
      this.note = note;
    }
    /** As in Zotero, what is changed while a save is under way is forgotten. */
    async saveTx() {
      if (this.saveFails) throw new Error("database is locked");
      // one after the other
      while (this.saving) await this.saving;
      let ended;
      this.saving = new Promise((resolve) => (ended = resolve));
      const { fields, tags } = structuredClone({
        fields: this.fields,
        tags: this.tags,
      });
      await null;
      Object.assign(this.fields, fields);
      this.tags = tags;
      this.saving = undefined;
      ended();
      this.version++;
      did.saved.push(this.id);
      await notify("modify", "item", [this.id]);
      return this.id;
    }
    async eraseTx() {
      items.delete(this.id);
      await notify("delete", "item", [this.id]);
    }
  }

  /** what reading.sqlite holds */
  const rows = { pages: [], atts: [], days: [], meta: [] };

  /**
   * A paper with its file, the marks in it and what was read of it. Several
   * authors are a list of "Family, Given".
   */
  function paper({
    title = "A paper",
    year = "2020",
    author = "Smith",
    venue = "",
    issn = "",
    doi = "",
    extra = "",
    abstract = "",
    tags = [],
    marks = [],
    file = true,
    lastPage,
    reading,
    ...data
  } = {}) {
    const item = new Item("paper", {
      ...data,
      fields: {
        title,
        date: String(year),
        publicationTitle: venue,
        ISSN: issn,
        DOI: doi,
        extra,
        abstractNote: abstract,
      },
      creators: listOf(author || []).map((name) => {
        const [lastName, firstName = ""] = name.split(", ");
        return { firstName, lastName, creatorTypeID: 1 };
      }),
      tags: tags.map((tag) => ({ tag })),
    });
    if (!file) return item;
    const attachment = new Item("file", {
      parentID: item.id,
      libraryID: item.libraryID,
      attachmentContentType: "application/pdf",
      lastPage,
      fields: { title: "PDF" },
    });
    item.kids.push(attachment.id);
    for (const mark of marks) addMark(attachment, mark);
    if (reading) addReading(attachment, reading);
    return item;
  }
  /** `seconds` page by page, `days` as { "2026-12-30": seconds } */
  function addReading(
    attachment,
    { pages, seconds = [], days = {}, last = Date.now(), first = last },
  ) {
    const where = {
      libraryID: attachment.libraryID,
      itemKey: items.get(attachment.parentID).key,
    };
    seconds.forEach((value, pageIndex) => {
      if (value)
        rows.pages.push({
          ...where,
          attKey: attachment.key,
          pageIndex,
          seconds: value,
        });
    });
    rows.atts.push({
      ...where,
      attKey: attachment.key,
      pages: pages ?? seconds.length,
    });
    for (const [day, value] of Object.entries(days))
      rows.days.push({ ...where, day, seconds: value });
    rows.meta.push({
      ...where,
      firstRead: Math.floor(first / 1000),
      lastRead: Math.floor(last / 1000),
    });
  }
  function addMark(
    attachment,
    { text = "", comment = "", color = "#ffd400", page = 1, type, tags = [] },
  ) {
    const mark = new Item("mark", {
      parentID: attachment.id,
      libraryID: attachment.libraryID,
      annotationType: type ?? (text ? "highlight" : "note"),
      annotationText: text,
      annotationComment: comment,
      annotationColor: color,
      annotationPageLabel: String(page),
      annotationPosition: JSON.stringify({ pageIndex: page - 1 }),
      annotationSortIndex: `${String(page).padStart(5, "0")}|000100|00000`,
      tags: tags.map((tag) => ({ tag })),
    });
    attachment.kids.push(mark.id);
    return mark;
  }
  const library = papers.map(paper);
  const standing = () => library.filter((item) => !item.deleted);

  /* libraries and collections */
  const libraries = [
    { libraryID: 1, name: "My Library", libraryType: "user", editable: true },
    { libraryID: 2, name: "A group", libraryType: "group", editable: true },
  ].map((one) => ({ ...one, waitForDataLoad: async () => {} }));
  const folders = collections.map((data) => {
    const inside = (nested) =>
      standing().filter((item) =>
        item.collections.some(
          (id) =>
            id === data.id ||
            (nested && folders.find((f) => f.id === id)?.parent === data.id),
        ),
      );
    return {
      libraryID: 1,
      key: `COLL${data.id}`,
      ...data,
      getChildItems: () => inside(false),
      getDescendents: () =>
        inside(true).map((item) => ({ id: item.id, type: "item" })),
    };
  });

  /** what a collection list hands to the item list; Zest hooks getItems */
  class CollectionTreeRow {
    constructor(view, folder) {
      this.view = view;
      this.ref = folder ?? libraries[0];
      this.folder = folder;
    }
    get id() {
      return this.folder ? `C${this.folder.id}` : `L${this.ref.libraryID}`;
    }
    isCollection() {
      return !!this.folder;
    }
    isLibrary() {
      return !this.folder;
    }
    get inside() {
      return standing().filter((item) =>
        this.folder
          ? item.collections.includes(this.folder.id)
          : item.libraryID === this.ref.libraryID,
      );
    }
    async getItems() {
      return this.inside;
    }
  }

  /** A main window with its item list; the reader can have several. */
  function libraryWindow() {
    const win = windowFixture({
      url: "chrome://zotero/content/zoteroPane.xhtml",
      time,
    });
    const itemsPane = win.document.createElement("div");
    itemsPane.id = "zotero-items-pane";
    win.document.body.append(win.document.createElement("div"));
    win.document.body.lastChild.append(itemsPane);

    const picked = new Set();
    const hooked = () => getItems !== CollectionTreeRow.prototype.getItems;
    let row = new CollectionTreeRow({ _ownerDocument: win.document });
    /** what the last reading of the list let through */
    let through;
    const itemsView = {
      onSelect: hostEvent(),
      onRefresh: hostEvent(),
      tree: {},
      selection: { count: 0 },
      getSelectedItems: (asIDs) =>
        asIDs ? [...picked] : [...picked].map((id) => items.get(id)),
      getSortedItems: () =>
        row.inside.filter((item) => !through || through.has(item)),
      get collectionTreeRows() {
        return [row];
      },
      selectItems: async (ids) => select(ids),
      async refreshAndMaintainSelection() {
        if (hooked()) through = new Set(await row.getItems());
        else through = undefined;
        itemsView.onRefresh.fire();
      },
      focus() {},
    };
    const itemPane = {
      collapsed: false,
      shown: [],
      querySelector: () => ({
        scrollToPane: (id) => itemPane.shown.push(id),
      }),
    };
    win.ZoteroPane = {
      itemsView,
      itemPane,
      collectionsView: {
        onSelect: hostEvent(),
        selectLibrary: async () => true,
      },
      getCollectionTreeRows: () => itemsView.collectionTreeRows,
      getSelectedLibraryIDs: () => [row.ref.libraryID],
      getSelectedItems: (asIDs) => itemsView.getSelectedItems(asIDs),
      selectItem: async (id) => select(id),
      selectItems: async (ids) => select(ids),
    };
    win.Zotero_Tabs = { selectedType: "library", select() {} };
    function select(which) {
      picked.clear();
      for (const one of listOf(which)) picked.add(one.id ?? one);
      itemsView.selection.count = picked.size;
      itemsView.onSelect.fire();
      return true;
    }
    /** the reader opens a collection by its number, or a whole library */
    function browse(id, libraryID = 1) {
      row = new CollectionTreeRow(
        row.view,
        folders.find((one) => one.id === id),
      );
      if (!row.folder)
        row.ref = libraries.find((one) => one.libraryID === libraryID);
      win.ZoteroPane.collectionsView.onSelect.fire();
      return itemsView.refreshAndMaintainSelection();
    }
    return { win, select, browse };
  }
  const { getItems } = CollectionTreeRow.prototype;
  const { win: main, select, browse } = libraryWindow();
  const mains = [main];
  const lasting = { AbortController: globalThis.AbortController };

  const sectionsOf = [];
  const menus = [];
  const colors = new Map(
    Object.entries(tagColors).map(([tag, color], position) => [
      tag,
      { color, position },
    ]),
  );
  const Zotero = {
    version: "11.0",
    platformMajorVersion: 140,
    locale: "en-US",
    isMac: true,
    Item,
    Prefs,
    Notifier,
    CollectionTreeRow,
    getMainWindow: () => main,
    getMainWindows: () => [...mains],
    getActiveZoteroPane: () => main.ZoteroPane,
    Promise: {
      delay: (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
    Items: {
      get: (id) =>
        Array.isArray(id)
          ? id.map((one) => items.get(one)).filter(Boolean)
          : (items.get(id) ?? false),
      getAll: async (libraryID) =>
        standing().filter((item) => item.libraryID === libraryID),
      getByLibraryAndKey: (libraryID, key) =>
        [...items.values()].find(
          (item) => item.libraryID === libraryID && item.key === key,
        ) ?? false,
      getIDFromLibraryAndKey: (libraryID, key) =>
        Zotero.Items.getByLibraryAndKey(libraryID, key).id ?? false,
      async trashTx(ids) {
        for (const id of listOf(ids)) items.get(id).deleted = true;
        await notify("trash", "item", ids);
      },
    },
    Libraries: {
      userLibraryID: 1,
      get: (id) => libraries.find((one) => one.libraryID === id),
      getAll: () => libraries,
      getName: (id) => Zotero.Libraries.get(id)?.name,
      getType: (id) => Zotero.Libraries.get(id)?.libraryType,
    },
    Collections: {
      get: (id) => folders.find((one) => one.id === id),
      getByLibrary: (id) => folders.filter((one) => one.libraryID === id),
    },
    Tags: {
      getColors: () => colors,
      getColor: (_libraryID, tag) => colors.get(tag) ?? false,
      getAll: async (libraryID, types) => {
        const all = new Map();
        for (const item of items.values())
          if (item.libraryID === libraryID)
            for (const { tag, type = 0 } of item.tags) all.set(tag, type);
        return [...all]
          .map(([tag, type]) => ({ tag, type }))
          .filter(({ type }) => !types || types.includes(type));
      },
    },
    Groups: {
      getGroupIDFromLibraryID: () => 99,
      getLibraryIDFromGroupID: (id) => (id === 99 ? 2 : false),
    },
    Users: {
      getCurrentUserID: () => 4321,
      getLocalUserKey: () => "aBcD1234",
    },
    ItemFields: {
      getID: (name) =>
        Number(Object.keys(FIELDS).find((id) => FIELDS[id] === name) ?? 1),
      isValidForType: (field, type) => field !== 26 || type !== BOOK,
    },
    CreatorTypes: { getPrimaryIDForType: () => 1, getName: () => "author" },
    DB: {
      /** one field of every paper, of one library when the query names it */
      queryAsync: async (sql, params = []) => {
        if (!/fieldID ?= ?\?/.test(sql)) return [];
        const named = /libraryID ?= ?\?/.test(sql);
        const [libraryID, fieldID] = named ? params : [undefined, params[0]];
        return standing()
          .filter((item) => !named || item.libraryID === libraryID)
          .map((item) => ({
            itemID: item.id,
            value: item.fields[FIELDS[fieldID]],
          }))
          .filter(({ value }) => value);
      },
      valueQueryAsync: async () => 0,
      executeTransaction: async (fn) => fn(),
    },
    ItemPaneManager: {
      registerSection(section) {
        sectionsOf.push(section);
        return `${config.addonRef}-${section.paneID}`;
      },
      unregisterSection() {},
    },
    MenuManager: {
      registerMenu(menu) {
        menus.push(menu);
        return menu.menuID;
      },
      unregisterMenu() {},
    },
    Utilities: {
      cleanDOI: (text) => String(text).match(/10\.\d{4,9}\/\S+/)?.[0] ?? "",
      Internal: {
        copyTextToClipboard: (text) => did.copied.push(text),
        getClipboard: () => did.clipboard ?? did.copied.at(-1) ?? "",
        openPreferences: (pane) => did.opened.push(["settings", pane]),
      },
    },
    FileHandlers: {
      open: async (file, options) => did.opened.push([file.id, options]),
    },
    Reader: { _readers: [] },
    launchURL: (url) => did.launched.push(url),
    logError: (error) => did.logged.push(error),
    DataDirectory: { dir: "/data" },
    File: {
      async getContentsAsync(path) {
        if (!files.has(path)) throw new Error(`No file ${path}`);
        return files.get(path);
      },
      putContentsAsync: async (path, text) => void files.set(path, text),
    },
  };
  const disk = {
    PathUtils: {
      join: (...parts) => parts.join("/"),
      filename: (path) => path.split("/").at(-1),
    },
    IOUtils: {
      exists: async (path) => files.has(path),
      makeDirectory: async () => {},
      read: async (path) => files.get(path),
      readUTF8: async (path) => files.get(path),
      write: async (path, bytes) => files.set(path, bytes),
      writeUTF8: async (path, text) => files.set(path, text),
      remove: async (path) => files.delete(path),
      copy: async (from, to) => void files.set(to, files.get(from)),
      async move(from, to) {
        files.set(to, files.get(from));
        files.delete(from);
      },
    },
  };
  const ztoolkit = {
    log: (...args) => did.logged.push(args),
    FilePicker: class {
      constructor(title, mode, filters, name) {
        did.picked.push({
          title,
          mode,
          filters: Array.from(filters, (one) => [...one]),
          name,
        });
      }
      open = async () => answers.file;
    },
  };

  /** the part of the preferences that begins like this */
  const branch = (start) => ({
    getChildList: () =>
      [...values.keys()]
        .filter((name) => name.startsWith(start))
        .map((name) => name.slice(start.length)),
    getPrefType: (name) => typeof values.get(start + name),
    ...Object.fromEntries(
      ["String", "Int", "Bool"].flatMap((kind) => [
        [`get${kind}Pref`, (name) => values.get(start + name)],
        [
          `set${kind}Pref`,
          (name, value) => Prefs.set(start + name, value, true),
        ],
      ]),
    ),
  });
  const logins = loginManager(parseInt(Zotero.version));

  const windows = [];
  const Services = {
    logins,
    prefs: {
      PREF_STRING: "string",
      PREF_INT: "number",
      PREF_BOOL: "boolean",
      getBranch: branch,
      getDefaultBranch: branch,
    },
    focus: { activeWindow: main },
    /** windows that were opened, whoever opened them */
    wm: { getEnumerator: () => [...windows] },
    prompt: {
      BUTTON_POS_0: 1,
      BUTTON_POS_1: 256,
      BUTTON_POS_2: 65536,
      BUTTON_TITLE_CANCEL: 2,
      BUTTON_TITLE_IS_STRING: 127,
      confirmEx(_win, title, text, _flags, button) {
        did.asked.push({ title, text, button });
        const { confirm } = answers;
        return typeof confirm === "number" ? confirm : confirm ? 0 : 1;
      },
      alert: (_win, title, text) => void did.asked.push({ title, text }),
      prompt(_win, title, text, out) {
        did.asked.push({ title, text, value: out.value });
        if (answers.prompt === null) return false;
        out.value = answers.prompt;
        return true;
      },
    },
  };

  /** who wants to know that Gecko is about to end the process */
  const leaving = new Set();
  if (time)
    time.AsyncShutdown = {
      profileBeforeChange: {
        addBlocker: (_name, run) => void leaving.add(run),
        removeBlocker: (run) => leaving.delete(run),
      },
    };

  const timers = time && {
    ...(time.Date && { Date: time.Date }),
    ChromeUtils: { importESModule: () => time },
    setTimeout: time.setTimeout,
    clearTimeout: time.clearTimeout,
  };
  if (time)
    Zotero.Promise.delay = (ms = 0) =>
      new Promise((resolve) => time.setTimeout(resolve, ms));

  return {
    Zotero,
    Services,
    leaving,
    windows,
    rows,
    main,
    did,
    answers,
    files,
    Item,
    items,
    library,
    paper,
    addMark,
    notify,
    observers,
    prefObservers,
    select,
    browse,
    /** another main window beside the first */
    openMain() {
      const more = libraryWindow();
      mains.push(more.win);
      return more;
    },
    sections: sectionsOf,
    menus,
    /** the lines above the item list, and the button of one of them */
    notices: () =>
      main.document
        .querySelectorAll(".zest-notice-text")
        .map((line) => line.textContent),
    press: (label) =>
      main.document
        .querySelectorAll(".zest-notice-action")
        .find((button) => button.textContent.includes(label))
        .click(),
    pref: (name) => values.get(`${config.prefsPrefix}.${name}`),
    setPref: (name, value) =>
      Prefs.set(`${config.prefsPrefix}.${name}`, value, true),
    lasting,
    options: {
      lasting,
      globals: {
        Zotero,
        Services,
        ztoolkit,
        ...disk,
        Ci: {},
        Components: {
          Constructor: () => LoginInfo,
        },
        addon: { data: { alive: true, config } },
        ...timers,
        ...globals,
      },
      mocks: {
        "src/utils/locale.ts": words,
        "src/core/db.ts": {
          zestDB: {
            path: "/data/zest.sqlite",
            loadAll: async () => rows,
            writeBatch: async () => {},
            deleteItem: async () => {},
            deleteAll: async () => {},
          },
        },
        ...mocks,
      },
    },
  };
}

module.exports = { DEFAULTS, clock, settle, shippedWords, words, zoteroHost };
