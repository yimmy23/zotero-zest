import { say } from "../ui/say";
import { getString } from "../utils/locale";
import { showInRefs, type RefsPlace } from "./refs";

/** Turn to a paper in Refs, and say so where that doesn't work. */
export async function openInRefs(place: RefsPlace, win?: Window) {
  if (await showInRefs(place)) return true;
  say(
    "refs",
    { kind: "error", text: getString("refs-not-shown"), timeout: 6000 },
    win,
  );
  return false;
}
