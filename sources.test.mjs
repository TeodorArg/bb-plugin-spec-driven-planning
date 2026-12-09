import assert from 'node:assert/strict';
import test from 'node:test';
import {createSourceAccess} from './sources.ts';

function fixture(primaryRoot='', showRussian=false, extraSource=false) {
  const values = {planningRoot:primaryRoot,additionalSources:'', showRussian};
  const project = (id, host, root) => ({id:'proj_'+id,name:'project-'+id,
    sources:[{id:'src_'+id,hostId:host,path:root,type:'local_path'}]});
  const registered = [project('a','local','/boards/a'),project('b','local','/boards/b'),project('remote','remote','/boards/b')];
  if (extraSource) registered[1].sources.push({id:'src_other',hostId:'local',path:'/boards/other',type:'local_path'});
  const sdk = {system:{config:async()=>({primaryHostId:'local'})}, projects:{list:async()=>registered}};
  return createSourceAccess(sdk,{get:async()=>values, experimental_set:async patch=>Object.assign(values,patch)});
}

test('only individually selected local projects can be opened; stale writes leave settings intact',async()=>{
  const {handlers,resolveRoot} = fixture();
  const list = await handlers.sources_list();
  assert.deepEqual(list.projects.map(p=>p.id),['src_a','src_b']);
  assert.equal(await resolveRoot(),'');
  await assert.rejects(resolveRoot('/boards/b'));
  const connections = [{sourceId:'src_a',boardSourceId:null},{sourceId:'src_b',boardSourceId:'src_a'}];
  const saved = await handlers.sources_set({connections,expectedRevision:list.revision});
  assert.deepEqual(saved.connections,connections);
  assert.equal(await resolveRoot('/boards/b'),'/boards/a');
  assert.equal(await resolveRoot(),'/boards/a');
  await assert.rejects(handlers.sources_set({connections:[],expectedRevision:list.revision}),/project list changed/);
  await assert.rejects(handlers.sources_set({connections:[{sourceId:'src_a',boardSourceId:'src_b'},connections[1]],expectedRevision:saved.revision}));
  await assert.rejects(handlers.sources_set({connections:[{sourceId:'src_remote',boardSourceId:null}],expectedRevision:saved.revision}));
  assert.deepEqual((await handlers.sources_list()).connections,connections);
});

test('agent scope follows the project connection and never falls back to the primary board',async()=>{
  const {handlers,resolveProject}=fixture('/boards/a',false,true);
  await assert.rejects(resolveProject('proj_b'),/not connected/);
  let catalog=await handlers.sources_list();
  catalog=await handlers.sources_set({expectedRevision:catalog.revision,connections:[{sourceId:'src_b',boardSourceId:null}]});
  assert.equal((await resolveProject('proj_b')).root,'/boards/b');
  assert.equal((await resolveProject('proj_b')).shared,false);

  catalog=await handlers.sources_set({expectedRevision:catalog.revision,connections:[{sourceId:'src_b',boardSourceId:'@primary'}]});
  const shared=await resolveProject('proj_b');
  assert.equal(shared.root,'/boards/a');
  assert.equal(shared.scopeSourceId,'src_a');
  assert.equal(shared.source.root,'/boards/b');
  assert.equal(shared.shared,true);

  await handlers.sources_set({expectedRevision:catalog.revision,connections:[...catalog.connections,{sourceId:'src_other',boardSourceId:null}]});
  await assert.rejects(resolveProject('proj_b'),/multiple connected sources/);
});

test('primary board can serve children without registering an additional standalone board',async()=>{
  const {handlers,resolveRoot} = fixture('/boards/a');
  const {revision} = await handlers.sources_list();
  await handlers.sources_set({connections:[{sourceId:'src_b',boardSourceId:'@primary'}],expectedRevision:revision});
  assert.equal(await resolveRoot('/boards/b'),'/boards/a');
  assert.equal(await resolveRoot('/boards/a'),'/boards/a');
});

test('source errors follow the chosen language without changing project identities',async()=>{
  const {handlers,resolveRoot}=fixture('/boards/a',true);
  await assert.rejects(resolveRoot('/boards/b'),/Этот каталог не подключён/);
  assert.equal((await handlers.sources_list()).projects[0].root,'/boards/a');
});

test('navigation pins select own boards and scoped reads reject neighbors and live reassignment',async()=>{
 const {handlers,resolveRoot}=fixture('/boards/a');
 let catalog=await handlers.sources_list();
 assert.equal(catalog.projects[0].name,'project-a');
 catalog=await handlers.sources_set({expectedRevision:catalog.revision,connections:[{sourceId:'src_b',boardSourceId:null}],navigationSources:['src_a','src_b']});
 assert.deepEqual(catalog.navigationSources,['src_a','src_b']);
 assert.equal(await resolveRoot('/boards/b','src_b'),'/boards/b');
 await assert.rejects(resolveRoot('/boards/a','src_b'));
 await assert.rejects(resolveRoot('/boards/b','src_a'));
 await assert.rejects(resolveRoot('/boards/a','src_missing'));
 await assert.rejects(handlers.sources_set({expectedRevision:catalog.revision,connections:[{sourceId:'src_b',boardSourceId:'@primary'}],navigationSources:['src_b']}));
 catalog=await handlers.sources_set({expectedRevision:catalog.revision,connections:[{sourceId:'src_b',boardSourceId:'@primary'}]});
 assert.deepEqual(catalog.navigationSources,['src_a']);
 assert.equal(await resolveRoot('/boards/b','src_a'),'/boards/a');
 await assert.rejects(resolveRoot('/boards/b','src_b'));
});
