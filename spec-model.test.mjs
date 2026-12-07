import assert from 'node:assert/strict';
import test from 'node:test';
import {groupSpecs, matchesGroup, relatedGroups} from './spec-model.ts';
const file = (path, raw='') => ({path:'openspec/'+path,title:path,raw});
test('groups change artifacts and finds exact capability relationships', () => {
  const groups = groupSpecs([file('specs/accounts/spec.md','## Purpose\nRead balances'),file('specs/account/spec.md'),
    file('changes/archive/2026-02-03-add-balances/tasks.md','- [x] one\n~~~md\n- [ ] example\n~~~\n- [ ] two'),
    file('changes/archive/2026-02-03-add-balances/specs/accounts/spec.md'), file('changes/archive/2026-02-03-add-balances/proposal.md','## Why\n\nBalance visibility.\n\n## What Changes\nOther'),
    file('changes/add-balances/design.md'),file('guide.md')]);
  const archived = groups.find(g => g.kind === 'archive');
  assert.equal(archived.date,'2026-02-03');
  assert.equal(archived.name,'add-balances');
  assert.equal(archived.purpose,'Balance visibility.');
  assert.deepEqual(archived.progress,{checked:1,total:2});
  assert.deepEqual(archived.docs.map(d => d.role),['proposal','tasks','delta']);
  const [capability] = relatedGroups(archived,groups);
  assert.equal(capability.name,'accounts');
  assert.deepEqual(relatedGroups(capability, groups),[archived]);
  assert.equal(groups.find(g => g.kind === 'active').date,undefined);
  assert.equal(groups.find(g => g.kind === 'other').docs[0].file.path,'openspec/guide.md');
  assert.ok(matchesGroup(archived,' VISIBILITY '));
});
test('resolves nested capabilities by their full path, including nearby supporting files', () => {
  const groups = groupSpecs(['specs/identity/profile/spec.md','specs/identity/profile/notes/example.md',
    'specs/customer/profile/spec.md','changes/edit-profile/specs/identity/profile/spec.md'].map(p => file(p)));
  const change = groups.find(g => g.kind === 'active');
  const [profile] = relatedGroups(change, groups);
  assert.equal(profile.name, 'identity/profile');
  assert.deepEqual(profile.docs.map(d => d.role), ['requirement','document']);
  assert.equal(relatedGroups(change, groups).length, 1);
});
