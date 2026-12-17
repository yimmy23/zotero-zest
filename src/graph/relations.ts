import type {
  GraphMode,
  ZEdge,
  ZGraphData,
  ZNode,
  RelationEvidence,
} from "./build";
import { sortSteps } from "./work";

export interface GraphGroup {
  node: ZNode;
  members: Set<string>;
}

export interface RelationOptions {
  maxNodes: number;
  centerItemID?: number;
  focus?: boolean;
  compact?: boolean;
}
type Group = GraphGroup & { weight: number };
type Paper = {
  node: ZNode;
  facets: Map<string, Group>;
  totals: Map<string, number>;
  saved: Set<string>;
};
const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const byPaper = (a: Paper, b: Paper) => byId(a.node.id, b.node.id);
const keyOf = (a: string, b: string) => (a < b ? a + "\0" + b : b + "\0" + a);

// Count a label only once. Its weight comes from the entire scope, never
// the subset that happened to fit on the screen.
function comparePapers(a: Paper, b: Paper, mixed: boolean) {
  const common: Group[] = [];
  const intersection = new Map<string, number>();
  const smaller = a.facets.size < b.facets.size ? a : b;
  const other = smaller === a ? b : a;
  for (const [id, group] of smaller.facets) {
    if (!other.facets.has(id)) continue;
    common.push(group);
    const kind = group.node.kind;
    intersection.set(kind, (intersection.get(kind) || 0) + group.weight);
  }
  const jaccard = (kind: string) => {
    const shared = intersection.get(kind) || 0;
    return shared
      ? shared /
          ((a.totals.get(kind) || 0) + (b.totals.get(kind) || 0) - shared)
      : 0;
  };
  const manual = a.saved.has(b.node.id);
  const primary = mixed ? jaccard("tag") : jaccard(common[0]?.node.kind || "");
  return {
    a,
    b,
    common,
    manual,
    primary,
    secondary: mixed ? jaccard("author") : 0,
  };
}
type Match = ReturnType<typeof comparePapers>;
function rank(x: Match, y: Match) {
  return (
    Number(y.manual) - Number(x.manual) ||
    y.primary - x.primary ||
    y.secondary - x.secondary ||
    byPaper(x.a, y.a) ||
    byPaper(x.b, y.b)
  );
}
function reasons(m: Match): RelationEvidence {
  const labels = (kind: string) =>
    m.common.filter((g) => g.node.kind === kind).map((g) => g.node.label);
  return {
    manual: m.manual,
    tags: labels("tag"),
    authors: labels("author"),
    collections: labels("collection"),
  };
}

// Project only the admitted papers. For broad labels a fixed-width circular
// window keeps the group connected without materialising an O(n²) clique.
// All saved edges and exact centre comparisons bypass this approximation.
function* project(
  papers: Paper[],
  groups: Group[],
  matches: Match[],
  focus: boolean,
) {
  const visible = new Map(papers.map((p) => [p.node.id, p]));
  const pairs = new Map<string, Match>();
  const parent = new Map(papers.map((p) => [p, p]));
  function root(p: Paper) {
    while (parent.get(p) !== p) {
      parent.set(p, parent.get(parent.get(p)!)!);
      p = parent.get(p)!;
    }
    return p;
  }
  function include(m: Match) {
    pairs.set(keyOf(m.a.node.id, m.b.node.id), m);
    parent.set(root(m.a), root(m.b));
  }
  let limited = false;
  for (const match of matches) {
    yield;
    if (visible.has(match.b.node.id)) include(match);
  }
  if (!focus) {
    const add = (a: Paper, b: Paper) => {
      const key = keyOf(a.node.id, b.node.id);
      if (pairs.has(key)) return;
      const m = comparePapers(a, b, true);
      if (m.manual || m.primary || m.secondary) include(m);
    };
    for (const p of papers)
      for (const id of p.saved) {
        yield;
        const other = visible.get(id);
        if (other) add(p, other);
      }
    const pairBudget = Math.max(512, papers.length * 16);
    for (const g of groups) {
      const members: Paper[] = [];
      for (const id of g.members) {
        yield;
        const p = visible.get(id);
        if (p) members.push(p);
      }
      const n = members.length;
      if (n < 2) continue;
      const broad = n > 32 || pairs.size + (n * (n - 1)) / 2 > pairBudget;
      if (broad) {
        limited = true;
        // A sparse ring costs at most one bridging edge per component.
        // Do this even after spending the optional edge budget.
        for (let i = 1; i < n; i++) {
          yield;
          if (root(members[i - 1]) !== root(members[i]))
            add(members[i - 1], members[i]);
        }
      }
      for (let i = 0; i < n; i++) {
        const end = broad ? Math.min(n, 5) : n - i;
        for (let offset = 1; offset < end; offset++) {
          yield;
          if (pairs.size >= pairBudget) {
            limited = true;
            break;
          }
          add(members[i], members[(i + offset) % n]);
        }
        if (pairs.size >= pairBudget) {
          limited = true;
          break;
        }
      }
    }
  }
  const ordered = yield* sortSteps([...pairs.values()], rank);
  // Keep the best inferred edge for each paper and every manual edge.
  // Restore reachability only along real edges, in the same stable order.
  parent.clear();
  for (const p of papers) parent.set(p, p);
  const best = new Set<Paper>(),
    kept = new Set<Match>();
  function keep(m: Match) {
    kept.add(m);
    parent.set(root(m.a), root(m.b));
  }
  for (const m of ordered) {
    yield;
    if (focus || m.manual) keep(m);
    else if (!best.has(m.a) || !best.has(m.b)) {
      keep(m);
      best.add(m.a);
      best.add(m.b);
    }
  }
  const edges: ZEdge[] = [];
  for (const m of ordered) {
    yield;
    if (root(m.a) !== root(m.b)) keep(m);
    edges.push({
      source: m.a.node.id,
      target: m.b.node.id,
      weight: 1,
      evidence: reasons(m),
      extra: !kept.has(m),
    });
  }
  return { edges, limited };
}

/** One scope index for the three bipartite views and the combined view.
 * Items, category nodes and edges all spend the same physical node budget. */
export function* selectRelations(
  nodes: ZNode[],
  categories: GraphGroup[],
  manual: ZEdge[],
  mode: GraphMode,
  opts: RelationOptions,
): Generator<void, ZGraphData> {
  const mixed = mode === "mixed";
  const papers = new Map<string, Paper>();
  let center: Paper | undefined;
  for (const node of nodes) {
    yield;
    const p: Paper = {
      node,
      facets: new Map(),
      totals: new Map(),
      saved: new Set(),
    };
    papers.set(node.id, p);
    if (opts.centerItemID !== undefined && node.itemID === opts.centerItemID) {
      node.kind = "center";
      center = p;
    }
  }
  const focus = !!(opts.focus && center);
  const groups: Group[] = [];
  const ordered = yield* sortSteps(
    categories,
    (a, b) => a.members.size - b.members.size || byId(a.node.id, b.node.id),
  );
  for (const entry of ordered) {
    yield;
    const group = {
      ...entry,
      weight: 1 + Math.log((papers.size + 1) / (entry.members.size + 1)),
    };
    const { id, kind } = group.node;
    if (!mixed || kind !== "collection") groups.push(group);
    for (const key of group.members) {
      yield;
      const p = papers.get(key)!;
      p.facets.set(id, group);
      p.totals.set(kind, (p.totals.get(kind) || 0) + group.weight);
    }
  }
  for (const edge of manual) {
    yield;
    const a = papers.get(edge.source as string),
      b = papers.get(edge.target as string);
    if (a && b) {
      a.saved.add(b.node.id);
      b.saved.add(a.node.id);
    }
  }
  const candidates = new Set<string>(center?.saved);
  if (center)
    for (const group of center.facets.values()) {
      if (mixed && group.node.kind === "collection") continue;
      for (const id of group.members) {
        yield;
        if (id !== center.node.id) candidates.add(id);
      }
    }
  const matches: Match[] = [];
  if (center)
    for (const id of candidates) {
      yield;
      matches.push(comparePapers(center, papers.get(id)!, mixed));
    }
  const ranked = yield* sortSteps(matches, rank);
  const hardLimit = Number.isFinite(opts.maxNodes)
    ? Math.max(0, Math.floor(opts.maxNodes))
    : 0;
  const visible = new Set<Paper>(),
    hubs = new Set<Group>();
  const remaining = () => hardLimit - visible.size - hubs.size;
  if (center && remaining()) visible.add(center);
  const budget = !opts.compact
    ? Infinity
    : focus
      ? Math.max(9, mixed ? (center?.saved.size ?? 0) + 1 : 0)
      : mixed
        ? Infinity
        : 12;
  const fits = (p: Paper, g?: Group) => {
    const extra = Number(!visible.has(p));
    return (
      visible.size + extra <= budget &&
      remaining() >= extra + Number(!!g && !hubs.has(g))
    );
  };
  // A neighbour and its connecting category must fit together. Reserve
  // representation for the centre's distinct groups before filling by score.
  const best = new Map<Group, Match>();
  if (!mixed)
    for (const m of ranked)
      for (const g of m.common) {
        yield;
        if (!best.has(g)) best.set(g, m);
      }
  function take(p: Paper, g?: Group) {
    if (!fits(p, g)) return false;
    visible.add(p);
    if (g) hubs.add(g);
    return true;
  }
  for (const g of center?.facets.values() || []) {
    yield;
    const m = best.get(g);
    if (m) take(m.b, g);
  }
  for (const m of ranked) {
    yield;
    if (!remaining() || visible.size >= budget) break;
    // An overview must not spend its whole budget on a popular centre.
    // Admit its saved links first, then share slots across the groups below.
    if (!focus && !m.manual) break;
    if (mixed) take(m.b);
    else if (!visible.has(m.b))
      take(m.b, m.common.find((g) => hubs.has(g)) || m.common[0]);
  }
  if (!mixed && center)
    for (const g of center.facets.values()) {
      yield;
      if (remaining() && (!focus || best.has(g))) hubs.add(g);
    }
  if (!focus && remaining()) {
    if (mixed)
      for (const edge of manual) {
        yield;
        const a = papers.get(edge.source as string)!,
          b = papers.get(edge.target as string)!;
        if (Number(!visible.has(a)) + Number(!visible.has(b)) <= remaining()) {
          visible.add(a);
          visible.add(b);
        }
      }
    // Give each group a complete pair where possible, then fill in rounds.
    const priority = new Map<Paper, number>();
    for (const m of ranked) {
      yield;
      priority.set(m.b, priority.size);
    }
    const queues: Array<{ list: Paper[]; next: number }> = [];
    for (const group of groups) {
      yield;
      if (!remaining() || visible.size >= budget) break;
      const facet = mixed ? undefined : group;
      if (facet && !hubs.has(facet) && remaining() < 1) continue;
      let list: Paper[] = [];
      for (const id of group.members) {
        yield;
        const p = papers.get(id)!;
        if (!visible.has(p)) list.push(p);
      }
      if (priority.size || (opts.compact && !mixed)) {
        list = yield* sortSteps(
          list,
          (a, b) =>
            (priority.get(a) ?? ranked.length) -
              (priority.get(b) ?? ranked.length) ||
            (opts.compact && !mixed ? b.facets.size - a.facets.size : 0) ||
            byPaper(a, b),
        );
      }
      const linked = group.members.size - list.length;
      const need = Math.min(list.length, Math.max(0, 2 - linked));
      if (
        remaining() < need + Number(!!facet && !hubs.has(facet)) ||
        budget - visible.size < need
      ) {
        if (mixed) continue;
        if (!linked && remaining() < 2) continue;
      }
      if (facet) hubs.add(facet);
      let next = 0;
      while (next < need && take(list[next])) next++;
      if (next < list.length) queues.push({ list, next });
    }
    let pending = queues;
    while (pending.length && remaining() && visible.size < budget) {
      const nextRound: typeof pending = [];
      for (const q of pending) {
        yield;
        if (!remaining() || visible.size >= budget) break;
        while (q.next < q.list.length && visible.has(q.list[q.next])) {
          yield;
          q.next++;
        }
        if (q.next < q.list.length) take(q.list[q.next++]);
        if (q.next < q.list.length) nextRound.push(q);
      }
      pending = nextRound;
    }
  }
  const picked = yield* sortSteps([...visible], byPaper);
  const edges: ZEdge[] = [];
  let limited = false;
  if (mixed) {
    const result = yield* project(picked, groups, ranked, focus);
    limited = result.limited;
    for (const e of result.edges) {
      yield;
      edges.push(e);
    }
  } else {
    for (const p of picked)
      for (const group of p.facets.values()) {
        yield;
        if (hubs.has(group))
          edges.push({ source: p.node.id, target: group.node.id, weight: 1 });
      }
  }
  const degrees = new Map<string, number>();
  for (const edge of edges) {
    yield;
    for (const id of [edge.source, edge.target] as string[])
      degrees.set(id, (degrees.get(id) || 0) + 1);
  }
  const displayed: ZNode[] = [];
  let isolated = 0;
  for (const p of papers.values()) {
    yield;
    const linked = mixed
      ? p.saved.size || p.totals.has("tag") || p.totals.has("author")
      : p.facets.size;
    if (!linked && p !== center) isolated++;
    if (!visible.has(p) || (!degrees.has(p.node.id) && p !== center)) continue;
    p.node.weight = degrees.get(p.node.id) || 0;
    displayed.push(p.node);
  }
  const target = focus ? ranked.length + 1 : papers.size - isolated;
  const truncated =
    displayed.length < target ||
    (!mixed && hubs.size < (focus ? best.size : groups.length));
  for (const g of groups) {
    yield;
    if (hubs.has(g) && degrees.has(g.node.id)) {
      g.node.weight = degrees.get(g.node.id)!;
      displayed.push(g.node);
    }
  }
  // Keep the keyboard traversal of cropped graphs in path order.
  if (truncated && !mixed) {
    const pending = new Map(displayed.map((p) => [p.id, p]));
    displayed.length = 0;
    const admit = (id: string) => {
      const node = pending.get(id);
      if (node) {
        displayed.push(node);
        pending.delete(id);
      }
    };
    if (center) admit(center.node.id);
    for (const e of edges) {
      yield;
      admit(e.source as string);
      admit(e.target as string);
    }
  }
  return {
    nodes: displayed,
    edges,
    mode,
    focus,
    limited,
    truncated,
    isolated: focus ? undefined : isolated || undefined,
  };
}
