# Spec-Driven Planning

Plan work in BB with Backlog.md and OpenSpec. Tasks show assignees, acceptance criteria and progress. Milestones group related tasks and specifications. The interface is available in English and Russian.

## Organize and review work

Use **Tasks > Board** to work by status or **Tasks > Table** to compare priorities, labels, assignees and checklist progress. **Overview** shows matching task and checklist counts, status totals and active blockers. Select a status to filter the board or a blocker to open its details.

Selects use the board's available values. Portable forms offer configured labels even when strict task metadata is off. Labels stay optional unless the board requires them.

**People** separates assignment, coordination and authorship. Portable boards can display verified coordinator and creator references from Implementation Notes, leaving unsupported roles unknown. Project-adapter boards retain their existing role sources and history. [Task creation and attribution](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.8.0/README.md#4-create-and-edit-a-task)

## Recognize external dependencies

A task with status exactly `Blocked` and label exactly `blocked-external` receives a distinct accent and a localized **External dependency** badge on the Board, Table, task details and Overview's blocked-task list. The badge replaces the plain label chip. One standalone `External blocker: <short current reason>` line in Implementation Notes supplies the reason. Without one valid line, the badge appears alone. Other prose and URLs do not supply reasons. Other statuses receive no external emphasis.

The planning agent records a verified current dependency outside the project, what unblocks it and a link when known. Awaiting required upstream PR action can qualify. A PR mention or local child dependency alone is insufficient. On resolution, the agent removes the current marker and label, preserves history and checks remaining blockers before changing status. Existing child blockers, assignment, other labels, counts, filters, editing and access rules remain in place. No new status, schema or polling is introduced. [External dependency workflow](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.8.0/README.md#external-dependencies)

## Follow specifications and sources

In **Materials > Specifications**, open proposals, designs and task lists alongside current requirements. The dedicated planning agent reviews drafts with the bundled Ponytail review skill. After approval, it links steps to cards and records acceptance criteria.

Use **Graph** to search planning materials, read sources and inspect their links in Map or List. Copy a source link into project Memory to open it from Memory Explorer while the board remains connected and its BB address reachable. [Specifications and source links](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.8.0/README.md#5-work-from-a-spec)

## Connect and install

Give a project its own board or share one across checkouts. Setup installs the patched Backlog.md CLI and OpenSpec CLI. Editing depends on the board's configuration. Select board shortcuts in plugin settings. Saved connections update open Rail buttons immediately. Native navigation entries update when the BB window next loads.

Board setup requires a macOS or Linux BB host, Node.js 22.12 or later, npm and access to GitHub and npm. ThreadPalette optionally adds sidebar project icons and colors. [Installation and project setup](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.8.0/README.md#1-install-the-plugin)
