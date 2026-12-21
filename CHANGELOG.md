# Changelog

All notable changes to this fork of `SummerRiversound/paseo-streams` are documented here.

## Unreleased (branch `feat/thread-board-provider-neutral`)

Based on upstream `SummerRiversound/paseo-streams` v0.6.0 (`8afb70d`).

### Added

- Persistent settled-turn ledger (`settledThreads` on `stream.json`), recorded by the `agent.turn.after` hook for non-coordinator stream threads and joined by `streams.threads` in `server/threads.ts`. Successful and failed background turns now reach Completed after a restart instead of falling back to Idle; the latest outcome per thread wins and the ledger is capped at 200 entries.
- `done` substatus with locale strings and a completion icon, distinct from the manual `marked_done` title convention.
- Shared three-bucket thread board derivation (`shared/board.ts`) mapping Streams' six groups plus lowercase `d ` title completion into `running`, `completed`, and `idle` while preserving original groups and detailed per-row substatuses (`working`, `waiting`, `permission`, `error`, `ready`, `landing`, `idle`, `resolved`, `marked_done`).
- Three unified Thread Board UI surfaces (`client/board.tsx`, `client/navigate.ts`):
  - Collapsed coordinator composer pill (`addComposerPillItem`, id `board`) with bounded collapsible popover (`running`/`completed` open, `idle` closed) and **Open in sidebar / 在侧栏打开** action.
  - Persistent sidebar header entry (`addSidebarHeaderItem`, id `board`) and full Thread Board screen (`addScreen`, id `board`).
  - Compact agent-scoped side pane (`addAgentPanel`, id `board`) opened beside the coordinator chat via `openBoardPane`, plus Command Center entries.
- Provider-neutral model catalog and selection helpers (`shared/models.ts`) supporting every enabled, ready Paseo provider (`antigravity`, `codex`, `opencode`, `cursor`, `claude`, custom providers) and per-model effort options (including `xhigh`).
- Optional `coordinatorModel` and `coordinatorThinking` settings on stream records (`shared/rpc.ts`, `server/folders.ts`, `server/streams.ts`), configurable in **New stream** and **Settings -> General -> Coordinator model**.
- English and Simplified Chinese translations (`client/i18n.ts`) for all board and multi-provider settings strings.
- Unit and handler tests in `tests/board.ts` and `tests/models.ts`, plus architecture/usage docs in `docs/main-coordinator.md`.

### Changed

- Live work now outranks a stale lowercase `d ` title, and a failed `waiting` thread moves to Completed with `error`; all six existing Streams groups and their own views remain intact.
- Coordinator label instructions and the untagged-thread repair note state that the `labels` object key is exactly `streams/stream` with no quote marks or backslashes, and name a malformed key back to the coordinator when observed.
- Removed hardcoded `claude` provider lookups and `claude/` prefix stripping across coordinator startup (`server/streams.ts`), AI stream drafting (`server/draft.ts`), effort resolution (`shared/streams.ts`), and model pickers (`client/thread-model-picker.tsx`, `client/stream-settings.tsx`).
- Enriched `streams.threads` RPC additively with optional `waitingQuestion`, `failed`, and `awaitingPermission` fields (`shared/rpc.ts`, `server/threads.ts`) and guarded per-workspace PR refreshes against missing workspaces.
- Preserved backward compatibility for existing `claude/...` stream configurations and all original Streams screens, groups, and tests.

## 0.6.0 (`8afb70d`)

- Upstream baseline from `SummerRiversound/paseo-streams`.
