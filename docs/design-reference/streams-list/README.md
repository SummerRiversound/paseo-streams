# Streams screen: list and preview

The reference mock is [split.html](split.html) (styles in [shared.css](shared.css)). The built screen is variant E3 (summary content) with E2's tab row, plus the "공통 상태" section at the bottom of the page. The mock's colours are Paseo's dark theme values; the code uses `theme.colors` tokens only. The Overview pane it borrows from is shown in [assets/overview.png](../../../assets/overview.png).

## Decisions

- **List rows copy Paseo's sidebar workspace rows:** a 20px rounded square with the stream's initial, the title, one muted sub-line, the time of the last activity on the right, and surface2 behind the selected row.
- **State marks are Paseo's `WorkspaceRowBadge`** (from `@getpaseo/plugin/client/ui`): Paused and Needs reply in `warning`, Coordinator stopped in `danger`. No hand-drawn pills.
- **Avatar colour comes from the folder name** (a stable hash into theme tokens), so a stream keeps its colour across renames and sessions.
- **Pressing a row previews, it does not navigate.** Only the filled **Open** button goes into the coordinator chat. Threads follow the same rule: pressing one anywhere (the side panes, the sidebar, a chat line) shows it in place of the coordinator chat, under a row with **← Coordinator**, its state, **Mark resolved** or **Reopen**, and **Open in workspace**, the one way into the thread's own tab. The Streams sidebar view's stream rows preview the same way. Double-click to open was left out: React Native's `Pressable` has no double-press event.
- **One filled button per view:** **New stream** on the list, **Open** on a live preview, **Restart** on a stopped one, **Reopen** on an archived one.
- **Preview header:** title, then goal and repository names on one muted line, then Pause/Resume, **⋯** (Rename, Restart coordinator, Bring in a session, Archive, Delete…) and **Open**.
- **Tabs copy the Overview pane's tab row:** Summary (default), Threads with a count, Artifacts with a count, Usage, Settings. Usage and Settings replace the old standalone settings screen; **⋯ → Rename** and every settings entry open the Settings tab.
- **Summary:** a status line (needs reply, working, cost) over the sidebar's status bar and the last activity, this stream's three top inbox items as rows (`InboxRows` from `client/inbox.tsx`) with See all, a line of thread counts by state that opens Threads, then the three newest artifacts as file rows with See all (`ArtifactsRow` from `client/files.tsx`).
- **Threads and Artifacts reuse the Overview pane's pieces** (`ThreadGroups` from `client/threads.tsx`, `ContextTab` from `client/files.tsx`), not copies.
- **Archived streams** sit in a collapsed "Archived · N" section with the same row shape, in `foregroundMuted` text rather than opacity, so contrast holds.
- **Confirmations use Paseo's `Modal`.** Delete lists what it removes and, in a box, what it leaves (repositories and branches, files linked into context); the destructive button is `statusDanger` with `accentForeground` text, never a literal colour.
- **Avoided:** fixed-width card grids, a dashed "+ New stream" card, confirmations that swap a row's text in place, literal colours.

## Layout

- Wide: left column 320px with a border on its right; right pane fills the rest, padding 22px by 32px. While the sidebar shows the Streams view, the left column is left out and the right pane fills the screen.
- Compact (`layout.compact`): the list fills the screen; pressing a row shows its preview full screen with a back control.
- Empty right pane: "Pick a stream" and one line on what appears there.
- Archived stream selected: title, goal and "Archived N ago", a line that reopening starts a new coordinator and keeps instructions, memory and thread history, then **Delete…** and **Reopen**.
- Coordinator stopped: a callout bordered in `statusDanger`, "Coordinator stopped", and **Restart**.
