import {
  itemsViewOf,
  selectedCollectionOf,
  selectedRowsOf,
  type LibraryHost,
} from "../host/library";
import { USE_LABELS } from "../panes/useLabels";
import { useOf } from "../reading/notes";
import type { PaperUse } from "../tags/uses";
import { getString } from "../utils/locale";

/**
 * Which papers the workbench looks at. Chosen once, in the sidebar, and used
 * by every page.
 */
export interface WorkScope {
  kind: "view" | "selected" | "library" | "collection";
  libraryID: number;
  collectionID?: number;
  /** only papers kept for this use */
  use?: PaperUse;
}

export interface ScopeSource {
  current(): WorkScope;
  /** the collection the scope amounts to, when it is exactly one */
  collection(): Zotero.Collection | undefined;
  /** a test for papers that are already at hand; walks nothing else */
  includes(): (item: Zotero.Item) => boolean;
  /** every paper in the scope */
  items(): Promise<Zotero.Item[]>;
  /** the same words for as long as it is the same list, whatever is in it */
  place(): string;
  /** whether it follows the library view, which can move on by itself */
  live(): boolean;
}

export const libraryIDOf = (host?: LibraryHost): number =>
  selectedRowsOf(host)[0]?.ref?.libraryID ?? Zotero.Libraries.userLibraryID;

/** "免疫治疗", or "免疫治疗 · 背景" when a use narrows it. */
export function scopeName({ kind, libraryID, collectionID, use }: WorkScope) {
  const name =
    kind === "view"
      ? getString("works-scope-view")
      : kind === "selected"
        ? getString("workbench-scope-selected")
        : kind === "library"
          ? Zotero.Libraries.getName(libraryID)
          : (Zotero.Collections.get(collectionID!) as Zotero.Collection)?.name;
  return [name, use && getString(USE_LABELS[use])].filter(Boolean).join(" · ");
}

/** A group's papers are not in memory before the group has been opened. */
export const libraryReady = (libraryID: number): Promise<void> | undefined =>
  (Zotero.Libraries.get(libraryID) as any)?.waitForDataLoad?.("item");

/** Papers, and files without one, in this collection and those below it. */
function inCollection(collection: Zotero.Collection): Set<number> {
  return new Set(
    (collection as any)
      .getDescendents(false, "item")
      .map((entry: { id: number }) => entry.id),
  );
}

export function scopeSource(
  current: () => WorkScope,
  library: () => LibraryHost | undefined,
): ScopeSource {
  const chosen = (scope: WorkScope) =>
    scope.collectionID === undefined
      ? undefined
      : (Zotero.Collections.get(scope.collectionID) as
          Zotero.Collection | undefined) || undefined;
  /** what the library view lists or has selected; a file stands for its paper */
  const listed = (scope: WorkScope): Zotero.Item[] => {
    const view = itemsViewOf(library());
    const items: Zotero.Item[] =
      (scope.kind === "selected"
        ? view?.getSelectedItems?.()
        : view?.getSortedItems?.()) ?? [];
    return [...new Set(items.map((item) => item.topLevelItem ?? item))];
  };
  const used = (scope: WorkScope) => (item: Zotero.Item) =>
    !scope.use || useOf(item) === scope.use;
  return {
    current,
    live: () => ["view", "selected"].includes(current().kind),
    collection() {
      const scope = current();
      if (scope.kind === "collection") return chosen(scope);
      return scope.kind === "view"
        ? selectedCollectionOf(library())
        : undefined;
    },
    includes() {
      const scope = current();
      const kept = used(scope);
      if (scope.kind === "library")
        return (item) => item.libraryID === scope.libraryID && kept(item);
      const collection = chosen(scope);
      const ids =
        scope.kind === "collection"
          ? collection
            ? inCollection(collection)
            : new Set<number>()
          : new Set(listed(scope).map(({ id }) => id));
      return (item) => ids.has(item.id) && kept(item);
    },
    async items() {
      const scope = current();
      const kept = used(scope);
      let items: Zotero.Item[];
      if (scope.kind !== "view" && scope.kind !== "selected")
        await libraryReady(scope.libraryID);
      if (scope.kind === "library")
        items = (await Zotero.Items.getAll(scope.libraryID, true)) as any;
      else if (scope.kind === "collection") {
        const collection = chosen(scope);
        items = collection
          ? (Zotero.Items.get([...inCollection(collection)]) as Zotero.Item[])
          : [];
      } else items = listed(scope);
      return items.filter((item) => !!item && !item.deleted && kept(item));
    },
    place() {
      const scope = current();
      const { kind, libraryID, collectionID, use } = scope;
      const within =
        kind === "selected"
          ? listed(scope).map(({ id }) => id)
          : kind === "view"
            ? selectedRowsOf(library()).map(({ id }) => id)
            : [];
      return [kind, libraryID, collectionID, use, ...within].join("/");
    },
  };
}
