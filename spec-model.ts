export type SpecFile = { path: string; title: string; raw: string };
export type SpecKind = 'canonical' | 'active' | 'archive' | 'other';
export type FileRole = 'requirement' | 'proposal' | 'design' | 'tasks' | 'delta' | 'document';
export type SpecDocument = { file: SpecFile; role: FileRole; capability?: string };
export type SpecGroup = {
  id: string; kind: SpecKind; name: string; date?: string; docs: SpecDocument[];
  purpose: string; progress?: { checked: number; total: number };
};

function specPath(file: SpecFile) {
  return file.path.replaceAll('\\', '/').replace(/^.*?\bopenspec\//, '');
}

function inspectPath(file: SpecFile, paths: Set<string>) {
  const path = specPath(file);
  const parts = path.split('/');
  let kind: SpecKind = 'other';
  let folder = '';
  let rest = path;
  if (parts[0] === 'specs' && parts.length >= 3) {
    kind = 'canonical';
    let depth = parts.length - 1;
    while (depth > 2 && !paths.has(parts.slice(0, depth).join('/') + '/spec.md')) depth--;
    folder = parts.slice(1, depth).join('/');
    rest = parts.slice(depth).join('/');
  } else if (parts[0] === 'changes') {
    const index = parts[1] === 'archive' ? 2 : 1;
    if (parts.length > index + 1) {
      kind = index === 2 ? 'archive' : 'active';
      folder = parts[index];
      rest = parts.slice(index + 1).join('/');
    }
  }
  const archive = kind === 'archive' && /^(\d{4}-\d{2}-\d{2})-(.+)$/.exec(folder);
  const delta = /^specs\/(.+)\/spec\.md$/.exec(rest);
  const roles: Record<string,FileRole> = { 'proposal.md':'proposal', 'design.md':'design', 'tasks.md':'tasks' };
  const role: FileRole = kind === 'canonical' && rest === 'spec.md' ? 'requirement'
    : kind === 'archive' || kind === 'active' ? (delta ? 'delta' : roles[rest] || 'document') : 'document';
  return {id: kind + '/' + folder, name: archive ? archive[2] : folder, date: archive ? archive[1] : undefined,
    kind, doc: {file, role, capability: role === 'delta' ? delta?.[1] : undefined}};
}

export function proseLines(raw: string) {
  let fence = '';
  return raw.split(/\r?\n/).flatMap((text, index) => {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(text)?.[1];
    if (!fence && marker) { fence = marker; return []; }
    if (!fence) return [{ text, line: index + 1 }];
    if (marker?.[0] === fence[0] && marker.length >= fence.length && text.trim() === marker) fence = '';
    return [];
  });
}

function purpose(raw: string) {
  const lines = proseLines(raw.replace(/<!--[\s\S]*?(?:-->|$)/g, '')).map(({ text }) => text);
  const index = lines.findIndex(line => /^#{1,6}\s+(why|purpose|motivation|зачем|цель)\s*#*\s*$/i.test(line));
  if (index < 0) return '';
  const result = [];
  for (const line of lines.slice(index + 1)) {
    if (/^\s*#/.test(line) || (!line.trim() && result.length)) break;
    if (line.trim()) result.push(line.trim());
  }
  return result.join(' ');
}

const roleOrder: FileRole[] = ['requirement','proposal','design','tasks','delta','document'];

export function groupSpecs(files: SpecFile[]): SpecGroup[] {
  const groups = new Map<string, SpecGroup>();
  const paths = new Set(files.map(specPath));
  for (const file of files) {
    const {doc, ...identity} = inspectPath(file, paths);
    let group = groups.get(identity.id);
    if (!group) {
      group = {...identity, docs:[], purpose:''};
      groups.set(identity.id, group);
    }
    group.docs.push(doc);
    if (doc.role === 'proposal' || doc.role === 'requirement') group.purpose = purpose(file.raw);
    if (doc.role === 'tasks') {
      const boxes = proseLines(file.raw).flatMap(({ text }) => /^\s*[-*+]\s+\[([ xX])\]\s+/.exec(text)?.[1] ?? []);
      if (boxes.length) group.progress = {checked:boxes.filter(mark => mark !== ' ').length, total:boxes.length};
    }
  }
  for (const group of groups.values()) group.docs.sort((a,b) =>
    roleOrder.indexOf(a.role) - roleOrder.indexOf(b.role) || a.file.path.localeCompare(b.file.path));
  return [...groups.values()].sort((a,b) => (b.date ?? '').localeCompare(a.date ?? '') || a.name.localeCompare(b.name));
}

export function matchesGroup(group: SpecGroup, query: string) {
  const needle = query.toLowerCase().trim();
  return !needle || group.docs.some(({file}) => [file.title, file.path, file.raw].some(value => value.toLowerCase().includes(needle)));
}

export function relatedGroups(group: SpecGroup, all: SpecGroup[]) {
  const capabilities = new Set(group.docs.map(doc => doc.capability).filter(Boolean));
  if (group.kind === 'canonical') return all.filter(g => g.docs.some(d => d.capability === group.name));
  return all.filter(g => g.kind === 'canonical' && capabilities.has(g.name));
}
