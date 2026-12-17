# Spec-Driven Planning

Plan work in BB with Backlog.md and OpenSpec. Tasks show assignees, acceptance criteria and progress; milestones group related tasks and specifications.

## See work at a glance

**Overview** shows task and checklist counts, status totals and active blockers. Select a status to filter the board or a blocker to open its details.

## Organize tasks

Use **Tasks > Board** to work by status or **Tasks > Table** to compare tasks, priorities, labels, assignees and checklist progress. Project, status, priority, label and milestone selects use the board's available values.

On portable boards without a project adapter, **People** can show the coordinator and creator from the exact `**Координатор:**` and `**Создано:**` labels in **Implementation Notes**. For Notes-derived roles, only the full BB thread reference immediately after each label is displayed, without trailing comments or links. A missing or conflicting creator remains unknown. If Notes does not resolve a coordinator, an existing explicit coordinator field is preserved; no assignee fallback is used. The Notes convention does not require four entries on every card or add frontmatter or history events. Project-adapter boards keep their existing role sources, history and editing behavior. [Notes format](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.7.0/README.md#who-does-what)

## Search decisions and follow their sources

In **Graph**, search by title, ID or source text and filter by material type. Pan or zoom in **Map**, or browse **List**. Select a node to read its source and inspect link directions and evidence.

The dedicated planning agent can look up these documents and return their sources to the coordinator. Copy an item's link into project Memory to open it from Memory Explorer; the board must remain connected and its BB address reachable.

## Connect your projects

Give a project its own board or share one across checkouts. Setup installs the patched Backlog.md CLI and OpenSpec CLI and enables the built-in editor on new boards. Existing boards can be browsed; editing depends on their configuration.

Select board shortcuts in plugin settings. Each opens its parent and only the projects sharing that board. Names and appearance follow BB and ThreadPalette. Connections stay in plugin settings; **Customize navigation** controls shortcut visibility and order.

In Rail, planning entries form a bottom group below a divider, with the general entry before board shortcuts. Other destinations keep their order and visibility.

**Save connections** or **sources_set** updates open Rail buttons without a reload or a board/view change. Native entries in **Customize navigation** and **Top list** update when the BB window next loads.

## Follow a specification

The dedicated planning agent uses the bundled Ponytail review skill to check drafts for missing requirements, unsupported claims and duplicate work. After your approval, it links steps to existing cards and creates missing tasks with acceptance criteria. You can authorize parallel implementation.

In **Materials > Specifications**, open a proposal, design or task list alongside the related requirements. Switch between active changes, archived changes and current specifications. The interface is available in English and Russian.

## Installation

Board setup runs on a macOS or Linux BB host with Node.js 22.12 or later, npm and access to GitHub and the npm registry. ThreadPalette is optional and adds your sidebar project icons and colors to the board. [Installation and project setup](https://github.com/TeodorArg/bb-plugin-spec-driven-planning/blob/v0.7.0/README.md#1-install-the-plugin)
