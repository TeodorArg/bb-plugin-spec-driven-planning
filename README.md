# Spec-Driven Planning

Plan work in BB with a Backlog.md task board and the OpenSpec files that explain what needs to change. Select a card to see its assignees and acceptance criteria, or open a milestone to see which tasks are still in progress. A board can belong to one project or serve several checkouts.

[1. Install](#1-install-the-plugin) · [2. Connect projects](#2-connect-projects) · [3. Set up a board](#3-set-up-a-board) · [4. Create a task](#4-create-and-edit-a-task) · [External dependencies](#external-dependencies) · [Overview](#overview) · [5. Work from a spec](#5-work-from-a-spec) · [Graph and source links](#graph-and-source-links) · [ThreadPalette](#project-colors-and-icons) · [Settings](#settings) · [Credits](#credits-and-licenses)

## 1. Install the plugin

**Requirements.** On the machine that hosts BB, you need BB 0.51 or later, macOS or Linux, Node.js 22.12 or later with npm, Bash, curl, tar, patch, shasum and access to GitHub and npm. Your project must already be registered in BB. Its folder can be outside Git.

Install the tagged release on your BB host:

```sh
bb plugin install git:https://github.com/TeodorArg/bb-plugin-spec-driven-planning.git@v0.8.0
```

For a single project, use its registered checkout path to connect it and set up the board tools:

```sh
bb spec-driven-planning setup --connect "/absolute/path/to/your/bb-project"
```

A newly connected project gets its own board. If the project already uses a shared board, setup uses that board folder. To choose a shared layout before setup, [connect your projects](#2-connect-projects) first and then [set up each board](#3-set-up-a-board).

Open **Spec-Driven Planning** in BB. On a new board, [create a task](#4-create-and-edit-a-task). For a board that already has planning files, check [which editing options are available](#existing-boards).

![Kanban board with tasks grouped by status in a fictional observatory project](screenshots/board.png)

To build from source, extract the [v0.8.0 source archive](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/archive/refs/tags/v0.8.0.tar.gz) to a directory you will keep on the BB host. In the directory containing `install.sh`, run the installer with your registered checkout path. It builds the plugin, installs it from that directory and runs board setup.

```sh
./install.sh "/absolute/path/to/your/bb-project"
```

## 2. Connect projects

**With an agent.** Give the dedicated planning agent your BB project names or absolute checkout paths and say where planning files should live. One request can cover both connection and setup.

> Use Observatory as the shared board for Telescope and Website. Give Mobile its own board. Install the planning tools in Observatory and Mobile, then show me which projects use each board.

The agent matches the names to BB projects, saves the connections and runs setup in the two board folders. Telescope and Website keep their code in their own checkouts. Once the agent confirms setup, [create your first task](#4-create-and-edit-a-task).

**In the panel.**

1. Open **Configure projects** and select the BB projects you want to see.
2. Choose **Own board** to keep tasks and specs in that project's folder. To share a board, select the project whose folder holds the planning files.
3. Choose **Save connections**. Switch between projects with **View project**. A project using a shared board shows the cards assigned to it. Existing files stay in their original folders.
4. For each new board folder, [set up the tools](#3-set-up-a-board). If you also want the board to use the project colors and icons from your sidebar, [connect ThreadPalette](#project-colors-and-icons).

### Project navigation shortcuts

In the plugin settings, open **Project navigation shortcuts**, select the own boards you want in the sidebar, then choose **Save connections**. Changes saved here or through `sources_set` update the project buttons in the open **Rail** without reloading the page or plugin or changing your current board or view. The plugin selects which boards have shortcuts; BB's **Customize navigation** controls their visibility and order.

The immediate update applies only to **Rail**. Changes to BB's native entries in **Customize navigation** and **Top list** appear the next time the BB window loads.

In BB's **Rail** layout, visible planning entries form a group at the bottom, above More and Settings, with a divider above the group. The general planning entry precedes the board shortcuts. Other destinations and the existing order of your board shortcuts are preserved. **Top list** keeps its standard layout.

Each shortcut opens one parent board. **View project** lists that parent and only the connected projects sharing its board. A neighboring independent board has its own shortcut. The full connection editor stays in the plugin settings; **Configure projects** on a project page opens settings.

Project names and route identity come from the registered BB checkout. The board heading, selected-project badge, Kanban cards, table and task details use the current project name and ThreadPalette appearance on the next successful board refresh. Native navigation labels are read when the BB window loads. Project navigation icons refresh their appearance when they appear and when the window regains focus; a failed request keeps their last successful appearance. Task files keep their project identity and do not store a second copy of the appearance settings.

## 3. Set up a board

Open **Board setup** beside the project selector, check the **Board folder** and choose **Set up project**. From a terminal, omit the path only when a primary board is configured or exactly one independent board is connected:

```sh
bb spec-driven-planning setup
```

Without a path, setup selects the primary board first, otherwise the sole independent board. If no board is connected and no primary is configured, first connect a registered BB project with `setup --connect` as shown in [Install](#1-install-the-plugin), or choose a project through **Configure projects**. If several independent boards are connected without a primary, pass the absolute folder path of the connected board you want, for example `bb spec-driven-planning setup "/path/to/observatory"`. Projects sharing that board use the same installation.

| What setup adds | Where to find it |
| --- | --- |
| Patched Backlog.md CLI and board settings | `.local-runtime/backlog-kanban/bin/backlog` and `backlog/config.yml` |
| OpenSpec CLI and the default `spec-driven` schema | `.local-runtime/backlog-kanban/bin/openspec` and `openspec/config.yaml` |
| Instructions for planning, handing off and verifying work | A section in the board's `AGENTS.md`, alongside existing project instructions |

For a new shared board, setup adds the selected subprojects to the `projects` list in `backlog/config.yml`. When adding a subproject to an existing board, check that its name is in that list or that its project adapter maps the checkout.

### Existing boards

You can connect an existing board to browse its files. The built-in task editor requires `filesystem_only: true` in `backlog/config.yml`, registration through this plugin's setup and its managed CLI. Setup uses filesystem-only mode on new boards and preserves existing board settings. If you used an earlier version to set up a filesystem-only board, run setup once more to register it for editing.

Editing also requires a supported board layout with regular files: alternative root configurations, symbolic links and hard-linked files within `backlog/` prevent portable writes. Only active tasks without read errors and with recognized frontmatter fields can be edited here. Cards with unrecognized frontmatter fields remain readable; use the project's existing tools to edit them.

For a Git-backed board, use its existing CLI or its configured project adapter. A trusted primary board can supply a compatible `scripts/planning.mjs` for additional actions, including editing records and starting an agent in a specific checkout. Enable **Allow project commands** to use that adapter.

## 4. Create and edit a task

1. On a newly set up board, choose **Tasks > Board > New task** and enter a title, such as “Export a night of observations”.
2. Choose a priority and enter the assignee's name. On a shared board, check **Task project**. Select applicable labels from the board's catalog when available. Labels are optional unless the board requires them. For a required milestone, select it or enter the approval reference for an exception.
3. Select **Create**. Open the new card and choose **Edit task**. Change its status, title, priority or assignees, then select **Save**.
4. Use **Tasks > Table** to compare assignees, priorities and labels across cards. Open **Overview** for the matching task count, checklist progress, distribution by status and blocked tasks. High, Medium and Low use red, amber and green badges. The priority menus also support your board's custom values.

Child cards show **Subtask of** with their parent task ID on the board. The standard project, status, priority, label and milestone selects use the board's available values. The portable form offers configured labels even when `require_task_metadata` is off. Showing the control does not make labels mandatory.

### External dependencies

Keep a task **Blocked** while a verified current dependency outside the project prevents its next required step. This includes waiting for an external resource or for upstream action on a pull request. Add the exact label `blocked-external` and keep one standalone line in **Implementation Notes**:

```text
External blocker: <short current reason>
```

Write the marker without indentation, bullets or bold formatting. Replace the placeholder with the verified reason. Record the evidence, what action or result unblocks the task, and a link when known in the surrounding Notes. The dedicated planning agent uses the board's supported tools and preserves existing history. A local child dependency alone or a PR mention does not establish an external blocker.

Only the exact combination of status `Blocked` and label `blocked-external` receives the external accent and the **External dependency** badge (**Внешняя зависимость** in Russian). On the Board, Table, task details and Overview's blocked-task list, the badge replaces the plain label chip and shows the short reason from that one line. If the line is missing, empty, malformed or duplicated, the badge still appears without a reason. The display does not infer reasons from other prose or URLs. Other statuses receive no external emphasis.

When evidence confirms resolution, remove the current `External blocker:` line and `blocked-external` label, preserve the dependency and resolution history elsewhere in Notes, and check for remaining blockers before changing status. Child blockers remain subject to the existing parent rules. This convention adds no status, schema or automatic polling. Assignment, other labels, counts, filters, editing and access rules keep their existing behavior.

### Overview

Open **Overview** for a summary matching the project and search filters. It includes active, completed, archived and draft tasks. The Board's status filter and **Include completed tasks, archives and drafts** checkbox do not narrow these totals. Select a status row to open that filtered board view, or select an active blocked task to open its details. The blocked-task list also shows a recorded child blocker when the task contains one, alongside any [external dependency](#external-dependencies).

![Overview with task counts, status rows and blocked tasks in a fictional observatory project](screenshots/overview.png)

For a task with a milestone and acceptance criteria, you can use the local CLI from the board folder. This example assumes task metadata is not mandatory and `High` is an available priority. On a shared board, add `--project` with the project's configured name.

```sh
backlog=.local-runtime/backlog-kanban/bin/backlog
"$backlog" milestone add "First observation"
"$backlog" task create "Export a night of observations" \
  --milestone "First observation" --priority High --assignee @sam \
  --ac "The CSV includes every observation from the selected night."
"$backlog" task list --plain
```

If `require_task_metadata` is enabled, also add `--label` with at least one label from the board's catalog and replace `High` with an available priority if needed. Use the project's actual assignee and milestone values; an approved milestone exception can be recorded through the board's existing workflow. These requirements apply only when the board enables them.

### Who does what?

The coordinator supplies the request and evidence to the dedicated planning agent, which records the card and acceptance criteria using the project's prescribed tools and permissions. The project defines what **Assignee** means and who performs and verifies the work. The card's **People** section keeps assignment, coordination and authorship separate. When creating or updating a card, the agent follows that assignment contract, records verified coordinator and creator information through the existing workflow, and uses applicable catalog labels where supported. Unknown attribution stays unknown. Requirements specific to a board remain in that board's instructions.

On a portable board without a project adapter, **People** can read the coordinator and creator from these exact labels in **Implementation Notes**. These entries are project conventions, not four required fields on every card. The labels remain in Russian in both interface languages:

| Notes label | Recorded value and use |
| --- | --- |
| `**Источник поручения:**` | The verified source of the request. It is not used as the creator. |
| `**Координатор:**` | The verified coordinator's full BB thread reference. |
| `**Создано:**` | The verified creator's full BB thread reference. |
| `**Изменено:**` | The recorded edit information. It is not used as the creator. |

Start each label on its own line, with or without blank lines between entries. For the coordinator and creator, place the actual `@thread:thr_` reference immediately after the label, separated only by spaces or tabs. End the reference with a line ending, whitespace or one of these delimiters: `,` `.` `;` `:` `)` `]`. Other punctuation immediately after the reference, such as `!` or `?`, is not recognized. Text after a supported delimiter is not part of the displayed identity.

A missing or conflicting creator reference remains unknown. If Notes does not resolve a coordinator, an existing explicit coordinator field is still displayed; otherwise the coordinator remains unknown. Assignees are not used for this portable fallback, and neither assignees nor editors are substituted for the creator.

Record only identities supported by the actual request and creation evidence, using the board's existing Notes-writing workflow. The built-in portable task form does not provide an attribution editor. This display does not add frontmatter fields, manufacture history events or reconstruct missing authorship. Boards using a project adapter retain their existing coordinator, creation-event history and editing behavior. **Reported by** and **Last recorded edit by** still appear when the existing records provide that information.

On a board with a project adapter, **Edit author** identifies who is making a change. In an agent handoff, **Shared task author** identifies who should update the card. The execution project and checkout identify where the work belongs.

## 5. Work from a spec

An OpenSpec **specification** describes the current requirements for a capability. An OpenSpec **change** holds the proposal, design decisions, updates to those requirements and implementation steps. Backlog.md **tasks** hold assignments, status, acceptance criteria and evidence. Keep a standalone **decision** or **document** when it serves a purpose of its own, such as explaining a policy that applies across changes or preserving a research report. Link it to the relevant sources.

![OpenSpec map showing a change, its documents and a related specification in a fictional observatory project](screenshots/openspec.png)

1. **Start a change.** From the board folder, create the change and ask OpenSpec which document to write next.

   ```sh
   openspec=.local-runtime/backlog-kanban/bin/openspec
   "$openspec" new change observation-export
   "$openspec" status --change observation-export
   ```

   Ask the coordinator to hand the draft to the dedicated agent using the bundled planning skill. That agent checks the requirements and implementation evidence and drafts the change and its numbered steps. In **Materials > Specifications**, open the OpenSpec proposal and `tasks.md` in **List** or **Map**. Review the expected behavior, resolve open questions and record the reason for any agreed design decision.

   For a new or revised plan, specification, task, milestone, analysis or audit, the agent uses the bundled Ponytail review skill. It checks related drafts together against the request and the affected workflow, corrects grounded findings and continues to the next planning step. Existing boards pick up this behavior through the planning skill when a new agent session starts.

   Saved documents appear in BB. Current requirements live in `openspec/specs/` and active changes in `openspec/changes/`. Related specifications match by capability folder name. Dates for archived changes come from folder names under `openspec/changes/archive/`.

2. **Approve the work to plan.** For example, once you have reviewed the proposed export, tell the coordinator:

   > I approve this version of observation-export. Create or update the Backlog cards for these steps. Show me which tasks are ready for implementation.

3. **Turn approved steps into cards.** The dedicated planning agent matches the approved steps to existing cards and creates any missing work. Use a milestone when a separate outcome needs several cards managed together. Reuse it for related approved changes that contribute to the same outcome. Give each new milestone a short goal and a link to its OpenSpec source. For example, a **Share observations** milestone could include a CSV export parent card and separate child cards for generating and downloading the file. The first child's acceptance checklist could include “The CSV contains every observation from the selected night.” Record dependencies where one card needs another's result.

   Link each card to the relevant step number and file. For this example, use `--ref openspec/changes/observation-export/tasks.md` when creating a card. A board with a compatible adapter also offers **Create task from this file**. In **Materials > Milestones**, choose **Active**, **Completed** or **Archived**, then open a milestone to read its document and follow any OpenSpec links. Use **Task map** to see the goal and linked work grouped by status.

4. **Assign ready work.** When you authorize implementation, the coordinator assigns ready work under the project's workflow, using the dedicated planning agent's results. Each executor receives its task context, checkout, permitted changes and acceptance criteria. To launch a BB thread from a card, the board needs a compatible project adapter and **Allow project commands** enabled.

5. **Check the result.** The project's designated executor returns the result and verification evidence. The dedicated planning agent records it, checks only proven criteria and steps in `tasks.md`, and returns the saved result to the coordinator. A parent card stays **Blocked** while any child is unfinished. Once the children finish, check the parent's own criteria and resolve remaining blockers before marking it **Done**. Backlog determines milestone completion from its linked tasks. Keep completed cards as Done until the whole milestone closes; archive its cards together through the dedicated agent. OpenSpec follows its own project review and archive workflow.

### Graph and source links

Open **Graph** to see the selected board's planning materials and their links. Search by title, ID or source text, or filter the canvas by material type. Switch to **List** to browse materials by name.

Select a node to open its source and see the type, direction and evidence for each link. If several links point to different files in a change, each link leads to its exact file. Use the zoom controls, drag the background to pan or drag a node to move it. **Reset view** fits the overview again.

On a shared board, **View project** keeps the Graph section open and switches to the selected project's tasks, assigned records and linked shared sources. Select the parent board to return to the full overview.

![An observation export task and its 2D graph of linked materials on a fictional observatory board](screenshots/knowledge.png)

#### Ask an agent

Ask the dedicated planning agent a question such as “Why did we change how observation exports work, and which requirement applies now?” In a session exposing `planning_knowledge`, that agent can search the connected board, read a result and return its source and direct connections. Coordinators and other agents use this handoff unless the owner directly authorizes their specific planning operation.

#### Open a source from Memory Explorer

In an HTTP(S) BB view of a registered, connected board, select a source in **Graph** and choose **Copy link** when available. In **Settings > Memory**, paste the URL on its own line in a relevant entry for the project that owns the material. Keep a short summary and the source path in the entry so readers can find the file if they move to another BB address.

Open the entry in Memory Explorer and follow the link to the exact item in Planning. The board must still be connected and the BB address must be reachable from your device. On desktop, the link may open in your default browser.

## Project colors and icons

Install the optional ThreadPalette plugin if you want the project badges on the board to match the BB sidebar. The board works with plain project badges by default.

```sh
bb plugin install git:https://github.com/TeodorArg/bb-plugin-threadpalette.git@v0.7.2
```

1. In BB, open **Settings > Appearance > Interface** and set **Sidebar thread list** to **Projects and threads**.
2. Select the pencil beside a project, choose its icon or emoji, set the icon and name colors, and choose **Save**.
3. On the next board refresh, the cards, table and task details use that project's icon, colors and bold-name setting. Project names and checkout paths come from BB. Choose the projects and their board folders in Spec-Driven Planning. [ThreadPalette project appearance](https://github.com/TeodorArg/bb-plugin-threadpalette#project-appearance)

## Settings

| Setting | When to use it |
| --- | --- |
| **Primary board folder** | Enter the absolute path of the checkout that holds the primary board's `backlog/` and `openspec/`. Leave it empty if every project owns its board. |
| **Projects and boards** | Select which BB projects appear under **View project** and which board each uses. |
| **Allow project commands** | Allow BB to execute the primary board's trusted planning adapter. The built-in task editor on a filesystem-only board works with this setting off after setup. |
| **Show settings in Russian** | English is the default. Enable this option for Russian plugin controls. Task text, project names, labels and documents keep their original language. |

Interface translations are grouped by language and bundled at build time. [English strings](locales/en/) · [Russian strings](locales/ru/)

## Credits and licenses

| Component | Author and source | What this plugin uses |
| --- | --- | --- |
| Backlog.md | Alex Gavrilescu (MrLesk) and contributors. [Upstream source](https://github.com/MrLesk/Backlog.md/tree/v1.51.0) · [MIT license](setup/backlog/LICENSE) | Setup builds version 1.51.0 with [27 shared patches](setup/backlog/series) for tasks, milestones, documents and board updates, plus [one patch for editing tasks in BB](setup/backlog/bb-write.patch). |
| OpenSpec | OpenSpec Contributors. [Upstream source](https://github.com/Fission-AI/OpenSpec/tree/v2.0.0) · [MIT license](https://github.com/Fission-AI/OpenSpec/blob/v2.0.0/LICENSE) | Setup installs the upstream CLI at [version 2.0.0](setup/openspec/package.json). |
| Backlog task formatting | StreamlinedStartup. [Original BB plugin](https://github.com/StreamlinedStartup/bb-plugin-backlog) · [MIT license](planning-format.LICENSE) | The [task reader and formatter](planning-format.ts) adapts code from this project. |
