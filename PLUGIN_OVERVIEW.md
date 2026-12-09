Open a task in BB to see its assignees, acceptance criteria and progress. Use the Kanban board to see work by status, or switch to the table to compare priorities and labels. A milestone brings its tasks and referenced OpenSpec files together. Browse active, completed and archived milestones.

## Search decisions and follow their sources

Search your board's specifications, changes, tasks, milestones, documents and decisions in one place. Results appear on the left. Zoom, pan and drag nodes in the relationship graph, or switch to the list to see where each connection came from. Select a connected item to read its original text.

A BB agent with the planning tool can look up the same documents on the board connected to its thread and cite their sources. Copy a direct link into a project Memory entry to open the exact item from Memory Explorer. The link requires a connected board and a reachable BB address.

## Connect your projects

Give a BB project its own board or connect several checkouts to a shared board. The plugin reads the planning files in the board folder. On a new board, setup installs the patched Backlog.md CLI and the OpenSpec CLI and enables the built-in task editor. You can also browse an existing board. Editing options depend on its configuration.

Add a navigation shortcut for each board you want in the sidebar. Each opens its parent and only the connected projects sharing that board. Project names, emoji, colors and bold text on the board follow BB and ThreadPalette. The complete connection list stays in plugin settings.

In BB's Rail layout, planning entries sit together at the bottom, with a divider above them. The general planning entry comes before the board shortcuts. Other destinations keep their order and visibility.

## Follow a specification

The agent uses the bundled Ponytail review skill to check related planning drafts for missing requirements, unsupported claims and duplicate work. Review the proposed change with your coordinator. Once you approve the plan, the coordinator links its steps to existing Backlog.md cards and creates the missing tasks with acceptance criteria. You can authorize agents to implement independent tasks in parallel.

In the OpenSpec view, open a proposal, design or task list alongside the related requirements. Switch between active changes, archived changes and current specifications. The interface is available in English and Russian.

## Installation

Board setup runs on a macOS or Linux BB host with Node.js 22.12 or later, npm and access to GitHub and the npm registry. ThreadPalette is optional and adds your sidebar project icons and colors to the board. [Installation and project setup](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.5.0/README.md#1-install-the-plugin)
