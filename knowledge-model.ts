import { parse } from 'yaml';
import { splitFrontmatter } from './planning-format.ts';
import { groupSpecs, proseLines, type FileRole, type SpecFile } from './spec-model.ts';
import type { PlanningRecord } from './milestone-model.ts';
import type { Task } from './views';

export type KnowledgeKind = 'spec' | 'change' | 'task' | 'decision' | 'document' | 'milestone';
export type KnowledgeDocument = { path: string; title: string; raw: string; role?: FileRole };
export type KnowledgeNode = {
  id: string; path: string; kind: KnowledgeKind; title: string; documents: KnowledgeDocument[];
  address?: string; status?: string; date?: string; archiveDate?: string; storage?: string;
  module?: string; errors?: string[];
};
type Evidence = { path: string; line?: number; field?: string };
export type KnowledgeEdge = {
  from: string; to: string;
  kind: 'changes' | 'references' | 'mentions' | 'depends-on' | 'subtask-of' | 'milestone';
  evidence: Evidence; targetPath?: string;
};
export type KnowledgeHit = { node: KnowledgeNode; match: { path: string; line?: number; excerpt: string } };
export type KnowledgeGraph = {
  nodes: Map<string, KnowledgeNode>; aliases: Map<string, string>; edges: KnowledgeEdge[];
};

function string(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function recordFields(raw: string): Record<string, unknown> {
  const { meta } = splitFrontmatter(raw);
  try {
    const fields = meta && parse(meta);
    return fields && typeof fields === 'object' && !Array.isArray(fields) ? fields : {};
  } catch {
    return {};
  }
}

function aliasIndex(items: KnowledgeNode[], keys: (item: KnowledgeNode) => (string | undefined)[]) {
  const result = new Map<string, KnowledgeNode | null>();
  for (const item of items) for (const key of new Set(keys(item).map(key => key?.toLowerCase()))) {
    if (key) result.set(key, result.has(key) ? null : item);
  }
  return result;
}

function resolvePath(target: string, sourcePath: string) {
  const path = target.split('#')[0].trim().replace(/^<([^>]+)>$/, '$1');
  if (!path || /^(?:[\w+.-]+:|[\\/])/.test(path)) return;
  let decoded = path;
  try { decoded = decodeURIComponent(path); } catch { /* Exact lookup still restricts a malformed link to an existing file. */ }
  if (/^(?:[\w+.-]+:|[\\/])/.test(decoded) || decoded.includes('\\')) return;
  const parts = /^(openspec|backlog)\//.test(decoded) ? [] : sourcePath.split('/').slice(0, -1);
  for (const part of decoded.split('/')) {
    if (part === '..') {
      if (!parts.length) return;
      parts.pop();
    } else if (part && part !== '.') parts.push(part);
  }
  return parts.join('/');
}

function visibleMarkdown(raw: string) {
  return raw.replace(/<!--[\s\S]*?(?:-->|$)/g, comment => comment.replace(/[^\r\n]+/g, ''));
}

const recordKinds: Record<string, KnowledgeKind> = { milestones: 'milestone', docs: 'document', decisions: 'decision' };
const taskAddress = /(?:^|[^\p{L}\p{N}_-])((?:[\p{L}\p{N}]+-)*TASK-\d+(?:\.\d+)*)(?![\p{L}\p{N}_-]|\.\d)/giu;
const markdownTarget = /\[[^\]\n]*\]\((?:<([^>\n]+)>|([^\s)]+))(?:\s+['"][^'"]*['"])?\)|^\s*(?:source|источник):\s*`?([^\s`]+)`?\s*$/gi;
const codePath = /`((?:openspec|backlog)\/[^`\n]+)`/g;

export function buildKnowledge({ tasks, records, specs }: { tasks: Task[]; records: PlanningRecord[]; specs: SpecFile[] }): KnowledgeGraph {
  const nodes = new Map<string, KnowledgeNode>();
  const aliases = new Map<string, string>();
  const edges: KnowledgeEdge[] = [];
  const seen = new Set<string>();
  const push = (node: KnowledgeNode) => {
    nodes.set(node.id, node);
    aliases.set(node.id, node.id);
    for (const { path } of node.documents) aliases.set(path, node.id);
    return node;
  };
  const link = (from: KnowledgeNode, to: KnowledgeNode | null | undefined, kind: KnowledgeEdge['kind'], evidence: Evidence, targetPath?: string) => {
    if (!to || from === to) return;
    const key = JSON.stringify([from.id, to.id, kind, targetPath]);
    if (seen.has(key)) return;
    seen.add(key);
    edges.push({ from: from.id, to: to.id, kind, evidence, targetPath });
  };
  const linkPath = (from: KnowledgeNode, target: string, evidence: Evidence) => {
    const path = resolvePath(target, evidence.path);
    const id = path && aliases.get(path);
    if (id) link(from, nodes.get(id), 'references', evidence, path);
  };
  const taskNodes = tasks.map(task => push({
    id: task.path, path: task.path, kind: 'task', title: task.title,
    documents: [{ path: task.path, title: task.title, raw: task.body }], address: task.publicId || task.id,
    status: task.status, date: string(task.fields.created_date), storage: task.storage, module: task.module, errors: task.errors,
  }));
  const internalIds = new Map(tasks.map(task => [task.path, task.id]));
  const milestoneKeys = new Map<KnowledgeNode, string | undefined>();
  for (const record of records) {
    const kind = recordKinds[record.kind];
    if (!kind) continue;
    const fields = recordFields(record.raw);
    const id = record.id || string(fields.id);
    const node = push({ id: record.path, path: record.path, kind, title: record.title, documents: [record],
      address: string(fields.public_id) || id, status: string(fields.status), date: string(fields.date),
      storage: record.storage, module: string(fields.project), errors: record.errors });
    if (kind === 'milestone') milestoneKeys.set(node, id);
  }
  const canonical = new Map<string, KnowledgeNode>();
  const deltas: { node: KnowledgeNode; capability: string; path: string }[] = [];
  for (const group of groupSpecs(specs)) {
    const documents = group.docs.map(({ file, role }) => ({
      ...file, title: /^#\s+(.+)$/m.exec(file.raw)?.[1]?.trim() || file.path.split('/').at(-1) || file.title, role,
    }));
    if (group.kind === 'other' || group.kind === 'canonical' && documents[0].role !== 'requirement') {
      for (const document of documents) push({ id: document.path, path: document.path, kind: 'document', title: document.title, documents: [document] });
      continue;
    }
    const document = documents[0];
    const kind = group.kind === 'canonical' ? 'spec' : 'change';
    const changePath = document.path.split('/').slice(0, group.kind === 'archive' ? 4 : 3).join('/');
    const node = push({ id: kind === 'change' ? changePath : document.path, path: document.path, kind, title: document.title,
      documents, address: group.name, storage: group.kind === 'archive' ? 'archived' : group.kind, archiveDate: group.date });
    if (kind === 'spec') canonical.set(group.name, node);
    for (const doc of group.docs) if (doc.capability) deltas.push({ node, capability: doc.capability, path: doc.file.path });
  }
  for (const { node, capability, path } of deltas) {
    const spec = canonical.get(capability);
    link(node, spec, 'changes', { path }, spec?.path);
  }

  const taskAliases = aliasIndex(taskNodes, node => [node.address, internalIds.get(node.id)]);
  const milestones = aliasIndex([...milestoneKeys.keys()], node => [milestoneKeys.get(node), node.title]);
  const findTask = (address: string) => taskAliases.get(address.toLowerCase());
  for (const [index, task] of tasks.entries()) {
    const node = taskNodes[index];
    const parent = string(task.parent || task.fields.parent_task_id);
    if (parent) link(node, findTask(parent), 'subtask-of', { path: node.path, field: 'parent_task_id' });
    const milestone = string(task.fields.milestone);
    if (milestone) link(node, milestones.get(milestone.toLowerCase()), 'milestone', { path: node.path, field: 'milestone' });
    for (const field of ['references', 'documentation', 'dependencies']) {
      const values = task.fields[field];
      if (!Array.isArray(values)) continue;
      for (const value of values) {
        const target = string(value);
        if (!target) continue;
        const evidence = { path: node.path, field };
        if (field === 'dependencies') link(node, findTask(target), 'depends-on', evidence);
        else linkPath(node, target, evidence);
      }
    }
  }
  for (const node of nodes.values()) for (const document of node.documents) {
    for (const { text, line } of proseLines(visibleMarkdown(document.raw))) {
      const evidence = { path: document.path, line: node.kind === 'task' ? undefined : line };
      for (const match of text.matchAll(markdownTarget)) linkPath(node, match[1] || match[2] || match[3], evidence);
      for (const match of text.matchAll(codePath)) linkPath(node, match[1], evidence);
      for (const match of text.matchAll(taskAddress)) link(node, findTask(match[1]), 'mentions', evidence);
    }
  }
  return { nodes, aliases, edges };
}

export function projectScopeKnowledge(graph: KnowledgeGraph, modules: readonly string[]): KnowledgeGraph {
  const projects = new Set(modules);
  const owned = new Set([...graph.nodes.values()]
    .filter(node => node.module && projects.has(node.module)).map(node => node.id));
  const included = new Set(owned);
  for (const edge of graph.edges) {
    const neighbor = owned.has(edge.from) ? edge.to : owned.has(edge.to) ? edge.from : undefined;
    if (neighbor && !graph.nodes.get(neighbor)?.module) included.add(neighbor);
  }
  // A linked change also carries its confirmed link to the current specification.
  for (const edge of graph.edges) {
    if (edge.kind === 'changes' && included.has(edge.from)) included.add(edge.to);
  }
  return {
    nodes: new Map([...graph.nodes].filter(([id]) => included.has(id))),
    aliases: new Map([...graph.aliases].filter(([, id]) => included.has(id))),
    edges: graph.edges.filter(edge => included.has(edge.from) && included.has(edge.to)),
  };
}

export function knowledgeLinks(graph: KnowledgeGraph, id: string) {
  const selected = graph.aliases.get(id);
  return graph.edges.flatMap(edge => {
    const adjacent = edge.from === selected ? edge.to : edge.to === selected ? edge.from : undefined;
    const node = adjacent && graph.nodes.get(adjacent);
    return node ? [{ edge, node }] : [];
  });
}

export function searchKnowledge(graph: KnowledgeGraph, query: string, limit?: number): KnowledgeHit[] {
  const needle = query.toLowerCase().trim();
  const terms = [...new Set(needle.split(/\s+/).filter(Boolean))];
  // A low-ranked word-prefix fallback covers common endings in multi-word queries.
  const prefixes = terms.map(term => /^\p{L}{7,}$/u.test(term) ? term.slice(0, 6) : term);
  const prefixPatterns = prefixes.map((prefix, index) => prefix === terms[index] ? null : new RegExp(`(?<!\\p{L})${prefix}`, 'u'));
  const rank = (lower: string) => {
    if (lower.includes(needle)) return 25;
    if (terms.length < 2) return 0;
    if (terms.every(term => lower.includes(term))) return 10;
    return prefixPatterns.every((pattern, i) => pattern?.test(lower) ?? lower.includes(terms[i])) ? 5 : 0;
  };
  const scored = [...graph.nodes.values()].flatMap(node => {
    const exact = node.address?.toLowerCase() === needle || node.id.toLowerCase() === needle;
    const heading = [node.title, node.address, node.path, node.status, node.date, node.archiveDate].join(' ').toLowerCase();
    const match = { path: node.path, excerpt: node.title, line: undefined as number | undefined };
    if (!needle || exact) return [{ node, match, score: exact ? 100 : 0 }];
    let headingScore = rank(heading);
    let bestLineScore = 0;
    for (const document of node.documents) {
      const documentHeading = [document.title, document.path].join(' ').toLowerCase();
      const documentHeadingScore = rank(documentHeading);
      if (documentHeadingScore > headingScore) {
        headingScore = documentHeadingScore;
        match.path = document.path;
        match.excerpt = document.title;
      }
      for (const [index, text] of visibleMarkdown(document.raw).split(/\r?\n/).entries()) {
        const lower = text.toLowerCase();
        const lineScore = rank(lower);
        if (lineScore <= bestLineScore) continue;
        bestLineScore = lineScore;
        const offset = Math.max(0, lower.indexOf(lineScore === 25 ? needle : lineScore === 10 ? terms[0] : prefixes[0]) - 60);
        match.path = document.path;
        match.line = node.kind === 'task' ? undefined : index + 1;
        match.excerpt = text.slice(offset, offset + 210).trim();
      }
    }
    const score = headingScore ? headingScore + 20 : 0;
    return score || bestLineScore ? [{ node, match, score: score + bestLineScore }] : [];
  });
  return scored.sort((a, b) => b.score - a.score || a.node.title.localeCompare(b.node.title))
    .slice(0, limit).map(({ node, match }) => ({ node, match }));
}
