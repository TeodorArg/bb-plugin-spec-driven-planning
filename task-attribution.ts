export function portableAttribution(notes: string | undefined) {
 function thread(label: string) {
  const pattern = new RegExp('^\\s*\\*\\*' + label + ':\\*\\*[ \\t]*(@thread:thr_[a-zA-Z0-9_-]+)(?=$|[\\s,.;:)\\]])', 'gm');
  const matches = [...(notes ?? '').matchAll(pattern)].map(match => match[1]);
  const unique = [...new Set(matches)];
  return unique.length === 1 ? unique[0] : undefined;
 }
 return {coordinator:thread('Координатор'), creator:thread('Создано')};
}
