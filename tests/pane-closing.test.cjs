const test = require("node:test");
const assert = require("node:assert/strict");
const { itemPanes } = require("./pane-fixture.cjs");

/** The section in a pane that is scrolled, as Zotero lays one out. */
function scrolled(app, paneID, { top = 3496, height = 746, min = 0 } = {}) {
  const pane = app.show(paneID);
  const { body, details } = pane;
  const holder = body.parentElement;
  const section = body.ownerDocument.createXULElement("collapsible-section");
  holder.append(section);
  section.append(body);
  details._minScrollHeight = min;
  details.scrollTop = top;
  details.clientHeight = height;
  return {
    ...pane,
    toggle(open) {
      section.toggleAttribute("open", open);
      pane.section.onToggle(pane.props);
      return details._minScrollHeight;
    },
  };
}

test("closing a section doesn't scroll the item pane", () => {
  const app = itemPanes();
  for (const paneID of ["info", "reading", "annots"]) {
    const pane = scrolled(app, paneID);
    assert.equal(pane.toggle(true), 0, "nothing is kept free for an open one");
    assert.equal(pane.toggle(false), 3496 + 746, paneID);
  }
});

test("room that Zotero keeps free already is not taken away", () => {
  assert.equal(
    scrolled(itemPanes(), "info", { min: 5000 }).toggle(false),
    5000,
  );
});

test("a pane that isn't on screen, or works otherwise, is left alone", () => {
  const app = itemPanes();
  assert.equal(scrolled(app, "info", { height: 0 }).toggle(false), 0);
  const other = scrolled(app, "info", { min: undefined });
  other.details._minScrollHeight = undefined;
  assert.equal(other.toggle(false), undefined);
});
