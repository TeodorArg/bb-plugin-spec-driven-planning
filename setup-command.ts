import path from 'node:path';
import { realpathSync, statSync } from 'node:fs';
import type { createSourceAccess } from './sources.ts';
import { errorMessages } from './locales/errors.ts';

export const setupUsage = 'bb spec-driven-planning setup [--connect] [absolute-project-folder] [--json]';

export async function setupCommandTarget(argv: string[], sources: ReturnType<typeof createSourceAccess>, showRussian = false) {
  const text = errorMessages(showRussian);
  const paths = argv.filter(arg => arg !== '--json' && arg !== '--connect');
  const connect = argv.includes('--connect');
  if (paths.length > 1 || paths.some(arg => !path.isAbsolute(arg)) || (connect && !paths.length)) throw Error(setupUsage);
  const catalog = await sources.handlers.sources_list();
  if (paths.length) {
    const supplied = paths[0];
    let root: string;
    try {
      root = realpathSync(supplied);
      if (!statSync(root).isDirectory()) throw Error();
    } catch { throw Error(text.directory + ' ' + supplied); }
    if (connect) {
      const matches = catalog.projects.filter(project => project.root === root);
      if (matches.length !== 1) throw Error(text.uniqueProject + ' ' + root);
      const source = matches[0];
      if (root !== catalog.primaryRoot && !catalog.connections.some(link => link.sourceId === source.id)) {
        await sources.handlers.sources_set({
          expectedRevision: catalog.revision,
          connections: [...catalog.connections, {sourceId: source.id, boardSourceId: null}],
        });
      }
      return await sources.resolveRoot(root);
    }
    const boardRoot = await sources.resolveRoot(root);
    if (boardRoot !== root) throw Error(text.sharedBoardFolder + ' ' + boardRoot);
    return root;
  }
  if (catalog.primaryRoot) return catalog.primaryRoot;
  const independentIds = new Set(catalog.connections.filter(link => !link.boardSourceId).map(link => link.sourceId));
  const candidates = catalog.projects.filter(project => independentIds.has(project.id));
  if (candidates.length === 1) return candidates[0].root;
  if (!candidates.length) throw Error(text.noSetupBoard);
  throw Error(text.selectSetupBoard + '\n' + candidates.map(project => project.name + ' - ' + project.root).join('\n'));
}
