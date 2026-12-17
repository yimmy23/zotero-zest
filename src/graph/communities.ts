import type { ZGraphData, ZNode } from "./build";
import type { GraphGroup } from "./relations";

export interface Community {
  ids: string[];
  /** A representative attribute or paper, never an inferred subject. */
  label: string;
  kind: "item" | "author" | "tag";
  support: number;
}

/** Keep tiny or single-cluster views on their familiar paper layout. */
export function displayGroups(data: ZGraphData) {
  const groups = data.communities;
  return groups && groups.length > 1 && groups[0].ids.length >= 5
    ? groups
    : undefined;
}
type Row = Map<number, number>;
const add = (row: Row, i: number, w: number) =>
  row.set(i, (row.get(i) || 0) + w);

/**
 * Bounded multilevel modularity optimisation. Each row stores incident
 * weight, so a contracted internal edge counts twice on the diagonal.
 * Stable input order and strictly improving moves make ties repeatable.
 */
function* partition(input: Row[]): Generator<void, number[]> {
  let graph = input;
  const owners = input.map((_, i) => i);
  for (let depth = 0; depth < 6; depth++) {
    const degree = graph.map((row) => {
      let d = 0;
      for (const w of row.values()) d += w;
      return d;
    });
    const mass = degree.reduce((a, b) => a + b, 0);
    if (!mass) break;
    const volume = degree.slice(),
      labels = graph.map((_, i) => i);
    for (let pass = 0; pass < 10; pass++) {
      let moves = 0;
      for (let i = 0; i < graph.length; i++) {
        yield;
        const from = labels[i],
          d = degree[i];
        if (!d) continue;
        const incident: Row = new Map();
        for (const [j, w] of graph[i]) if (i !== j) add(incident, labels[j], w);
        volume[from] -= d;
        let best = from,
          gain = (incident.get(from) || 0) - (d * volume[from]) / mass;
        for (const [target, w] of incident) {
          const score = w - (d * volume[target]) / mass;
          if (score > gain + 1e-9) {
            best = target;
            gain = score;
          }
        }
        if (best !== from) moves++;
        labels[i] = best;
        volume[best] += d;
      }
      if (!moves) break;
    }
    const index = new Map<number, number>();
    for (const k of labels) if (!index.has(k)) index.set(k, index.size);
    if (index.size === graph.length) break;
    const next = labels.map((k) => index.get(k)!);
    for (let i = 0; i < owners.length; i++) owners[i] = next[owners[i]];
    const coarse: Row[] = Array.from({ length: index.size }, () => new Map());
    for (let i = 0; i < graph.length; i++) {
      yield;
      for (const [j, w] of graph[i]) add(coarse[next[i]], next[j], w);
    }
    graph = coarse;
  }
  return owners;
}

/** Cluster the original incidence graph, not the sampled line drawing.
 * A tag with k papers needs k memberships, not k*(k-1)/2 pairs. The
 * circular sampling window used by project() must never create topics. */
export function* communities(
  data: ZGraphData,
  groups: GraphGroup[] = [],
): Generator<void, Community[]> {
  const papers = data.nodes;
  const index = new Map(papers.map((n, i) => [n.id, i]));
  const graph: Row[] = papers.map(() => new Map());
  const facets: ZNode[] = [];
  function link(i: number, j: number, w: number) {
    add(graph[i], j, w);
    add(graph[j], i, w);
  }
  for (const edge of data.edges) {
    if (data.mode !== "related" && !edge.evidence?.manual) continue;
    yield;
    const i = index.get(edge.source as string),
      j = index.get(edge.target as string);
    if (i !== undefined && j !== undefined && i !== j) link(i, j, 6);
  }
  for (const group of groups) {
    yield;
    const kind = group.node.kind;
    if (kind !== "tag" && kind !== "author") continue;
    const members: number[] = [];
    let scanned = 0;
    for (const id of group.members) {
      if (++scanned % 128 === 0) yield;
      const i = index.get(id);
      if (i !== undefined) members.push(i);
    }
    if (members.length < 2) continue;
    const j = graph.length;
    graph.push(new Map());
    facets.push(group.node);
    const w = (kind === "tag" ? 2 : 1) / Math.log2(group.members.size + 1);
    for (const i of members) link(i, j, w);
  }
  const labels = yield* partition(graph);
  const seen = new Set<number>(),
    result: Community[] = [];
  // A move can remove a bridge. Split disconnected remnants before naming
  // them. Ignore orphan facet vertices and never promote them to papers.
  for (let first = 0; first < papers.length; first++) {
    if (seen.has(first)) continue;
    const queue = [first],
      ids: string[] = [];
    seen.add(first);
    let leader = first,
      best = -1;
    for (const i of queue) {
      yield;
      let strength = 0;
      for (const [j, w] of graph[i]) {
        if (labels[i] !== labels[j]) continue;
        strength += w;
        if (!seen.has(j)) {
          queue.push(j);
          seen.add(j);
        }
      }
      if (i < papers.length) {
        ids.push(papers[i].id);
        if (strength > best) {
          best = strength;
          leader = i;
        }
      }
    }
    let score = 0;
    const group: Community = {
      ids,
      label: papers[leader].label,
      kind: "item",
      support: 1,
    };
    for (const i of queue) {
      if (i < papers.length) continue;
      const facet = facets[i - papers.length];
      let support = 0;
      for (const j of graph[i].keys()) if (labels[j] === labels[i]) support++;
      // Prefer specific, well-supported terms to incidental shared authors.
      if (support < Math.max(2, ids.length * 0.25) || !facet.label) continue;
      const value =
        ((support * support) / graph[i].size) *
        (facet.kind === "tag" ? 1.6 : 1);
      if (value > score) {
        score = value;
        group.label = facet.label;
        group.support = support;
        group.kind = facet.kind === "tag" ? "tag" : "author";
      }
    }
    result.push(group);
  }
  return result.sort((a, b) => b.ids.length - a.ids.length);
}
