import assert from 'node:assert/strict';
import test from 'node:test';
import {setTimeout as tick} from 'node:timers/promises';
import {defineBoardSettings} from './settings.ts';

function host(saved, storage) {
  const schema = {}, listeners = [], services = [], disposals = [];
  let reloads = 0;
  const read = descriptors => Object.fromEntries(Object.entries(descriptors).map(([k,d]) => [k, saved[k] ?? d.default]));
  const set = async patch => {
    const previous = read(schema);
    Object.assign(saved, patch);
    for (const listener of listeners) listener(read(schema), previous);
  };
  return {schema, set, services, stop:()=>disposals.forEach(dispose=>dispose()), reloads:()=>reloads, api:{
    pluginId:'spec-driven-planning',
    log:{error:error=>assert.fail(String(error))},
    sdk:{plugins:{reload:async()=>{reloads++;}}},
    settings:{define:descriptors=>{
      Object.assign(schema,descriptors);
      return {get:async()=>read(descriptors),experimental_set:set,onChange:listener=>listeners.push(listener)};
    }},
    background:{service:(_name,service)=>services.push(service)},
    storage:{kv:{get:async k=>storage.get(k),set:async(k,v)=>{storage.set(k,v);}}},
    realtime:{publish(){}},
    onDispose:fn=>disposals.push(fn),
  }};
}

test('migrates the original source map once and preserves an empty saved map',async()=>{
  const saved = {planningRoot:'/existing/board',projectOperations:true,additionalSources:'src_x @primary\nsrc_y'};
  const storage = new Map();
  let bb = host(saved,storage);
  const migrated = await defineBoardSettings(bb.api);
  assert.equal((await migrated.get()).additionalSources,saved.additionalSources);
  assert.equal((await migrated.get()).planningRoot,saved.planningRoot);
  assert.equal((await migrated.get()).projectOperations,true);
  for (const service of bb.services) service.start();
  await tick(10);
  assert.equal(bb.reloads(),1);
  bb.stop();
  bb=host(saved,storage);
  const settings=await defineBoardSettings(bb.api);
  assert.deepEqual(Object.keys(bb.schema),['showRussian','planningRoot','projectOperations']);
  assert.equal(bb.schema.planningRoot.label,'Primary board folder');
  await settings.experimental_set({additionalSources:''});
  bb.stop();
  bb=host(saved,storage);
  const reopened=await defineBoardSettings(bb.api);
  assert.equal((await reopened.get()).additionalSources,'');
  assert.equal((await reopened.get()).projectOperations,true);
  bb.stop();
});

test('language changes refresh native labels after active operations finish',async()=>{
  const saved = {planningRoot:'/existing/board',projectOperations:true};
  const storage = new Map([['projectConnections',''],['settingsLabelsRussian',false]]);
  let bb=host(saved,storage);
  let busy=true;
  const settings=await defineBoardSettings(bb.api,()=>!busy);
  await bb.set({showRussian:true});
  await tick(10);
  assert.equal(bb.reloads(),0);
  busy=false;
  settings.refreshIfNeeded();
  await tick(10);
  assert.equal(bb.reloads(),1);
  bb.stop();
  bb=host(saved,storage);
  await defineBoardSettings(bb.api);
  assert.equal(bb.schema.planningRoot.label,'Каталог основной доски');
  assert.equal(bb.schema.showRussian.label,'Показывать настройки на русском');
  assert.equal(bb.schema.projectOperations.label,'Разрешить команды проекта');
  assert.equal(bb.services.length,0);
  await bb.set({showRussian:false}); await tick(10);
  bb.stop();
  bb=host(saved,storage); const english=await defineBoardSettings(bb.api);
  assert.equal(bb.schema.projectOperations.label,'Allow project commands');
  assert.equal((await english.get()).additionalSources,'');
  assert.equal((await english.get()).projectOperations,true);
});

test('navigation choices persist without reloading the plugin',async()=>{
 const storage=new Map([['projectConnections',''],['settingsLabelsRussian',false]]);
 const bb=host({},storage);
 let busy=true;
 const settings=await defineBoardSettings(bb.api,()=>!busy);
 await settings.experimental_set({additionalSources:'src_a',navigationSources:['src_a']});
 await tick(10);
 assert.deepEqual((await settings.get()).navigationSources,['src_a']);
 assert.equal(bb.reloads(),0);
 busy=false;settings.refreshIfNeeded();await tick(10);
 assert.equal(bb.reloads(),0);
 bb.stop();
});
