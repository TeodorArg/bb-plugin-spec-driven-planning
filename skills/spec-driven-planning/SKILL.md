---
name: spec-driven-planning
description: Set up Spec-Driven Planning in chat, connect BB projects to shared or independent boards, install the patched Backlog.md CLI and the OpenSpec CLI, or inspect tasks and hand work to an agent.
---

# Spec-Driven Planning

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

BB supplies project names and checkout paths. ThreadPalette is optional and provides the colors and icons for project badges. For setup, see [Project colors and icons](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.1.1/README.md#project-colors-and-icons).

## Work with a connected board

Read the board's AGENTS.md and use its configured project and checkout. For a shared board, the planning files live in the board root while implementation may happen in a connected checkout. The board RPC accepts the selected root. If a primary board is configured, read a task by its public ID with `bb spec-driven-planning task TASK-ID --plain`.

### From a request to a linked task

1. Identify who is coordinating the request and who will carry it out. The coordinator records the accepted scope, assignee, priority and acceptance criteria on the card. One person can do both jobs. Use an existing milestone when the task contributes to its goal. Keep shared background in a Backlog.md document and record the rationale for an agreed choice in a decision record.
2. When work changes a requirement, check the current OpenSpec capability and existing changes before creating another. On a board initialized by the plugin, run the local tools from the board folder. The following example starts a change and retrieves the proposal template and its output path.

   ```sh
   openspec=.local-runtime/backlog-kanban/bin/openspec
   backlog=.local-runtime/backlog-kanban/bin/backlog
   "$openspec" new change observation-export
   "$openspec" status --change observation-export
   "$openspec" instructions proposal --change observation-export
   ```

3. Write the proposal using the returned instructions. Check `status` for the next artifact and request its instructions by name. The default schema uses a proposal, requirement changes, design and implementation tasks. When the relevant file exists, link it from the card. Use a board-relative path and put the step number in the description or acceptance criteria. For example, if step 1.1 covers exporting observations:

   ```sh
   "$backlog" task create "Export observations" --assignee @sam \
     --ref openspec/changes/observation-export/tasks.md \
     --ac "Step 1.1: the CSV contains every selected observation."
   ```

   To link an existing card, use `"$backlog" task edit TASK-ID --add-ref openspec/changes/observation-export/tasks.md`. On a shared board, use the configured `--project` name when creating the card. These local commands work without a project adapter.
4. Give the assignee the public task ID, execution checkout, source file and step, acceptance criteria and permitted actions. For edits through a board API, use the supported fields, actual author and current revision. Reuse the operation ID on retries. If edits conflict, retain the draft while comparing the current values.
5. The assignee checks the implementation against the requirements, records the results and remaining blockers on the card, and marks verified steps in `tasks.md`. Run `"$openspec" validate observation-export --type change --strict` to check the change files. The coordinator follows the project's review and archive process. Repository changes, publication and deployment follow the checkout's own instructions.
