const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate } = require("node:timers");
const { createHarness } = require("./helpers.cjs");

/** Minimal detached DOM: tests assert observable writes and displayed data. */
class Element {
  constructor(doc, tag) {
    this.ownerDocument = doc;
    this.tagName = tag;
    this.children = [];
    this.style = {};
    this.attributes = new Map();
    this.listeners = new Map();
    this.className = "";
    this.bounds = { width: 600, height: 300, left: 0, top: 0 };
    this.classList = {
      add: (name) => this.classList.toggle(name, true),
      remove: (name) => this.classList.toggle(name, false),
      toggle: (name, on) => {
        const names = new Set(this.className.split(/\s+/).filter(Boolean));
        if (on) names.add(name);
        else names.delete(name);
        this.className = [...names].join(" ");
      },
    };
  }
  setAttribute(name, value) {
    this.ownerDocument.writes++;
    this.attributes.set(name, String(value));
    if (name === "class") this.className = String(value);
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  appendChild(node) {
    node.remove();
    this.children.push(node);
    node.parentElement = this;
    return node;
  }
  insertBefore(node, ref) {
    node.remove();
    node.parentElement = this;
    this.children.splice(this.children.indexOf(ref), 0, node);
    return node;
  }
  remove() {
    const siblings = this.parentElement?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }
  replaceChildren() {
    for (const child of this.children) child.parentElement = null;
    this.children = [];
  }
  set textContent(text) {
    this.replaceChildren();
    this.text = text;
  }
  get textContent() {
    return (
      this.text || this.children.map((child) => child.textContent).join("")
    );
  }
  getBoundingClientRect() {
    return this.bounds;
  }
  addEventListener(type, fn) {
    const listeners = this.listeners.get(type) || new Set();
    listeners.add(fn);
    this.listeners.set(type, listeners);
  }
  removeEventListener(type, fn) {
    this.listeners.get(type)?.delete(fn);
  }
  dispatch(type, init = {}) {
    const event = {
      target: this,
      clientX: 0,
      clientY: 0,
      pointerId: 1,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {},
      ...init,
    };
    for (const fn of [...(this.listeners.get(type) || [])]) fn(event);
    return event;
  }
  focus() {
    this.ownerDocument.activeElement?.dispatch("blur");
    this.ownerDocument.activeElement = this;
    this.dispatch("focus");
  }
  setPointerCapture() {}
  releasePointerCapture() {}
  get lastElementChild() {
    return this.children.at(-1) || null;
  }
}

function dom() {
  const frames = new Map();
  let nextFrame = 0;
  const doc = {
    writes: 0,
    createElement(tag) {
      return new Element(this, tag);
    },
    createXULElement(tag) {
      return this.createElement(tag);
    },
    createElementNS(_ns, tag) {
      return this.createElement(tag);
    },
    getElementById(id) {
      const find = (node) =>
        node.id === id ? node : node.children.map(find).find(Boolean);
      return find(this.documentElement) || null;
    },
  };
  doc.documentElement = doc.createElement("window");
  const win = {
    document: doc,
    getComputedStyle: () => ({ getPropertyValue: () => "" }),
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    requestAnimationFrame: (callback) => {
      frames.set(++nextFrame, callback);
      return nextFrame;
    },
    cancelAnimationFrame: (id) => frames.delete(id),
  };
  doc.defaultView = win;
  const flushFrame = () => {
    for (const [id, callback] of [...frames]) {
      if (!frames.delete(id)) continue;
      callback();
    }
  };
  const settle = () => {
    let steps = 0;
    while (frames.size && steps++ < 200) flushFrame();
    assert.equal(frames.size, 0, "the graph must finish its bounded animation");
  };
  return { doc, win, frames, flushFrame, settle };
}

function viewFixture() {
  const { doc, win } = dom();
  const container = doc.createElement("div");
  doc.documentElement.appendChild(container);
  let simulations = 0;
  const h = createHarness({
    mocks: {
      "d3-force": {
        forceSimulation: () => {
          simulations++;
          throw new Error("unexpected simulation");
        },
      },
      "src/utils/timers.ts": { setTimeout: () => 1, clearTimeout() {} },
    },
  });
  const { GraphView } = h.load("src/graph/view.ts");
  return {
    doc,
    win,
    container,
    view: new GraphView(container, {}),
    simulations: () => simulations,
  };
}

test("an empty graph clears the scene without starting a force simulation", () => {
  const { view, simulations } = viewFixture();
  view.setData({ nodes: [], edges: [] });
  view.setData(null);
  assert.equal(simulations(), 0);
  view.destroy();
});

test("same-size graph resize does not rewrite SVG attributes, while an actual resize does", () => {
  const { view, doc, container } = viewFixture();
  const initial = doc.writes;
  view.resize();
  view.resize();
  assert.equal(doc.writes, initial);
  container.bounds.width = 720;
  view.resize();
  assert.ok(doc.writes > initial);
  const resized = doc.writes;
  view.resize();
  assert.equal(doc.writes, resized);
  view.destroy();
});

function graphWindow() {
  const { doc, win } = dom();
  const host = doc.createXULElement("vbox");
  host.id = "zotero-items-pane-container";
  const itemsPane = doc.createXULElement("vbox");
  itemsPane.id = "zotero-items-pane";
  host.appendChild(itemsPane);
  doc.documentElement.appendChild(host);
  return { doc, win };
}

test("rapid graph mode switches discard an old build and display only the latest requested mode", async () => {
  const { doc, win } = graphWindow();
  class Item {
    isRegularItem() {
      return true;
    }
  }
  const item = new Item();
  item.id = 1;
  win.ZoteroPane = {
    itemsView: { getSortedItems: () => [item] },
    getSelectedItems: () => [item],
  };
  const prefs = new Map([["graph.mode", "related"]]);
  const builds = [];
  const displayed = [];
  const h = createHarness({
    mocks: {
      "src/utils/locale.ts": { getString: (key) => key },
      "src/utils/prefs.ts": {
        getPref: (key) => prefs.get(key),
        getNumPref: (_key, fallback) => fallback,
        setPref: (key, value) => prefs.set(key, value),
      },
      "src/utils/timers.ts": { setTimeout: () => 1, clearTimeout() {} },
      "src/utils/guard.ts": { guard: (_area, fn) => fn },
      "src/graph/authorFetch.ts": { ensureAuthorships: async () => false },
      "src/authors/authorMenu.ts": { appendAuthorMenuItems() {} },
      "src/graph/build.ts": {
        buildGraph: (_items, mode, options) =>
          new Promise((resolve) => builds.push({ mode, resolve, options })),
      },
      "src/graph/view.ts": {
        GraphView: class {
          setData(data) {
            displayed.push(data.mode);
          }
          fitView() {}
          destroy() {}
        },
      },
      "src/ui/icons.ts": {
        icon: (document) => document.createElement("svg"),
        iconButton: (document, _icon, _title, className) => {
          const button = document.createElement("button");
          button.className = className;
          return button;
        },
      },
    },
    globals: { Zotero: { Item } },
  });
  const pane = h.load("src/graph/pane.ts");
  pane.showGraphPane(win);
  assert.equal(builds.length, 1);
  const box = doc.getElementById("zest-graph-pane");
  const header = box.children[0];
  const options = header.children.find(
    (n) => n.className === "zest-graph-options",
  );
  const modes = options.children[1].children.find(
    (node) => node.getAttribute("aria-label") === "graph-filter-modes",
  );
  modes.children[1].dispatch("click");
  modes.children[2].dispatch("click");
  assert.equal(builds.length, 3);
  assert.equal(builds[0].options.shouldContinue(), false);
  assert.equal(builds[1].options.shouldContinue(), false);
  assert.equal(builds[2].options.shouldContinue(), true);
  builds[0].resolve({ mode: "related", nodes: [], edges: [] });
  builds[1].resolve({ mode: "author", nodes: [], edges: [] });
  await new Promise(setImmediate);
  assert.deepEqual(displayed, []);
  assert.equal(builds[2].mode, "tag");
  builds[2].resolve({ mode: "tag", nodes: [], edges: [] });
  await new Promise(setImmediate);
  assert.deepEqual(displayed, ["tag"]);
  const canvas = box.children[1].children[0];
  assert.equal(canvas.getAttribute("aria-busy"), "false");
  assert.equal(
    canvas.children[0].hidden,
    false,
    "empty results offer guidance",
  );
  pane.hideGraphPane(win);
});

/** The force implementation is real; only the detached DOM and RAF are controlled. */
async function simulatedView(
  width = 960,
  height = 460,
  fontSize = 13,
  handlers = {},
) {
  const surface = dom();
  const { doc } = surface;
  surface.win.getComputedStyle = () => ({
    fontSize: `${fontSize}px`,
    getPropertyValue: () => "",
  });
  const container = doc.createElement("div");
  container.bounds = { width, height, left: 0, top: 0 };
  doc.documentElement.appendChild(container);
  const h = createHarness({
    mocks: {
      "d3-force": await import("d3-force"),
      "src/utils/timers.ts": { setTimeout: () => 1, clearTimeout() {} },
    },
  });
  const { GraphView } = h.load("src/graph/view.ts");
  const view = new GraphView(container, handlers);
  const svg = container.children[0];
  svg.bounds = container.bounds;
  const root = svg.children[0];
  const nodes = root.children[1];
  const labels = root.children[2];
  const camera = () => {
    const transform = root.getAttribute("transform");
    const match = /^translate\(([^,]+),([^)]+)\) scale\(([^)]+)\)$/.exec(
      transform,
    );
    assert.ok(match, `unexpected SVG camera: ${transform}`);
    return {
      x: Number(match[1]),
      y: Number(match[2]),
      scale: Number(match[3]),
      panX: Number(match[1]) - container.bounds.width / 2,
      panY: Number(match[2]) - container.bounds.height / 2,
    };
  };
  return { ...surface, view, container, svg, root, nodes, labels, camera };
}

function graphFixture(count = 258, star = false) {
  const sizes = star
    ? [count]
    : [count - 78, 22, 15, 10, 8, 6, 5, 4, 3, 1, 1, 1, 1, 1];
  const nodes = [];
  const edges = [];
  for (let component = 0; component < sizes.length; component++) {
    const start = nodes.length;
    for (let i = 0; i < sizes[component]; i++) {
      const id = String(nodes.length);
      nodes.push({
        id,
        label: `Researcher ${id} 等, 2024`,
        title: `Full title of study ${id}`,
        kind: nodes.length ? "item" : "center",
        weight: 0,
      });
    }
    for (let i = 1; i < sizes[component]; i++) {
      const source =
        component === 0 && !star && i > 13
          ? start + 1 + ((i - 14) % 13)
          : start;
      edges.push({
        source: String(source),
        target: String(start + i),
        weight: 1,
      });
      nodes[source].weight++;
      nodes[start + i].weight++;
    }
  }
  return { nodes, edges, mode: "related" };
}

function assertFitted(surface) {
  const { x, y, scale } = surface.camera();
  const { width, height } = surface.container.bounds;
  assert.ok(Number.isFinite(scale) && scale > 0);
  for (const circle of surface.nodes.children) {
    const cx = x + Number(circle.getAttribute("cx")) * scale;
    const cy = y + Number(circle.getAttribute("cy")) * scale;
    const radius = Number(circle.getAttribute("r")) * scale;
    assert.ok(
      cx - radius >= 28 - 1e-7 && cx + radius <= width - 28 + 1e-7,
      `node ${circle.getAttribute("aria-label")} has horizontal clipping`,
    );
    assert.ok(
      cy - radius >= 28 - 1e-7 && cy + radius <= height - 28 + 1e-7,
      `node ${circle.getAttribute("aria-label")} has vertical clipping`,
    );
  }
}

function modelState(data) {
  return data.nodes.map(({ id, x, y, vx, vy, fx, fy }) => ({
    id,
    x,
    y,
    vx,
    vy,
    fx,
    fy,
  }));
}

function visibleLabelBoxes(surface) {
  const { x, y, scale } = surface.camera();
  return surface.labels.children
    .filter((label) => label.style.opacity === "1")
    .map((label) => {
      const fontSize = Number.parseFloat(label.style.fontSize) * scale;
      const width = Array.from(label.textContent).reduce(
        (sum, char) => sum + fontSize * (char.charCodeAt(0) > 255 ? 1 : 0.58),
        0,
      );
      const height = Math.max(14, Math.ceil(fontSize * 1.5));
      return {
        x: x + Number(label.getAttribute("x")) * scale,
        y: y + Number(label.getAttribute("y")) * scale - height * 0.8,
        width,
        height,
      };
    });
}

function assertLabelSpacing(boxes, width, height, gap = 0) {
  for (let i = 0; i < boxes.length; i++) {
    const a = boxes[i];
    assert.ok(a.x >= 4 - 1e-7 && a.x + a.width <= width - 4 + 1e-7);
    assert.ok(a.y >= 4 - 1e-7 && a.y + a.height <= height - 4 + 1e-7);
    for (let j = i + 1; j < boxes.length; j++) {
      const b = boxes[j];
      const overlaps =
        a.x < b.x + b.width + gap - 1e-7 &&
        a.x + a.width + gap - 1e-7 > b.x &&
        a.y < b.y + b.height + gap - 1e-7 &&
        a.y + a.height + gap - 1e-7 > b.y;
      assert.equal(overlaps, false, `visible captions ${i} and ${j} overlap`);
    }
  }
}

for (const count of [258, 500]) {
  test(`real force layout fits ${count} mixed-component nodes without flattening a row along the top`, async () => {
    const surface = await simulatedView();
    const data = graphFixture(count);
    try {
      surface.view.setData(data);
      assert.equal(surface.nodes.children.length, count);
      assertFitted(surface);
      surface.settle();
      assertFitted(surface);
      const rows = new Map();
      for (const node of data.nodes) {
        assert.ok(Number.isFinite(node.x) && Number.isFinite(node.y));
        const key = node.y.toFixed(7);
        rows.set(key, (rows.get(key) || 0) + 1);
      }
      assert.ok(
        Math.max(...rows.values()) < 8,
        "the viewport boundary must not collapse many nodes onto one y",
      );
      const before = modelState(data);
      surface.view.fitView();
      assert.deepEqual(
        modelState(data),
        before,
        "fitting only changes the camera",
      );
      assertFitted(surface);
    } finally {
      surface.view.destroy();
    }
  });
}

test("wheel and background pan retain a manual camera through settling and resize; new data refits", async () => {
  const surface = await simulatedView();
  const { view, svg, container } = surface;
  try {
    view.setData(graphFixture());
    const initial = surface.camera();
    const plain = svg.dispatch("wheel", { deltaY: -1 });
    assert.equal(
      plain.defaultPrevented,
      false,
      "ordinary wheel still scrolls Zotero",
    );
    assert.deepEqual(surface.camera(), initial);
    const zoom = svg.dispatch("wheel", {
      ctrlKey: true,
      deltaY: -1,
      clientX: 480,
      clientY: 230,
    });
    assert.equal(zoom.defaultPrevented, true);
    const zoomed = surface.camera();
    assert.ok(zoomed.scale > initial.scale);
    surface.settle();
    assert.deepEqual(
      surface.camera(),
      zoomed,
      "settling cannot undo a manual zoom",
    );
    svg.dispatch("pointerdown", { clientX: 100, clientY: 100 });
    svg.dispatch("pointermove", { clientX: 160, clientY: 130 });
    svg.dispatch("pointerup");
    const panned = surface.camera();
    assert.ok(Math.abs(panned.panX - zoomed.panX - 60) < 1e-8);
    assert.ok(Math.abs(panned.panY - zoomed.panY - 30) < 1e-8);
    container.bounds.width = 720;
    container.bounds.height = 320;
    view.resize();
    const resized = surface.camera();
    assert.equal(resized.scale, panned.scale);
    assert.ok(Math.abs(resized.panX - panned.panX) < 1e-8);
    assert.ok(Math.abs(resized.panY - panned.panY) < 1e-8);
    view.setData(graphFixture(20, true));
    surface.settle();
    assertFitted(surface);
    assert.notDeepEqual(
      surface.camera(),
      resized,
      "new data gets its own fitted view",
    );
    const writes = surface.doc.writes;
    view.resize();
    assert.equal(
      surface.doc.writes,
      writes,
      "same-size resize remains a no-op",
    );
  } finally {
    view.destroy();
  }
});

test("dragging a node does not trigger automatic camera movement after release", async () => {
  const surface = await simulatedView();
  const data = graphFixture(80, true);
  try {
    surface.view.setData(data);
    surface.settle();
    const camera = surface.camera();
    const center = surface.nodes.children[0];
    const oldX = data.nodes[0].x;
    const oldY = data.nodes[0].y;
    center.dispatch("pointerdown", { clientX: 480, clientY: 230 });
    center.dispatch("pointermove", { clientX: 550, clientY: 275 });
    surface.flushFrame();
    center.dispatch("pointerup");
    surface.settle();
    assert.deepEqual(surface.camera(), camera);
    assert.ok(data.nodes[0].x !== oldX || data.nodes[0].y !== oldY);
    surface.container.bounds.width = 800;
    surface.view.resize();
    assert.equal(surface.camera().scale, camera.scale);
    assert.ok(Math.abs(surface.camera().panX - camera.panX) < 1e-8);
    assert.ok(Math.abs(surface.camera().panY - camera.panY) < 1e-8);
  } finally {
    surface.view.destroy();
  }
});

test("focusing a high-degree hub keeps its caption visible without overlapping neighbour labels or exceeding 40", async () => {
  const surface = await simulatedView();
  try {
    surface.view.setData(graphFixture(180, true));
    surface.settle();
    surface.nodes.children[0].focus();
    const visible = surface.labels.children.filter(
      (label) => label.style.opacity === "1",
    );
    assert.ok(visible.length > 0 && visible.length <= 40);
    assert.equal(
      surface.labels.children[0].style.opacity,
      "1",
      "the focused caption stays on",
    );
    assertLabelSpacing(visibleLabelBoxes(surface), 960, 460, 3);
  } finally {
    surface.view.destroy();
  }
});

test("panning to a low-priority node still displays its label when 100 higher-priority candidates are off screen", async () => {
  const surface = await simulatedView();
  const nodes = Array.from({ length: 101 }, (_, i) => ({
    id: String(i),
    label: i === 100 ? "Visible lower-degree study" : `High-degree study ${i}`,
    kind: "item",
    weight: i === 100 ? 1 : 100,
    // Fixed coordinates isolate candidate selection from stochastic layout.
    fx: i === 100 ? 0 : 1000 + i * 2,
    fy: i === 100 ? 0 : (i % 10) * 8,
  }));
  const edges = nodes.slice(1).map((node) => ({
    source: "0",
    target: node.id,
    weight: 1,
  }));
  try {
    surface.view.setData({ nodes, edges, mode: "related" });
    surface.settle();
    const initial = surface.camera();
    const lowNodeScreenX = initial.x + nodes[100].x * initial.scale;
    const delta = 480 - lowNodeScreenX;
    surface.svg.dispatch("pointerdown", { clientX: 0, clientY: 0 });
    surface.svg.dispatch("pointermove", { clientX: delta, clientY: 0 });
    surface.svg.dispatch("pointerup");
    const camera = surface.camera();
    assert.equal(
      camera.scale,
      initial.scale,
      "panning does not increase the label budget",
    );
    assert.ok(
      nodes
        .slice(0, 100)
        .every((node) => camera.x + node.x * camera.scale > 960),
    );
    assert.equal(
      surface.labels.children[100].style.opacity,
      "1",
      "off-screen high-priority nodes must not consume the candidate budget",
    );
    assert.equal(visibleLabelBoxes(surface).length, 1);
    assertLabelSpacing(visibleLabelBoxes(surface), 960, 460);
  } finally {
    surface.view.destroy();
  }
});

test("large graph text reserves dynamic label height and a gap between every visible caption", async () => {
  const surface = await simulatedView(960, 460, 32);
  const nodes = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    label: `Wide caption ${i}`,
    kind: "item",
    weight: 1,
    fx: (i % 3) * 90,
    fy: Math.floor(i / 3) * 32,
  }));
  const edges = nodes
    .slice(1)
    .map((node) => ({ source: "0", target: node.id, weight: 1 }));
  try {
    surface.view.setData({ nodes, edges, mode: "related" });
    surface.settle();
    const boxes = visibleLabelBoxes(surface);
    assert.ok(
      boxes.length >= 2,
      "the test must compare more than the forced caption",
    );
    assert.ok(
      boxes.every((box) => box.height === 41),
      "32px host text needs a 41px label box, not 14px",
    );
    assertLabelSpacing(boxes, 960, 460, 3);
    const visible = surface.labels.children.filter(
      (label) => label.style.opacity === "1",
    );
    assert.ok(
      visible.every((label) => label.textContent.endsWith("…")),
      "wide labels are truncated to the cached width budget",
    );
  } finally {
    surface.view.destroy();
  }
});

test("destroy cancels a pending real-force animation and prevents later DOM writes", async () => {
  const surface = await simulatedView();
  surface.view.setData(graphFixture());
  assert.ok(surface.frames.size > 0);
  surface.view.destroy();
  assert.equal(surface.frames.size, 0);
  const writes = surface.doc.writes;
  surface.settle();
  assert.equal(surface.doc.writes, writes);
  assert.equal(surface.container.children.length, 0);
});

function authorsPaneFixture(automatic = true, transport, buildGraph) {
  const { doc, win } = graphWindow();
  let observer;
  class Item {
    constructor(index) {
      this.id = index + 1;
      this.libraryID = 1;
      this.key = `P${index}`;
      this.doi = `10.1234/p${index}`;
    }
    isRegularItem() {
      return true;
    }
    getField() {
      return this.doi;
    }
  }
  const items = Array.from({ length: 65 }, (_, index) => new Item(index));
  const listeners = new Set(),
    timers = new Map(),
    requests = [],
    displayed = [],
    entries = new Map();
  let timerID = 0;
  win.ZoteroPane = {
    itemsView: {
      getSortedItems: () => items,
      onRefresh: {
        addListener: (fn) => listeners.add(fn),
        removeListener: (fn) => listeners.delete(fn),
      },
    },
    getSelectedItems: () => [],
  };
  const prefs = new Map([
    ["graph.mode", "author"],
    ["graph.visible", true],
    ["info.affiliations.autoFetch", automatic],
  ]);
  const response = () => ({
    kind: "ok",
    value: {
      authorships: [
        {
          author: { id: "https://openalex.org/A1", display_name: "John Smith" },
        },
      ],
    },
  });
  const h = createHarness({
    mocks: {
      "src/core/storage.ts": {
        cache: {
          get: (ns, key, sanitize) => {
            const data = sanitize(entries.get(`${ns}/${key}`));
            return data ? { data } : null;
          },
          set: (ns, key, value) => entries.set(`${ns}/${key}`, value),
          remove: (ns, key) => entries.delete(`${ns}/${key}`),
          ageOf: () => undefined,
        },
      },
      "src/core/http.ts": {
        politeParam: () => "",
        http: {
          requestResult: (...args) => {
            requests.push(args);
            return transport ? transport(...args) : Promise.resolve(response());
          },
        },
      },
      "src/cite/sources.ts": { cleanDOI: (item) => item.doi },
      "src/utils/locale.ts": {
        getString: (key, options) =>
          key + (options?.args ? JSON.stringify(options.args) : ""),
      },
      "src/utils/prefs.ts": {
        getPref: (key) => prefs.get(key),
        getNumPref: (_key, fallback) => fallback,
        setPref(key, value) {
          prefs.set(key, value);
          observer?.(key);
        },
      },
      "src/utils/timers.ts": {
        setTimeout: (fn) => {
          timers.set(++timerID, fn);
          return timerID;
        },
        clearTimeout: (id) => timers.delete(id),
      },
      "src/utils/guard.ts": { guard: (_area, fn) => fn },
      "src/authors/authorMenu.ts": { appendAuthorMenuItems() {} },
      "src/graph/build.ts": {
        buildGraph:
          buildGraph ??
          (async (_items, mode) => ({ mode, nodes: [], edges: [] })),
      },
      "src/graph/view.ts": {
        GraphView: class {
          setData(data) {
            displayed.push(data);
          }
          fitView() {}
          destroy() {}
        },
      },
      "src/ui/icons.ts": {
        icon: (document) => document.createElement("svg"),
        iconButton: (document, _icon, _title, className) => {
          const button = document.createElement("button");
          button.className = className;
          return button;
        },
      },
    },
    globals: { Zotero: { Item } },
  });
  const pane = h.load("src/graph/pane.ts");
  const box = () => doc.getElementById("zest-graph-pane");
  const findClass = (node, name) =>
    node.className.split(" ").includes(name)
      ? node
      : node.children.map((child) => findClass(child, name)).find(Boolean);
  return {
    h,
    pane,
    prefs,
    win,
    doc,
    items,
    entries,
    requests,
    response,
    displayed,
    box,
    findClass,
    set observer(fn) {
      observer = fn;
    },
    authorButton: () => findClass(box(), "zest-graph-authors"),
    status: () => findClass(box(), "zest-graph-status"),
    modes: () => findClass(box(), "zest-graph-modes"),
    refresh: () => findClass(box(), "zest-graph-actions").children[0],
    scope: () => {
      for (const fn of listeners) fn();
    },
    timers: () => {
      for (const [id, fn] of [...timers]) {
        timers.delete(id);
        fn();
      }
    },
  };
}

test("the graph explains a strict threshold and offers the highest useful lower setting", async () => {
  const builds = [];
  let highest = 4;
  const f = authorsPaneFixture(false, undefined, async (_items, mode, opts) => {
    builds.push(opts.minShared);
    const minimum = opts.minShared;
    return {
      mode,
      nodes: [{ kind: "center", itemID: 1 }],
      edges: highest >= minimum ? [{ source: "a", target: "b" }] : [],
      belowThreshold:
        highest && highest < minimum ? { minimum, highest } : undefined,
    };
  });
  f.prefs.set("graph.minShared", 5);
  f.pane.showGraphPane(f.win);
  await new Promise(setImmediate);
  const active = f.modes().children[1];
  assert.match(active.textContent, /≥5/);
  assert.match(f.status().textContent, /graph-below-min/);
  assert.match(f.status().textContent, /"highest":4/);
  assert.equal(f.findClass(f.box(), "zest-graph-message").hidden, true);
  const lower = f.findClass(f.box(), "zest-graph-lower");
  assert.equal(lower.hidden, false);
  assert.match(lower.textContent, /"count":3/);
  lower.dispatch("click");
  await new Promise(setImmediate);
  assert.deepEqual(builds, [5, 3]);
  assert.equal(f.prefs.get("graph.minShared"), 3);
  assert.equal(f.doc.activeElement, active);
  assert.equal(lower.hidden, true);
  assert.match(f.status().textContent, /graph-status/);
  highest = 2;
  f.refresh().dispatch("click");
  await new Promise(setImmediate);
  assert.match(lower.textContent, /"count":2/);
  assert.equal(lower.hidden, false);
  highest = 1;
  f.scope();
  lower.dispatch("click");
  assert.equal(f.prefs.get("graph.minShared"), 3);
  f.timers();
  await new Promise(setImmediate);
  assert.match(f.status().textContent, /graph-below-min/);
  assert.equal(lower.hidden, true);
  highest = 0;
  f.refresh().dispatch("click");
  await new Promise(setImmediate);
  assert.equal(f.status().textContent, "graph-empty");
  assert.equal(lower.hidden, true);
  f.modes().children[0].dispatch("click");
  assert.doesNotMatch(f.modes().textContent, /≥/);
  f.pane.hideGraphPane(f.win);
});

test("graph preference observers and controls share one build per window", async () => {
  const builds = [];
  const f = authorsPaneFixture(false, undefined, async (items, mode, opts) => {
    builds.push([items.length, mode, opts.minShared, opts.authorRoles]);
    return { mode, nodes: [], edges: [] };
  });
  const other = graphWindow().win;
  other.ZoteroPane = {
    itemsView: { getSortedItems: () => f.items.slice(0, 5) },
  };
  f.pane.showGraphPane(f.win);
  f.pane.showGraphPane(other);
  await new Promise(setImmediate);
  builds.length = 0;
  f.observer = (key) => {
    if (key === "graph.mode") f.pane.refreshGraphPanes();
  };
  f.scope();
  f.modes().children[2].dispatch("click");
  f.timers();
  await new Promise(setImmediate);
  assert.deepEqual(
    builds.map(([n, mode]) => [n, mode]),
    [
      [65, "tag"],
      [5, "tag"],
    ],
  );
  builds.length = 0;
  f.findClass(f.box(), "zest-graph-min").children[2].dispatch("click");
  // A delayed observer must not start a second scan either.
  f.pane.refreshGraphPanes();
  await new Promise(setImmediate);
  assert.deepEqual(
    builds.map(([n, , min]) => [n, min]),
    [
      [65, 5],
      [5, 5],
    ],
  );
  f.modes().children[1].dispatch("click");
  builds.length = 0;
  f.findClass(f.box(), "zest-graph-roles").children[1].dispatch("click");
  await new Promise(setImmediate);
  assert.deepEqual(
    builds.map(([n, , , role]) => [n, role]),
    [
      [65, "all"],
      [5, "all"],
    ],
  );
  f.pane.uninstallGraphPanes();
});

test("restoring, opening, scope refresh and mode switches never fetch graph authors with either auto-fetch preference", async () => {
  for (const automatic of [true, false]) {
    const f = authorsPaneFixture(automatic);
    f.pane.restoreGraphPane(f.win);
    await new Promise(setImmediate);
    assert.equal(f.authorButton().hidden, false);
    f.scope();
    f.timers();
    await new Promise(setImmediate);
    f.refresh().dispatch("click");
    await new Promise(setImmediate);
    f.modes().children[2].dispatch("click");
    await new Promise(setImmediate);
    assert.equal(f.authorButton().hidden, true);
    f.modes().children[1].dispatch("click");
    await new Promise(setImmediate);
    f.pane.hideGraphPane(f.win);
    f.pane.showGraphPane(f.win);
    await new Promise(setImmediate);
    assert.equal(f.requests.length, 0);
    f.pane.hideGraphPane(f.win);
  }
});

test("the manual graph identity action fetches at most 30 papers and its local rebuild cannot start another batch", async () => {
  const f = authorsPaneFixture(false);
  f.pane.restoreGraphPane(f.win);
  await new Promise(setImmediate);
  f.authorButton().dispatch("click");
  assert.equal(f.authorButton().disabled, true);
  assert.equal(f.authorButton().getAttribute("aria-busy"), "true");
  await new Promise(setImmediate);
  assert.equal(f.requests.length, 30);
  assert.equal(f.entries.size, 30);
  assert.equal(f.authorButton().disabled, false);
  assert.match(f.status().textContent, /^graph-authors-done/);
  assert.match(f.status().textContent, /"updated":30/);
  assert.match(f.status().textContent, /"attempted":30/);
  f.scope();
  f.timers();
  await new Promise(setImmediate);
  assert.equal(f.requests.length, 30);
  f.pane.hideGraphPane(f.win);
});

test("hide, scope change, mode change and shutdown cancel graph identity requests and discard their late responses", async () => {
  for (const action of ["hide", "scope", "mode", "shutdown"]) {
    let resolve;
    const f = authorsPaneFixture(
      true,
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    f.pane.restoreGraphPane(f.win);
    await new Promise(setImmediate);
    const job = f.pane.completeAuthorIdentities(f.win);
    assert.equal(f.requests.length, 1);
    if (action === "hide") f.pane.hideGraphPane(f.win);
    if (action === "scope") f.scope();
    if (action === "mode") f.modes().children[2].dispatch("click");
    if (action === "shutdown") f.h.context.addon.data.alive = false;
    assert.equal(f.requests[0][2].shouldContinue(), false, action);
    resolve(f.response());
    await job;
    assert.equal(f.requests.length, 1, action);
    assert.equal(f.entries.size, 0, action);
    if (action === "hide") {
      f.pane.showGraphPane(f.win);
      await new Promise(setImmediate);
      assert.equal(f.requests.length, 1);
    }
    f.pane.hideGraphPane(f.win);
  }
});

test("a throttled graph identity batch stops after one request and displays its stopped status", async () => {
  const f = authorsPaneFixture(true, async () => ({
    kind: "throttled",
    status: 429,
  }));
  f.pane.restoreGraphPane(f.win);
  await new Promise(setImmediate);
  await f.pane.completeAuthorIdentities(f.win);
  assert.equal(f.requests.length, 1);
  assert.equal(f.entries.size, 0);
  assert.match(f.status().textContent, /^graph-authors-stopped/);
  assert.equal(f.authorButton().disabled, false);
  f.pane.hideGraphPane(f.win);
});

test("switching inferred links changes neither the camera nor positions and compact mode defers extra SVG paths", async () => {
  const surface = await simulatedView();
  try {
    const data = graphFixture(10, true);
    data.mode = "mixed";
    data.edges.push({
      source: "2",
      target: "3",
      weight: 1,
      extra: true,
      evidence: { tags: ["x"], manual: false, authors: [], collections: [] },
    });
    surface.view.setData(data);
    surface.settle();
    const camera = surface.camera(),
      positions = modelState(data),
      layer = surface.root.children[0];
    assert.equal(layer.children.length, 9);
    for (const compact of [false, true, false]) {
      surface.view.setCompact(compact);
      assert.equal(
        layer.children.filter((el) => el.style.display !== "none").length,
        compact ? 9 : 10,
      );
      assert.equal(layer.children.length, 10);
      assert.deepEqual(surface.camera(), camera);
      assert.deepEqual(modelState(data), positions);
    }
  } finally {
    surface.view.destroy();
  }
});
test("a focused centre is scoped to the pane and goes away when its paper leaves the view", async () => {
  const builds = [];
  const f = authorsPaneFixture(false, undefined, async (rows, mode, opts) => {
    builds.push({ mode, focus: opts.focus, center: opts.centerItemID });
    return {
      mode,
      nodes: rows.map((p) => ({ itemID: p.id, id: String(p.id) })),
      edges: [],
    };
  });
  f.pane.showGraphPane(f.win);
  await new Promise(setImmediate);
  const range = f.findClass(f.box(), "zest-graph-range");
  range.children[0].dispatch("click");
  await new Promise(setImmediate);
  assert.equal(builds.at(-1).focus, true);
  const selected = builds.at(-1).center;
  assert.ok(f.items.some((p) => p.id === selected));
  f.items.splice(0, f.items.length);
  f.scope();
  f.timers();
  await new Promise(setImmediate);
  assert.equal(builds.at(-1).focus, false);
  assert.equal(range.children[1].getAttribute("aria-pressed"), "true");
  f.pane.hideGraphPane(f.win);
});

test("a near miss on a curved link opens its evidence, but a pan, cancellation and hidden link do not", async () => {
  const picked = [];
  const surface = await simulatedView(960, 460, 13, {
    onRelationship: (a, b) => picked.push([a.id, b.id]),
  });
  try {
    const graph = graphFixture(2, true);
    graph.mode = "mixed";
    const edge = graph.edges[0];
    edge.evidence = {
      tags: ["tag"],
      manual: false,
      authors: [],
      collections: [],
    };
    edge.extra = true;
    surface.view.setData(graph, false);
    surface.settle();
    const { svg } = surface;
    const { x, y, scale } = surface.camera();
    const [a, b] = graph.nodes;
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = Math.hypot(dx, dy);
    const offset = (Math.min(18, len * 0.14) * scale) / 2 + 4;
    const pos = {
      clientX: x + ((a.x + b.x) * scale) / 2 + (dy / len) * offset,
      clientY: y + ((a.y + b.y) * scale) / 2 - (dx / len) * offset,
      button: 0,
    };
    const down = () => svg.dispatch("pointerdown", pos);
    const up = () => svg.dispatch("pointerup", { type: "pointerup", ...pos });
    down();
    up();
    assert.deepEqual(picked, [["0", "1"]]);
    down();
    svg.dispatch("pointercancel", { type: "pointercancel", ...pos });
    surface.view.setCompact(true);
    down();
    up();
    surface.view.setCompact(false);
    down();
    svg.dispatch("pointermove", {
      clientX: pos.clientX + 20,
      clientY: pos.clientY,
    });
    up();
    assert.equal(picked.length, 1);
  } finally {
    surface.view.destroy();
  }
});

test("wide dense overviews use spare width and keep pointer, captions and dots aligned", async () => {
  const s = await simulatedView(900, 340);
  const data = graphFixture(250, true);
  try {
    s.view.setData(data);
    s.settle();
    const { scale, x, y } = s.camera();
    const xs = s.nodes.children.map(
      (el) => x + Number(el.getAttribute("cx")) * scale,
    );
    assert.ok(Math.max(...xs) - Math.min(...xs) > 610);
    const before = modelState(data);
    s.view.fitView();
    assert.deepEqual(before, modelState(data));
    const c = s.nodes.children[0];
    c.dispatch("pointerdown", { clientX: x, clientY: y });
    c.dispatch("pointermove", { clientX: 150, clientY: 180 });
    s.flushFrame();
    assert.ok(Math.abs(x + Number(c.getAttribute("cx")) * scale - 150) < 0.1);
    assert.ok(Math.abs(y + Number(c.getAttribute("cy")) * scale - 180) < 0.1);
    c.dispatch("pointerup");
    assertLabelSpacing(visibleLabelBoxes(s), 900, 340, 3);
  } finally {
    s.view.destroy();
  }
});
test("expanding dense inferred links batches their paint, retains adjacency, and releases the layer on reset", async () => {
  const s = await simulatedView(900, 340);
  const data = graphFixture(50, true);
  data.mode = "mixed";
  const extras = [];
  for (let a = 1; a < 50; a++)
    for (let b = a + 1; b < 50; b++)
      extras.push({
        source: String(a),
        target: String(b),
        extra: true,
        weight: 1,
        evidence: { tags: ["x"], authors: [], collections: [], manual: false },
      });
  data.edges.push(...extras);
  const create = s.doc.createElement.bind(s.doc);
  let draws = 0;
  s.doc.createElement = (tag) => {
    const el = create(tag);
    if (tag === "canvas")
      el.getContext = () => ({
        setTransform() {},
        clearRect() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        quadraticCurveTo() {
          draws++;
        },
        stroke() {},
        setLineDash() {},
      });
    return el;
  };
  try {
    s.view.setData(data);
    s.settle();
    const pos = modelState(data);
    assert.equal(s.container.children.length, 1);
    s.view.setCompact(false);
    assert.equal(s.root.children[0].children.length, 49);
    assert.equal(s.container.children.length, 2);
    assert.ok(draws > 0 && draws < extras.length);
    const partial = draws;
    s.view.setCompact(true);
    s.settle();
    assert.equal(draws, partial, "collapsing cancels queued batches");
    s.view.setCompact(false);
    s.settle();
    assert.equal(draws - partial, extras.length);
    assert.equal(s.view.adj.get("1").size, 49);
    s.view.setCompact(true);
    assert.equal(s.view.adj.get("1").size, 1);
    assert.deepEqual(pos, modelState(data));
    s.view.setData(null);
    assert.equal(s.container.children.length, 1);
  } finally {
    s.view.destroy();
  }
});

test("dense overviews scan for clear perimeter captions even when all hubs crowd the centre", async () => {
  const s = await simulatedView(920, 360);
  const data = graphFixture(150, true);
  for (const [i, n] of data.nodes.entries()) {
    n.fx = i < 126 ? i % 14 : ((i % 8) - 3.5) * 92;
    n.fy = i < 126 ? Math.floor(i / 14) : i < 138 ? -110 : 110;
    n.label = "Ref " + i;
  }
  try {
    s.view.setData(data);
    s.settle();
    const labels = visibleLabelBoxes(s);
    assert.ok(labels.length >= 9);
    assertLabelSpacing(labels, 920, 360, 3);
  } finally {
    s.view.destroy();
  }
});

test("measuring a large label set does not alternate layout reads and writes per paper", async () => {
  const s = await simulatedView();
  const create = s.doc.createElementNS.bind(s.doc);
  let writes = -1,
    flushes = 0;
  s.doc.createElementNS = (ns, tag) => {
    const el = create(ns, tag);
    if (tag === "text")
      Object.defineProperty(el, "textContent", {
        get() {
          return this.text || "";
        },
        set(value) {
          this.text = value;
          s.doc.writes++;
        },
      });
    if (tag === "text")
      el.getComputedTextLength = () => {
        if (writes !== s.doc.writes) {
          flushes++;
          writes = s.doc.writes;
        }
        return el.textContent.length * 5;
      };
    return el;
  };
  try {
    s.view.setData(graphFixture(250, true));
    assert.ok(flushes <= 2, "one or two measurement passes");
  } finally {
    s.view.destroy();
  }
});

test("an empty saved-links scope offers Combined without changing preferences until asked", async () => {
  const f = authorsPaneFixture(false, undefined, async (items, mode) => ({
    mode,
    nodes: [],
    edges: [],
    truncated: false,
  }));
  f.prefs.set("graph.mode", "related");
  f.pane.showGraphPane(f.win);
  await new Promise(setImmediate);
  const toggle = f.findClass(f.box(), "zest-graph-try-mixed");
  assert.equal(toggle.hidden, false);
  assert.equal(f.prefs.get("graph.mode"), "related");
  f.scope();
  assert.equal(toggle.hidden, true);
  toggle.dispatch("click");
  assert.equal(f.prefs.get("graph.mode"), "related");
  f.timers();
  await new Promise(setImmediate);
  toggle.dispatch("click");
  await new Promise(setImmediate);
  assert.equal(f.prefs.get("graph.mode"), "mixed");
  assert.equal(toggle.hidden, true);
  assert.equal(f.requests.length, 0);
  f.items.length = 1;
  f.modes().children[0].dispatch("click");
  await new Promise(setImmediate);
  assert.equal(toggle.hidden, true);
  f.pane.hideGraphPane(f.win);
});

function clusteredGraph() {
  const g = graphFixture(80, true);
  g.mode = "mixed";
  g.nodes[0].kind = "item";
  g.nodes[0].weight = 4;
  g.communities = Array.from({ length: 4 }, (_, i) => ({
    ids: g.nodes.slice(20 * i, 20 * i + 20).map((n) => n.id),
    kind: "tag",
    label: "Group " + i,
    support: 20,
  }));
  for (const [index, edge] of g.edges.entries()) {
    if ((index + 1) % 20)
      edge.source = String(Math.floor((index + 1) / 20) * 20);
    edge.evidence = {
      manual: false,
      tags: ["x"],
      authors: [],
      collections: [],
    };
  }
  return g;
}
test("semantic zoom fits real groups, leaves paper coordinates untouched, and retires stale headings", async () => {
  const s = await simulatedView(873, 345);
  try {
    s.view.setData(clusteredGraph());
    s.settle();
    const coords = () =>
      s.nodes.children.map((node) => [
        node.getAttribute("cx"),
        node.getAttribute("cy"),
      ]);
    const prior = coords();
    const level = () => s.svg.getAttribute("data-level");
    const headings = () =>
      s.labels.children.filter(
        (t) =>
          t.getAttribute("class") === "zest-graph-community" &&
          t.style.opacity === "1",
      );
    assert.equal(level(), "overview");
    assert.ok(headings().length >= 3);
    const heading = headings()[0];
    assert.match(heading.textContent, /Group \d.*20/);
    assert.equal(heading.getAttribute("role"), "button");
    for (let i = 0; i < 4; i++)
      s.svg.dispatch("wheel", {
        ctrlKey: true,
        deltaY: -1,
        clientX: 440,
        clientY: 175,
      });
    assert.equal(level(), "groups");
    for (let i = 0; i < 5; i++)
      s.svg.dispatch("wheel", {
        ctrlKey: true,
        deltaY: -1,
        clientX: 440,
        clientY: 175,
      });
    assert.equal(level(), "papers");
    assert.equal(headings().length, 0);
    s.view.fitView();
    const fitted = s.camera();
    heading.dispatch("keydown", { key: "Enter" });
    assert.ok(s.camera().scale > fitted.scale);
    s.svg.dispatch("keydown", { key: "Escape" });
    assert.deepEqual(s.camera(), fitted);
    assert.deepEqual(coords(), prior);
    s.view.setData(graphFixture(4));
    s.settle();
    const next = s.camera();
    heading.dispatch("click");
    assert.deepEqual(s.camera(), next);
    assert.equal(headings().length, 0);
  } finally {
    s.view.destroy();
  }
});

test("a click pins only the direct neighbourhood, a link narrows it to one pair and blank or Escape releases it", async () => {
  const picked = [];
  const s = await simulatedView(873, 345, 13, {
    onRelationship: (a, b) => picked.push([a.id, b.id]),
  });
  try {
    const g = clusteredGraph();
    s.view.setData(g);
    s.settle();
    const [subject, peer, another] = s.nodes.children,
      far = s.nodes.children[50];
    subject.dispatch("click");
    subject.dispatch("pointerleave");
    assert.equal(subject.getAttribute("aria-pressed"), "true");
    assert.equal(peer.style.opacity, "1");
    assert.ok(Number(far.style.opacity) < 0.3);
    assert.ok(
      [...s.view.visibleLabels].every(
        (id) => id === "0" || s.view.adj.get("0").has(id),
      ),
    );
    s.root.children[0].children[0].dispatch("click");
    assert.equal(picked.length, 1);
    assert.equal(peer.style.opacity, "1");
    assert.ok(+another.style.opacity < 0.3);
    s.svg.dispatch("keydown", { key: "Escape" });
    assert.equal(far.style.opacity, "");
    assert.equal(subject.getAttribute("aria-pressed"), "false");
    peer.dispatch("click");
    s.svg.dispatch("pointerdown", { button: 0 });
    s.svg.dispatch("pointerup", { type: "pointerup", button: 0 });
    assert.equal(peer.getAttribute("aria-pressed"), "false");
    assert.equal(far.style.opacity, "");
    assert.equal(s.svg.getAttribute("data-level"), "overview");
  } finally {
    s.view.destroy();
  }
});
test("group zoom isolates member labels, survives local inspection and leaves the fitted graph on return", async () => {
  const s = await simulatedView(873, 345);
  try {
    const g = clusteredGraph();
    s.view.setData(g);
    s.settle();
    const k = [...s.view.visibleLabels].find((k) => k.startsWith("g:"));
    const members = g.communities[+k.slice(2)].ids;
    s.view.labelEls.get(k).dispatch("click");
    assert.ok(s.view.visibleLabels.size > 0);
    assert.ok([...s.view.visibleLabels].every((id) => members.includes(id)));
    const zoom = s.camera();
    s.view.nodeEls.get(members[2]).dispatch("click");
    s.svg.dispatch("keydown", { key: "Escape" });
    assert.deepEqual(s.camera(), zoom);
    assert.ok([...s.view.visibleLabels].every((id) => members.includes(id)));
    s.svg.dispatch("keydown", { key: "Escape" });
    assert.equal(s.svg.getAttribute("data-level"), "overview");
    s.view.labelEls.get(k).dispatch("click");
    for (let i = 0; i < 28 && s.view.activeGroup; i++)
      s.svg.dispatch("wheel", {
        ctrlKey: true,
        deltaY: 1,
        clientX: 430,
        clientY: 148,
      });
    assert.equal(s.view.activeGroup, undefined);
    assert.equal(s.svg.getAttribute("data-level"), "overview");
  } finally {
    s.view.destroy();
  }
});

test("dense cross-group dashes use a separate interruptible layer without removing saved or internal paths", async () => {
  const s = await simulatedView(873, 345);
  const graph = clusteredGraph();
  for (let i = 1; i <= 60; i++)
    graph.edges.push({
      source: String(i),
      target: String((i + 25) % 80),
      weight: 1,
      evidence: { manual: i === 1, tags: ["x"], authors: [], collections: [] },
    });
  const create = s.doc.createElement.bind(s.doc);
  s.doc.createElement = (tag) => {
    const el = create(tag);
    if (tag === "canvas")
      el.getContext = () => ({
        setTransform() {},
        clearRect() {},
        beginPath() {},
        moveTo() {},
        quadraticCurveTo() {},
        stroke() {},
        setLineDash() {},
      });
    return el;
  };
  try {
    s.view.setData(graph);
    s.settle();
    assert.equal(s.view.bridges?.painted.size, 62);
    assert.ok(s.view.edgeEls.some(({ edge }) => edge.evidence.manual));
    assert.equal(
      s.view.edgeEls.length + s.view.bridges.painted.size,
      graph.edges.length,
    );
    assert.equal(s.view.extras, undefined);
    s.svg.dispatch("wheel", {
      ctrlKey: true,
      deltaY: -1,
      clientX: 400,
      clientY: 130,
    });
    assert.equal(s.view.bridges.painted.size, 0);
    s.view.fitView();
    s.settle();
    assert.equal(s.view.bridges.painted.size, 62);
    s.view.setData(null);
    assert.equal(s.container.children.length, 1);
  } finally {
    s.view.destroy();
  }
});
