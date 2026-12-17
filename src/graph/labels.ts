/** Screen-space labels stay readable without moving the graph's nodes. */
export interface LabelNode {
  id: string;
  /** A group label can use the space along the group's upper or lower rim. */
  span?: number;
  outward?: "above" | "below";
  x: number;
  y: number;
  radius: number;
  width: number;
}

export const LABEL_HEIGHT = 14;
const LABEL_GAP = 3;
const NODE_GAP = 2;
const VIEWPORT_PADDING = 4;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function overlaps(a: Rect, b: Rect, gap = 0): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

/**
 * Candidates are priority-ordered; an explicitly focused node goes first.
 * Positions and widths use CSS pixels after the graph's pan/zoom transform.
 * The caller truncates text to min(node.width, viewport.width - 8).
 */
export function placeLabels(
  candidates: LabelNode[],
  obstacles: Array<{ x: number; y: number; radius: number }>,
  viewport: { width: number; height: number },
  budget: number,
  forceId?: string,
  labelHeight = LABEL_HEIGHT,
): Map<string, { x: number; y: number }> {
  const placed = new Map<string, { x: number; y: number }>();
  const availableWidth = viewport.width - VIEWPORT_PADDING * 2;
  if (
    !Number.isFinite(viewport.width) ||
    !Number.isFinite(viewport.height) ||
    !Number.isFinite(labelHeight) ||
    labelHeight <= 0 ||
    availableWidth <= 0 ||
    viewport.height < labelHeight + VIEWPORT_PADDING * 2 ||
    !Number.isFinite(budget) ||
    budget < 1
  ) {
    return placed;
  }
  const limit = Math.floor(budget);
  const accepted: Rect[] = [];
  // Index screen-space obstacles by horizontal strip. Looking beyond the
  // highest-degree hubs for a clear label must not compare every pair.
  const bands = new Map<number, Rect[]>();
  const band = (y: number) => Math.floor(y / 24);
  for (const node of obstacles) {
    const { x, y, radius: r } = node;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(r) ||
      r < 0
    )
      continue;
    const rect = { x: x - r, y: y - r, width: 2 * r, height: 2 * r };
    const last = band(Math.min(viewport.height, y + r + NODE_GAP));
    for (let i = band(Math.max(0, y - r - NODE_GAP)); i <= last; i++) {
      let row = bands.get(i);
      if (!row) bands.set(i, (row = []));
      row.push(rect);
    }
  }
  const blocked = (rect: Rect) => {
    for (let i = band(rect.y); i <= band(rect.y + rect.height); i++) {
      for (const other of bands.get(i) ?? [])
        if (overlaps(rect, other, NODE_GAP)) return true;
    }
    return false;
  };
  const forced = candidates.find((node) => node.id === forceId);
  const ordered = forced
    ? [forced, ...candidates.filter((node) => node !== forced)]
    : candidates;
  for (const node of ordered) {
    if (placed.size >= limit) break;
    if (
      placed.has(node.id) ||
      !Number.isFinite(node.x) ||
      !Number.isFinite(node.y) ||
      !Number.isFinite(node.radius) ||
      !Number.isFinite(node.width) ||
      node.radius < 0 ||
      node.width <= 0 ||
      node.x + node.radius <= 0 ||
      node.y + node.radius <= 0 ||
      node.x - node.radius >= viewport.width ||
      node.y - node.radius >= viewport.height
    ) {
      continue;
    }
    const width = Math.min(node.width, availableWidth);
    const positions = [
      { x: node.x - width / 2, y: node.y + node.radius + LABEL_GAP },
      { x: node.x + node.radius + LABEL_GAP, y: node.y - labelHeight / 2 },
      {
        x: node.x - width / 2,
        y: node.y - node.radius - LABEL_GAP - labelHeight,
      },
      {
        x: node.x - node.radius - LABEL_GAP - width,
        y: node.y - labelHeight / 2,
      },
    ];
    if (node.outward) {
      // Prefer captions away from the centre. At the sides use the nearest
      // in-bounds horizontal alignment before placing text across a spoke.
      for (const pos of [positions[0], positions[2]])
        pos.x = Math.max(
          VIEWPORT_PADDING,
          Math.min(pos.x, viewport.width - VIEWPORT_PADDING - width),
        );
      if (node.outward === "above")
        [positions[0], positions[2]] = [positions[2], positions[0]];
      [positions[1], positions[2]] = [positions[2], positions[1]];
    }
    if (node.span !== undefined) {
      const side = node.span + LABEL_GAP;
      positions[1].x = node.x + side;
      positions[3].x = node.x - side - width;
      const offset = Math.min(width * 0.36, node.span * 0.65);
      for (const p of [positions[0], positions[2]]) {
        positions.push(
          { x: p.x - offset, y: p.y },
          { x: p.x + offset, y: p.y },
        );
      }
      [positions[1], positions[2]] = [positions[2], positions[1]];
    }
    const fits = (position: { x: number; y: number }) => {
      const rect = { ...position, width, height: labelHeight };
      return (
        Number.isFinite(rect.x) &&
        Number.isFinite(rect.y) &&
        rect.x >= VIEWPORT_PADDING &&
        rect.y >= VIEWPORT_PADDING &&
        rect.x + width <= viewport.width - VIEWPORT_PADDING &&
        rect.y + labelHeight <= viewport.height - VIEWPORT_PADDING &&
        !accepted.some((other) => overlaps(rect, other, LABEL_GAP)) &&
        !blocked(rect)
      );
    };
    let position = positions.find(fits);
    if (!position && node === forced) {
      // A focused label is more useful than hiding it in a dense cluster.
      // It is placed first, so no previously accepted label can be obscured.
      position = {
        x: Math.max(
          VIEWPORT_PADDING,
          Math.min(positions[0].x, viewport.width - VIEWPORT_PADDING - width),
        ),
        y: Math.max(
          VIEWPORT_PADDING,
          Math.min(
            positions[0].y,
            viewport.height - VIEWPORT_PADDING - labelHeight,
          ),
        ),
      };
    }
    if (position) {
      placed.set(node.id, position);
      accepted.push({ ...position, width, height: labelHeight });
    }
  }
  return placed;
}
