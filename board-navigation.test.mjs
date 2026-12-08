import assert from 'node:assert/strict';
import test from 'node:test';
import {boardChoices,groupChoices,navigationEntries,navigationAppearance,loadNavigation,loadNavigationAppearance} from './board-navigation.ts';

const project=(id,name,root,primary=false)=>({id,projectId:'proj_'+id,name,root,primary});
const catalog={primaryRoot:'/family',revision:'revision',projects:[
 project('src_family','family-name','/family',true),project('src_child','child-name','/child'),project('src_workspace','workspace-name','/workspace'),project('src_tool','tool-name','/tool'),
],connections:[{sourceId:'src_child',boardSourceId:'@primary'},{sourceId:'src_tool',boardSourceId:'src_workspace'},{sourceId:'src_workspace',boardSourceId:null}],navigationSources:['src_family','src_workspace']};

test('each parent exposes only itself and its own children, with parent first',()=>{
 assert.deepEqual(groupChoices(catalog,'src_family').map(p=>p.id),['src_family','src_child']);
 assert.deepEqual(groupChoices(catalog,'src_workspace').map(p=>p.id),['src_workspace','src_tool']);
 assert.deepEqual(groupChoices(catalog,'src_child'),[]);
 assert.deepEqual(groupChoices(catalog,'src_removed'),[]);
 assert.equal(boardChoices(catalog)[0].name,'family-name');
});

test('navigation snapshots include selected own boards only and keep stable source identity',()=>{
 assert.deepEqual(navigationEntries(catalog).map(p=>[p.id,p.name]),[['src_family','family-name'],['src_workspace','workspace-name']]);
 assert.deepEqual(navigationEntries({...catalog,navigationSources:['src_child','src_workspace']}).map(p=>p.id),['src_workspace']);
 assert.deepEqual(navigationEntries({...catalog,projects:[{id:'../outside',name:'bad',root:'/bad'}]}),[]);
 assert.deepEqual(navigationEntries(null),[]);
});

test('project icons accept only supported appearance values',()=>{
 assert.deepEqual(navigationAppearance({emoji:'🎯',iconColor:'#b51a00',icon:'Rocket'}),{emoji:'🎯',iconColor:'#b51a00',icon:'Rocket'});
 assert.deepEqual(navigationAppearance({emoji:'<script>',iconColor:'red;display:none',icon:'Unknown'}),{});
});

test('startup uses bounded RPC snapshots and keeps generic navigation usable on failure',async()=>{
 const calls=[];
 const fetcher=async(url,options)=>{calls.push([url,options]);return {ok:true,json:async()=>({ok:true,result:url.includes('appearance.list') ? {proj_src_family:{emoji:'🎯'}} : catalog})};};
 const entries=await loadNavigation(fetcher);
 assert.equal(entries[0].appearance.emoji,'🎯');
 assert.equal(calls.length,2);
 assert.equal(calls[0][1].body,'null');
 assert.deepEqual(await loadNavigation(async()=>{throw Error('offline');}),[]);
});


test('project appearance can recover after the startup style request fails',async()=>{
 let available=false;
 const fetcher=async(url)=>{
  if (url.includes('appearance.list') && !available) throw Error('startup timeout');
  return {ok:true,json:async()=>({ok:true,result:url.includes('appearance.list') ? {proj_src_family:{emoji:'🎯'}} : catalog})};
 };
 const entries=await loadNavigation(fetcher);
 assert.deepEqual(entries[0].appearance,{});
 assert.equal(await loadNavigationAppearance(entries[0].projectId,fetcher),null);
 available=true;
 assert.deepEqual(await loadNavigationAppearance(entries[0].projectId,fetcher),{emoji:'🎯'});
 assert.deepEqual(await loadNavigationAppearance('proj_removed',fetcher),{});
});
