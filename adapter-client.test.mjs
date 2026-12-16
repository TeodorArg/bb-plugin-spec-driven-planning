import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { openAdapter } from './adapter-client.ts';

async function adapterFixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'adapter-reload-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  const scripts = path.join(root,'scripts');
  await mkdir(scripts);
  const entry = path.join(scripts,'planning.mjs');
  const worker = fileURLToPath(new URL('./adapter-worker.mjs',import.meta.url));
  const dep = path.join(scripts,'version.mjs');
  await writeFile(dep, "export default 'old'");
  await writeFile(entry, `
    import version from './version.mjs';
    import {writeFile} from 'node:fs/promises';
    export const ROOT=${JSON.stringify(root)},MODULES={APP:'app'};
    export function readBoard(){return version}
    export function cli(){return 'x'.repeat(81920)}
    export async function updateTask(){await new Promise(r=>setTimeout(r,20));await writeFile(ROOT+'/saved',version);return version}
    export function findTask(){throw Object.assign(new Error('Missing task'),{code:'ENOENT'})}
    export const createTask=readBoard,handoff=readBoard,runCheck=readBoard,saveRecord=readBoard,createRecord=readBoard,verifiedSource=readBoard;
  `);
  return {root, entry, worker, dep};
}

test('transfers large CLI output and errors through the worker', async t => {
  const {entry, worker} = await adapterFixture(t);
  const adapter = await openAdapter(entry,worker);
  t.after(()=>adapter.dispose());
  assert.deepEqual(adapter.MODULES,{APP:'app'});
  assert.equal(adapter.formatCliResult,undefined);
  assert.equal((await adapter.cli()).length,81920);
  await assert.rejects(adapter.findTask('missing'), {message:'Missing task', code:'ENOENT'});
});

test('reloads transitive imports and drains pending writes', async t => {
  const {root, entry, worker, dep} = await adapterFixture(t);
  const old = await openAdapter(entry,worker);
  t.after(()=>old.dispose());
  assert.equal(await old.readBoard(),'old');
  await writeFile(dep,"export default 'new'");
  const save = old.updateTask({});
  const closed = old.dispose();
  await assert.rejects(old.readBoard(),/closed/);
  const next = await openAdapter(entry,worker);
  try {
    assert.equal(await next.readBoard(),'new');
    assert.equal(await save,'old');
    await closed;
    assert.equal(await readFile(path.join(root,'saved'),'utf8'),'old');
  } finally { await next.dispose(); }
});

test('closes a worker that reports an initialization error while its message port is still open', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(),'adapter-startup-'));
  t.after(() => rm(root,{recursive:true,force:true}));
  const worker = path.join(root,'worker.mjs');
  await writeFile(worker,`
    import {parentPort} from 'node:worker_threads';
    parentPort.on('message',()=>{});
    parentPort.postMessage({id:0,error:{name:'Error',message:'Invalid adapter fixture'}});
  `);
  await assert.rejects(openAdapter(path.join(root,'unused.mjs'),worker), /Invalid adapter fixture/);
});
