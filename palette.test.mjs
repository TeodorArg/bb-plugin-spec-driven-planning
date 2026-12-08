import assert from 'node:assert/strict';
import test from 'node:test';
import { matchBoardProject, readProjectAppearances } from './palette.ts';

const root = '/work/board';
const project = { id: 'proj_1', name: 'content-studio', sources: [{ hostId: 'local', path: '/work/content' }] };
const projectList = [project, { id: 'proj_2', name: 'Current board', sources: [{ hostId: 'local', path: root }] }];

test('project identities follow registered source paths and current palette settings', async () => {
  let saved = {proj_1: {emoji: '✍️', nameColor: '#aa8822', bold:true}};
  const sdk = {projects:{list:async() => projectList}, plugins:{callRpc:async call => {
    assert.equal(call.pluginId, 'threadpalette');
    assert.equal(call.method, 'appearance.list');
    assert.equal(call.input, null);
    return call.outputSchema.parse(saved);
  }}};
  const read = () => readProjectAppearances(sdk, root, [], {CT:'content', APP:'unknown-module'}, 'local');
  assert.deepEqual((await read()).CT, {name:'content-studio', projectId:'proj_1', ...saved.proj_1});
  saved = {proj_1:{icon:'Code',iconColor:'#123456'}};
  assert.equal((await read()).CT.icon, 'Code');
  saved = {proj_1:{icon:'https://bad.invalid/image.svg',nameColor:'url(https://bad.invalid)'}};
  assert.deepEqual((await read()).CT, {name:'content-studio', projectId:'proj_1'});
  assert.equal((await read()).APP.name, 'Unknown Module');
});

test('board refresh follows project renames and appearance resets without changing the card module', async () => {
  const registered = {id:'proj_1',name:'article-workshop',sources:[{hostId:'local',path:'/work/content'}]};
  let saved = {proj_1:{emoji:'✍️',nameColor:'#aa8822',iconColor:'#123456',bold:true}};
  const sdk = {projects:{list:async()=>[registered]},plugins:{callRpc:async call=>call.outputSchema.parse(saved)}};
  const read = () => readProjectAppearances(sdk, root, [], {TXT:'content'}, 'local');
  assert.deepEqual((await read()).TXT,{name:'article-workshop',projectId:'proj_1',...saved.proj_1});
  registered.name = 'Editorial team';
  saved = {proj_1:{}};
  assert.deepEqual(await read(),{TXT:{name:'Editorial team',projectId:'proj_1'}});
});

test('portable board works without ThreadPalette; ambiguous projects never inherit styling', async () => {
  const sdk = {projects:{list:async() => projectList},plugins:{callRpc:async() => {throw Error('plugin_not_found')}}};
  const rendered = await readProjectAppearances(sdk, root, [{module:'Custom configuration title',fields:{}}]);
  assert.deepEqual(rendered['Custom configuration title'], {name:'Current board',projectId:'proj_2'});
  assert.equal(matchBoardProject([project,{...project,id:'proj_3'}],'content-studio'), undefined);
});
