import path from 'node:path';
import type { BbPluginApi } from '@get-bb/plugin-sdk';
import { z } from 'zod';

const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const emoji = new RegExp('^(?:\\p{RGI_Emoji}|\\p{Extended_Pictographic})$', 'v');
const appearance = z.object({
  nameColor: color.optional(),
  iconColor: color.optional(),
  emoji: z.string().regex(emoji).optional(),
  icon: z.enum(['Folder', 'FileText', 'Code', 'Bot', 'Rocket', 'Zap', 'Server', 'Smartphone']).optional(),
  bold: z.boolean().optional(),
});
const appearances = z.record(z.string(), appearance.catch({}));
export type ProjectAppearance = z.infer<typeof appearance> & { name: string; projectId?: string };

export function displayName(name: string) {
  if (!/^[a-z\d]+(?:[-_][a-z\d]+)+$/.test(name)) return name;
  return name.split(/[-_]/).map(word => word[0].toUpperCase() + word.slice(1)).join(' ');
}

type BoardTask = { module: string; fields: Record<string, unknown> };
type Project = { id: string; name: string; sources: {hostId: string; path: string}[] };

export function matchBoardProject(projects: Project[], repository: string, checkout?: string | null, hostId?: string | null) {
  const byPath = checkout ? projects.filter(project => project.sources.some(source =>
    (!hostId || source.hostId === hostId) && path.resolve(source.path) === checkout)) : [];
  const normalize = (name: string) => name.toLowerCase().replace(/ /g, '-');
  const matches = byPath.length ? byPath : projects.filter(project => normalize(project.name) === normalize(repository));
  return matches.length === 1 ? matches[0] : undefined;
}

export async function readProjectAppearances(
  sdk: BbPluginApi['sdk'], root: string, tasks: BoardTask[],
  moduleRepositories?: Record<string, string>, hostId?: string | null, configuredProjects: string[] = [],
): Promise<Record<string, ProjectAppearance>> {
  const [projects, styles] = await Promise.all([
    sdk.projects.list().catch((): Project[] => []),
    sdk.plugins.callRpc({
      pluginId: 'threadpalette', method: 'appearance.list', input: null,
      outputSchema: appearances, signal: AbortSignal.timeout(1500),
    }).catch((): z.infer<typeof appearances> => ({})),
  ]);
  const modules = new Map(Object.entries(moduleRepositories ?? {}));
  for (const project of configuredProjects) modules.set(project,project);
  const rootModules = new Set<string>();
  for (const task of tasks) {
    if (!modules.has(task.module)) modules.set(task.module, task.module);
    if (!moduleRepositories && !task.fields.project) rootModules.add(task.module);
  }
  return Object.fromEntries(Array.from(modules, ([module, repository]) => {
    // Adapter modules use sibling checkouts. Portable cards inherit the board root unless classified explicitly.
    const checkout = moduleRepositories?.[module] ? path.resolve(root, '..', repository) : rootModules.has(module) ? root : null;
    const match = matchBoardProject(projects, repository, checkout, hostId);
    const result: ProjectAppearance = match
      ? { ...styles[match.id], name: displayName(match.name), projectId: match.id }
      : { name: displayName(repository) };
    return [module, result];
  }));
}
