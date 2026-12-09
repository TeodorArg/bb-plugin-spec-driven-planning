import { z } from 'zod';
import { buildKnowledge, knowledgeLinks, searchKnowledge, type KnowledgeNode } from './knowledge-model.ts';

export const knowledgeToolName = 'planning_knowledge';
export const knowledgeToolInput = z.object({
  action: z.enum(['search', 'read']),
  query: z.string().trim().min(1).max(500).optional(),
  id: z.string().min(1).max(4096).optional(),
  path: z.string().min(1).max(4096).optional(),
  offset: z.number().int().min(0).optional().describe('Continue reading at the returned nextOffset.'),
  linkOffset: z.number().int().min(0).optional().describe('Read more links at the returned nextLinkOffset.'),
}).strict().refine(input => input.action === 'search'
  ? input.query !== undefined && input.id === undefined && input.path === undefined && input.offset === undefined && input.linkOffset === undefined
  : input.id !== undefined && input.query === undefined,
{message:'Provide query for search, or id with optional path and offsets for read.'});

export type KnowledgeToolInput = z.infer<typeof knowledgeToolInput>;

type BoardMaterials = Parameters<typeof buildKnowledge>[0];

export function projectMaterials(board: BoardMaterials & {projects: Record<string, {projectId?: string}>}, projectId: string, shared: boolean) {
  const { tasks, records, specs } = board;
  if (!shared) return { tasks, records, specs };
  const modules = new Set(Object.entries(board.projects)
    .filter(([, project]) => project.projectId === projectId).map(([module]) => module));
  if (!modules.size) return null;
  return { tasks: tasks.filter(task => modules.has(task.module)), records, specs };
}

function materialSummary({ id, kind, title, path, address, status, date, archiveDate, storage, errors }: KnowledgeNode) {
  return { id, kind, title, path, address, status, date, archiveDate, storage, errors };
}

export function queryKnowledge(board: BoardMaterials, request: KnowledgeToolInput) {
  const graph = buildKnowledge(board);
  if (request.action === 'search') {
    return { results: searchKnowledge(graph, request.query!, 10).map(({ node, match }) => ({ ...materialSummary(node), match })) };
  }
  const id = request.id!;
  const node = graph.nodes.get(graph.aliases.get(id) ?? id);
  if (!node) throw new Error('This material is unavailable on the connected project board. Search again for its current location.');
  const document = node.documents.find(file => file.path === (request.path ?? id))
    ?? (request.path === undefined ? node.documents[0] : undefined);
  if (!document) throw new Error('This source file is unavailable for the selected material.');
  const offset = request.offset ?? 0;
  if (offset > document.raw.length) throw new Error('This offset is past the end of the source file.');
  const end = offset + 12_000;
  const links = knowledgeLinks(graph, node.id);
  const linkOffset = request.linkOffset ?? 0;
  const nextLinkOffset = linkOffset + 20;
  return {
    material: materialSummary(node),
    documents: node.documents.map(({ path, title, role }) => ({ path, title, role })),
    document: {
      path: document.path, title: document.title, text: document.raw.slice(offset, end), offset,
      section: node.kind === 'task' ? 'body' : undefined,
      nextOffset: end < document.raw.length ? end : undefined,
    },
    links: links.slice(linkOffset, nextLinkOffset).map(({ edge, node }) => ({ edge, node: materialSummary(node) })),
    linkCount: links.length,
    nextLinkOffset: nextLinkOffset < links.length ? nextLinkOffset : undefined,
  };
}
