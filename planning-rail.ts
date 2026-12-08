const genericPanel='spec-driven-planning/board';
const projectPanelPrefix='spec-driven-planning/board-src_';

export function planningRailOrder(current:string[], sourceIds:string[]) {
 const others=current.filter(id=>id!==genericPanel && !id.startsWith(projectPanelPrefix));
 const selected=sourceIds.map(id=>`spec-driven-planning/board-${id}`);
 const projects=[...new Set([...current.filter(id=>selected.includes(id)),...selected])];
 return [...others,genericPanel,...projects];
}

export const planningRailStyle=`
[data-testid="app-nav-rail"] > div > [data-nav-rail-item^="spec-driven-planning/board"]:nth-child(1 of [data-nav-rail-item^="spec-driven-planning/board"]) {
 margin-top: auto;
 border-top: 1px solid var(--sidebar-border, currentColor);
 padding-top: 12px;
}
`;

export function mountPlanningRailStyle(document:Pick<Document,'createElement' | 'head'>) {
 const style=document.createElement('style');
 style.dataset.bbPluginRailGroup='spec-driven-planning';
 style.textContent=planningRailStyle;
 document.head.append(style);
 return ()=>style.remove();
}
