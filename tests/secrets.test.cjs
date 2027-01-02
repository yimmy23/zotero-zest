const assert = require("node:assert/strict");
const test = require("node:test");
const { setImmediate } = require("node:timers/promises");
const { createHarness } = require("./helpers.cjs");
const { LoginInfo, loginManager } = require("./logins.cjs");

const PREFIX = "extensions.zotero.zest.secret.";

function fixture(version) {
  const prefs = new Map();
  const logs = [];
  const manager = loginManager(version);
  const h = createHarness({
    globals: {
      ztoolkit: { log: (...args) => logs.push(args) },
      Zotero: {
        Prefs: {
          get: (key) => prefs.get(key),
          set: (key, value) => prefs.set(key, value),
          clear: (key) => prefs.delete(key),
        },
      },
      Services: { logins: manager },
      Ci: { nsILoginInfo: {} },
      Components: { Constructor: () => LoginInfo },
    },
  });
  /** a login that is there already */
  const add = (name, password, username = name) =>
    manager.all.push({
      origin: "chrome://zest",
      httpRealm: name,
      username,
      password,
    });
  /** the way this Zotero removes one, for a test that breaks it */
  const removal = version >= 11 ? "removeLoginAsync" : "removeLogin";
  return {
    ...h,
    ...h.load("src/core/secrets.ts"),
    manager,
    removal,
    logs,
    add,
    /** what a version up to 1.7.4 left in the preferences */
    leave(name, key, marked) {
      prefs.set(PREFIX + name, key);
      if (marked) prefs.set(`${PREFIX}${name}PrefWins`, true);
    },
    keys: (name) =>
      manager.all
        .filter((one) => one.httpRealm === name)
        .map((one) => one.password),
    prefs: () => Object.fromEntries(prefs),
    /** Zest again, after a restart */
    again: () =>
      createHarness({ globals: h.context }).load("src/core/secrets.ts"),
  };
}

for (const version of [10, 11]) {
  const on = (name, run) =>
    test(`Zotero ${version}: ${name}`, () => run(fixture(version)));

  on(
    "the key for OpenAlex is the one Refs has, and there is one",
    async (h) => {
      const all = () =>
        h.manager.all.map(({ origin, httpRealm, username, password }) =>
          [origin, httpRealm, username, password].join(" "),
        );
      const name = "openAlexApiKey";
      h.manager.all.push({
        origin: "chrome://refs",
        httpRealm: name,
        username: name,
        password: "from-refs",
      });
      assert.equal(await h.getSecret(name), "from-refs");
      await h.setSecret("openai", "only-zest");
      await h.setSecret(name, "from-zest");
      assert.deepEqual(all(), [
        "chrome://zest openai openai only-zest",
        `chrome://refs ${name} ${name} from-zest`,
      ]);
      assert.equal(await h.setSecret(name, ""), "removed");
      assert.deepEqual(all(), ["chrome://zest openai openai only-zest"]);
    },
  );

  on(
    "a key is saved, replaced and removed, and is in no preference",
    async (h) => {
      assert.equal(await h.getSecret("openai"), "");
      assert.equal(await h.setSecret("openai", " fixture-first "), "saved");
      assert.equal(await h.getSecret("openai"), "fixture-first");
      assert.equal(await h.setSecret("openai", "fixture-second"), "saved");
      assert.deepEqual(h.keys("openai"), ["fixture-second"]);
      assert.equal(await h.getSecret("openai"), "fixture-second");
      assert.equal(await h.setSecret("openai", "  "), "removed");
      assert.deepEqual(h.keys("openai"), []);
      assert.equal(await h.getSecret("openai"), "");
      assert.deepEqual(h.prefs(), {});
      assert.deepEqual(h.logs, []);
    },
  );

  on("a key that can't be saved is saved nowhere", async (h) => {
    h.manager.locked = true;
    assert.equal(await h.setSecret("claude", "fixture-key"), "unsaved");
    assert.deepEqual(h.prefs(), {});
    assert.equal(h.secretIsInPrefs("claude"), false);
    assert.equal(await h.getSecret("claude"), "");
    h.manager.locked = false;
    assert.equal(await h.setSecret("claude", "fixture-key"), "saved");
    assert.equal(await h.getSecret("claude"), "fixture-key");
  });

  on(
    "the key before stays in use when the next one can't be saved",
    async (h) => {
      for (const broken of [
        () => {
          throw new Error("fixture-next is not welcome");
        },
        () => {},
      ]) {
        const works = h.manager[h.removal];
        assert.equal(await h.setSecret("deepseek", "fixture-old"), "saved");
        h.manager[h.removal] = broken;
        assert.equal(await h.setSecret("deepseek", "fixture-next"), "unsaved");
        assert.equal(await h.getSecret("deepseek"), "fixture-old");
        assert.deepEqual(h.prefs(), {});
        h.manager[h.removal] = works;
      }
      assert.deepEqual(h.logs, []);
    },
  );

  on(
    "a removed key is not used while the login manager still has it",
    async (h) => {
      h.add("easyscholar", "fixture-old");
      const works = h.manager[h.removal];
      h.manager[h.removal] = () => {
        throw new Error("Locked");
      };
      assert.equal(await h.setSecret("easyscholar", ""), "clear-pending");
      assert.deepEqual(h.keys("easyscholar"), ["fixture-old"]);
      assert.equal(h.secretClearPending("easyscholar"), true);
      assert.equal(h.secretIsInPrefs("easyscholar"), false);
      assert.equal(await h.getSecret("easyscholar"), "");
      // nor after a restart
      assert.equal(await h.again().getSecret("easyscholar"), "");
      assert.equal(await h.setSecret("easyscholar", ""), "clear-pending");
      // it is gone as soon as that is possible, without being asked again
      h.manager[h.removal] = works;
      await h.again().tidySecrets();
      assert.deepEqual(h.keys("easyscholar"), []);
      assert.equal(h.secretClearPending("easyscholar"), false);
      assert.deepEqual(h.prefs(), {});
      assert.deepEqual(h.logs, []);
    },
  );

  on(
    "a removal still owed takes the old key, not one saved in Refs since",
    async (h) => {
      const name = "openAlexApiKey";
      const save = (password, timePasswordChanged) =>
        (h.manager.all = [
          {
            origin: "chrome://refs",
            httpRealm: name,
            username: name,
            password,
            timePasswordChanged,
          },
        ]);
      for (const [since, left] of [
        [-60_000, []],
        [60_000, ["fixture-from-refs"]],
      ]) {
        save("fixture-old", Date.now() - 120_000);
        h.manager.locked = true;
        assert.equal(await h.setSecret(name, ""), "clear-pending");
        assert.doesNotMatch(JSON.stringify(h.prefs()), /fixture/);
        h.manager.locked = false;
        save("fixture-from-refs", Date.now() + since);
        // also after a restart
        assert.equal(await h.again().getSecret(name), left[0] ?? "");
        assert.deepEqual(h.keys(name), left);
        assert.equal(h.secretClearPending(name), false);
        assert.deepEqual(h.prefs(), {});
      }
    },
  );

  on("a new key replaces one whose removal is still owed", async (h) => {
    h.add("openai", "fixture-old");
    h.manager.locked = true;
    assert.equal(await h.setSecret("openai", ""), "clear-pending");
    assert.equal(await h.setSecret("openai", "fixture-new"), "unsaved");
    assert.equal(await h.getSecret("openai"), "");
    h.manager.locked = false;
    assert.equal(await h.setSecret("openai", "fixture-new"), "saved");
    assert.deepEqual(h.keys("openai"), ["fixture-new"]);
    assert.deepEqual(h.prefs(), {});
  });

  on(
    "keys that 1.7.4 left in the clear move to the login manager",
    async (h) => {
      // replaced: the preference has the newer one
      h.add("semanticscholar", "fixture-stale");
      h.leave("semanticscholar", "fixture-newer", true);
      // from before there was a mark: the login manager has the newer one
      h.add("easyscholar", "fixture-kept");
      h.leave("easyscholar", "fixture-ancient");
      // never got there
      h.leave("openai", "fixture-only");
      // removed, but not by the login manager
      h.add("claude", "fixture-removed");
      h.leave("claude", "", true);
      assert.equal(h.secretIsInPrefs("semanticscholar"), true);

      await h.tidySecrets();
      assert.deepEqual(h.keys("semanticscholar"), ["fixture-newer"]);
      assert.deepEqual(h.keys("easyscholar"), ["fixture-kept"]);
      assert.deepEqual(h.keys("openai"), ["fixture-only"]);
      assert.deepEqual(h.keys("claude"), []);
      assert.deepEqual(h.prefs(), {});
      assert.deepEqual(h.logs, []);
    },
  );

  on(
    "one that can't be moved yet is used meanwhile, and moved later",
    async (h) => {
      h.add("openai", "fixture-stale");
      h.leave("openai", "fixture-newer", true);
      h.manager.locked = true;
      await h.tidySecrets();
      assert.equal(await h.getSecret("openai"), "fixture-newer");
      assert.equal(h.secretIsInPrefs("openai"), true);
      h.manager.locked = false;
      assert.equal(await h.getSecret("openai"), "fixture-newer");
      assert.equal(h.secretIsInPrefs("openai"), false);
      assert.deepEqual(h.keys("openai"), ["fixture-newer"]);
      assert.deepEqual(h.prefs(), {});
    },
  );

  on("a login manager that adds nothing takes no key along", async (h) => {
    h.leave("claude", "fixture-only");
    const add = h.manager.addLoginAsync;
    h.manager.addLoginAsync = async () => {};
    await h.tidySecrets();
    assert.equal(await h.getSecret("claude"), "fixture-only");
    h.manager.addLoginAsync = add;
    assert.equal(await h.getSecret("claude"), "fixture-only");
    assert.deepEqual(h.prefs(), {});
  });

  on("duplicates of ours go, and what is somebody else's stays", async (h) => {
    h.add("semanticscholar", "fixture-old-1");
    h.add("semanticscholar", "fixture-old-2");
    h.add("semanticscholar", "fixture-foreign", "another-owner");
    assert.equal(await h.setSecret("semanticscholar", "fixture-new"), "saved");
    assert.deepEqual(h.keys("semanticscholar"), [
      "fixture-foreign",
      "fixture-new",
    ]);
    assert.equal(await h.getSecret("semanticscholar"), "fixture-new");
    assert.equal(await h.setSecret("semanticscholar", ""), "removed");
    assert.deepEqual(h.keys("semanticscholar"), ["fixture-foreign"]);
  });

  on("of two saves at once the later one counts", async (h) => {
    const add = h.manager.addLoginAsync;
    let release;
    let additions = 0;
    h.manager.addLoginAsync = async (login) => {
      if (++additions === 1) await new Promise((go) => (release = go));
      await add(login);
    };
    const first = h.setSecret("openai", "fixture-first");
    await setImmediate();
    const second = h.setSecret("openai", "fixture-second");
    const read = h.getSecret("openai");
    await setImmediate();
    assert.equal(additions, 1);
    release();
    assert.equal(await first, "saved");
    assert.equal(await second, "saved");
    assert.equal(await read, "fixture-second");
    assert.deepEqual(h.keys("openai"), ["fixture-second"]);
  });

  on(
    "a key saved while an old one is being moved is the one that stays",
    async (h) => {
      h.leave("openai", "fixture-ancient", true);
      const add = h.manager.addLoginAsync;
      let release;
      h.manager.addLoginAsync = async (login) => {
        h.manager.addLoginAsync = add;
        await new Promise((go) => (release = go));
        await add(login);
      };
      const moved = h.tidySecrets();
      await setImmediate();
      const saved = h.setSecret("openai", "fixture-new");
      await setImmediate();
      release();
      await moved;
      assert.equal(await saved, "saved");
      assert.deepEqual(h.keys("openai"), ["fixture-new"]);
      assert.deepEqual(h.prefs(), {});
    },
  );

  on(
    "a read that began before the removal can't bring the key back",
    async (h) => {
      h.add("openai", "fixture-old");
      const search = h.manager.searchLoginsAsync;
      let release;
      let searches = 0;
      h.manager.searchLoginsAsync = async (options) => {
        const found = await search(options);
        if (++searches === 1) await new Promise((go) => (release = go));
        return found;
      };
      const read = h.getSecret("openai");
      await setImmediate();
      assert.equal(await h.setSecret("openai", ""), "removed");
      release();
      assert.equal(await read, "");
    },
  );

  on("what goes wrong is told without the key", async (h) => {
    h.manager.searchLoginsAsync = async () => {
      throw new Error("fixture-key");
    };
    assert.equal(await h.setSecret("openai", "fixture-key"), "unsaved");
    h.context.Zotero.Prefs.set = () => {
      throw new Error("fixture-key");
    };
    await assert.rejects(h.setSecret("openai", ""), {
      message: "Could not update secret storage",
    });
    assert.deepEqual(h.logs, []);
  });
}
