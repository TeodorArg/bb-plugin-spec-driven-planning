import { parse } from 'yaml';
import { splitFrontmatter } from './planning-format.ts';
import type { Task } from './views';

export type PlanningRecord = {kind: string; path: string; title: string; raw: string; id?: string; storage?: string; errors?: string[]};
export type SourceFile = {path: string; title: string; raw: string};
export type MilestoneState = 'active' | 'completed' | 'archived';

function sourcePath(target: string, recordPath: string) {
  let path = target.split('#')[0];
  try { path = decodeURIComponent(path); } catch { /* Look up a literal path if the link is not encoded. */ }
  if (!path || /^(?:[\w+.-]+:|\/)/.test(path) || path.includes('\\')) return '';
  const parts = path.startsWith('openspec/') ? [] : recordPath.split('/').slice(0, -1);
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.length) return '';
      parts.pop();
    } else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function withoutFences(body: string) {
  return body.replace(/^([ \t]*)(`{3,}|~{3,}).*\r?\n[\s\S]*?^\1\2[ \t]*$/gm, '');
}

export function milestoneSourceFiles(record: PlanningRecord, specs: SourceFile[]) {
  const sources = new Map(specs.map(spec => [spec.path, spec]));
  const links = new Set<SourceFile>();
  for (const match of withoutFences(splitFrontmatter(record.raw || '').body).matchAll(/\[[^\]\n]*\]\((?:<([^>\n]+)>|([^\s)]+))\)|^(?:source|источник):\s*`?([^\s`]+)\s*`?\s*$/gmi)) {
    const linked = sources.get(sourcePath(match[1] || match[2] || match[3], record.path));
    if (linked) links.add(linked);
  }
  return [...links];
}

function inspect(record: PlanningRecord) {
  const { meta, body } = splitFrontmatter(record.raw || '');
  let fields: Record<string, unknown> = {};
  try { fields = meta ? parse(meta) ?? {} : {}; } catch { /* The record reader exposes YAML errors in the document panel. */ }
  const id = record.id || (typeof fields.id === 'string' ? fields.id : '');
  const prose = withoutFences(body);
  const excerpt = prose.match(/^#{1,6}\s+(?:description|goal|purpose|summary|цель(?: и источник)?|описание)\s*$([\s\S]*?)(?=^#{1,6}\s|(?![\s\S]))/im)?.[1] || '';
  const summary = [fields.goal, fields.description, fields.summary].find((v): v is string => typeof v === 'string' && !!v.trim())
    || excerpt.trim().split(/\r?\n\s*\r?\n/).map(p => p.split(/\r?\n/).filter(l => !/^\s*(?:source|источник)\s*:/i.test(l)).join(' ').trim()).find(Boolean) || '';
  return {record, id, summary:summary.replace(/\[([^\]]+)\]\((?:<[^>]+>|[^)]+)\)/g, '$1'), tasks:[] as Task[], done:0, total:0};
}

export function milestoneIndex(records: PlanningRecord[], tasks: Task[], visibleModules?: readonly string[]) {
  const nodes = records.filter(r => r.kind === 'milestones').map(inspect);
  const modules = visibleModules && new Set(visibleModules);
  const aliases = new Map<string, typeof nodes[number] | null>();
  for (const node of nodes) {
    for (const alias of new Set([node.id, node.record.title].filter(Boolean))) {
      aliases.set(alias, aliases.has(alias) ? null : node);
    }
  }
  let unresolved = 0;
  for (const task of tasks) {
    const reference = task.fields?.milestone;
    if (!reference) continue;
    const node = aliases.get(reference);
    const visible = !modules || modules.has(task.module);
    if (!node) {
      if (visible) unresolved++;
      continue;
    }
    if (visible) node.tasks.push(task);
    const archived = node.record.storage === 'archived';
    if (task.storage === 'active' || (archived && ['completed', 'archived'].includes(task.storage))) {
      node.total++;
      // Backlog.md 1.51 milestone list counts Done and Complete status names.
      if (/done|complete/i.test(task.status)) node.done++;
    }
  }
  return {nodes: nodes.map(node => {
    const state: MilestoneState = node.record.storage === 'archived'
      ? 'archived'
      : node.total > 0 && node.done === node.total ? 'completed' : 'active';
    return {...node, state};
  }), unresolved};
}
