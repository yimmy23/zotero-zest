/**
 * Zest's pane in Zotero's settings — run inside the DEV Zotero instance:
 *   scripts/dev-eval.sh -f scripts/preferences-probe.js
 *
 * Whether the pane loads, one group at a time; whether every control stands in
 * its line, in a narrow pane too; whether the sample follows; whether Zotero's
 * own search reaches what is folded away and leaves out what it isn't about; and
 * that a stored key never gets into the window. Restores every preference it
 * touches, asks no service anything.
 */
const out = { zotero: Zotero.version, ok: [], fail: [], notes: [] };
const check = (name, pass, note) => {
  (pass ? out.ok : out.fail).push(name);
  if (note) out.notes.push(`${name}: ${note}`);
};
const delay = (ms) => Zotero.Promise.delay(ms);
const until = async (condition, ms = 5000) => {
  for (let waited = 0; waited < ms; waited += 50) {
    const value = await condition();
    if (value) return value;
    await delay(50);
  }
  return condition();
};
const prefKey = (name) => `extensions.zotero.zest.${name}`;
const saved = new Map();
const setPref = (name, value) => {
  if (!saved.has(name)) saved.set(name, Zotero.Prefs.get(prefKey(name), true));
  Zotero.Prefs.set(prefKey(name), value, true);
};
const visible = (node) => !!node?.getClientRects().length;

const settingsWindow = () =>
  [...Services.wm.getEnumerator("zotero:pref")].find((win) => !win.closed);
settingsWindow()?.close();
await until(() => !settingsWindow());

// a made-up key, and only where there is none
const KEY = "zest-probe-made-up-key";
const keyIsFree = !(await dev.secrets.getSecret("deepseek"));
if (keyIsFree) await dev.secrets.setSecret("deepseek", KEY);

try {
  /* ---------- 1. the pane loads, at the group that was asked for ---------- */
  dev.settings.openZestPreferences("data");
  const win = await until(settingsWindow);
  const root = await until(() => {
    const node = win?.document.getElementById("zest-prefs");
    return node?.querySelector(".zest-set-tabs > button") ? node : null;
  });
  if (!root) throw new Error("Zest's settings did not load");
  await delay(200);
  const doc = win.document;
  const tabs = [...root.querySelectorAll(".zest-set-tabs > button")];
  const groups = [...root.querySelectorAll(":scope > groupbox")];
  const head = root.querySelector(":scope > .zest-set-head");
  const sample = root.querySelector(".zest-set-preview");
  const group = (name) => groups.find((box) => box.dataset.group === name);
  const shown = () =>
    groups.filter(visible).map((box) => box.dataset.group ?? "?");
  check(
    "preferences.everyGroupIsBuilt",
    tabs.length === 6 &&
      groups.length === 6 &&
      groups.every((box) => box.querySelector(".zest-set-row")) &&
      groups.every(
        (box) =>
          !box.querySelector(".zest-set-list > .zest-set-caption:only-child"),
      ),
    groups
      .map(
        (box) =>
          `${box.dataset.group} ${box.querySelectorAll(".zest-set-row").length}`,
      )
      .join(", "),
  );
  check(
    "preferences.opensAtTheGroupAskedFor",
    shown().join() === "data" &&
      tabs.find((tab) => tab.getAttribute("aria-selected") === "true") ===
        tabs[4],
    shown().join(),
  );
  const seen = [];
  for (const tab of tabs) {
    tab.click();
    seen.push(shown().join("+"));
  }
  check(
    "preferences.oneGroupAtATime",
    seen.join() === "list,side,workbench,colors,data,ai",
    seen.join(),
  );
  tabs[1].click();
  tabs[1].focus();
  tabs[1].dispatchEvent(
    new win.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
  );
  check(
    "preferences.arrowKeysWalkTheTabs",
    shown().join() === "workbench" && doc.activeElement === tabs[2],
    `${shown().join()} / ${doc.activeElement?.textContent}`,
  );

  /* ---------- 2. nothing leaves its line, wide or narrow ---------- */
  const controls = "button, input, select";
  const problemsIn = (box) => {
    const problems = [];
    const edge = root.getBoundingClientRect();
    const say = (node, what) =>
      problems.push(
        `${box.dataset.group}: ${what} "${(node.getAttribute("aria-label") || node.textContent || node.id).trim().slice(0, 40)}"`,
      );
    for (const node of box.querySelectorAll(controls)) {
      if (!visible(node)) continue;
      const { left, right, width, height } = node.getBoundingClientRect();
      if (left < edge.left - 1 || right > edge.right + 1) say(node, "outside");
      if (width < 12 || height < 12) say(node, "squeezed");
    }
    for (const line of box.querySelectorAll(
      ".zest-set-line, .zest-set-item, .zest-set-side, .zest-set-buttons, .zest-set-entry",
    )) {
      if (!visible(line)) continue;
      const parts = [...line.children].filter(visible);
      for (let i = 1; i < parts.length; i++) {
        const before = parts[i - 1].getBoundingClientRect();
        const after = parts[i].getBoundingClientRect();
        const sameLine =
          Math.min(before.bottom, after.bottom) -
            Math.max(before.top, after.top) >
          2;
        if (sameLine && before.right > after.left + 1)
          say(parts[i], "over its neighbour");
      }
    }
    for (const name of box.querySelectorAll(".zest-set-name"))
      if (visible(name) && name.scrollWidth > name.clientWidth + 1)
        if (win.getComputedStyle(name).display !== "inline") say(name, "cut");
    if (root.scrollWidth > root.clientWidth + 1) say(box, "sideways scrolling");
    return problems;
  };
  const unfold = (on) => {
    for (const more of root.querySelectorAll(".zest-set-more"))
      if ((more.getAttribute("aria-expanded") === "true") !== on) more.click();
  };
  const survey = () => {
    const problems = [];
    for (const [index, tab] of tabs.entries()) {
      tab.click();
      problems.push(...problemsIn(groups[index]));
    }
    return problems;
  };
  let problems = survey();
  check(
    "preferences.linesHoldTheirControls",
    !problems.length,
    problems.join(" | "),
  );
  unfold(true);
  problems = survey();
  check(
    "preferences.detailsHoldTheirControls",
    !problems.length,
    problems.join(" | "),
  );
  const style = root.getAttribute("style") ?? "";
  try {
    root.style.maxWidth = "420px";
    await delay(100);
    problems = survey();
    check(
      "preferences.narrowPaneNoOverflow",
      root.clientWidth <= 420 && !problems.length,
      `${root.clientWidth}/${root.scrollWidth}px ${problems.join(" | ")}`,
    );
  } finally {
    root.setAttribute("style", style);
  }

  // Gecko draws the menu of a select itself, and only for a window in front.
  tabs[0].click();
  const select = [...root.querySelectorAll("select")].find(visible);
  for (let i = 0; i < 20 && !doc.hasFocus(); i++) {
    win.focus();
    await delay(50);
  }
  if (select && doc.hasFocus()) {
    select.focus();
    const activation = win.windowUtils.setHandlingUserInput(true);
    try {
      select.showPicker();
    } finally {
      activation.destruct();
    }
    const popup = await until(() => {
      const node = doc.getElementById("ContentSelectDropdownPopup");
      return node?.state === "open" ? node : null;
    }, 1500);
    check(
      "preferences.selectsOpenTheirMenu",
      popup?.querySelectorAll("menuitem").length === select.options.length,
      `${select.getAttribute("aria-label")}: ${popup?.querySelectorAll("menuitem").length} of ${select.options.length}`,
    );
    popup?.hidePopup();
    await until(() => !popup || popup.state === "closed", 1500);
  } else
    out.notes.push(
      "preferences.selectsOpenTheirMenu: skipped, Zotero is in the background",
    );

  /* ---------- 3. the head stays, with a sample that follows ---------- */
  tabs[0].click();
  let scroller = root.parentElement;
  while (
    scroller &&
    !(
      scroller.scrollHeight > scroller.clientHeight + 1 &&
      /auto|scroll/.test(win.getComputedStyle(scroller).overflowY)
    )
  )
    scroller = scroller.parentElement;
  if (scroller) {
    scroller.scrollTop = scroller.scrollHeight;
    await delay(150);
    const top = scroller.getBoundingClientRect().top;
    const at = head.getBoundingClientRect();
    check(
      "preferences.headStaysInSight",
      Math.abs(at.top - top) < 24 && at.height < scroller.clientHeight * 0.6,
      `${Math.round(at.top - top)}px from the top, ${Math.round(at.height)} of ${scroller.clientHeight}px`,
    );
    scroller.scrollTop = 0;
  } else check("preferences.headStaysInSight", false, "nothing scrolls");
  unfold(false);
  const sampleAt = tabs.map((tab) => {
    tab.click();
    return visible(sample) ? "yes" : "no";
  });
  check(
    "preferences.sampleOnlyWhereItHelps",
    sampleAt.join() === "yes,no,no,yes,no,no",
    sampleAt.join(),
  );
  tabs[0].click();
  const column = (key) => sample.querySelectorAll(`.row .zest-${key}`).length;
  setPref("column.venue.enable", false);
  await delay(50);
  const without = column("venue");
  setPref("column.venue.enable", true);
  await delay(50);
  check(
    "preferences.sampleFollowsAColumn",
    without === 0 && column("venue") === 4,
    `${without} → ${column("venue")}`,
  );
  setPref("column.rating.enable", true);
  setPref("rating.display", "column");
  await delay(50);
  const star = () =>
    win.getComputedStyle(sample.querySelector(".zest-star.on")).color;
  setPref("rating.color", "");
  await delay(50);
  const gold = star();
  setPref("rating.color", "blue");
  await delay(50);
  check(
    "preferences.sampleFollowsAColour",
    gold !== star(),
    `${gold} → ${star()}`,
  );
  setPref("rating.color", "");

  /* ---------- 4. AI: off, by API key first, one service at a time ---------- */
  tabs[5].click();
  const services = [...group("ai").querySelectorAll(".zest-set-service")];
  const servicesShown = () =>
    services.flatMap((node, index) => (visible(node) ? [index] : []));
  setPref("ai.service", "deepseek");
  await delay(50);
  const first = servicesShown().join();
  setPref("ai.service", "paste");
  await delay(50);
  check(
    "preferences.onlyChosenAIServiceShown",
    services.length === dev.aiService.SERVICES.length &&
      first === String(dev.aiService.SERVICES.indexOf("deepseek")) &&
      servicesShown().join() ===
        String(dev.aiService.SERVICES.indexOf("paste")),
    `${first} → ${servicesShown().join()}`,
  );

  /* ---------- 5. a stored key is said, never shown ---------- */
  setPref("ai.service", "deepseek");
  await delay(50);
  if (keyIsFree) {
    const key =
      services[dev.aiService.SERVICES.indexOf("deepseek")].querySelector(
        "input",
      );
    await until(() => key.value);
    const everything = () =>
      root.outerHTML +
      [...root.querySelectorAll("input")].map((node) => node.value).join("\n");
    const resting = key.value;
    const untouched = !everything().includes(KEY);
    // a window in the background gets no focus events of its own
    const turn = (type) => {
      key[type]();
      key.dispatchEvent(new win.FocusEvent(type));
    };
    turn("focus");
    const editing = key.type === "password" && key.value === "";
    turn("blur");
    check(
      "preferences.storedKeyNeverEntersTheWindow",
      !!resting &&
        !resting.includes(KEY) &&
        untouched &&
        editing &&
        key.value === resting &&
        !everything().includes(KEY) &&
        (await dev.secrets.getSecret("deepseek")) === KEY,
      `${resting} / ${key.type}`,
    );
  } else out.notes.push("a DeepSeek key is stored here: key check skipped");

  /* ---------- 6. Zotero's own search leaves only the lines with the word ---------- */
  tabs[0].click();
  const search = doc.getElementById("prefs-search");
  const label = group("data").querySelector(
    ".zest-set-details .zest-set-item > label",
  );
  if (search && label) {
    const find = async (text) => {
      search.value = text;
      search.dispatchEvent(new win.Event("command", { bubbles: true }));
      await delay(900);
    };
    const lines = () =>
      [...root.querySelectorAll(".zest-set-row")].filter(visible);
    const names = () =>
      lines().map((row) => row.querySelector(".zest-set-name").textContent);
    const word = label.textContent.trim();
    await find(word);
    const hit = [...group("data").querySelectorAll("label")].find(
      (node) => node.textContent.trim() === word,
    );
    check(
      "preferences.searchReachesFoldedLines",
      visible(group("data")) && visible(hit) && !visible(head),
      `"${word}" in ${shown().join() || "none"}`,
    );
    check(
      "preferences.searchLeavesOnlyLinesWithTheWord",
      lines().every((row) =>
        row.textContent.toLowerCase().includes(word.toLowerCase()),
      ),
      `"${word}": ${names().join(", ")}`,
    );
    // a service that is only a choice in a list
    await find("DeepSeek");
    check(
      "preferences.searchFindsAChoiceInAList",
      shown().join() === "ai" && lines().length === 1,
      `${shown().join() || "none"}: ${names().join(", ")}`,
    );
    await find("");
    dev.settings.openZestPreferences("side");
    await until(() => visible(group("side")));
    check(
      "preferences.searchLeavesOneGroupAgain",
      shown().join() === "side" &&
        visible(head) &&
        !visible(group("data").querySelector(".zest-set-details")),
      shown().join(),
    );
  } else
    check(
      "preferences.searchReachesFoldedLines",
      false,
      `search field ${!!search}, label ${!!label}`,
    );
  win.close();
  await until(() => !settingsWindow());
} finally {
  for (const [name, value] of saved) {
    if (value === undefined) Zotero.Prefs.clear(prefKey(name), true);
    else Zotero.Prefs.set(prefKey(name), value, true);
  }
  if (keyIsFree) await dev.secrets.setSecret("deepseek", "");
}
out.summary = `${out.ok.length} ok · ${out.fail.length} fail`;
return JSON.stringify(out, null, 2);
