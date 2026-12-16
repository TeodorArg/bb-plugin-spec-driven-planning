# Spec-Driven Planning

Plan work in BB with Backlog.md tasks and the OpenSpec files that explain the work. Open a task to see its assignees, acceptance criteria and progress. A milestone groups related tasks and referenced OpenSpec files.

## See work at a glance

Open **Overview** for the matching task count, completed checklist count, task totals by status and active blockers. Select a status row to open that board view, or select an active blocker to open its details.

## Organize tasks

Use **Tasks > Board** to work by status or **Tasks > Table** to compare tasks, priorities, labels, assignees and checklist progress. Use the standard project, status, priority, label and milestone selects to filter or create tasks from the board's available values.

## Search decisions and follow their sources

Open **Graph** for the connected board or project. Search by title, ID or source text and filter by material type. Pan or zoom in **Map**, or browse materials in **List**. Select a node to read its source and inspect the direction and evidence of its links.

A BB agent with the planning tool can look up the same documents on the board connected to its thread and cite their sources. Copy a direct link into a project Memory entry to open the exact item from Memory Explorer. The link requires a connected board and a reachable BB address.

## Connect your projects

Give a BB project its own board or connect several checkouts to a shared board. The plugin reads the planning files in the board folder. On a new board, setup installs the patched Backlog.md CLI and the OpenSpec CLI and enables the built-in task editor. You can also browse an existing board. Editing options depend on its configuration.

Select navigation shortcuts for your own boards in plugin settings. Each opens its parent and only the connected projects sharing that board. Project names, emoji, colors and bold text on the board follow BB and ThreadPalette. The complete connection list stays in plugin settings; BB's **Customize navigation** controls shortcut visibility and order.

In BB's Rail layout, planning entries sit together at the bottom, with a divider above them. The general planning entry comes before the board shortcuts. Other destinations keep their order and visibility.

Changing the selection with **Save connections** or **sources_set** updates the project buttons in the open Rail without reloading the page or plugin or changing the current board or view. This immediate update is limited to Rail. Changes to BB's native entries in **Customize navigation** and **Top list** appear the next time the BB window loads.

## Follow a specification

The agent uses the bundled Ponytail review skill to check related planning drafts for missing requirements, unsupported claims and duplicate work. Review the proposed change with your coordinator. Once you approve the plan, the coordinator links its steps to existing Backlog.md cards and creates the missing tasks with acceptance criteria. You can authorize agents to implement independent tasks in parallel.

In **Materials > Specifications**, open a proposal, design or task list alongside the related requirements. Switch between active changes, archived changes and current specifications. The interface is available in English and Russian.

## Installation

Board setup runs on a macOS or Linux BB host with Node.js 22.12 or later, npm and access to GitHub and the npm registry. ThreadPalette is optional and adds your sidebar project icons and colors to the board. [Installation and project setup](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.6.1/README.md#1-install-the-plugin)
