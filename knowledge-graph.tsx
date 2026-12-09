import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { graphCaptionBottom, graphFit, graphPositions, graphWire, type GraphLink } from './knowledge-graph-layout';
import type { KnowledgeNode } from './knowledge-model';

type Point = { x: number; y: number };
type Drag = { pointerId: number; nodeId?: string; start: Point; origin: Point; moved: boolean };
type Props = {
  selected: KnowledgeNode;
  links: GraphLink[];
  choose: (path: string) => void;
  label: (node: KnowledgeNode) => string;
  relation: (link: GraphLink) => ReactNode;
  linkName: (link: GraphLink) => string;
  copy: { zoomIn: string; zoomOut: string; resetView: string; graphControls: string };
};

const origin = { x: 0, y: 0 };
const maxZoom = 3;

export function KnowledgeGraph({ selected, links, choose, label, relation, linkName, copy }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const arrow = useId();
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [moving, setMoving] = useState(false);
  const [size, setSize] = useState({ width: 440, height: 370 });
  const [manualZoom, setManualZoom] = useState<number>();
  const [pan, setPan] = useState(origin);
  const [moved, setMoved] = useState<Map<string, Point>>(new Map());
  const [inspected, setInspected] = useState<string>();
  const [pointed, setPointed] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const choicesHeading = useId();
  const choices = useRef<HTMLHeadingElement>(null);

  const neighbors = useMemo(() => {
    const groups = new Map<string, GraphLink[]>();
    for (const link of links) {
      const group = groups.get(link.node.id) ?? [];
      group.push(link);
      groups.set(link.node.id, group);
    }
    return [...groups.entries()];
  }, [links]);
  const positions = useMemo(() => graphPositions(neighbors.map(([id]) => id), size), [neighbors, size]);
  const fit = useMemo(() => graphFit(positions.values(), size), [positions, size]);
  const minZoom = fit / 2;
  const zoom = manualZoom ?? fit;
  function position(id: string) {
    return moved.get(id) ?? positions.get(id) ?? origin;
  }
  const inspectLinks = neighbors.find(([id]) => id === inspected)?.[1];
  const highlighted = pointed ?? focused ?? inspected;

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (inspected) choices.current?.focus();
  }, [inspected]);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return;
    const nodeId = (event.target as Element).closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
    drag.current = {
      pointerId: event.pointerId,
      nodeId,
      start: { x: event.clientX, y: event.clientY },
      origin: nodeId ? position(nodeId) : pan,
      moved: false,
    };
    suppressClick.current = false;
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const dx = event.clientX - gesture.start.x;
    const dy = event.clientY - gesture.start.y;
    if (!gesture.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      gesture.moved = true;
      suppressClick.current = true;
      setMoving(true);
    }
    const { nodeId, origin } = gesture;
    if (nodeId) {
      setMoved(previous => new Map(previous).set(nodeId, {
        x: origin.x + dx / zoom,
        y: origin.y + dy / zoom,
      }));
    } else {
      setPan({ x: origin.x + dx, y: origin.y + dy });
    }
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setMoving(false);
  }

  function resetView() {
    setManualZoom(undefined);
    setPan(origin);
    setMoved(new Map());
    setInspected(undefined);
  }

  function showNode(id: string) {
    const { x, y } = position(id);
    const px = pan.x + x * zoom;
    const py = pan.y + y * zoom;
    const limitX = Math.max(0, size.width / 2 - 66);
    const limitY = Math.max(0, size.height / 2 - graphCaptionBottom);
    setPan({
      x: pan.x + Math.min(limitX, Math.max(-limitX, px)) - px,
      y: pan.y + Math.min(limitY, Math.max(-limitY, py)) - py,
    });
  }

  function changeZoom(factor: number) {
    setManualZoom(Math.max(minZoom, Math.min(maxZoom, zoom * factor)));
  }

  return <div className="knowledge-connections knowledge-graph">
    <div className="knowledge-graph-controls" role="group" aria-label={copy.graphControls}>
      <button type="button" onClick={() => changeZoom(1 / 1.25)} disabled={zoom <= minZoom} aria-label={copy.zoomOut} title={copy.zoomOut}>−</button>
      <output>{Math.round(zoom * 100)}%</output>
      <button type="button" onClick={() => changeZoom(1.25)} disabled={zoom >= maxZoom} aria-label={copy.zoomIn} title={copy.zoomIn}>+</button>
      <button type="button" onClick={resetView}>{copy.resetView}</button>
    </div>
    <div ref={viewport} className="knowledge-viewport" data-moving={moving || undefined}
      onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag}
      onPointerCancel={endDrag} onLostPointerCapture={endDrag}
      onPointerLeave={event => { if (!drag.current?.moved) endDrag(event); }}
      onClickCapture={event => {
        if (event.detail && suppressClick.current) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}>
      <div className="knowledge-graph-stage" data-overview={zoom < 0.7 || undefined}
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          '--caption-scale': Math.max(1, 0.8 / zoom),
        } as CSSProperties}>
        <svg className="knowledge-graph-wires" aria-hidden="true">
          <defs>
            <marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
              <path d="M 0 0 L 8 4 L 0 8 Z" />
            </marker>
          </defs>
          {neighbors.flatMap(([id, group]) => group.map((link, index) => {
            const root = position(selected.id);
            const neighbor = position(id);
            const offset = (index - (group.length - 1) / 2) * 18;
            const path = link.incoming ? graphWire(neighbor, root, -offset) : graphWire(root, neighbor, offset);
            return path && <path key={link.key} d={path} markerEnd={`url(#${arrow})`}
              data-highlighted={highlighted === id || undefined} />;
          }))}
        </svg>
        <div className="knowledge-graph-node knowledge-graph-root" style={{ left: position(selected.id).x, top: position(selected.id).y }}>
          <div className="knowledge-graph-dot" data-kind={selected.kind} data-node-id={selected.id} title={selected.title} />
          <span className="knowledge-graph-caption"><small>{label(selected)}</small><strong title={selected.title}>{selected.title}</strong></span>
        </div>
        {neighbors.map(([id, group]) => {
          const [{ node, path }] = group;
          const relationNames = [...new Set(group.map(linkName))];
          return <div key={id} className="knowledge-graph-node"
            style={{ left: position(id).x, top: position(id).y }} data-highlighted={highlighted === id || undefined}
            onPointerEnter={() => setPointed(id)} onPointerLeave={() => setPointed(undefined)}>
            <button className="knowledge-graph-dot" type="button" data-kind={node.kind} data-node-id={id}
              aria-expanded={group.length > 1 ? inspected === id : undefined}
              aria-controls={inspected === id ? choicesHeading : undefined}
              aria-label={`${node.title}. ${label(node)}. ${relationNames.join('. ')}`}
              title={node.title}
              onFocus={event => {
                setFocused(id);
                if (event.currentTarget.matches(':focus-visible')) showNode(id);
              }}
              onBlur={() => setFocused(undefined)}
              onClick={() => {
                if (group.length === 1) choose(path);
                else setInspected(current => current === id ? undefined : id);
              }}>
              {group.length > 1 ? group.length : <span aria-hidden="true" />}
              <span className="knowledge-graph-caption" aria-hidden="true">
                <small>{label(node)}</small>
                <strong>{node.title}</strong>
                {highlighted === id && <small className="knowledge-graph-link-name">{relationNames.join(' · ')}</small>}
              </span>
            </button>
          </div>;
        })}
      </div>
    </div>
    {inspectLinks && <section className="knowledge-graph-choices" id={choicesHeading} aria-labelledby={`${choicesHeading}-title`}>
      <h3 id={`${choicesHeading}-title`} ref={choices} tabIndex={-1}>{inspectLinks[0].node.title}</h3>
      <ul className="knowledge-neighbors">
        {inspectLinks.map(link => <li key={link.key}>
          <button type="button" title={link.path} onClick={() => choose(link.path)}>
            {relation(link)}
            <small>{link.path}</small>
          </button>
        </li>)}
      </ul>
    </section>}
  </div>;
}
