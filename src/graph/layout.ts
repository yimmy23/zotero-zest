/** Geometry shared by the graph's force targets and viewport camera. */

interface Point {
  x: number;
  y: number;
}

interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

function viewportSize(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * Divide the available area by component size, rather than giving a large
 * connected graph the same cell as a pair of nodes. Recursive rectangles
 * keep small components together; stable ties retain their input order.
 * Targets use simulation coordinates, with the viewport centre at (0, 0).
 */
export function componentTargets(
  sizes: number[],
  width: number,
  height: number,
): Array<Point & { width: number; height: number }> {
  if (!sizes.length) return [];
  const w = viewportSize(width);
  const h = viewportSize(height);
  const padding = Math.min(28, Math.min(w, h) / 4);
  const entries = sizes
    .map((size, index) => ({
      index,
      weight: Number.isFinite(size) ? Math.max(4, size) : 4,
    }))
    .sort((a, b) => b.weight - a.weight || a.index - b.index);
  // Normalisation prevents an otherwise valid collection of large weights
  // from overflowing when summed. It does not change their area ratios.
  const largest = entries[0].weight;
  for (const entry of entries) entry.weight /= largest;
  const targets = new Array<Point & { width: number; height: number }>(
    sizes.length,
  );

  const divide = (
    start: number,
    end: number,
    x: number,
    y: number,
    rectW: number,
    rectH: number,
  ): void => {
    if (end - start === 1) {
      targets[entries[start].index] = {
        x: x + rectW / 2,
        y: y + rectH / 2,
        width: rectW,
        height: rectH,
      };
      return;
    }
    let total = 0;
    for (let i = start; i < end; i++) total += entries[i].weight;
    let left = entries[start].weight;
    let split = start + 1;
    // Choose the contiguous split closest to half the weight. Splitting
    // along the longer axis avoids thin strips for similarly sized groups.
    while (
      split < end - 1 &&
      Math.abs(left + entries[split].weight - total / 2) <
        Math.abs(left - total / 2)
    ) {
      left += entries[split].weight;
      split++;
    }
    const ratio = left / total;
    if (rectW >= rectH) {
      const firstW = rectW * ratio;
      divide(start, split, x, y, firstW, rectH);
      divide(split, end, x + firstW, y, rectW - firstW, rectH);
    } else {
      const firstH = rectH * ratio;
      divide(start, split, x, y, rectW, firstH);
      divide(split, end, x, y + firstH, rectW, rectH - firstH);
    }
  };

  const innerW = w - padding * 2;
  const innerH = h - padding * 2;
  divide(0, entries.length, -innerW / 2, -innerH / 2, innerW, innerH);
  return targets;
}

/**
 * Fit a model-space rectangle with one uniform scale; never distort node
 * positions to keep them on screen. Callers include node radii in bounds.
 * Tiny graphs are centred without enlargement. Huge graphs may need a
 * scale below the normal interactive zoom floor to remain fully visible.
 */
export function fitGraphBounds(
  bounds: Bounds,
  width: number,
  height: number,
  padding = 28,
): { scale: number; panX: number; panY: number } {
  const fallback = { scale: 1, panX: 0, panY: 0 };
  const { minX, minY, maxX, maxY } = bounds;
  if (
    ![minX, minY, maxX, maxY].every(Number.isFinite) ||
    maxX < minX ||
    maxY < minY
  ) {
    return fallback;
  }
  const w = viewportSize(width);
  const h = viewportSize(height);
  const margin = Math.min(
    Number.isFinite(padding) ? Math.max(0, padding) : 28,
    Math.min(w, h) / 4,
  );
  // Half-spans and half-sums also work when subtracting finite endpoints
  // directly (e.g. -1e308 and 1e308) would overflow to Infinity.
  const halfW = maxX / 2 - minX / 2;
  const halfH = maxY / 2 - minY / 2;
  const scale = Math.min(
    1,
    halfW > 0 ? (w / 2 - margin) / halfW : 1,
    halfH > 0 ? (h / 2 - margin) / halfH : 1,
  );
  const panX = -(minX / 2 + maxX / 2) * scale;
  const panY = -(minY / 2 + maxY / 2) * scale;
  return { scale, panX, panY };
}

/**
 * Place shared facets next to each other and put papers belonging to
 * several groups on their boundaries. The caller uses these as soft force
 * targets, so dragging and collision avoidance still work.
 */
export function focusPositions(
  center: string,
  neighbors: Map<string, Set<string>>,
  width: number,
  height: number,
): Map<string, Point> {
  const result = new Map<string, Point>();
  const branches = [...(neighbors.get(center) ?? [])];
  const polar = (id: string, angle: number, r: number) => {
    result.set(id, {
      x: Math.max(86, width * 0.42 - 16) * r * Math.cos(angle),
      y: Math.max(62, height * 0.39 - 12) * r * Math.sin(angle),
    });
  };
  if (!branches.length) return result;
  const frontier = new Set(branches),
    members = new Map<string, string[]>();
  for (const id of branches)
    for (const peer of neighbors.get(id) ?? []) {
      if (peer === center || frontier.has(peer)) continue;
      let row = members.get(peer);
      if (!row) members.set(peer, (row = []));
      row.push(id);
    }
  if (!members.size) {
    branches.forEach((key, i) =>
      polar(key, (2 * Math.PI * (i + 0.5)) / branches.length - Math.PI / 2, 1),
    );
    return result;
  }
  const order = [branches[0]];
  frontier.delete(branches[0]);
  while (frontier.size) {
    const tail = neighbors.get(order[order.length - 1])!;
    let best = -1,
      next = "";
    for (const id of frontier) {
      let score = 0;
      for (const peer of neighbors.get(id) ?? []) if (tail.has(peer)) score++;
      if (score > best) {
        best = score;
        next = id;
      }
    }
    order.push(next);
    frontier.delete(next);
  }
  const step = (2 * Math.PI) / order.length;
  const rotation = -Math.PI / 2 + step / 2;
  order.forEach((id, i) => polar(id, rotation + i * step, 0.54));
  const buckets = new Map<number, string[]>();
  for (const [id, keys] of members) {
    // Circular mean of the branch positions also handles the last/first seam.
    let x = 0,
      y = 0;
    for (const key of keys) {
      const theta = order.indexOf(key) * step;
      x += Math.cos(theta);
      y += Math.sin(theta);
    }
    const at =
      keys.length === 1
        ? order.indexOf(keys[0])
        : Math.hypot(x, y) < 0.001
          ? 0.5
          : Math.round((Math.atan2(y, x) / step) * 2) / 2;
    let bucket = buckets.get(at);
    if (!bucket) buckets.set(at, (bucket = []));
    bucket.push(id);
  }
  for (const [slot, row] of buckets) {
    const sector = order.length === 1 ? Math.PI * 0.8 : step;
    const span = Math.min(
      sector * (Number.isInteger(slot) ? 0.82 : 0.38),
      0.52 * (row.length - 1),
    );
    row.forEach((id, j) =>
      polar(
        id,
        rotation +
          step * slot +
          (row.length > 1 ? span * (j / (row.length - 1) - 0.5) : 0),
        1,
      ),
    );
  }
  if (order.length === 1) {
    // The paper, facet and fan should read left to right, not stack in a ray.
    result.set(order[0], { x: Math.max(48, width * 0.12), y: 0 });
    [...members.keys()].forEach((id, i) => {
      const t = members.size === 1 ? 0.5 : i / (members.size - 1);
      result.set(id, {
        x: Math.max(96, width * (0.28 + 0.1 * Math.sin(Math.PI * t))),
        y: (t - 0.5) * height * 0.74,
      });
    });
  }
  return result;
}

/** A soft anchor per paper. Allocate area in proportion to group size,
 * then seed a compact disc inside each cell. Only the simulation moves
 * the papers; camera changes do not repartition or restart it. */
export function communityAnchors(
  groups: { ids: string[] }[],
  width: number,
  height: number,
  weights: Map<string, number>,
) {
  const area = groups.reduce((sum, g) => sum + Math.max(4, g.ids.length), 0);
  const aspect = Math.max(0.5, Math.min(4, width / Math.max(1, height)));
  const cells = componentTargets(
    groups.map((g) => g.ids.length),
    56 + Math.sqrt(area * aspect) * 35,
    56 + Math.sqrt(area / aspect) * 35,
  );
  const anchors = new Map<string, Point>();
  groups.forEach((g, i) => {
    const cell = cells[i];
    const ids = [...g.ids].sort(
      (a, b) => (weights.get(b) || 0) - (weights.get(a) || 0),
    );
    ids.forEach((id, j) => {
      const phase = 2.399963 * (j + i * 0.72),
        r = Math.sqrt(j / ids.length);
      anchors.set(id, {
        x: cell.x + Math.cos(phase) * cell.width * 0.35 * r,
        y: cell.y + Math.sin(phase) * cell.height * 0.34 * r,
      });
    });
  });
  return anchors;
}
