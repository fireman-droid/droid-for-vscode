# Droid for VS Code

English | [简体中文](README.zh-CN.md)

**Open-source VS Code and Cursor client for Factory Droid CLI.**

Plan changes, run tool-assisted coding workflows, review split diffs with inline Q&A, manage BYOK models, and track multi-agent Missions directly inside VS Code and Cursor. Built on top of the official [Factory Droid CLI](https://docs.factory.ai/droid-cli/quickstart.md) and `@factory/droid-sdk` (`0.10.0`).

> Community-maintained, unofficial integration. Not published, maintained, or endorsed by Factory.

[Docs Site (ZH)](https://fireman-droid.github.io/droid-for-vscode/) · [Open VSX](https://open-vsx.org/extension/droidvisx/droidvisx) · [Download VSIX](https://github.com/fireman-droid/droid-for-vscode/releases/latest) · [Changelog](CHANGELOG.md) · [License (MIT)](LICENSE)

![Droid for VS Code v0.8.24 overview showing chat workflow, split diff review, and BYOK models](docs/images/v0.8.24/overview.webp)

*Rendered from v0.8.24 production components using the offline UI preview (`pnpm run dev:preview`) and simulated data — no live model or workspace connected.*

## Quickstart

**Prerequisites:** An editor supporting **VS Code API 1.108.0+** (VS Code or Cursor) and an installed, authenticated [Factory Droid CLI](https://docs.factory.ai/droid-cli/quickstart.md). Installing the extension does not require Node.js or cloning this repository.

| Editor | Installation |
| --- | --- |
| Cursor / Open VSX editors | Search `droidvisx.droidvisx` (**Droid - AI Coding Agent**, publisher `droidvisx`) or install from [Open VSX](https://open-vsx.org/extension/droidvisx/droidvisx) |
| Microsoft VS Code / manual | Download `droid-<version>.vsix` from [GitHub Releases](https://github.com/fireman-droid/droid-for-vscode/releases/latest) and choose **Install from VSIX…** in the Extensions view |

1. Confirm the CLI works in your editor terminal: run `droid --version`, then `droid`.
2. Reload the window (**Developer: Reload Window**), open a workspace folder, and run **Droid: Open Chat**.
3. Pick a model and send a task. Approve tool permissions or answer structured questions inline, then inspect edits in **Review Changes**.

The extension ships with no model subscription, API keys, or free credits. Chat and inline code completion are configured and billed separately.

## How It Integrates with Factory Droid

```mermaid
flowchart LR
    UI["@droidvisx/chat-ui (React 19)"] --> Webview["Webview adapters (src/webview-v2)"]
    Webview <-->|Typed bridge| Host["VS Code Extension Host"]
    Host <-->|Runtime adapter| SDK["@factory/droid-sdk 0.10.0 / Droid CLI"]
    Host --> FIM["Independent FIM completion service"]
```

- **Runtime authority**: Droid CLI/SDK (`@factory/droid-sdk` `0.10.0`) owns sessions, planning, tool execution, daemon background turns, cursor-paginated history, rewind, and Mission orchestration.
- **Standalone UI package**: [`packages/chat-ui`](packages/chat-ui/README.md) extracts reusable React 19 chat, Markdown, virtualized transcript, and diff primitives with zero VS Code API or Factory SDK coupling.
- **Dual-editor packaging**: Chat, Review, Mission Control, Models, and inline completion share a single VSIX (`droidvisx.droidvisx`).

## Key Features

- **Structured Chat & BTW Side Chat**: Task plans, tool execution rows, permission cards, AskUser questionnaires, Markdown/KaTeX/Mermaid rendering, cursor-paginated history, and workspace-isolated recovery. Use **BTW** to ask side questions about selected code with an independent model and reasoning effort without interrupting the main turn.
- **Diff Review & Inline Code Q&A**: Compare per-edit diffs, full agent turns, or Git status in split or unified views with file filtering, read tracking, and hunk expansion. Select code lines in a diff to attach compact file/line references and open inline Q&A annotations without triggering file edits.
- **Models, BYOK & Local Automations**: Manage official and BYOK providers, model aliases, reasoning-effort tiers, discovery, and enable/disable state in one place. Manage session defaults, Skills, MCP servers, plugins, and local **Automations** (paused by default).
- **Subagents & Missions**: Inspect read-only Task subagent conversations inline inside chat, track Mission features and workers, and keep interactive Mission worker chats separate from the parent thread.
- **Independent Classic FIM Completion**: Opt-in inline ghost-text completions (disabled by default) using Native FIM, SiliconFlow FIM, or local Ollama `/api/generate`. Respects `.gitignore`, `.droidignore`, and exclusion globs; stores API keys in VS Code `SecretStorage` and never reads chat history.
- **Multilingual & Themed**: Simplified Chinese, Traditional Chinese, and English UI with Light, Dark, and Auto themes.

![Droid for VS Code v0.8.24 split diff review view](docs/images/v0.8.24/review-split.webp)

*Split diff review rendered from v0.8.24 production components using offline preview fixtures.*

![Droid for VS Code v0.8.24 model and BYOK connection management](docs/images/v0.8.24/models-byok.webp)

*BYOK model management rendered from v0.8.24 production components using offline preview fixtures.*

## Recent Highlights

- **v0.8.25**: English-first README with `v0.8.24` preview screenshots, original MIT-licensed community D-prism icon across the extension, docs site, and gallery, and `<type>/<task>` branch conventions.
- **v0.8.24**: Cross-session workspace lock visibility, moved-code matching in split/unified diffs, streaming fenced-code stability, safer daemon rewind reconnection, and anchored upward reading when content expands above.
- **v0.8.21**: Upgraded to `@factory/droid-sdk` `0.10.0` with cursor-paginated history, inline Task subagent viewer, local Automations, inline Review Q&A annotations, and atomic per-workspace recovery files.

See [CHANGELOG.md](CHANGELOG.md) for the full release history.

## Scope & Data Boundaries

- **Platforms**: Primarily developed and verified on Windows. macOS, Linux, WSL, Remote SSH, and containers have not undergone equivalent verification.
- **Background turns**: In the default daemon mode, closing the panel or reloading the window does not stop an active task; cancellation waits for daemon confirmation.
- **Edits & rewind**: Full diff comparison and undo depend on recorded snapshots and SDK evidence. See [Capabilities](docs/CAPABILITIES.md) (ZH).
- **Data handling**: Chat messages, attachments, and tool payloads are sent to Droid and your configured model provider. Local recovery state, staged attachments, and logs stay on disk; completion keys are stored in `SecretStorage`. Diagnostic bundles are exported only when requested.

## Development

Requires Node.js (`v24` recommended) and `pnpm`.

```bash
pnpm install --frozen-lockfile
pnpm run dev:preview        # Offline UI preview (simulated data, no Droid CLI required)
pnpm run typecheck          # Type-check chat-ui, extension, and webviews
pnpm run lint:budgets       # Enforce source line-budget checks
pnpm run test               # Run Vitest unit suites
pnpm run package:vsix       # Build and package dist/droidvisx.vsix
pnpm run verify:vsix        # Validate VSIX entries, externals, and icon safety
```

Note: `packages/chat-ui` can also be built and packed independently via `pnpm run package:chat-ui`.

## Documentation

Most in-depth guides and the VitePress docs site are currently written in Chinese (`ZH`):

- [Documentation Index (ZH)](docs/README.md) · [Getting Started (ZH)](docs/GETTING_STARTED.md) · [Architecture (ZH)](docs/ARCHITECTURE.md)
- [Chat & BTW (ZH)](docs/CHAT.md) · [Models & BYOK (ZH)](docs/MODELS.md) · [Review (ZH)](docs/REVIEW.md)
- [Missions & Subagents (ZH)](docs/MISSIONS.md) · [Autocomplete (ZH)](docs/AUTOCOMPLETE.md) · [Troubleshooting (ZH)](docs/TROUBLESHOOTING.md)
- [Contributing & Project Rules (ZH)](AGENTS.md) · [Development Guide (ZH)](docs/DEVELOPMENT.md) · [`@droidvisx/chat-ui`](packages/chat-ui/README.md)

## Contributing

Bug reports, reproducible steps, and pull requests are welcome via [GitHub Issues](https://github.com/fireman-droid/droid-for-vscode/issues) and PRs. Please review [AGENTS.md](AGENTS.md) before opening a pull request, and remove API keys, private paths, and sensitive transcripts from any shared diagnostic logs.

## License & Credits

Original code and the community D-prism icon are licensed under the [MIT License](LICENSE). Completion context logic adapts ideas and components from [Kilo Code](https://github.com/Kilo-Org/kilocode) and [Continue](https://github.com/continuedev/continue); third-party dependencies retain their own licenses. UI patterns draw inspiration from Cursor, Claude for VS Code, Codex, and Kilo.

This project is independent and is **not** affiliated with, maintained by, or endorsed by Factory. The Factory name belongs to its respective owner.
