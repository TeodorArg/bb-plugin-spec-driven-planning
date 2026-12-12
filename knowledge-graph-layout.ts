import type { KnowledgeEdge, KnowledgeNode } from './knowledge-model';

type Point = { x: number; y: number };
type Viewport = { width: number; height: number };

export function describeKnowledgeLink(
  selectedId: string,
  { node, edge }: { node: KnowledgeNode; edge: KnowledgeEdge },
) {
  const incoming = edge.from !== selectedId;
  const path = incoming ? edge.evidence.path : edge.targetPath ?? node.path;
  return {
    node,
    edge,
    incoming,
    path,
    artifact: node.documents.length > 1 ? node.documents.find(file => file.path === path) : undefined,
    key: JSON.stringify([edge.from, edge.to, edge.kind, edge.targetPath]),
  };
}

export type GraphLink = ReturnType<typeof describeKnowledgeLink>;

const nodeSpacing = 44;
const componentSpacing = 72;
const fitPadding = 28;

export function layoutKnowledgeGraph(
  nodes: readonly KnowledgeNode[],
  edges: readonly KnowledgeEdge[],
  aspect: number,
): Map<string, Point> {
  const positions = new Map<string, Point>();
  if (!nodes.length) return positions;
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const links = new Map(nodes.map(({ id }) => [id, new Set<string>()]));
  for (const { from, to } of edges) {
    const source = links.get(from);
    const target = links.get(to);
    if (source && target && from !== to) {
      source.add(to);
      target.add(from);
    }
  }

  const byDegree = (a: string, b: string) => links.get(b)!.size - links.get(a)!.size
    || (a < b ? -1 : a > b ? 1 : 0);
  const neighbors = new Map([...links].map(([id, linked]) => [id, [...linked].sort(byDegree)]));
  const seen = new Set<string>();
  const components = [];
  for (const seed of [...links.keys()].sort(byDegree)) {
    if (seen.has(seed)) continue;
    const ids = [seed];
    seen.add(seed);
    for (let index = 0; index < ids.length; index++) {
      for (const neighbor of neighbors.get(ids[index])!) {
        if (seen.has(neighbor)) continue;
        ids.push(neighbor);
        seen.add(neighbor);
      }
    }
    const columns = Math.min(ids.length, Math.max(1, Math.round(Math.sqrt(ids.length * ratio))));
    const rows = Math.ceil(ids.length / columns);
    const width = (columns - 1) * nodeSpacing + componentSpacing;
    const height = (rows - 1) * nodeSpacing + componentSpacing;
    components.push({ ids, columns, rows, width, height });
  }

  const area = components.reduce((total, { width, height }) => total + width * height, 0);
  const widest = components.reduce((width, component) => Math.max(width, component.width), 0);
  const rowWidth = Math.max(widest, Math.sqrt(area * ratio));
  let left = 0;
  let top = 0;
  let rowHeight = 0;
  for (const component of components.sort((a, b) => b.height - a.height || b.width - a.width)) {
    const { ids, columns, rows, width, height } = component;
    if (left + width > rowWidth) {
      left = 0;
      top += rowHeight;
      rowHeight = 0;
    }
    placeComponent(ids, columns, rows, neighbors, positions, left, top);
    left += width;
    rowHeight = Math.max(rowHeight, height);
  }

  let maxX = 0;
  let maxY = 0;
  let minX = Infinity;
  let minY = Infinity;
  for (const { x, y } of positions.values()) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  for (const point of positions.values()) {
    point.x -= centerX;
    point.y -= centerY;
  }
  return positions;
}

function placeComponent(
  ids: readonly string[], columns: number, rows: number,
  neighbors: ReadonlyMap<string, readonly string[]>, positions: Map<string, Point>,
  left: number, top: number,
) {
  if (ids.length === 1) {
    positions.set(ids[0], { x: left, y: top });
    return;
  }
  const centerX = (columns - 1) / 2;
  const centerY = (rows - 1) / 2;
  const cells = Array.from({ length: columns * rows }, (_, index) => index);
  const centerDistance = (cell: number) => (cell % columns - centerX) ** 2
    + (Math.floor(cell / columns) - centerY) ** 2;
  cells.sort((a, b) => centerDistance(a) - centerDistance(b));
  const taken = new Uint8Array(cells.length);
  let firstFree = 0;
  for (const id of ids) {
    let sumX = 0;
    let sumY = 0;
    let count = 0;
    for (const neighbor of neighbors.get(id)!) {
      const point = positions.get(neighbor);
      if (!point) continue;
      sumX += (point.x - left) / nodeSpacing;
      sumY += (point.y - top) / nodeSpacing;
      count++;
    }
    const x = count ? sumX / count : centerX;
    const y = count ? sumY / count : centerY;
    let closest = -1;
    let distance = Infinity;
    // Bound the search around placed neighbors, then fill available cells from the center out.
    for (let row = Math.max(0, Math.round(y) - 2); row <= Math.min(rows - 1, Math.round(y) + 2); row++) {
      for (let column = Math.max(0, Math.round(x) - 2); column <= Math.min(columns - 1, Math.round(x) + 2); column++) {
        const cell = row * columns + column;
        const score = (column - x) ** 2 + (row - y) ** 2;
        if (taken[cell] || score >= distance) continue;
        closest = cell;
        distance = score;
      }
    }
    if (closest === -1) {
      while (taken[cells[firstFree]]) firstFree++;
      closest = cells[firstFree];
    }
    taken[closest] = 1;
    positions.set(id, {
      x: left + (closest % columns) * nodeSpacing,
      y: top + Math.floor(closest / columns) * nodeSpacing,
    });
  }
}

export function graphFit(points: Iterable<Point>, { width, height }: Viewport) {
  let horizontal = fitPadding;
  let vertical = fitPadding;
  for (const { x, y } of points) {
    horizontal = Math.max(horizontal, Math.abs(x) + fitPadding);
    vertical = Math.max(vertical, Math.abs(y) + fitPadding);
  }
  return Math.min(1, width / (2 * horizontal), height / (2 * vertical));
}

export function graphWire(from: Point, to: Point, offset: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const startClearance = 13;
  const endClearance = 15;
  if (length <= startClearance + endClearance) return undefined;

  const curveX = (from.x + to.x) / 2 - (dy / length) * offset;
  const curveY = (from.y + to.y) / 2 + (dx / length) * offset;
  const tangent = Math.hypot(length / 2, offset);
  const startX = from.x + (curveX - from.x) * (startClearance / tangent);
  const startY = from.y + (curveY - from.y) * (startClearance / tangent);
  const endX = to.x + (curveX - to.x) * (endClearance / tangent);
  const endY = to.y + (curveY - to.y) * (endClearance / tangent);
  return `M ${startX} ${startY} Q ${curveX} ${curveY} ${endX} ${endY}`;
}
