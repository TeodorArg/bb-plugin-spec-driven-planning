import { constants, closeSync, fstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const planningReview = 'When drafting or revising a plan, specification, task, milestone, analysis or audit, apply the bb-ponytail-review skill once to the related drafts together. Check the actual request, sources, affected workflow and acceptance criteria. Correct grounded findings, reread only the changed and directly affected passages, then continue the existing workflow. A review report, a status update or an unchanged artifact does not start another review.';

const marker = '<!-- bb-plugin-spec-driven-planning instructions -->';
const guidance = `## Spec-Driven Planning

${marker}

Use the bundled \`spec-driven-planning\` skill for the workflow from request to verified work. Read the board and execution checkout instructions first. Use their prescribed wrappers, roles and permissions. On a new board, the local Backlog.md and OpenSpec tools live in \`.local-runtime/backlog-kanban/bin/\`.

${planningReview}

Ground the proposed change in current requirements, affected code and tests. Once the owner explicitly approves the change, the coordinator reconciles its steps with existing milestones, cards, dependencies and acceptance criteria. Record the approval and the rationale for agreed decisions according to project rules.

Within the authorized execution scope, follow **Coordinator and executor context** in BB's global user instructions (\`<dataDir>/AGENTS.md\`) to classify tasks and assign executors. Give each path one writer. Follow the board's rules for who updates cards, verifies criteria and checks steps in \`tasks.md\`. Record verification evidence before marking the corresponding steps complete. Keep affected parents Blocked while children remain unfinished and record their IDs. Recheck each parent's own criteria and other blockers when its children finish.
`;

function openInstructions(root: string, flags: number) {
  const file = path.join(root, 'AGENTS.md');
  const descriptor = openSync(file, flags | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  const stat = fstatSync(descriptor);
  if (!stat.isFile() || ((flags & constants.O_APPEND) && stat.nlink !== 1)) {
    closeSync(descriptor);
    throw new Error('AGENTS.md must be a regular project file. Setup cannot append to a linked file.');
  }
  return descriptor;
}

function containsInstructions(text: string) {
  if (text.split(/\r?\n/).some(line => line.trimEnd() === marker)) return true;
  // The heading and BB instruction marker also identify guidance from older installations.
  return /^## Spec-Driven Planning[ \t]*\r?\n\r?\n<!-- bb-plugin-[a-z0-9-]+ instructions -->[ \t]*\r?$/m.test(text);
}

export function hasAgentGuidance(root: string): boolean {
  try {
    const descriptor = openInstructions(root, constants.O_RDONLY);
    try {
      return containsInstructions(readFileSync(descriptor, 'utf8'));
    } finally {
      closeSync(descriptor);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw error;
  }
}

export function installAgentGuidance(root: string): 'created' | 'appended' | 'present' {
  const descriptor = openInstructions(root, constants.O_RDWR | constants.O_APPEND | constants.O_CREAT);
  try {
    const previous = readFileSync(descriptor, 'utf8');
    if (containsInstructions(previous)) return 'present';
    const newline = previous.includes('\r\n') ? '\r\n' : '\n';
    const gap = previous && !previous.endsWith('\n') ? '\n\n' : previous ? '\n' : '';
    writeFileSync(descriptor, (gap + guidance).replace(/\n/g, newline));
    return previous ? 'appended' : 'created';
  } finally {
    closeSync(descriptor);
  }
}
