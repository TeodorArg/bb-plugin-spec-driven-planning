---
name: spec-driven-planning
description: Set up Spec-Driven Planning in chat, connect BB projects to shared or independent boards, install the patched Backlog.md CLI and the OpenSpec CLI, turn an approved OpenSpec change into linked Backlog.md tasks, or hand authorized work to agents.
---

# Spec-Driven Planning

## Planning role and access

Use this skill as the dedicated Backlog.md/OpenSpec agent under the project's role, commands and permissions. Route every planning operation, including reads, searches, checks, card updates and archival, through that agent. Coordinators and other executors send requests and evidence and receive the saved result; they do not access planning directly unless the owner explicitly authorizes their specific action. General delivery or Git permission does not grant that exception. Preserve the project's existing board mode, history and editing tools.

## Install from a local plugin checkout

1. Get the absolute path of the registered BB project that will host the board. In the plugin checkout, run the installer with that path. This route uses the `bb` and `npm` commands on the host.

   ```sh
   ./install.sh "/absolute/project/folder"
   ```

2. Wait for the script to install the plugin and set up the selected board. Continue with **Work with a connected board**. To connect more projects, follow the steps below.

## Connect projects and install the tools

Speak the user's language. Each board has a folder for its tasks and specifications. Several projects can share that folder.

1. List the available BB checkouts and their existing connections.

   ```sh
   bb plugin rpc call spec-driven-planning sources_list --json
   ```

2. Identify the board folder and the projects it serves. Use the layout the user supplied. If a choice is missing, show the relevant checkout names and paths and ask which belong together. A project can keep its own board. Connecting it to another board leaves its existing files in place.
3. For one registered BB project that should use its own new board, connect it and install the tools in one command. Use the absolute checkout path from step 1, wait for completion, then continue to step 6. If the project is already connected, this command uses its assigned board.

   ```sh
   bb spec-driven-planning setup --connect "/absolute/project/folder"
   ```

   If the requested connections are already saved, continue to step 5. Otherwise, match each selected checkout to its ID in `projects`. Keep the existing primary folder unless the user chose a different one. To set the primary folder, run the following command with its absolute path, then refresh `sources_list`. Changing it redirects every connection that points to `@primary`.

   ```sh
   bb plugin config spec-driven-planning set planningRoot "/absolute/board/folder"
   ```

4. Save the requested layout. Each connection maps `sourceId` to `boardSourceId`. Use `null` for the checkout's own board, `"@primary"` for the primary board, or the ID of another connected checkout with its own board. If a primary folder is configured, its checkout is already connected. Independent boards can run without a primary folder. Write the complete connection list and the current revision to a temporary JSON file. For example, a single project sharing the primary board would have this layout (replace both placeholders with values from `sources_list`).

   ```json
   {"expectedRevision":"CURRENT_REVISION","connections":[{"sourceId":"CHECKOUT_ID","boardSourceId":"@primary"}]}
   ```

   Run `bb plugin rpc call spec-driven-planning sources_set --input-file "$layout_file" --json` with that file. Keep existing connections when merging the requested choices. If the revision changed, refresh the layout and reapply those choices. Remove the temporary file after the save.
5. For each distinct board folder selected for installation, run the setup command with its exact connected path. On an existing board with its own planning tools, use the established commands unless the user requested setup.

   ```sh
   bb spec-driven-planning setup "/absolute/board/folder"
   ```

   With a primary board or a single independent board, you can omit the path. Add `--json` to get the setup result as JSON.

   Setup builds a patched copy of [Backlog.md](https://github.com/MrLesk/Backlog.md) and installs the [OpenSpec CLI](https://github.com/Fission-AI/OpenSpec) from its pinned upstream package. Both run from `.local-runtime/backlog-kanban/bin/` in the board folder. The installer fetches its own pnpm and Bun. It requires Node.js 22.12 or later, Bash, curl, tar, patch, shasum and access to GitHub and the npm registry. Global installations of Backlog.md, OpenSpec, pnpm and Bun are optional.
6. Wait for the command to finish and read the result. Report which projects use each board and which folders finished setup. If a command fails, include the folder and the returned reason. A new shared board includes the selected child projects in its Backlog.md project list. On an existing board, check the configured project names before assigning a task.

BB supplies project names and checkout paths. ThreadPalette is optional and provides the colors and icons for project badges. For setup, see [Project colors and icons](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.8.0/README.md#project-colors-and-icons).

### Project navigation shortcuts

When the owner requests separate navigation entries, read `sources_list` and select only connected own-board source IDs, including the registered primary source when requested. Pass their full intended list as `navigationSources` together with the current `connections` and `expectedRevision` to `sources_set`. Preserve existing entries outside the requested change. A changed selection saved through RPC or Save connections updates the project buttons in the open Rail without reloading the page or plugin or changing the current board or view. A successful RPC response confirms the saved selection; check the actual Rail before reporting that the entries appeared. Use BB's supported UI preferences or Customize navigation for visibility and order.

The immediate update is limited to Rail. BB's native navigation entries are registered when the interface loads; changes appear in Customize navigation and Top list on the next window load. Do not report those surfaces as dynamically updated or refresh the whole window to apply a Rail selection change.

Each project entry reads its parent board and limits View project to that parent and its connected children. Keep global connection management in plugin settings. A missing, disconnected or reassigned source must not fall back to another parent. Navigation labels use registered BB project names, and routes use stable source IDs. Board badges refresh from ThreadPalette with the board. Native navigation labels are read when the frontend loads. Project navigation icons request ThreadPalette appearance on mount and window focus, retaining the last successful appearance if the request fails.

In BB's Rail layout, visible planning entries form a bottom group with a divider. The general entry precedes the selected board shortcuts. The plugin preserves their existing relative order and the visibility of other destinations. Keep the owner's choice of visible entries; do not replace the navigation provider to arrange this group.

## Work with a connected board

Read the board and execution checkout instructions. Their ownership, task ID, write and verification rules take precedence throughout this workflow. For a shared board, the planning files live in the board root while implementation may happen in a connected checkout. The board RPC accepts the selected root. On the configured primary board, `bb spec-driven-planning task TASK-ID --plain` reads a task by its public ID.

Use `planning_knowledge` with `action: search` to find requirements, changes, decisions and other planning materials for the current BB project. Use `action: read` with the returned `id` and, for a specific artifact, its `path`. Check the original material before citing a decision or requirement. Use Memory summaries as context and follow their source pointers to the planning files.

Follow **Coordinator and executor context** in BB's global user instructions (`<dataDir>/AGENTS.md`) for task classification and executor assignment. Give each path one writer. For consultations, the coordinator returns the findings with the limits of the evidence.

### Review planning work

When drafting or revising a plan, specification, task, milestone, analysis or audit, apply the `bb-ponytail-review` skill once to the related drafts together. Check the actual request, sources, affected workflow and acceptance criteria. Correct grounded findings, reread only the changed and directly affected passages, then continue the existing workflow. A review report, a status update or an unchanged artifact does not start another review. When a user has installed their own version of this skill, use the version selected by BB.

### Prepare the change with the owner

The author reads the relevant implementation, tests, project conventions, current requirements and related changes, then explains what the code does today, which behavior should change and how to verify it. Keep current requirements in the OpenSpec specification and the proposal, decisions and numbered implementation steps in the OpenSpec change. Use a standalone decision or document when it has a purpose of its own, such as recording a decision that applies across changes or preserving research findings. Link it to the relevant sources.

Reuse the relevant active change. Use the project’s prescribed commands. The examples below use the local tools on a board initialized by the plugin.

```sh
openspec=.local-runtime/backlog-kanban/bin/openspec
backlog=.local-runtime/backlog-kanban/bin/backlog
"$openspec" new change observation-export
"$openspec" status --change observation-export
"$openspec" instructions proposal --change observation-export
```

The author follows the project's schema to draft the proposal, requirements, design and numbered steps in `tasks.md`. The coordinator presents the owner with the exact change, exclusions, acceptance criteria and unresolved decisions, and explains that approving the plan allows the linked board work to be created or updated. Proceed with those board writes once the owner explicitly approves that plan. Start implementation executors only when the authorization covers implementation and delegation. Clarify any missing permission for the affected action. Carry forward explicit approval already given for the same content and actions. If requirements change materially, return the affected scope to the owner before proceeding with it.

### Create the approved work on the board

1. The dedicated planning agent receives the approved scope from the coordinator and reads the steps and existing milestones, cards, references and criteria. Match by project, change file, step and intended result. Check the text when a step has been renumbered. Resolve ambiguous matches before writing the affected cards. On a retry, check what the previous attempt already saved.
2. Group steps by independently verifiable result. Reuse or extend a milestone when approved changes contribute to its outcome. Create a milestone when a separate outcome needs several cards managed together or the board requires one. Give each new milestone a short goal and a link to its OpenSpec source. For example, generating a CSV and adding its download can be separate assignments in one milestone for sharing observations. Use a parent and children when the work needs separate assignments or dependencies. Respect the board's project boundaries for parent-child links. When tasks in different modules cannot share a parent, link them to the change and record supported dependencies.

   Keep assignments, status, acceptance criteria and evidence in Backlog cards. Give each executable card its board-relative source path, step numbers and known dependencies. Follow the board's assignment contract, required fields and status rules. Record verified coordinator and creator information through the existing role and Notes workflow. Leave unsupported attribution unknown. Select applicable labels from the configured catalog where supported, without inventing entries. Keep board-specific mandates in the board's instructions. Keep parents with unfinished children Blocked and list those child IDs in the parent notes. Preserve previous results and unrelated edits. If a criterion changes, reassess its evidence before carrying its checkmark forward.
3. The dedicated planning agent records the approved work using the board's supported CLI or API. On a shared board, pass its configured project name. The following minimal example assumes task metadata is not mandatory, the referenced file exists and that agent has confirmed the card is missing:

   ```sh
   "$backlog" task create "Export observations" --assignee @sam \
     --ref openspec/changes/observation-export/tasks.md \
     --ac "Step 1.1: the CSV contains every selected observation."
   ```

   When `require_task_metadata` is enabled, supply the actual assignee, an available priority, at least one catalog label via `--label`, and a milestone or an approved milestone exception through the existing Notes workflow before saving. Use values from that board rather than inventing catalog entries. Do not impose these requirements on a board that has not enabled them. Configured labels are still available in the portable form when strict metadata is off and remain optional. Use applicable catalog labels where supported, including `blocked-external` for a verified external wait under the workflow below. Do not enable strict metadata just to label a task.

   For an existing card missing the reference, use `"$backlog" task edit TASK-ID --add-ref openspec/changes/observation-export/tasks.md`. Use the fields supported by the chosen operation, including the actual author and current revision where required. For operations supporting retry IDs, reuse the original ID when retrying the identical request. On a conflict, reread the current values and preserve concurrent edits before submitting a revised request.
4. Compare the saved cards to the approved steps. Report the milestone if one was used and the public task IDs exactly as the board returns them, including any module prefix, what each card covers, and any unresolved blockers. Continue directly to execution when the owner's authorization includes it.

### Record and read portable task attribution

On a portable board without a project adapter, use the existing Implementation Notes workflow to record verified attribution according to that project's contract. The plugin does not require all four entries on every card. When these labels are used, preserve the exact Russian text, colon and bold markers; do not translate them with the interface language:

| Label | What the writer records |
| --- | --- |
| `**Источник поручения:**` | The actual source of the request. |
| `**Координатор:**` | The verified coordinator's full BB thread reference. |
| `**Создано:**` | The verified creator's full BB thread reference. |
| `**Изменено:**` | The actual edit information supported by the board's workflow. |

Start each label on a separate line. Blank lines between entries are optional. Put the full `@thread:thr_` reference immediately after the coordinator or creator label, with only spaces or tabs between the label and reference. End the reference with a line ending, whitespace or one of `,` `.` `;` `:` `)` `]`. Other immediately adjacent punctuation, such as `!` or `?`, is not recognized. The portable People reader displays only the reference, excluding text after a supported delimiter. A missing or conflicting creator reference remains unknown. If Notes does not resolve a coordinator, the reader preserves an existing explicit coordinator field; without either source the role remains unknown. Portable mode does not infer a coordinator from an assignee. This read fallback does not make nonstandard frontmatter editable by the portable writer; do not add fields to obtain attribution.

Read the actual request and creation evidence before filling these entries. The request source, assignee and editor are not substitutes for the creator. Do not assign the current agent retroactively to an unknown role. Use the project's existing Notes-writing commands; do not add attribution frontmatter or manufacture creation/history events. Preserve existing Notes and other card content when editing. After an authorized real edit, verify that the intended fields changed and the attribution and unrelated content were preserved; reuse sufficient existing evidence.

This is a display contract for portable boards, not a replacement for a project adapter's role sources or history. Preserve those existing workflows. Do not claim a portable edit was verified from a parser-only check or an unexecuted test.

### Record and resolve external blockers

Use this convention when current evidence confirms that a dependency outside the project prevents the task's next required step. Waiting for an external resource or for upstream PR review, approval or merge can qualify when that action is actually required. A local child dependency alone or a PR mention does not qualify. Check the actual dependency through an authorized source before recording it. Distinguish observed facts from assumptions and do not invent a blocker or attribution.

1. Keep the status exactly `Blocked`. Add the exact label `blocked-external` through the board's supported tools, preserving other labels, assignment and metadata. Use the configured catalog where applicable. If the required label is unavailable, report that specific limit and follow the board's authorized configuration workflow rather than inventing another spelling or changing the schema.
2. Keep exactly one standalone line in **Implementation Notes** in this form:

   ```text
   External blocker: <short current reason>
   ```

   Write the marker without indentation, bullets or bold formatting. Replace the placeholder with a concise verified current reason. Record the supporting evidence, the action or result that unblocks the task, and a source link when known in the surrounding Notes. Preserve prior dependency history and unrelated content. When the reason changes, update the current marker and retain the previous context elsewhere in Notes without leaving another marker line.
3. On an authorized update, check the saved status, label and current reason using the smallest sufficient save result or targeted read. Reuse sufficient existing evidence. The Board, Table, task details and Overview's blocked-task list show a distinct accent and the localized **External dependency** / **Внешняя зависимость** badge only for the exact status and label combination. The badge replaces the plain label chip. The reason comes only from that one standalone line. A missing, empty, malformed or duplicated marker leaves the badge without a reason. Arbitrary prose and URLs do not supply a reason. Do not report source-only checks as UI verification.
4. When evidence confirms resolution, record the result and preserve the history, then remove the current `External blocker:` line and `blocked-external` label. Check other external dependencies, child blockers and the task's own remaining criteria before choosing its next status. Keep it `Blocked` if another blocker remains. If a different external dependency still qualifies, record that current reason and retain the label. A resolved external wait alone does not establish `Done`.

This convention does not add a status, frontmatter field, schema or polling. Outside `Blocked`, the label has no external emphasis. Preserve other labels, child blocker rules, assignment, counts, filters, editing and access. Recording a wait grants no authority to send, merge, publish, change an external service or bypass an owner gate.

### Execute and verify

When the task classification calls for an executor, the coordinator provides the task ID, repository and checkout, exact source, relevant steps and excerpts, acceptance criteria, decisions, open constraints, write scope and permitted actions. Executors work independently within their assignments. Follow the shared classification rule for parallel execution and keep write scopes disjoint. Identify the authorized writer for each card and shared planning file. A compatible project adapter with project commands enabled can prepare the handoff and launch an executor. Otherwise use the project's authorized execution route.

The author checks the work using the project's conventions and returns the result, sources, evidence for each acceptance criterion and any remaining blockers to the coordinator. The dedicated planning agent records the accepted result and updates only proven criteria, statuses and steps in `tasks.md` within the board's permissions, then returns the saved result. Other executors do not update planning directly without the owner's specific direct authorization.

After all children finish, verify the parent's own criteria and resolve any remaining blockers before marking it Done. Reconcile milestone completion from its member cards under the board's Backlog rules. Keep completed cards as Done until the whole milestone closes; archive its cards together through the dedicated agent rather than separately. OpenSpec archival follows its own project workflow and does not inherit that card-only timing rule. Run `"$openspec" validate observation-export --type change --strict` to check the change files. Follow the project's review and archive process. Merge, release, publication and deployment require authorization for those actions.
