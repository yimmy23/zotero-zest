const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes } = require("./pane-fixture.cjs");

const VIEW = 700;

/**
 * Two sections in a pane that is scrolled by `top`, laid out by hand: the
 * first is the one that grows, the second follows it.
 */
function stack({ top, first = 100 }) {
  const app = itemPanes();
  const pane = app.show("info");
  const doc = pane.body.ownerDocument;
  const win = doc.defaultView;
  const scroller = doc.createElement("div");
  const details = pane.details;
  const section = pane.body.parentElement;
  const after = doc.createXULElement("item-pane-custom-section");
  details.append(scroller);
  scroller.append(section, after);
  const size = { first, min: 0 };
  details._minScrollHeight = 0;
  scroller.clientHeight = VIEW;
  scroller.scrollTop = top;
  Object.defineProperty(scroller, "scrollHeight", {
    get: () => Math.max(1000 + size.first, details._minScrollHeight),
  });
  const box = (from, height) => ({
    top: from - scroller.scrollTop,
    bottom: from + height - scroller.scrollTop,
    height,
  });
  scroller.getBoundingClientRect = () => ({
    top: 0,
    bottom: VIEW,
    height: VIEW,
  });
  section.getBoundingClientRect = () => box(500, size.first);
  after.getBoundingClientRect = () => box(500 + size.first, 500);
  const glides = [];
  scroller.scrollBy = ({ top: by, behavior }) => {
    if (behavior === "smooth") return void glides.push(by);
    const most = scroller.scrollHeight - VIEW;
    scroller.scrollTop = Math.min(most, scroller.scrollTop + by);
  };
  let changed;
  const frames = [];
  win.ResizeObserver = class {
    constructor(run) {
      changed = run;
    }
    observe() {}
    disconnect() {
      changed = () => assert.fail("it still watches");
    }
  };
  win.requestAnimationFrame = (run) => frames.push(run);
  win.cancelAnimationFrame = () => {};
  const stop = app.harness.load("src/kit/sections.ts").keepBelow(pane.body);
  changed();
  return {
    details,
    scroller,
    section,
    after,
    stop,
    /** how far it was sent on smoothly */
    glides,
    /** the section has another height; where the next one is then */
    grow(height) {
      size.first = height;
      changed();
      return after.getBoundingClientRect().top;
    },
    frame: () => frames.shift()(),
    press: (node) =>
      node.dispatchEvent(new win.Event("mousedown", { bubbles: true })),
    wheel: () => scroller.dispatchEvent(new win.Event("wheel")),
    at: () => after.getBoundingClientRect().top,
  };
}

test("a section above that gets longer leaves what is below in its place", () => {
  const pane = stack({ top: 550 });
  const at = pane.at();
  assert.equal(pane.grow(900), at);
  assert.equal(pane.grow(300), at, "and one that gets shorter");
});

test("a section that begins in view grows downwards, as it always did", () => {
  const pane = stack({ top: 300 });
  const at = pane.at();
  assert.equal(pane.grow(900), at + 800);
});

test("the section that was pressed stays under the pointer until the user scrolls", () => {
  const pane = stack({ top: 300 });
  const at = pane.at();
  pane.press(pane.after);
  assert.equal(pane.grow(900), at);
  const other = stack({ top: 300 });
  other.press(other.after);
  other.wheel();
  assert.equal(other.grow(900), at + 800);
});

test("nothing moves while the section itself is in use", () => {
  const pane = stack({ top: 550 });
  pane.press(pane.section);
  pane.grow(900);
  assert.equal(pane.scroller.scrollTop, 550);
});

test("a section that is hidden for a while, and comes back, moves nothing", () => {
  const pane = stack({ top: 550 });
  pane.grow(0);
  pane.grow(100);
  assert.equal(pane.scroller.scrollTop, 550);
});

/** The button of the second section was pressed; Zotero scrolls there. */
function going(top) {
  const pane = stack({ top });
  const { details, after } = pane;
  const doc = after.ownerDocument;
  after.setAttribute("data-pane", "info");
  details.sidenav = doc.createElement("div");
  const button = doc.createElement("button");
  button.setAttribute("data-pane", "info");
  details.sidenav.append(button);
  doc.body.append(details.sidenav);
  details._disableScrollHandler = true;
  button.click();
  return pane;
}

test("on the way to a section a list that comes late pushes nothing away, and the way goes on", () => {
  // the list begins above what is visible, or within it
  for (const top of [550, 300]) {
    const pane = going(top);
    const at = pane.at();
    assert.equal(pane.grow(900), at, `from ${top}`);
    assert.deepEqual(pane.glides, [at], "from here to the section");
    assert.ok(
      pane.scroller.scrollHeight >= pane.scroller.scrollTop + at + VIEW,
      "there is room to bring it to the top",
    );
    // and once more, still on the way
    pane.scroller.scrollTop += 50;
    assert.equal(pane.grow(700), at - 50);
    assert.deepEqual(pane.glides, [at, at - 50]);
  }
});

test("a list that is still far below the view moves nothing, only the aim", () => {
  const pane = going(0);
  pane.scroller.clientHeight = 400;
  pane.scroller.getBoundingClientRect = () => ({ top: 0, bottom: 400 });
  pane.grow(900);
  assert.equal(pane.scroller.scrollTop, 0);
  assert.deepEqual(pane.glides, [1400]);
});

test("at the end of the way it makes sure of the section, unless the user scrolled", () => {
  const end = (by) => {
    const pane = going(550);
    pane.grow(900);
    pane.frame();
    assert.deepEqual(pane.details.scrolledTo, []);
    by?.(pane);
    pane.details._disableScrollHandler = false;
    pane.frame();
    return pane.details.scrolledTo;
  };
  assert.deepEqual(end(), ["info"]);
  assert.deepEqual(
    end((pane) => pane.wheel()),
    [],
  );
});

test("it ends with the section", () => {
  const pane = stack({ top: 550 });
  pane.stop();
  assert.throws(() => pane.grow(900), /still watches/);
});
