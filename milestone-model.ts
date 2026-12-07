import { parse } from 'yaml';
import { splitFrontmatter } from './planning-format.ts';
import type { Task } from './views';

export type PlanningRecord = {kind: string; path: string; title: string; raw: string; id?: string; storage?: string; errors?: string[]};
export type SourceFile = {path: string; title: string; raw: string};

function sourcePath(target: string, recordPath: string) {
  const path = target.split('#')[0];
  if (!path || /^(?:[a-z]+:|\/)/i.test(path)) return '';
  const parts = path.startsWith('openspec/') ? [] : recordPath.split('/').slice(0, -1);
  for (const part of path.split('/')) {
    if (part === '..') {
      if (!parts.length) return '';
      parts.pop();
    } else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function inspect(record: PlanningRecord, sources: Map<string, SourceFile>) {
  const { meta, body } = splitFrontmatter(record.raw || '');
  let fields: Record<string, unknown> = {};
  try { fields = meta ? parse(meta) ?? {} : {}; } catch { /* The record reader exposes YAML errors in the document panel. */ }
  const id = record.id || (typeof fields.id === 'string' ? fields.id : '');
  const prose = body.replace(/^([ \t]*)(`{3,}|~{3,}).*\r?\n[\s\S]*?^\1\2[ \t]*$/gm, '');
  const excerpt = prose.match(/^#{1,6}\s+(?:description|goal|purpose|summary|цель(?: и источник)?|описание)\s*$([\s\S]*?)(?=^#{1,6}\s|(?![\s\S]))/im)?.[1] || '';
  const summary = [fields.goal, fields.description, fields.summary].find((v): v is string => typeof v === 'string' && !!v.trim())
    || excerpt.trim().split(/\r?\n\s*\r?\n/).map(p => p.split(/\r?\n/).filter(l => !/^\s*(?:source|источник)\s*:/i.test(l)).join(' ').trim()).find(Boolean) || '';
  const links = new Set<SourceFile>();
  for (const match of prose.matchAll(/\[[^\]\n]*\]\((?:<([^>\n]+)>|([^\s)]+))\)|^(?:source|источник):\s*`?([^\s`]+)\s*`?\s*$/gmi)) {
    const linked = sources.get(sourcePath(match[1] || match[2] || match[3], record.path));
    if (linked) links.add(linked);
  }
  return {record, id, summary:summary.replace(/\[([^\]]+)\]\((?:<[^>]+>|[^)]+)\)/g, '$1'), sources:[...links], tasks:[] as Task[]};
}

export function milestoneIndex(records: PlanningRecord[], tasks: Task[], specs: SourceFile[]) {
  const sources = new Map(specs.map(spec => [spec.path, spec]));
  const nodes = records.filter(r => r.kind === 'milestones').map(record => inspect(record, sources));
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
    if (node) node.tasks.push(task);
    else unresolved++;
  }
  return {nodes, unresolved};
}
