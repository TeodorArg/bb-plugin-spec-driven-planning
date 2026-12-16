import type { SourceCatalog } from './sources.ts';
import type { ProjectAppearance } from './palette.ts';

export type BoardChoice = {id:string; name:string; root:string; board:string; projectId:string};

export function boardChoices(data:SourceCatalog):BoardChoice[] {
 const primary = data.projects.find(project => project.primary);
 const choices:BoardChoice[] = data.primaryRoot ? [{id:primary?.id || '@primary',name:primary?.name || data.primaryRoot.split('/').filter(Boolean).pop() || '',root:data.primaryRoot,board:'',projectId:primary?.projectId || ''}] : [];
 for (const connection of data.connections) {
  const project=data.projects.find(project=>project.id===connection.sourceId);
  if (project) choices.push({...project,board:connection.boardSourceId || ''});
 }
 return choices;
}

export function groupChoices(data:SourceCatalog, sourceId:string):BoardChoice[] {
 const choices=boardChoices(data);
 const parent=choices.find(choice=>choice.id===sourceId && !choice.board);
 if (!parent) return [];
 return [parent,...choices.filter(choice=>choice.id!==sourceId && (choice.board===sourceId || (parent.root===data.primaryRoot && choice.board==='@primary')))];
}

export function navigationEntries(value:unknown):{id:string;name:string;projectId:string}[] {
 if (!value || typeof value!=='object') return [];
 const data=value as Partial<SourceCatalog>;
 if (typeof data.primaryRoot!=='string' || !Array.isArray(data.projects) || !Array.isArray(data.connections) || !Array.isArray(data.navigationSources)) return [];
 if (data.projects.some(project=>!project || typeof project.id!=='string' || !/^src_[a-zA-Z0-9_-]+$/.test(project.id) || typeof project.name!=='string' || typeof project.projectId!=='string' || typeof project.root!=='string') ||
     data.connections.some(connection=>!connection || typeof connection.sourceId!=='string' || (connection.boardSourceId!==null && typeof connection.boardSourceId!=='string'))) return [];
 return data.projects.filter(project=>data.navigationSources!.includes(project.id) &&
  (project.root===data.primaryRoot || data.connections!.some(connection=>connection.sourceId===project.id && !connection.boardSourceId)))
  .map(project=>({id:project.id,name:project.name,projectId:project.projectId}));
}

export function navigationAppearance(value:unknown):Partial<ProjectAppearance> {
 if (!value || typeof value!=='object') return {};
 const style=value as Record<string,unknown>;
 const result:Partial<ProjectAppearance>={};
 for (const key of ['iconColor','nameColor'] as const) if (typeof style[key]==='string' && /^#[0-9a-f]{6}$/i.test(style[key])) result[key]=style[key];
 if (typeof style.emoji==='string' && new RegExp('^(?:\\p{RGI_Emoji}|\\p{Extended_Pictographic})$','v').test(style.emoji)) result.emoji=style.emoji;
 if (typeof style.icon==='string' && ['Folder','FileText','Code','Bot','Rocket','Zap','Server','Smartphone'].includes(style.icon)) result.icon=style.icon as ProjectAppearance['icon'];
 return result;
}

async function readNavigationRpc(fetcher:typeof fetch, plugin:string, method:string, timeout:number) {
 const response=await fetcher(`/api/v1/plugins/${plugin}/rpc/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:'null',signal:AbortSignal.timeout(timeout)});
 if (!response.ok) return null;
 const body=await response.json(); return body?.ok===true ? body.result : null;
}

export async function loadNavigationAppearance(projectId:string, fetcher:typeof fetch=fetch):Promise<Partial<ProjectAppearance> | null> {
 try {
  const styles=await readNavigationRpc(fetcher,'threadpalette','appearance.list',5000);
  return styles ? navigationAppearance(styles[projectId]) : null;
 } catch { return null; }
}

export async function loadNavigationAppearances(fetcher:typeof fetch=fetch):Promise<Record<string,Partial<ProjectAppearance>> | null> {
 try {
  const styles=await readNavigationRpc(fetcher,'threadpalette','appearance.list',1500);
  if (!styles || typeof styles!=='object') return null;
  return Object.fromEntries(Object.entries(styles).map(([id,value])=>[id,navigationAppearance(value)]));
 } catch { return null; }
}

export async function loadNavigation(fetcher:typeof fetch=fetch):Promise<{id:string;name:string;projectId:string;appearance:Partial<ProjectAppearance>}[]> {
 try {
  const [data,styles]=await Promise.all([readNavigationRpc(fetcher,'spec-driven-planning','sources_list',5000),readNavigationRpc(fetcher,'threadpalette','appearance.list',1500).catch(()=>null)]);
  return navigationEntries(data).map(entry=>({...entry,appearance:navigationAppearance(styles?.[entry.projectId])}));
 } catch { return []; }
}
