import { config } from "../package.json";
import { createCopy } from "./addon";

// The guard is on OUR copy having an addon, not on the global being free.
// An upgrade loads the new copy while the old one is still registered, so a
// global that is already taken says nothing about whether this copy is set up
// — deferring to it would leave this copy with no `addon` at all, and every
// hook below would throw. The outgoing copy's shutdown hands the name back
// only if it still owns it (see hooks.onShutdown).
if (!zestScope.addon) {
  const copy = createCopy();
  // every module reads these two as globals of this copy's own scope
  zestScope.addon = copy;
  zestScope.ztoolkit = copy.data.ztoolkit;
  (Zotero as any)[config.addonInstance] = copy;
}
