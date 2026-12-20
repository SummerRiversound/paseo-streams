# Main Coordinator Thread Board & Provider-Neutral Models

This extension builds on upstream `SummerRiversound/paseo-streams` v0.6.0 (commit `8afb70d`) while keeping manifest `id: "streams"` and all existing Streams workflows intact.

![Docked Thread board showing Running 0 / Completed 1 / Idle 0](assets/main-coordinator/board.png)

![Collapsed composer Thread board popover with the completed thread](assets/main-coordinator/popover.png)

Live check (Paseo 0.21.6 daemon, 0.22.1 web client): a coordinator created one background
thread with `create_agent`; the thread replied and its `agent.turn.after` ledger entry moved it
from Idle into Completed. Both the pill/popover and the docked side-pane board showed
`Running 0 · Completed 1 · Idle 0`, including after a full page reload and a
`paseo plugin reload streams`.

## Three-Bucket Thread Board Model (`shared/board.ts`)

All three board surfaces share one pure derivation (`deriveThreadBoard` / `boardFromRpc`) over `streams.threads` RPC data (15-second poll plus debounced invalidation on `paseo.agents.subscribe`). Coordinators are excluded; threads in both worktree workspaces and coordinator workspaces are included.

Buckets always render in fixed order with exact counts including zero:

| Bucket | zh-CN | Mapped from activity, settlement ledger, Streams `Group`, and title |
| --- | --- | --- |
| `running` | 进行中 | `working`, `ready`, `landing`, or a non-failed `waiting` thread — live work outranks a stale `d ` prefix |
| `completed` | 已完成 | a recorded `settledOutcome`, `group === "resolved"`, failed `waiting`, or an inactive thread whose title starts with lowercase `d ` |
| `idle` | 空闲 | `group === "idle"` with neither a recorded settlement nor a lowercase `d ` title |

Original six Streams groups (`ready`, `waiting`, `working`, `landing`, `idle`, `resolved`) and `statusSections` remain untouched on Streams' own views and are preserved on each `BoardRow`.

### Settlement after a thread's turn ends

`server/notify.ts` records the outcome of each ended background thread turn in the stream's
`stream.json` through `settleThread` (`server/folders.ts`). The entry is
`{ id, outcome: "completed" | "failed", settledAt }`; the latest outcome replaces the earlier entry
for the same thread and the ledger is capped at 200 entries. `server/threads.ts` joins this ledger
onto the live `streams.threads` RPC payload, so **Completed survives a coordinator or daemon
restart** rather than depending on transient attention flags. Active states still win: a new turn
on the same thread appears under Running until it ends again. Failed threads stay under Completed
with `error` so they remain visible rather than disappearing into Idle. The existing lowercase
`d ` title convention is still honoured for inactive threads without a ledger entry.

### Per-Row Observability (Substatus)

Each row surfaces a status mark, thread title, secondary status line, stream context, PR number (for worktree workspaces), and age:

- `working` -> 运行中 / Running
- `waiting` -> 等待回复 / Waiting on reply (includes `waitingQuestion` when present)
- `permission` -> 等待权限 / Needs permission
- `error` -> 异常停止 / Stopped with error
- `ready` -> 待审 PR / PR awaiting review
- `landing` -> 可合并 / Ready to merge
- `idle` -> 空闲 / Idle
- `resolved` -> 已解决 / Resolved
- `marked_done` -> 标记完成 / Marked done (triggered by lowercase `d ` title prefix)
- `done` -> 已完成 / Done (a settled successful turn)

Rows inside each bucket sort newest `lastActivityAt` first with deterministic `id` tie-breaking. When a background refresh fails after data has loaded, last known rows stay visible with a non-blocking stale-data banner and retry action.

## Three UI Surfaces (`client/board.tsx`, `client/navigate.ts`)

1. **Collapsed Composer Pill + Popover (`addComposerPillItem`, id `board`)**
   - Mounts only on Streams coordinator tabs (matched by `streams/role: coordinator` label or known coordinator IDs from `streams.list`); non-coordinator tabs return `null` and issue zero board RPCs.
   - Displays one compact line: `线程看板 · 进行中 N · 已完成 N · 空闲 N` (`Thread board · Running N · Completed N · Idle N`).
   - Clicking opens a bounded scrollable popover with collapsible sections (`running` and `completed` open by default; `idle` collapsed by default), clickable rows, manual refresh, and **在侧栏打开 / Open in sidebar** (opens the `board` side pane in a right split, falling back to the full `board` screen if a split is unavailable).
2. **Sidebar Entry + Full Board Screen (`addSidebarHeaderItem` + `addScreen`, id `board`)**
   - Persistent `ListTree` entry titled `线程看板` / `Thread board` in Paseo's left sidebar.
   - Opens the full-screen board with all three buckets expanded by default and live counts across all streams.
3. **Agent Side Pane Board (`addAgentPanel`, id `board`)**
   - Compact rendering of the same three-bucket board designed to sit beside the coordinator chat (`openBoardPane` helper in `client/navigate.ts`).
   - Reachable from the popover's **在侧栏打开 / Open in sidebar** action or Command Center (`open-board-pane`).

### Paseo Public API Limitation

Paseo's public plugin API does not expose a full-width horizontal dock strip above the composer. `addComposerPillItem` renders a compact pill in the composer pill track and opens a bounded popover (`openPopover`). The pill + popover + side pane (`addAgentPanel`) + full screen (`addScreen`) combination is the supported equivalent using public APIs only.

## Provider-Neutral Models (`shared/models.ts`)

Coordinator creation, AI drafting, and model pickers read Paseo's live provider catalog (`paseo.providers.snapshot()` with `waitForReady` / `listModels` fallback) instead of assuming `claude`:

- **Canonical IDs**: Models are stored in provider-qualified `provider/model` form (for example `antigravity/gemini-4-neon`, `claude/claude-opus-5-5`, `codex/gpt-5-codex`). Existing `claude/...` records remain valid and are never overwritten silently.
- **Coordinator Model & Effort**: Stored on `stream.json` as optional `coordinatorModel` and `coordinatorThinking`.
  - Selectable during stream creation in the **New stream** dialog, or later under **Settings -> General -> Coordinator model** (takes effect on the next **Restart coordinator**).
  - Supports every enabled, ready provider's `thinkingOptions` (including Antigravity's `low`, `medium`, `high`, `xhigh`).
  - When unset, `startCoordinator` falls back deterministically to the first enabled, ready provider's default model and selects a mode declared by that provider (`auto` only when supported, otherwise `defaultModeId` or omitted).
- **Thread Model & Effort**: Stored as `threadModel` and `threadThinking`, picked from the same multi-provider modal under **Settings -> General -> Thread model**, and passed to the coordinator system prompt (`provider` and `settings.thinkingOptionId`) for `create_agent`.
- **AI Stream Drafting**: `server/draft.ts` (`askDraftModel`, aliased as `askClaude` for compatibility) selects a usable model from the live provider catalog via `pickDraftModel`, so drafting works without Claude.

## Verification & Install

Run typechecks and unit tests locally:

```bash
npm ci
npm run typecheck
npm test
```

Test coverage added in this fork:

- `tests/board.ts`: three-bucket zero counts, strict lowercase `d ` matching and active-state precedence, all six group mappings and substatuses, settled Completed/failed outcomes and the bounded deduplicating ledger, newest-first sorting, PR attachment rules, preservation of `GROUPS`/`statusSections`, and `streamThreads` RPC additive fields.
- `tests/models.ts`: qualified ID parsing, snapshot filtering (disabled/unavailable/non-selectable/legacy), provider-neutral effort matching (`antigravity/gemini-4-neon` + `xhigh`), provider-safe `modeId` selection, snapshot `listModels` backfill resilience, and end-to-end `createStream` / `restartStream` / `updateStream` / `askDraftModel` on an Antigravity-only host without Claude.

Install locally into Paseo from this checkout:

```bash
paseo plugin install "$PWD"
```

## Upstream Provenance

- Upstream repository: `https://github.com/SummerRiversound/paseo-streams`
- Base release / commit: `v0.6.0` (`8afb70d`)
- License: MIT
- Upstream contribution branch: `https://github.com/vecyang1/paseo-streams/tree/feat/thread-board-provider-neutral`
