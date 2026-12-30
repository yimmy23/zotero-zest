/**
 * Firefox's login manager. Zotero 10 and Zotero 11 each remove a login in a way
 * of their own, and neither has the other's.
 */
function loginManager(version = 11) {
  const same = (one, two) =>
    ["origin", "httpRealm", "username"].every(
      (name) => one[name] === two[name],
    );
  const manager = {
    all: [],
    /** the reader hasn't unlocked it */
    locked: false,
    check() {
      if (manager.locked) throw new Error("the login manager is locked");
    },
    async searchLoginsAsync({ origin, httpRealm }) {
      manager.check();
      return manager.all.filter(
        (one) => one.origin === origin && one.httpRealm === httpRealm,
      );
    },
    async addLoginAsync(login) {
      manager.check();
      if (manager.all.some((one) => same(one, login)))
        throw new Error("This login already exists.");
      manager.all.push(login);
    },
  };
  const remove = (login) => {
    manager.check();
    const at = manager.all.indexOf(login);
    if (at < 0) throw new Error("No matching logins");
    manager.all.splice(at, 1);
  };
  if (version >= 11) manager.removeLoginAsync = async (login) => remove(login);
  else manager.removeLogin = remove;
  return manager;
}

/** What makes a login: `Components.Constructor(…)` of nsILoginInfo. */
function LoginInfo(origin, _action, httpRealm, username, password) {
  Object.assign(this, { origin, httpRealm, username, password });
}

module.exports = { LoginInfo, loginManager };
