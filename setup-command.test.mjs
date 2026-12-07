import assert from 'node:assert/strict';
import { mkdtempSync, realpathSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { setupCommandTarget } from './setup-command.ts';

function fixture(t) {
  const directory = realpathSync(mkdtempSync(path.join(tmpdir(),'bb-setup-')));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const projects = ['First','Second','Child'].map(name=>{
    const root=path.join(directory,name);
    mkdirSync(root);
    return {id:'src_'+name,root,name};
  });
  const catalog={projects,primaryRoot:'',revision:'current',connections:[
    {sourceId:'src_First',boardSourceId:null},
    {sourceId:'src_Child',boardSourceId:'src_First'},
  ]};
  let saves=0;
  const sources={handlers:{sources_list:async()=>catalog,sources_set:async input=>{
    assert.equal(input.expectedRevision,catalog.revision);
    catalog.connections=input.connections;
    saves++;
  }},resolveRoot:async path=>{
    const match=catalog.connections.find(connection=>projects.find(project=>project.root===path)?.id===connection.sourceId);
    if (!match) throw Error('unconnected');
    return match.boardSourceId ? projects.find(project=>project.id===match.boardSourceId).root : path;
  }};
  return {sources,catalog,projects,get saves(){return saves;}};
}

test('setup --connect preserves a shared board and attaches a new source exactly once',async t=>{
  const f=fixture(t);
  const [first,second,child]=f.projects;
  assert.equal(await setupCommandTarget(['--connect',child.root],f.sources),first.root);
  assert.equal(f.saves,0);
  await assert.rejects(setupCommandTarget([child.root],f.sources),/shared board/);
  await assert.rejects(setupCommandTarget([second.root],f.sources),/unconnected/);
  assert.equal(await setupCommandTarget(['--connect',second.root],f.sources),second.root);
  assert.equal(await setupCommandTarget(['--connect',second.root],f.sources),second.root);
  assert.equal(f.saves,1);
  assert.equal(f.catalog.connections[1].boardSourceId,'src_First');
});

test('setup only chooses a default when it is unambiguous or primary',async t=>{
  const {sources,catalog,projects:[first,second]}=fixture(t);
  assert.equal(await setupCommandTarget([],sources),first.root);
  catalog.connections.push({sourceId:second.id,boardSourceId:null});
  await assert.rejects(setupCommandTarget([],sources),/Choose a connected board folder/);
  catalog.primaryRoot=first.root;
  assert.equal(await setupCommandTarget([],sources),first.root);
  catalog.projects.push({...second,id:'src_duplicate'});
  await assert.rejects(setupCommandTarget(['--connect',second.root],sources),/exactly once/);
});
