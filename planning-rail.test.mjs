import assert from 'node:assert/strict';
import test from 'node:test';
import {planningRailOrder,mountPlanningRailStyle,planningRailStyle} from './planning-rail.ts';

const generic='spec-driven-planning/board';
const workspace='spec-driven-planning/board-src_workspace';
const family='spec-driven-planning/board-src_family';
test('planning destinations move together after other destinations without changing their order',()=>{
 const before=['__bb__/extensions',workspace,'other/board','__bb__/skills',generic,'spec-driven-planning/board-src_removed',family];
 const after=['__bb__/extensions','other/board','__bb__/skills',generic,workspace,family];
 assert.deepEqual(planningRailOrder(before,['src_family','src_workspace']),after);
 assert.deepEqual(planningRailOrder(after,['src_family','src_workspace']),after);
 assert.deepEqual(planningRailOrder(after,['src_new','src_family','src_workspace']),[...after,'spec-driven-planning/board-src_new']);
 assert.deepEqual(planningRailOrder(before,[]),['__bb__/extensions','other/board','__bb__/skills',generic]);
});

test('the complete host item model keeps default destinations ahead of planning',()=>{
 const current=['__bb__/skills',family,generic,workspace,'plugin-api-docs/plugin-api'];
 const expected=['__bb__/skills','plugin-api-docs/plugin-api',generic,family,workspace];
 assert.deepEqual(planningRailOrder(current,['src_workspace','src_family']),expected);
 assert.deepEqual(planningRailOrder(expected,['src_workspace','src_family']),expected);
});

test('the mounted rail style is owned and removed without modifying host nodes',()=>{
 const existing={host:true};
 const nodes=[existing];
 let created;
 const document={createElement:tag=>{assert.equal(tag,'style');created={dataset:{},textContent:'',remove(){nodes.splice(nodes.indexOf(this),1);}};return created;},head:{append:node=>nodes.push(node)}};
 const dispose=mountPlanningRailStyle(document);
 assert.equal(nodes.length,2);
 assert.equal(created.dataset.bbPluginRailGroup,'spec-driven-planning');
 assert.equal(created.textContent,planningRailStyle);
 dispose();
 assert.deepEqual(nodes,[existing]);
});
