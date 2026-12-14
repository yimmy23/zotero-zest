const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");
const { windowFixture } = require("./dialog-fixture.cjs");

function fixture() {
  const harness = createHarness({
    mocks: {
      "src/utils/locale.ts": {
        getString: (id, options) =>
          options ? `${id} ${options.args.name}` : id,
      },
    },
  });
  const { mountMatrixPresets } = harness.load("src/panes/matrixPresets.ts");
  const filters = {
    tag: "Methods",
    color: "#ffd400",
    type: "highlight",
    commentsOnly: true,
    sort: "title",
    get query() {
      throw new Error("preset read the search text");
    },
    get item() {
      throw new Error("preset read the document identity");
    },
  };
  const applied = [];
  const mount = (win = windowFixture()) => {
    const doc = win.document;
    const host = doc.createElement("div");
    doc.body.append(host);
    mountMatrixPresets(
      host,
      () => filters,
      (value) => applied.push(value),
    );
    const find = (action) =>
      host.querySelector(".zest-matrix-preset-" + action);
    const save = (name) => {
      find("save").click();
      find("name").value = name;
      find("confirm").click();
    };
    return { win, doc, host, find, save };
  };
  return { filters, applied, mount };
}

test("presets capture only the five reusable filters and apply a copy on explicit action", () => {
  const { filters, applied, mount } = fixture();
  const { find, save } = mount();
  assert.equal(find("list"), null);
  save(" Methods review ");
  assert.equal(find("list").value, "Methods review");
  assert.equal(applied.length, 0);
  filters.tag = "Next selection";
  find("apply").click();
  assert.deepEqual(
    { ...applied[0] },
    {
      tag: "Methods",
      color: "#ffd400",
      type: "highlight",
      commentsOnly: true,
      sort: "title",
    },
  );
  applied[0].tag = "mutated";
  find("apply").click();
  assert.equal(applied[1].tag, "Methods");
});

test("inline naming rejects empty and duplicate names, respects IME, and cancels with Escape", () => {
  const { mount, filters, applied } = fixture();
  const { find, doc } = mount();
  find("save").click();
  const name = find("name");
  assert.equal(doc.activeElement, name);
  name.value = " ";
  find("confirm").click();
  assert.equal(find("note").getAttribute("role"), "alert");
  assert.equal(doc.activeElement, name);
  name.value = "方法";
  name.dispatch("keydown", { key: "Enter", isComposing: true });
  assert.equal(find("name"), name);
  name.dispatch("keydown", { key: "Enter" });
  assert.equal(doc.activeElement, find("list"));
  filters.tag = "Other";
  find("save").click();
  find("name").value = " 方法 ";
  find("confirm").click();
  assert.equal(find("note").textContent, "matrix-preset-duplicate");
  find("name").dispatch("keydown", { key: "Escape" });
  assert.equal(doc.activeElement, find("save"));
  find("apply").click();
  assert.equal(applied[0].tag, "Methods");
});

test("renaming a preset preserves its original filters and deletion requires confirmation", () => {
  const { mount, filters, applied } = fixture();
  const { find, doc, save, host } = mount();
  save("A");
  filters.tag = "Other";
  save("B");
  find("list").value = "A";
  find("rename").click();
  assert.equal(find("name").value, "A");
  find("name").value = "B";
  find("confirm").click();
  assert.equal(find("note").textContent, "matrix-preset-duplicate");
  find("name").value = "<img src=x>";
  find("confirm").click();
  assert.equal(find("list").value, "<img src=x>");
  assert.equal(host.querySelector("img"), null);
  assert.equal(applied.length, 0);
  find("apply").click();
  assert.equal(applied[0].tag, "Methods");
  find("delete").click();
  assert.ok(find("note").textContent.includes("<img src=x>"));
  assert.equal(doc.activeElement, find("cancel"));
  find("cancel").click();
  assert.equal(find("list").value, "<img src=x>");
  find("delete").click();
  find("confirm").click();
  assert.equal(find("list").value, "B");
  assert.equal(doc.activeElement, find("list"));
  find("delete").click();
  find("confirm").click();
  assert.equal(find("list"), null);
  assert.equal(doc.activeElement, find("save"));
  assert.equal(applied.length, 1);
});

test("a matrix retains its presets across remounts but never shares them with other windows", () => {
  const { mount, applied } = fixture();
  const first = mount();
  first.save("方法复核");
  const oldApply = first.find("apply");
  first.host.remove();
  oldApply.click();
  const second = mount();
  assert.equal(second.find("list"), null);
  second.save("Other");
  const again = mount(first.win);
  assert.equal(again.find("list")?.value, "方法复核");
  assert.equal(again.find("list").children.length, 1);
  again.find("delete").click();
  again.find("cancel").dispatch("keydown", { key: "Escape" });
  assert.equal(again.find("list").value, "方法复核");
  again.win.close();
  again.find("apply").click();
  assert.equal(applied.length, 0);
});
