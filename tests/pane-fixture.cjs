const { createHarness } = require("./helpers.cjs");
const { clock, zoteroHost } = require("./zotero-fixture.cjs");

/**
 * The three sections Zest adds to Zotero's item pane, over a pretend library
 * and driven the way Zotero does it: made once, told of every change of paper,
 * drawn again when they ask for it. Time stands still unless `pass` is called.
 */
function itemPanes({ at, ...options } = {}) {
  const time = clock(at);
  const host = zoteroHost({ ...options, time });
  const harness = createHarness(host.options);
  const panes = harness.load("src/panes/paneState.ts");
  const register = () => {
    harness.load("src/panes/readingSection.ts").registerReadingSection();
    harness.load("src/panes/annotSection.ts").registerAnnotSection();
    harness.load("src/panes/infoSection.ts").registerInfoSection();
  };
  register();

  /** One section as an item pane has it; `more` goes to every call. */
  function show(paneID, item = host.library[0], more = {}) {
    const section = host.sections.findLast((one) => one.paneID === paneID);
    const doc = host.main.document;
    const details = doc.createXULElement("item-details");
    details.scrolledTo = [];
    details.scrollToPane = (id) => details.scrolledTo.push(id);
    const holder = doc.createXULElement("item-pane-custom-section");
    const body = doc.createElement("div");
    holder.append(body);
    details.append(holder);
    doc.body.append(details);
    const props = {
      doc,
      body,
      item,
      tabType: "library",
      editable: true,
      refresh() {
        pane.repaints++;
        if (!holder.hidden) section.onRender(props);
      },
      setEnabled: (on) => (holder.hidden = !on),
      setSectionSummary: (text) => (pane.summary = text),
      setSectionButtonStatus: (type, status) => pane.buttons.set(type, status),
      ...more,
    };
    const find = (selector) => body.querySelector(selector);
    const all = (selector) => body.querySelectorAll(selector);
    const pane = {
      section,
      props,
      body,
      details,
      /** how often the section asked to be drawn again */
      repaints: 0,
      summary: undefined,
      /** what the section said about the buttons in its header */
      buttons: new Map(),
      find,
      all,
      texts: (selector) => all(selector).map((node) => node.textContent),
      text: (selector) => find(selector)?.textContent,
      /** a button by what it says, or by its name when it is a picture */
      button: (label) =>
        all("button").find(
          (node) =>
            node.textContent === label ||
            node.getAttribute("aria-label") === label,
        ),
      /** the value beside a label */
      row: (label) =>
        all(".zest-info-row").find(
          (node) => node.children[0].textContent === label,
        ),
      /** press a button in the header, as Zotero passes it on */
      action: (id) =>
        section.sectionButtons
          .find(({ type }) => type === `zest-${id}`)
          .onClick(props),
      /** the reader selects another paper */
      to(next) {
        props.item = next;
        section.onItemChange(props);
        if (!holder.hidden) section.onRender(props);
      },
      /** another tab is in front of it, and in the end it is back */
      hide: () => (details.hidden = true),
      reveal: () => (details.hidden = false),
      close() {
        section.onDestroy(props);
        details.remove();
      },
    };
    section.onInit({ ...props, item: undefined });
    section.onItemChange(props);
    if (!holder.hidden) section.onRender(props);
    return pane;
  }

  return {
    ...host,
    ...panes,
    /** every section Zotero was given, by its name */
    names: () => [...new Set(host.sections.map(({ paneID }) => paneID))],
    harness,
    time,
    pass: time.pass,
    register,
    show,
    /** what the reading database holds, as it is read at startup */
    load: () => harness.load("src/reading/store.ts").readingStore.load(),
    cache: harness.load("src/core/storage.ts").cache,
    /** menus that are open, by their lines */
    menu: () => host.main.document.querySelector("menupopup"),
  };
}

/** An answer that comes when the test says so. */
function later() {
  const asked = [];
  return {
    asked,
    /** stands in for the function that is waited for */
    ask: (...args) =>
      new Promise((resolve, reject) => {
        asked.push({ args, resolve, reject });
      }),
  };
}

module.exports = { itemPanes, later };
