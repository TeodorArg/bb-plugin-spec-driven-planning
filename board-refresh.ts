import { createHash } from 'node:crypto';

export function conditionalBoard<T extends { confirmedAt: string }>(snapshot: T, knownRevision?: string) {
  const { confirmedAt, ...contents } = snapshot;
  const revision = createHash('sha256').update(JSON.stringify(contents)).digest('hex');
  if (revision === knownRevision) return { revision, confirmedAt, unchanged: true as const };
  return { revision, confirmedAt, board: snapshot };
}
