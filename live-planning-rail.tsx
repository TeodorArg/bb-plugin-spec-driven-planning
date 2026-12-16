import {useCallback, useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {experimental_Icon as Icon, useBbNavigate, useRealtime, useRealtimeConnectionState, useRpc, useSdk} from '@get-bb/plugin-sdk/app';
import {loadNavigationAppearances, navigationEntries} from './board-navigation';
import type {ProjectAppearance} from './palette';
import type {rpcContract} from './server';

type Entry = {id:string;name:string;projectId:string;appearance?:Partial<ProjectAppearance>};
type Preferences = {order:string[];visible:string[] | null};
const prefix='spec-driven-planning/board-';

export function LivePlanningRail({initial}:{initial:Entry[]}) {
 const rpc=useRpc<typeof rpcContract>(), sdk=useSdk(), navigate=useBbNavigate();
 const connection=useRealtimeConnectionState();
 const [entries,setEntries]=useState<Entry[]>(initial);
 const [preferences,setPreferences]=useState<Preferences | null>(null);
 const [rail,setRail]=useState<HTMLElement | null>(null);
 const [targets,setTargets]=useState<Record<string,HTMLElement>>({});
 const nodes=useRef<Record<string,HTMLElement>>({});
 const sourceRequest=useRef(0), preferenceRequest=useRef(0), started=useRef(false);
 const refreshSources=useCallback(async()=>{
  const current=++sourceRequest.current;
  try {
   const [catalog,styles]=await Promise.all([rpc.call('sources_list'),loadNavigationAppearances()]);
   if (current!==sourceRequest.current) return;
   setEntries(previous=>navigationEntries(catalog).map(entry=>({...entry,appearance:styles?.[entry.projectId] ?? previous.find(item=>item.id===entry.id)?.appearance})));
  } catch { /* Keep the last accepted navigation if a refresh fails. */ }
 },[rpc]);
 const refreshPreferences=useCallback(async()=>{
  const current=++preferenceRequest.current;
  try {
   const {preferences:ui}=await sdk.system.uiPreferences.list();
   if (current!==preferenceRequest.current) return;
   const next={order:ui['sidebar.pluginPanelOrder'].value,visible:ui['sidebar.visiblePluginPanels'].value};
   setPreferences(previous=>JSON.stringify(previous)===JSON.stringify(next) ? previous : next);
  } catch { /* Keep the last accepted preferences if a refresh fails. */ }
 },[sdk]);
 useRealtime('sources-changed',()=>{void refreshSources();void refreshPreferences();});
 useEffect(()=>{void refreshSources();void refreshPreferences();return ()=>{sourceRequest.current++;preferenceRequest.current++;};},[refreshSources,refreshPreferences]);
 useEffect(()=>{
  if (connection==='connected') {if (started.current) {void refreshSources();void refreshPreferences();} started.current=true;}
 },[connection,refreshSources,refreshPreferences]);
 useEffect(()=>{
  const findRail=()=>setRail(document.querySelector<HTMLElement>('[data-testid="app-nav-rail"] > div'));
  let frame=0;
  const mount=(event:Event)=>{
   const {rail:changed,mounted}=(event as CustomEvent<{rail:HTMLElement;mounted:boolean}>).detail;
   if (mounted) setRail(changed);
   else {
    cancelAnimationFrame(frame);
    frame=requestAnimationFrame(()=>setRail(current=>current===changed && (!changed.isConnected || !changed.querySelector(`[data-nav-rail-item^="${prefix}"]`)) ? null : current));
   }
  };
  const focus=()=>{void refreshSources();void refreshPreferences();};
  findRail(); window.addEventListener('focus',focus);
  window.addEventListener('planning-rail-mount',mount);
  return ()=>{cancelAnimationFrame(frame);window.removeEventListener('planning-rail-mount',mount);window.removeEventListener('focus',focus);};
 },[refreshPreferences,refreshSources]);
 useEffect(()=>()=>{Object.values(nodes.current).forEach(node=>node.remove());nodes.current={};},[]);
 useEffect(()=>{
  if (!rail || !preferences) return;
  const selected=new Set(entries.map(entry=>entry.id));
  const registered=new Set(initial.map(entry=>entry.id));
  const style=document.createElement('style');
  style.textContent=initial.filter(entry=>!selected.has(entry.id)).map(entry=>`[data-testid="app-nav-rail"] [data-nav-rail-item="${prefix}${entry.id}"] { display:none !important; }`).join('\n');
  document.head.append(style);
  const dynamic=entries.filter(entry=>!registered.has(entry.id) && (preferences.visible===null || preferences.visible.includes(prefix+entry.id) || !preferences.order.includes(prefix+entry.id)));
  const desired=new Set(dynamic.map(entry=>entry.id));
  for (const [id,node] of Object.entries(nodes.current)) if (!desired.has(id)) {node.remove();delete nodes.current[id];}
  for (const entry of dynamic) if (!nodes.current[entry.id]) {
   const node=document.createElement('span'); node.dataset.navRailItem=prefix+entry.id; node.dataset.planningDynamic='true'; node.className='flex'; nodes.current[entry.id]=node;
  }
  setTargets(previous=>Object.keys(previous).length===Object.keys(nodes.current).length && Object.keys(previous).every(id=>previous[id]===nodes.current[id]) ? previous : {...nodes.current});
  const rank=(id:string)=>{const index=preferences.order.indexOf(prefix+id);return index<0 ? preferences.order.length+entries.findIndex(entry=>entry.id===id) : index;};
  dynamic.sort((a,b)=>rank(a.id)-rank(b.id));
  const place=()=>{
   for (const entry of [...dynamic].reverse()) {
    const node=nodes.current[entry.id];
    const next:Element | undefined=Array.from(rail.children).find(child=>{
     const id=(child as HTMLElement).dataset.navRailItem;
     return id?.startsWith(prefix) && id!==prefix+entry.id && rank(id.slice(prefix.length))>rank(entry.id);
    });
    const anchor:Element | null=next ?? rail.lastElementChild;
    if (anchor!==node && (node.parentNode!==rail || node.nextSibling!==anchor)) rail.insertBefore(node,anchor);
   }
  };
  place();
  const observer=new MutationObserver(records=>{
   if (records.some(record=>[...Array.from(record.addedNodes),...Array.from(record.removedNodes)].some(node=>node instanceof HTMLElement && !node.dataset.planningDynamic))) void refreshPreferences();
   place();
  });
  observer.observe(rail,{childList:true});
  return ()=>{observer.disconnect();style.remove();};
 },[rail,preferences,entries,initial,refreshPreferences]);
 return <>{entries.map(entry=>targets[entry.id] && createPortal(<button type="button" aria-label={entry.name} title={entry.name} className="inline-flex items-center justify-center rounded-md hover:bg-state-hover focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" style={{width:'var(--bb-sidebar-control-size)',height:'var(--bb-sidebar-control-size)',color:entry.appearance?.iconColor}} onClick={()=>navigate.toPluginPanel('board',{subPath:`project/${entry.id}`})}>{entry.appearance?.emoji || <Icon name={entry.appearance?.icon || 'ListTodo'} className="size-(--bb-sidebar-control-icon-size)"/>}</button>,targets[entry.id],entry.id))}</>;
}
