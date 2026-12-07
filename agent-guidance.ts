import { constants, closeSync, fstatSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const marker = '<!-- bb-plugin-spec-driven-planning instructions -->';
const guidance = `## Spec-Driven Planning

${marker}

Follow the project's existing instructions for task updates, repository access and releases. Setup builds a patched copy of [Backlog.md](https://github.com/MrLesk/Backlog.md) and installs the [OpenSpec CLI](https://github.com/Fission-AI/OpenSpec). Run both tools from \`.local-runtime/backlog-kanban/bin/\` under the board root.

1. **Plan.** The person or agent coordinating the work creates the Backlog.md card, identifies the assignee and records the acceptance criteria. A milestone groups cards for one outcome. Use a decision record for a choice and its rationale, or a document for shared background.
2. **Specify.** For a change to requirements, read the current capability under \`openspec/specs/\`. In the change folder, explain the reason in \`proposal.md\`, describe the requirement changes under \`specs/\` and track implementation steps in \`tasks.md\`. Use the project's OpenSpec CLI to see which artifacts its schema expects.
3. **Connect.** From the board root, add the actual source path to the card with \`.local-runtime/backlog-kanban/bin/backlog task create "Task title" --ref PATH\` or \`.local-runtime/backlog-kanban/bin/backlog task edit TASK-ID --add-ref PATH\`. Record the relevant step number in the description or acceptance criteria. For a shared board, identify the execution checkout in the handoff.
4. **Verify.** The assignee checks the implementation against the linked requirements and acceptance criteria, records the result or blocker on the card, and checks each verified step in \`tasks.md\`. Validate the change with the project's OpenSpec CLI. Follow the project's own review and archive process.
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
