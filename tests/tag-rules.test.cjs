const test = require("node:test");
const assert = require("node:assert/strict");
const { createHarness } = require("./helpers.cjs");

const plain = (value) => JSON.parse(JSON.stringify(value));

function fixture(tagRules = []) {
  const h = createHarness({
    mocks: {
      "src/utils/locale.ts": { getString: (id) => id },
      "src/utils/prefs.ts": { getPref: () => "" },
      "src/utils/timers.ts": { setTimeout: () => 1, clearTimeout() {} },
    },
  });
  const { zestConfig } = h.load("src/core/config.ts");
  const rules = h.load("src/tags/rules.ts");
  zestConfig.update((draft) => draft.tagRules.push(...tagRules));
  return { rules, stored: () => plain(zestConfig.get().tagRules) };
}

test("a branch rule covers its descendants, not tags that share its first letters", () => {
  const { rules } = fixture([
    { prefix: "ML", color: "#FF6666" },
    { prefix: "Data/", color: "#2EA8E5" },
  ]);
  for (const [tag, color] of [
    ["ML", "#FF6666"],
    ["ML/Vision/CNN", "#FF6666"],
    ["MLOps", undefined],
    ["Data/Raw", "#2EA8E5"],
    ["Database", undefined],
  ])
    assert.equal(rules.ruleFor(tag, "/")?.color, color, tag);
  assert.equal(rules.ruleFor("ML.Vision", ".")?.color, "#FF6666");
  assert.equal(rules.ruleFor("ML/Vision", "."), undefined);
});

test("colour and emoji are inherited and cleared independently", () => {
  const { rules, stored } = fixture([{ prefix: "ML", color: "#FF6666" }]);
  rules.setTagRule("ML/Vision", { emoji: "👁" });
  assert.deepEqual(plain(rules.ruleFor("ML/Vision/CNN", "/")), {
    color: "#FF6666",
    emoji: "👁",
  });
  rules.setTagRule("ML/Vision", { color: "#5FB236" });
  assert.equal(rules.ruleFor("ML/Vision", "/").color, "#5FB236");
  rules.setTagRule("ML/Vision", { color: undefined, textColor: undefined });
  assert.deepEqual(stored()[1], { prefix: "ML/Vision", emoji: "👁" });
  rules.setTagRule("ML/Vision", { emoji: undefined });
  assert.deepEqual(stored(), [{ prefix: "ML", color: "#FF6666" }]);
  assert.equal(rules.ownRule("ML/Vision"), undefined);
});

test("whole emoji survive input limits and a config round trip", () => {
  const { rules, stored } = fixture();
  const emoji = "👩‍🔬👨‍👩‍👧‍👦🏴󠁧󠁢󠁥󠁮󠁧󠁿";
  assert.equal(rules.shortEmoji(` ${emoji} `), emoji);
  assert.equal(rules.shortEmoji("abcdef"), "abcd");
  rules.setTagRule("ML", { emoji });
  assert.equal(stored()[0].emoji, emoji);
});

test("a renamed branch keeps its style and never overwrites the target's", () => {
  const { rules, stored } = fixture([
    { prefix: "ML", color: "#FF6666" },
    { prefix: "ML/Vision", emoji: "👁" },
    { prefix: "MLOps", color: "#999999" },
    { prefix: "AI/Vision", color: "#5FB236" },
  ]);
  rules.copyTagRules("ML", "AI", "/");
  assert.deepEqual(stored().slice(4), [{ prefix: "AI", color: "#FF6666" }]);
  assert.equal(stored().length, 5);
});
