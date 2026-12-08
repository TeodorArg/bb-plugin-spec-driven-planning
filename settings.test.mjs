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

test('migrates the original source map once, localizes native settings, and keeps an empty saved map empty',async()=>{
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
  let busy = true;
  const settings=await defineBoardSettings(bb.api,()=>!busy);
  assert.deepEqual(Object.keys(bb.schema),['showRussian','planningRoot','projectOperations']);
  assert.equal(bb.schema.planningRoot.label,'Primary board folder');
  await settings.experimental_set({additionalSources:''});
  await bb.set({showRussian:true});
  await tick(10);
  assert.equal(bb.reloads(),0);
  busy=false;
  settings.refreshIfNeeded();
  await tick(10);
  assert.equal(bb.reloads(),1);
  bb.stop();
  bb=host(saved,storage);
  const russian=await defineBoardSettings(bb.api);
  assert.equal((await russian.get()).additionalSources,'');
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

test('navigation choices persist and reload only after active setup or source writes finish',async()=>{
 const storage=new Map([['projectConnections',''],['settingsLabelsRussian',false]]);
 const bb=host({},storage);
 let busy=true;
 const settings=await defineBoardSettings(bb.api,()=>!busy);
 await settings.experimental_set({additionalSources:'src_a',navigationSources:['src_a']});
 await tick(10);
 assert.deepEqual((await settings.get()).navigationSources,['src_a']);
 assert.equal(bb.reloads(),0);
 busy=false;settings.refreshIfNeeded();await tick(10);
 assert.equal(bb.reloads(),1);
 bb.stop();
});
