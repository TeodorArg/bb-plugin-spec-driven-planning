import { errorMessages } from './locales/errors.ts';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';
import { parseTask, splitFrontmatter } from './planning-format.ts';

function markdownFiles(directory: string): string[] {
  if (!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules') {
      return markdownFiles(file);
    }
    return entry.isFile() && /\.md$/i.test(entry.name) ? [file] : [];
  });
}

function revision(raw: string) {
  return createHash('sha256').update(raw).digest('hex');
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return Array.isArray(value) ? value.filter((s): s is string => typeof s === 'string') : [];
}

function priorityLabels(value: unknown) {
  const labels = new Map<string, string>();
  for (const entry of strings(value)) {
    const label = entry.trim().replace(/\s+/g, ' ');
    if (label && !labels.has(label.toLowerCase())) labels.set(label.toLowerCase(), label);
  }
  return labels.size ? [...labels.values()] : ['High', 'Medium', 'Low'];
}

function readRecord(root: string, file: string, kind: string, storage: string, showRussian:boolean) {
  const raw = readFileSync(file, 'utf8');
  const { meta, body } = splitFrontmatter(raw);
  const errors: string[] = [];
  let id = path.basename(file, '.md');
  let title = /^#\s+(.+)$/m.exec(body)?.[1]?.trim() || path.basename(file);
  try {
    if (meta === null && /^\uFEFF?---[ \t]*\r?\n[\w-]+:/.test(raw)) {
      throw new Error(errorMessages(showRussian).yamlClose);
    }
    const fields = meta ? parse(meta) : null;
    if (fields !== null && (typeof fields !== 'object' || Array.isArray(fields))) {
      throw new Error(errorMessages(showRussian).yamlFields);
    }
    if ((typeof fields?.id === 'string' && fields.id) || typeof fields?.id === 'number') id = String(fields.id);
    if (typeof fields?.title === 'string' && fields.title) title = fields.title;
  } catch (error) {
    errors.push(errorMessages(showRussian).yamlInvalid + ' ' + (error instanceof Error ? error.message : String(error)));
  }
  return { id, kind, path: path.relative(root, file), title, raw, revision: revision(raw), storage, errors };
}

export function readBoardConfig(root: string, showRussian=false) {
  const backlog = path.join(root, 'backlog');
  const configPath = path.join(backlog, 'config.yml');
  if (!lstatSync(backlog, { throwIfNoEntry: false })?.isDirectory() ||
      !lstatSync(configPath, { throwIfNoEntry: false })?.isFile()) {
    throw new Error(errorMessages(showRussian).missingBacklog);
  }
  return parse(readFileSync(configPath, 'utf8')) ?? {};
}

export function readPortableBoard(root: string, showRussian=false) {
  const backlog = path.join(root, 'backlog');
  const config = readBoardConfig(root,showRussian);
  const project = String(config.project_name || path.basename(root));
  const archiveAvailable = lstatSync(path.join(backlog, 'archive'), { throwIfNoEntry: false })?.isDirectory();
  const folders = [
    ['tasks', 'active'], ['completed', 'completed'], ['drafts', 'draft'],
    ['archive/tasks', 'archived'], ['archive/drafts', 'archived-draft'],
  ] as const;
  const tasks = folders.filter(([folder]) => !folder.startsWith('archive/') || archiveAvailable).flatMap(([directory, storage]) =>
    markdownFiles(path.join(backlog, directory)).filter(file => /-\d/i.test(path.basename(file))).map(file => {
      const raw = readFileSync(file, 'utf8');
      const task = parseTask(raw, { path: path.relative(root, file), revision: revision(raw), storage });
      return {
        ...task, publicId: String(task.fields.public_id || task.id),
        module: String(task.fields.project || project), parent: String(task.fields.parent_task_id || ''), history: [],
      };
    })
  );
  const records = ['milestones', 'docs', 'decisions'].flatMap(kind =>
    (archiveAvailable ? ['', 'archive'] : ['']).flatMap(folder =>
      markdownFiles(path.join(backlog, folder, kind)).map(file =>
        readRecord(root, file, kind, folder === 'archive' ? 'archived' : 'active', showRussian))
    )
  );
  const specs = markdownFiles(path.join(root, 'openspec')).map(file => ({
    path: path.relative(root, file), title: path.relative(path.join(root, 'openspec'), file),
    raw: readFileSync(file, 'utf8'),
  }));
  return {
    tasks, records, specs, statuses: [...new Set([...strings(config.statuses), ...tasks.map(t => t.status)])],
    catalog: {
      labels: strings(config.labels), priorities: priorityLabels(config.priorities),
      projects: strings(config.projects), defaultStatus: String(config.default_status || 'To Do'),
      requireTaskMetadata: config.require_task_metadata === true, defaultAssignee: strings(config.default_assignee),
      milestones: records.filter(r => r.kind === 'milestones' && r.storage === 'active' && !r.errors.length).map(({ id, title }) => ({ id, title })),
    },
    confirmedAt: new Date().toISOString(),
  };
}
