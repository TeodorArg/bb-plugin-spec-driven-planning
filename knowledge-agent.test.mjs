import assert from 'node:assert/strict';
import test from 'node:test';
import { knowledgeToolInput, projectMaterials, queryKnowledge } from './knowledge-agent.ts';

test('agent reads shared decisions and excludes unrelated tasks and their graph edges', () => {
  const makeTask = (publicId, module) => ({ id:publicId, publicId, title:publicId, module,
    status:'Done', path:`backlog/tasks/${publicId}.md`, fields:{}, body:'Project task', storage:'active' });
  const board = {
    tasks:[makeTask('ONE-TASK-1','ONE'),makeTask('TWO-TASK-1','TWO')],
    records:[{id:'decision-1',kind:'decisions',path:'backlog/decisions/decision-1.md',title:'Verification decision',
      raw:'---\nstatus: accepted\n---\nSee ONE-TASK-1 and TWO-TASK-1.'}],
    specs:[], projects:{ ONE:{projectId:'proj_one'}, TWO:{projectId:'proj_two'} },
  };
  const project = projectMaterials(board,'proj_one',true);
  const search = query => queryKnowledge(project,knowledgeToolInput.parse({action:'search',query})).results;
  const [decision] = search('Verification decision');
  assert.equal(decision.status,'accepted');
  assert.equal(search('Project task').map(hit=>hit.address).join(','),'ONE-TASK-1');
  const item = queryKnowledge(project,knowledgeToolInput.parse({action:'read',id:decision.id,path:decision.path}));
  assert.equal(item.document.text,board.records[0].raw);
  assert.deepEqual(item.links.map(({node})=>node.address),['ONE-TASK-1']);
  assert.equal(projectMaterials(board,'proj_unknown',true),null);
});

test('agent can continue reading a long source and a large list of links', () => {
  const tasks = Array.from({length:21},(_,index)=>{
    const id = `TASK-${index+1}`;
    return { id, publicId:id, title:id, module:'ONE', status:'Done', path:`backlog/tasks/${id}.md`, fields:{}, body:'Project task' };
  });
  const raw = tasks.map(({id})=>id).join('\n')+'\n'+'A'.repeat(13_000);
  const board = { tasks, specs:[], records:[{id:'doc-1',kind:'docs',path:'backlog/docs/doc-1.md',title:'Details',raw}] };
  const read = input => queryKnowledge(board,knowledgeToolInput.parse({action:'read',id:'backlog/docs/doc-1.md',...input}));
  const first = read({});
  const next = read({offset:first.document.nextOffset,linkOffset:first.nextLinkOffset});
  assert.equal(first.document.text+next.document.text,raw);
  assert.equal(first.links.length,20);
  assert.equal(next.links.length,1);
  assert.equal(first.linkCount,21);
  assert.equal(next.nextLinkOffset,undefined);
});
