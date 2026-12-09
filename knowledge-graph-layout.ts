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

export const graphCaptionBottom = 92;

export function graphPositions(ids: readonly string[], { width, height }: Viewport) {
  const positions = new Map<string, Point>();
  const radiusX = Math.max(45, width / 2 - 66);
  const radiusY = Math.max(62, height / 2 - graphCaptionBottom);
  let start = 0;
  for (let ring = 0; start < ids.length; ring++) {
    const count = Math.min(12 + ring * 6, ids.length - start);
    for (let index = 0; index < count; index++) {
      const angle = (index + (ring % 2) / 2) * 2 * Math.PI / count - Math.PI / 2;
      positions.set(ids[start + index], {
        x: (radiusX + ring * 72) * Math.cos(angle),
        y: (radiusY + ring * 72) * Math.sin(angle),
      });
    }
    start += count;
  }
  return positions;
}

export function graphFit(points: Iterable<Point>, { width, height }: Viewport) {
  let horizontal = 66;
  let vertical = graphCaptionBottom;
  for (const { x, y } of points) {
    horizontal = Math.max(horizontal, Math.abs(x) + 66);
    vertical = Math.max(vertical, Math.abs(y) + graphCaptionBottom);
  }
  return Math.min(1, width / (2 * horizontal), height / (2 * vertical));
}

export function graphWire(from: Point, to: Point, offset: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 52) return undefined;

  const x = dx / length;
  const y = dy / length;
  const spread = Math.max(-14, Math.min(14, offset / 3));
  const startX = from.x + x * 23 - y * spread;
  const startY = from.y + y * 23 + x * spread;
  const endX = to.x - x * 25 - y * spread;
  const endY = to.y - y * 25 + x * spread;
  const curveX = (from.x + to.x) / 2 - y * offset;
  const curveY = (from.y + to.y) / 2 + x * offset;
  return `M ${startX} ${startY} Q ${curveX} ${curveY} ${endX} ${endY}`;
}
