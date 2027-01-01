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
  scroller.scrollBy = ({ top: by }) => {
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

test("on the way to a section it waits, and then goes there once more", () => {
  const go = (by) => {
    const pane = stack({ top: 550 });
    const { details, after } = pane;
    const doc = after.ownerDocument;
    details.sidenav = doc.createElement("div");
    const button = doc.createElement("button");
    button.setAttribute("data-pane", "info");
    details.sidenav.append(button);
    doc.body.append(details.sidenav);
    details._disableScrollHandler = true;
    button.click();
    pane.grow(900);
    pane.frame();
    assert.deepEqual(details.scrolledTo, []);
    by?.(pane);
    details._disableScrollHandler = false;
    pane.frame();
    return { to: details.scrolledTo, top: pane.scroller.scrollTop };
  };
  assert.deepEqual(go(), { to: ["info"], top: 550 });
  assert.deepEqual(
    go((pane) => pane.wheel()),
    { to: [], top: 550 },
  );
});

test("it ends with the section", () => {
  const pane = stack({ top: 550 });
  pane.stop();
  assert.throws(() => pane.grow(900), /still watches/);
});
