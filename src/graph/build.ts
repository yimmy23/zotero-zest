/**
 * Graph data builder. Assembles a ZGraphData from a scope of Zotero items —
 * no network access, no rendering. Pure data; rendering lives in ./view.
 *
 * Ported from references-plugin/src/graph/build.ts, but the data model is
 * different: Zest's graph is built entirely from local Zotero item state
 * (relations / creators / tags / collections), not from an external
 * metadata source, so there is no "origin work" fetch step — the caller
 * hands us the item scope directly. (The author resolver additionally
 * reads the locally cached OpenAlex authorships — still no network.)
 */

import { communities, type Community } from "./communities";
import {
  selectRelations,
  type RelationOptions,
  type GraphGroup,
} from "./relations";
import { authorResolverSteps, firstLastIndices } from "./authorIdentity";
import { runSliced, sortSteps, WorkCancelled, type WorkOptions } from "./work";
export { buildAuthorResolver } from "./authorIdentity";

export type ZNodeKind = "center" | "item" | "author" | "tag" | "collection";

export interface ZNode {
  /** stable, unique: "i:<libraryID>/<itemKey>", "a:<name>", "t:<tag>", "c:<collectionID>" */
  id: string;
  /** display label; for items "Lastname, 2024" */
  label: string;
  kind: ZNodeKind;
  /** drives radius (item: number of links; author/tag/collection: item count) */
  weight: number;
  /** set for kind "item"/"center" so the host can select/open it */
  itemID?: number;
  /** full title for the tooltip */
  title?: string;
  /** extra tooltip line (author nodes: institution from OpenAlex) */
  hint?: string;
  /** author nodes: who this is, for the author menu */
  author?: { family: string; given: string; oaId?: string };
  // layout state — mutated by d3-force in ./view
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface RelationEvidence {
  manual: boolean;
  tags: string[];
  authors: string[];
  collections: string[];
}
export interface ZEdge {
  evidence?: RelationEvidence;
  /** Inferred edge which is redundant for connectivity. */
  extra?: boolean;
  source: string | ZNode;
  target: string | ZNode;
  weight: number;
}

export type GraphMode = "mixed" | "related" | "author" | "tag" | "collection";

export interface ZGraphData {
  communities?: Community[];
  nodes: ZNode[];
  edges: ZEdge[];
  mode: GraphMode;
  truncated?: boolean;
  focus?: boolean;
  limited?: boolean;
  /** An explicit filter excluded every category, before the node budget. */
  belowThreshold?: { minimum: number; highest: number };
  /** items that had no link in this mode and were left out (issue #2: they
   *  used to be laid out as a ring of dots around the edge of the pane) */
  isolated?: number;
}

/** category kinds produced by the bipartite modes */
type CategoryMode = "author" | "tag" | "collection";
interface Category {
  id: string;
  label: string;
  hint?: string;
  authorRef?: { family: string; given: string; oaId?: string };
}

// ------------------------------------------------------------------ public

export async function buildGraph(
  items: Zotero.Item[],
  mode: GraphMode,
  opts: WorkOptions &
    RelationOptions & {
      /** author mode: every author, or first + last by position, not correspondence */
      authorRoles?: "all" | "firstlast";
      /** bipartite modes: category must be shared by at least this many items */
      minShared?: number;
    },
): Promise<ZGraphData> {
  const empty: ZGraphData = { nodes: [], edges: [], mode, truncated: false };
  try {
    return await runSliced(build(), opts);
    function* build(): Generator<void, ZGraphData> {
      const unique = new Map<string, Zotero.Item>();
      for (const item of items) {
        if (isRegularItemSafe(item)) {
          const id = itemNodeId(item);
          if (id && !unique.has(id)) unique.set(id, item);
        }
        yield;
      }
      const entries = yield* sortSteps([...unique], ([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0,
      );
      const regular: Zotero.Item[] = [];
      for (const [, item] of entries) {
        yield;
        regular.push(item);
      }
      switch (mode) {
        case "related":
          return yield* buildRelatedGraph(regular, opts);
        case "mixed":
        case "author":
        case "tag":
        case "collection":
          return yield* buildBipartiteGraph(regular, mode, opts);
        default:
          return empty;
      }
    }
  } catch (e) {
    if (e instanceof WorkCancelled) return empty;
    try {
      ztoolkit.log("[graph] buildGraph failed", e);
    } catch {
      // ignore: logging itself must never throw out of buildGraph
    }
    return empty;
  }
}

// ------------------------------------------------------------- item access
// Every accessor below wraps a single Zotero call so one malformed item
// (bad field data, unloaded relation, …) degrades to an empty/blank value
// instead of aborting the whole build.

function isRegularItemSafe(item: Zotero.Item): boolean {
  try {
    return item.isRegularItem();
  } catch {
    return false;
  }
}

/** "i:<libraryID>/<itemKey>", or null when the item's own identity can't be read */
function itemNodeId(item: Zotero.Item): string | null {
  try {
    const key = item.key;
    if (!key) return null;
    return `i:${item.libraryID}/${key}`;
  } catch {
    return null;
  }
}

function itemIDOf(item: Zotero.Item): number | undefined {
  try {
    return item.id;
  } catch {
    return undefined;
  }
}

function safeTitle(item: Zotero.Item): string {
  try {
    return (item.getField("title") as string) || "";
  } catch {
    return "";
  }
}

function safeFirstCreator(item: Zotero.Item): string {
  try {
    return (item.firstCreator || "").trim();
  } catch {
    return "";
  }
}

/** first 4-digit year found in the date field, or "" */
function safeYear(item: Zotero.Item): string {
  try {
    const date = item.getField("date") as string;
    const m = typeof date === "string" ? date.match(/\d{4}/) : null;
    return m ? m[0] : "";
  } catch {
    return "";
  }
}

/** "<first creator lastname>, <year>", falling back to the title's first 18 chars */
function itemLabel(item: Zotero.Item, title: string): string {
  const label = [safeFirstCreator(item), safeYear(item)]
    .filter(Boolean)
    .join(", ");
  return label || title.slice(0, 18);
}

function itemRelatedKeys(item: Zotero.Item): string[] {
  try {
    return item.relatedItems || [];
  } catch {
    return [];
  }
}

function itemTags(item: Zotero.Item): ReturnType<Zotero.Item["getTags"]> {
  try {
    return item.getTags();
  } catch {
    return [];
  }
}

function itemCollectionIDs(item: Zotero.Item): number[] {
  try {
    return item.getCollections();
  } catch {
    return [];
  }
}

function resolveRelatedItem(
  libraryID: number,
  key: string,
): Zotero.Item | null {
  try {
    const found = Zotero.Items.getByLibraryAndKey(libraryID, key);
    return found ? found : null;
  } catch {
    return null;
  }
}

function collectionName(collectionID: number): string {
  try {
    const c = Zotero.Collections.get(collectionID);
    return c ? c.name : "";
  } catch {
    return "";
  }
}

function makeItemNode(item: Zotero.Item, id: string): ZNode {
  const title = safeTitle(item);
  return {
    id,
    label: itemLabel(item, title),
    kind: "item",
    weight: 0,
    itemID: itemIDOf(item),
    title,
  };
}

// ------------------------------------------------------------ mode: related

function* buildRelatedGraph(
  items: Zotero.Item[],
  opts: RelationOptions,
): Generator<void, ZGraphData> {
  const nodes: ZNode[] = [];
  const nodeIds = new Set<string>();
  for (const item of items) {
    yield;
    const id = itemNodeId(item);
    if (!id || nodeIds.has(id)) continue;
    nodeIds.add(id);
    nodes.push(makeItemNode(item, id));
  }

  const edges = yield* relatedEdges(items, nodeIds);
  const center =
    opts.focus && opts.centerItemID !== undefined
      ? nodes.find((n) => n.itemID === opts.centerItemID)
      : undefined;
  if (center) {
    const visible = new Set([center.id]);
    for (const e of edges) {
      yield;
      if (e.source === center.id || e.target === center.id) {
        visible.add(e.source as string);
        visible.add(e.target as string);
      }
    }
    const neighbors = nodes.filter((n) => visible.has(n.id));
    const links = edges.filter(
      (e) => visible.has(e.source as string) && visible.has(e.target as string),
    );
    yield* applyDegreeWeights(neighbors, links);
    const result = yield* finalizeGraph(neighbors, links, "related", opts);
    result.focus = true;
    return result;
  }
  yield* applyDegreeWeights(nodes, edges);
  const result = yield* finalizeGraph(nodes, edges, "related", opts);
  if (result.nodes.length >= 20)
    result.communities = yield* communities(result);
  return result;
}

function* relatedEdges(
  items: Zotero.Item[],
  nodeIds: Set<string>,
): Generator<void, ZEdge[]> {
  // relations are stored on both endpoints in Zotero; collapse both
  // directions into a single weight-1 edge.
  const edgeKeys = new Set<string>();
  const edges: ZEdge[] = [];
  for (const item of items) {
    yield;
    const srcId = itemNodeId(item);
    if (!srcId || !nodeIds.has(srcId)) continue;
    let libraryID: number;
    try {
      libraryID = item.libraryID;
    } catch {
      continue;
    }
    for (const key of itemRelatedKeys(item)) {
      yield;
      const related = resolveRelatedItem(libraryID, key);
      if (!related) continue;
      const tgtId = itemNodeId(related);
      if (!tgtId || tgtId === srcId || !nodeIds.has(tgtId)) continue;
      const pairKey =
        srcId < tgtId ? `${srcId}\u0000${tgtId}` : `${tgtId}\u0000${srcId}`;
      if (edgeKeys.has(pairKey)) continue;
      edgeKeys.add(pairKey);
      edges.push({ source: srcId, target: tgtId, weight: 1 });
    }
  }

  return yield* sortSteps(edges, (a, b) => {
    const x = String(a.source) + "\0" + a.target,
      y = String(b.source) + "\0" + b.target;
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

function* buildBipartiteGraph(
  items: Zotero.Item[],
  mode: CategoryMode | "mixed",
  opts: RelationOptions & {
    authorRoles?: "all" | "firstlast";
    minShared?: number;
  },
): Generator<void, ZGraphData> {
  const nodes: ZNode[] = [],
    groups = new Map<string, GraphGroup>();
  const mixed = mode === "mixed";
  const resolver =
    mode === "author" || mixed ? yield* authorResolverSteps(items) : null;
  const kinds: CategoryMode[] = mixed
    ? ["author", "tag", "collection"]
    : [mode];
  for (const item of items) {
    yield;
    const id = itemNodeId(item);
    if (!id) continue;
    nodes.push(makeItemNode(item, id));
    for (const kind of kinds) {
      const categories =
        kind === "author"
          ? resolver!.categoriesFor(
              item,
              opts.authorRoles === "firstlast"
                ? firstLastIndices(item)
                : undefined,
            )
          : categoriesFor(item, kind);
      for (const c of categories) {
        yield;
        let group = groups.get(c.id);
        if (!group) {
          group = {
            node: {
              id: c.id,
              label: c.label,
              kind,
              weight: 0,
              hint: c.hint,
              author: c.authorRef,
            },
            members: new Set(),
          };
          groups.set(c.id, group);
        }
        group.members.add(id);
      }
    }
  }
  const minimum = Math.max(2, opts.minShared || 2);
  let highest = 0;
  const accepted: GraphGroup[] = [];
  for (const group of groups.values()) {
    yield;
    highest = Math.max(highest, group.members.size);
    if (group.members.size >= minimum) accepted.push(group);
  }
  if (!accepted.length && !mixed && opts.minShared === undefined) {
    for (const group of groups.values()) {
      yield;
      accepted.push(group);
    }
  }
  const manual = mixed
    ? yield* relatedEdges(items, new Set(nodes.map((n) => n.id)))
    : [];
  const result = yield* selectRelations(nodes, accepted, manual, mode, opts);
  if (mixed && !result.focus && result.nodes.length >= 20)
    result.communities = yield* communities(result, accepted);
  if (!mixed && highest && !accepted.length)
    result.belowThreshold = { minimum, highest };
  return result;
}

function categoriesFor(
  item: Zotero.Item,
  mode: Exclude<CategoryMode, "author">,
): Category[] {
  switch (mode) {
    case "tag":
      return tagCategories(item);
    case "collection":
      return collectionCategories(item);
  }
}

function tagCategories(item: Zotero.Item): Category[] {
  const out: Category[] = [];
  for (const t of itemTags(item)) {
    if (t.type === 1) continue; // automatic tag — skip
    const name = (t.tag || "").trim();
    if (!name) continue;
    out.push({ id: `t:${name}`, label: name });
  }
  return out;
}

function collectionCategories(item: Zotero.Item): Category[] {
  const out: Category[] = [];
  for (const collectionID of itemCollectionIDs(item)) {
    const name = collectionName(collectionID);
    if (!name) continue;
    out.push({ id: `c:${collectionID}`, label: name });
  }
  return out;
}

// ---------------------------------------------------------------- shared

function edgeEndpointId(end: string | ZNode): string {
  return typeof end === "string" ? end : end.id;
}

function* applyDegreeWeights(nodes: ZNode[], edges: ZEdge[]): Generator<void> {
  const degree = new Map<string, number>();
  for (const e of edges) {
    yield;
    const s = edgeEndpointId(e.source);
    const t = edgeEndpointId(e.target);
    degree.set(s, (degree.get(s) || 0) + 1);
    degree.set(t, (degree.get(t) || 0) + 1);
  }
  for (const n of nodes) {
    yield;
    n.weight = degree.get(n.id) || 0;
  }
}

function* finalizeGraph(
  nodes: ZNode[],
  edges: ZEdge[],
  mode: GraphMode,
  opts: { maxNodes: number; centerItemID?: number },
): Generator<void, ZGraphData> {
  if (opts.centerItemID !== undefined) {
    for (const n of nodes) {
      yield;
      if (n.kind === "item" && n.itemID === opts.centerItemID) {
        n.kind = "center";
      }
    }
  }
  // a node without a single edge says nothing in a relation graph, and the
  // force layout pushes such nodes to the border where they read as a frame
  // of noise (issue #2) — leave them out and say how many, keeping the centre
  const degree = new Map<string, number>();
  for (const e of edges) {
    yield;
    const a = edgeEndpointId(e.source);
    const b = edgeEndpointId(e.target);
    degree.set(a, (degree.get(a) || 0) + 1);
    degree.set(b, (degree.get(b) || 0) + 1);
  }
  const connected: ZNode[] = [];
  let isolated = 0;
  for (const node of nodes) {
    if (node.kind === "center" || (degree.get(node.id) || 0) > 0)
      connected.push(node);
    else if (node.kind === "item") isolated++;
    yield;
  }
  const limit = Number.isFinite(opts.maxNodes)
    ? Math.max(0, Math.floor(opts.maxNodes))
    : 0;
  const result = yield* truncateToBudget(connected, edges, limit);
  if (result.truncated) yield* applyDegreeWeights(result.nodes, result.edges);
  return { ...result, mode, isolated: isolated || undefined };
}

/** Spend the node budget on complete edges, prioritising the centre and
 * high-degree neighbourhoods. Every admitted non-centre node has an edge;
 * rejected endpoint pairs never consume a slot. */
function* truncateToBudget(
  nodes: ZNode[],
  edges: ZEdge[],
  maxNodes: number,
): Generator<void, { nodes: ZNode[]; edges: ZEdge[]; truncated: boolean }> {
  if (nodes.length <= maxNodes) return { nodes, edges, truncated: false };
  const byID = new Map<string, ZNode>();
  const adjacent = new Map<string, ZEdge[]>();
  let center: ZNode | undefined;
  for (const node of nodes) {
    byID.set(node.id, node);
    if (node.kind === "center") center = node;
    yield;
  }
  for (const edge of edges) {
    for (const id of [
      edgeEndpointId(edge.source),
      edgeEndpointId(edge.target),
    ]) {
      let links = adjacent.get(id);
      if (!links) adjacent.set(id, (links = []));
      links.push(edge);
    }
    yield;
  }
  const keptIDs = new Set<string>();
  if (center && maxNodes > 0) keptIDs.add(center.id);
  const ranked = yield* sortSteps(nodes, (a, b) => b.weight - a.weight);
  // The centre's neighbourhood is admitted before any other component.
  if (center) ranked.unshift(center);
  for (const node of ranked) {
    for (const edge of adjacent.get(node.id) || []) {
      const source = edgeEndpointId(edge.source);
      const target = edgeEndpointId(edge.target);
      const cost = Number(!keptIDs.has(source)) + Number(!keptIDs.has(target));
      if (keptIDs.size + cost <= maxNodes) {
        keptIDs.add(source);
        keptIDs.add(target);
      }
      yield;
    }
    if (keptIDs.size >= maxNodes) break;
    yield;
  }
  const kept: ZNode[] = [];
  for (const id of keptIDs) {
    const node = byID.get(id);
    if (node) kept.push(node);
    yield;
  }
  const keptEdges: ZEdge[] = [];
  for (const edge of edges) {
    if (
      keptIDs.has(edgeEndpointId(edge.source)) &&
      keptIDs.has(edgeEndpointId(edge.target))
    )
      keptEdges.push(edge);
    yield;
  }
  return { nodes: kept, edges: keptEdges, truncated: true };
}
