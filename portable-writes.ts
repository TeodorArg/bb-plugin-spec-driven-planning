import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile, lstat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { parse } from 'yaml';
import { z } from 'zod';
import { errorMessages } from './locales/errors.ts';
import { readPortableBoard } from './portable-board.ts';

type Messages = ReturnType<typeof errorMessages>;

const run = promisify(execFile);
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const short = z.string().max(500).refine(value => !value.includes('\0'));
const content = z.string().max(64_000).refine(value => !value.includes('\0'));
const list = z.array(z.string().min(1).max(500).regex(/^[^,\0]+$/)).max(100);
const base = z.object({ expectedRoot: z.string().min(1), operationId: z.string().min(1).max(180) });
export const portableCreateInput = base.extend({
  title: short, project: short.optional(), status: short.optional(), priority: short.optional(),
  assignee: list.optional(), labels: list.optional(), milestone: short.optional(),
  description: content.optional(), notes: content.optional(),
}).strict();
const editValue = z.union([content, list, z.null()]);
export const portableUpdateInput = base.extend({
  id: short, revision: z.string().regex(/^[a-f0-9]{64}$/),
  edits: z.array(z.object({ kind: z.enum(['field', 'section']), key: short, before: editValue, value: editValue })).min(1).max(8),
}).strict();

export function managedCli(stateDir: string) { return path.join(stateDir, 'backlog-bb-write-1'); }
function boardDir(root: string, stateDir: string) { return path.join(stateDir, 'boards', digest(root)); }
export async function registerPortableBoard(root: string, stateDir: string) {
  const canonical = realpathSync(root);
  const directory = boardDir(canonical, stateDir);
  await mkdir(directory, { mode: 0o700, recursive: true });
  await writeFile(path.join(directory, 'root'), canonical, { mode: 0o600 });
}

export function portableBoardRegistered(root: string, stateDir?: string) {
  if (!stateDir || !root) return false;
  try {
    const canonical = realpathSync(root);
    const cli = lstatSync(managedCli(stateDir));
    return cli.isFile() && (cli.mode & 0o100) !== 0 &&
      readFileSync(path.join(boardDir(canonical, stateDir), 'root'), 'utf8') === canonical;
  } catch { return false; }
}
export function portableWriteAccess(root: string, stateDir?: string) {
  if (!portableBoardRegistered(root, stateDir)) return false;
  try {
    const canonical = realpathSync(root);
    const configPath = path.join(canonical, 'backlog/config.yml');
    if (realpathSync(configPath) !== configPath || !lstatSync(configPath).isFile()) return false;
    return parse(readFileSync(configPath, 'utf8'))?.filesystem_only === true;
  } catch { return false; }
}

async function checkLayout(root: string, messages: Messages) {
  const backlog = path.join(root, 'backlog');
  // Native CLI uses the root configuration before the folder configuration.
  for (const name of ['backlog.config.yml', 'backlog.config.yaml', '.backlog']) {
    if (lstatSync(path.join(root, name), { throwIfNoEntry: false })) throw Error(messages.writeLayout);
  }
  async function inspect(directory: string) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await inspect(file);
      else if (!entry.isFile() || (await lstat(file)).nlink !== 1) throw Error(messages.writeFiles);
    }
  }
  await inspect(backlog);
}
function createArgs(input: z.infer<typeof portableCreateInput>, messages: Messages) {
  if (!input.title.trim()) throw Error(messages.writeTitle);
  if (input.status?.trim().toLowerCase() === 'draft') throw Error(messages.writeActiveStatus);
  const args = ['task', 'create', '--plain'];
  for (const [key, value] of Object.entries({
    description: input.description, project: input.project, status: input.status,
    priority: input.priority, milestone: input.milestone, notes: input.notes
  })) {
    if (value) args.push('--' + key + '=' + value);
  }
  if (input.assignee) args.push('--assignee=' + input.assignee.join(','));
  if (input.labels?.length) args.push('--labels=' + input.labels.join(','));
  return [...args, '--', input.title];
}

function updateArgs(input: z.infer<typeof portableUpdateInput>, id: string, messages: Messages) {
  const args = ['task', 'edit', '--plain'];
  const allowed: Record<string, string> = {
    'field:title': 'title', 'field:status': 'status', 'field:priority': 'priority',
    'field:milestone': 'milestone', 'field:labels': 'label', 'field:assignee': 'assignee',
    'section:description': 'description', 'section:implementation notes': 'notes'
  };
  const seen = new Set<string>();
  for (const { kind, key, value } of input.edits) {
    const flag = allowed[kind + ':' + key];
    if (!flag || seen.has(flag)) throw Error(messages.writeDistinctFields);
    seen.add(flag);
    if (flag === 'assignee' || flag === 'label') {
      if (!Array.isArray(value)) throw Error(messages.writeList + ' ' + key + '.');
      args.push(flag === 'label' && !value.length ? '--clear-labels' : '--' + flag + '=' + value.join(','));
      continue;
    }
    if (typeof value !== 'string' || (!value.trim() && ['title', 'status', 'priority'].includes(flag))) throw Error(messages.writeValue + ' ' + key + '.');
    if (flag === 'status' && value.trim().toLowerCase() === 'draft') throw Error(messages.writeActiveStatus);
    args.push(flag === 'milestone' && !value ? '--clear-milestone' : '--' + flag + '=' + value);
  }
  return [...args, '--', id];
}

type Task = ReturnType<typeof readPortableBoard>['tasks'][number];
// Backlog 1.51 serializes only these frontmatter keys. Project adapters can
// support their own additional fields without losing them on a portable edit.
const nativeTaskFields = new Set([
  'id', 'title', 'status', 'assignee', 'reporter', 'created_date', 'updated_date', 'due_date',
  'labels', 'milestone', 'dependencies', 'references', 'documentation', 'modified_files',
  'parent_task_id', 'subtasks', 'priority', 'type', 'project', 'ordinal', 'onStatusChange',
]);
function findTask(root: string, id: string, messages: Messages): Task {
  const tasks = readPortableBoard(root).tasks;
  const matches = tasks.filter(task => task.id === id || task.publicId === id);
  if (matches.length !== 1) throw Error(messages.writeId);
  return matches[0];
}
type Result = { id: string; duplicate?: boolean; conflict?: boolean };
const ongoing = new Map<string, Promise<unknown>>();
async function write(root: string, input: z.infer<typeof portableCreateInput> | z.infer<typeof portableUpdateInput>, stateDir: string, showRussian = false) {
  const messages = errorMessages(showRussian);
  if (input.expectedRoot !== root || !portableWriteAccess(root, stateDir)) throw Error(messages.writeSetup);
  const canonical = realpathSync(root);
  const directory = boardDir(canonical, stateDir);
  const operation = digest(input.operationId);
  const journal = path.join(directory, operation);
  const earlier = ongoing.get(directory);
  const result = (earlier?.catch(() => { }) ?? Promise.resolve()).then(async () => {
    await checkLayout(canonical, messages);
    const update = 'edits' in input;
    const current = update ? findTask(canonical, input.id, messages) : null;
    if (current && (current.storage !== 'active' || current.errors.length)) throw Error(messages.writeActiveTask);
    if (current) {
      const extension = Object.keys(current.fields).find(field => !nativeTaskFields.has(field));
      if (extension) throw Error(messages.writeExtension.replace('{field}', () => extension));
    }
    const args = update ? updateArgs(input, current!.id, messages) : createArgs(input, messages);
    const fingerprint = digest(JSON.stringify([args, update ? input.revision : '']));
    const resultDir = await mkdtemp(path.join(directory, 'run-'));
    const resultFile = path.join(resultDir, 'result.json');
    try {
      const env = {
        PATH: resultDir, HOME: resultDir, TMPDIR: resultDir, CI: '1', NO_COLOR: '1', GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: '/dev/null', BACKLOG_CWD: canonical, BB_KANBAN_WRITE: '1', BB_KANBAN_RESULT: resultFile, BB_KANBAN_JOURNAL: journal,
        BB_KANBAN_OPERATION_ID: operation, BB_KANBAN_FINGERPRINT: fingerprint, BB_KANBAN_EXPECT_REVISION: update ? input.revision : ''
      };
      let failure: (Error & { stderr?: string }) | undefined;
      try { await run(managedCli(stateDir), args, { cwd: resultDir, env, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 }); }
      catch (error) { failure = error as typeof failure; }
      let response: Result | undefined;
      try { response = JSON.parse(await readFile(resultFile, 'utf8')); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      if (response?.conflict && update) return { conflict: true, current: findTask(canonical, input.id, messages) };
      if (failure) throw Error(failure.stderr?.trim() || failure.message);
      if (!response?.id) throw Error(messages.writeConfirm);
      return { task: findTask(canonical, response.id, messages), duplicate: response.duplicate === true };
    } finally { await rm(resultDir, { force: true, recursive: true }); }
  });
  ongoing.set(directory, result);
  try { return await result; } finally { if (ongoing.get(directory) === result) ongoing.delete(directory); }
}
export function portableCreate(root: string, input: z.infer<typeof portableCreateInput>, stateDir: string, showRussian = false) {
  return write(root, portableCreateInput.parse(input), stateDir, showRussian);
}
export function portableUpdate(root: string, input: z.infer<typeof portableUpdateInput>, stateDir: string, showRussian = false) {
  return write(root, portableUpdateInput.parse(input), stateDir, showRussian);
}
