---
version: alpha
name: Paseo Streams
description: The Streams plugin draws with Paseo's own theme and components so its screens read as part of Paseo.
colors:
  primary: "#20744A"
  on-primary: "#FFFFFF"
  warning: "#D9A441"
  danger: "#C64F43"
  dark:
    surface0: "#181B1A"
    surface1: "#1E2120"
    surface2: "#272A29"
    border: "#2C302F"
    foreground: "#E8EAE9"
    foreground-muted: "#A1A5A4"
typography:
  screen-title:
    fontFamily: System
    fontSize: 20px
    fontWeight: 600
  list-title:
    fontFamily: System
    fontSize: 17px
    fontWeight: 600
  body:
    fontFamily: System
    fontSize: 14px
    fontWeight: 400
  label:
    fontFamily: System
    fontSize: 13px
    fontWeight: 400
  meta:
    fontFamily: System
    fontSize: 12px
    fontWeight: 400
  metric:
    fontFamily: System
    fontSize: 20px
    fontWeight: 600
  hero-figure:
    fontFamily: System
    fontSize: 48px
    fontWeight: 600
  section-title:
    fontFamily: System
    fontSize: 13px
    fontWeight: 600
rounded:
  avatar: 5px
  chip: 4px
  row: 7px
  control: 8px
spacing:
  row-padding: 8px
  pane-x: 32px
  pane-y: 22px
  list-width: 320px
  tab-body-max: 720px
  section-gap: 24px
  side-pane-x: 14px
components:
  button-filled:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    height: 32px
  button-plain:
    backgroundColor: "{colors.dark.surface2}"
    textColor: "{colors.dark.foreground}"
    rounded: "{rounded.control}"
    height: 32px
  button-destructive:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
    height: 32px
  list-row:
    textColor: "{colors.dark.foreground}"
    rounded: "{rounded.row}"
    padding: "{spacing.row-padding}"
  list-row-selected:
    backgroundColor: "{colors.dark.surface2}"
  list-row-archived:
    textColor: "{colors.dark.foreground-muted}"
  screen:
    backgroundColor: "{colors.dark.surface0}"
  column-divider:
    backgroundColor: "{colors.dark.border}"
    width: 1px
  badge-warning:
    textColor: "{colors.warning}"
  badge-danger:
    textColor: "{colors.danger}"
  section-header:
    textColor: "{colors.dark.foreground}"
    typography: "{typography.section-title}"
  count-chip:
    backgroundColor: "{colors.dark.surface2}"
    textColor: "{colors.dark.foreground-muted}"
    rounded: "{rounded.chip}"
    padding: 5px
  tab-row:
    textColor: "{colors.dark.foreground}"
    rounded: "{rounded.row}"
    height: 34px
  tab-row-pane:
    textColor: "{colors.dark.foreground}"
    rounded: "{rounded.row}"
    height: 30px
  tab-row-hover:
    backgroundColor: "{colors.dark.surface1}"
  usage-total:
    textColor: "{colors.dark.foreground}"
    typography: "{typography.hero-figure}"
---

## Overview

Streams is a Paseo plugin, so it has no brand of its own: every screen should look like a Paseo screen that happens to be about streams. It takes its colours from Paseo's theme, its controls from `@getpaseo/plugin/client/ui`, and its list shapes from Paseo's sidebar. The Streams screen is the reference for how this looks: see `@docs/design-reference/streams-list/README.md` and its mock `@docs/design-reference/streams-list/split.html`. The New stream dialog follows `@docs/design-reference/new-stream/README.md`.

## Colors

The hex values here are Paseo's dark theme, for reading the mock only. Code never writes a colour literal: it reads `theme.colors` (`surface0`, `surface1`, `surface2`, `border`, `foreground`, `foregroundMuted`, `accent`, `accentForeground`, `statusSuccess`, `statusWarning`, `statusDanger`), so the light theme and user themes work unchanged.

- **Primary (accent):** the one filled button of a view.
- **Warning:** something waits on the user (Needs reply, Paused).
- **Danger:** something stopped, and destructive confirms.
- **Surfaces:** `surface0` is the screen, `surface1` hover and the few cards left, `surface2` the selected row, count chips and plain buttons.
- **Muted text** is `foregroundMuted`, never lowered opacity, so contrast holds.

## Typography

The system font at Paseo's sizes: 20px semibold for a preview's title, 17px for the list heading, 14px for row titles and body, 13px for buttons, section titles and notes, 12px for sub-lines, times, meta and group titles. Inside a tab of the Streams screen row titles are 14px, 13px in the 360px pane beside the chat. Only two things are larger: the screen title (20px) and the Usage total (`hero-figure`, 48px weight 600). No heading repeats the name of the tab it sits in.

## Layout

Lists follow Paseo's sidebar: a left column 320px wide with a border on its right, rows with a 20px rounded initial, a title, one muted sub-line and a right-aligned time. The right pane is padded 22px by 32px. While Paseo's sidebar shows the Streams view, wide layouts leave the list out and the preview fills the screen; with nothing selected it shows "Pick a stream". On compact layouts the list fills the screen and a row opens its preview full screen with a back control. A stream's initial takes the accent or a neutral surface (`foregroundMuted`, `surface2`), never a status colour, so a healthy stream never reads as stopped or waiting. While a pane is open beside the chat and the full list would leave the chat under 480px, the list folds to a 56px column of initials (a `statusWarning` dot marks one that waits on you); the side buttons drop their names for their icons when the names do not fit, and the Inbox button carries its count. With no stream yet, the right pane (the list itself on compact layouts) shows a centred welcome: a 44px `surface2` square with the Waves icon, a 17px title, a two-line muted explanation, the filled **New stream** button and two example prompts as `surface1` cards that open New stream filled in.

A thread shown in place of the coordinator chat gets a slim 36px row above it with a `border` line under it: a plain **← Coordinator** button, the thread's title at 14px weight 600 on one line, its group mark and group name, its pull request number in 12px `foregroundMuted`, then plain **Mark resolved** (or **Reopen**) and **Open in workspace** buttons at the right. No filled button there: **Open** stays the preview's only one.

### Sidebar view

The Streams sidebar view sits in Paseo's sidebar, so it is quieter than the screen: hierarchy comes from size, brightness and indent, not boxes. A **Workspaces** back row (30px, 13px `foregroundMuted`) and a 1px `border` line sit above a **By stream | By status** toggle: a `surface1` track rounded 8px, the selected half `surface2` with 13px weight 500 `foreground` text. By stream is a tree: the stream name at 14px weight 600 in a 32px row, a 3px status bar under it whose segments are waiting (`statusWarning`), working (`accent`), ready and landing (`statusSuccess`) and idle (`foregroundMuted`), then, when open, a 1px `border` guide line, a Coordinator row with an `accent` Bot icon, 12px `foregroundMuted` group headers with a plain right-aligned count, and 30px thread rows at 13px. A thread's one leading mark states its group: a pulsing `statusWarning` dot for waiting, filled 8px dots for working, ready and idle, a merge icon for landing and a check for resolved. Its right side is 12px `foregroundMuted`: the pull request number, else the time since its last activity; on hover it becomes Mark resolved or Reopen. By status lists every stream's threads under 13px section headers with a 6px dot and a `surface2` count chip; idle and resolved share the bottom section, folded. Only waiting rows there take a second line (stream and age); the others show the stream name on the right. Hover is `surface1`, the selected row `surface2`: on the Streams screen, the stream or thread it shows; in a workspace tab, the active agent. No hover cards, no bordered chips, no colour beyond the theme's status tokens. The references are in `@docs/design-reference/sidebar/README.md`.

### Streams screen tabs

Every tab of the Streams screen and every pane beside the chat reads as an extension of the sidebar view: hierarchy from size and brightness, not boxes. The shared pieces live in `client/list-parts.tsx`; the decisions and references are in `@docs/design-reference/tabs/README.md`.

- **Section header:** a 13px weight 600 `foreground` title, a `surface2` count chip (11px `foregroundMuted`, rounded 4px, 5px each side) and, optionally, a 13px `foregroundMuted` text button at the right end (See all). Sections sit 24px apart; the first row starts 8px under its header.
- **Group header** inside a section: 12px weight 500 `foregroundMuted`, the count as a plain number at the right end, and the collapse chevron (Paseo's ChevronDown icon, turned) in the 12px mark column. Idle and Resolved start collapsed.
- **Row:** a 12px mark column, a one-line title that ends in "…", and one 12px `foregroundMuted` item at the right: the pull request number if there is one, else the time. 34px in a tab, 30px in the pane, rounded 7px, no dividers; hover `surface1`, selected `surface2`. Only a waiting thread takes a second 12px `foregroundMuted` line, its question. Rows that run over several lines (the inbox) are separated by 1px `border` lines instead. No bordered card around a row anywhere.
- **Marks** are the sidebar's: a pulsing `statusWarning` dot for waiting, 8px dots for working (`accent`), ready (`statusSuccess`) and idle (`foregroundMuted`), a 12px merge icon for landing, a 12px check for resolved and the 14px `accent` Bot for the coordinator. A thread that errored shows its mark in `statusDanger`. No hollow rings, no spinners, no mark that is only coloured text. Status colours mean state, never a data bar.
- **File row:** a 16px `foregroundMuted` icon by extension (FileText for md; Image for png, jpg, jpeg, gif, webp; Sheet for csv, tsv, xlsx; FileType for pdf; Folder for a folder; File otherwise), the file name and its time at the right. Artifacts lists "Made by threads" then "Added files"; Summary shows the three newest with See all. No preview cards.
- **Empty, unknown, loading:** empty is a 16px icon and one 13px `foregroundMuted` line at the top of the section, left-aligned. Unknown is a `foregroundMuted` "—" with a short reason, never 0. A refetch keeps what is shown; "Loading" appears only on first open.
- **Width:** a tab's body stops at 720px, left-aligned with the tab bar. The 360px pane has no padded box inside it: rows start 14px from its edges. The header's **Open** stays the one filled button; every button in a tab is a borderless 28px `surface2` button or a text button.
- **Summary:** a status line of three label-over-value items (12px `foregroundMuted` label, 20px weight 600 value: Needs reply in `statusWarning` when above 0, Working, Cost), the sidebar's 3px status bar and a "Last activity" line; then this stream's inbox (three rows, See all), one line of thread group counts, and the newest artifacts. No metric tiles.
- **Usage:** a "Total cost" label, the total in `hero-figure` and a 13px line of what it counts; then "By agent" rows ranked by cost, each with a 6px `foregroundMuted` bar rounded only at its end, no track, and the amount right-aligned in 13px tabular figures. No time chart, period picker or legend.
- **Settings:** one 720px column of Paseo settings sections (General, Instructions, Memory, Repositories, Advanced), each one card; Discard and Save appear in the section's header only while it differs from what is saved, and neither is filled.

## Shapes

Rows round at 7px, buttons and cards at 8px, the initial square at 5px, count chips at 4px.

## Components

- **Buttons:** one filled `accent` button per view (New stream on the list, Open on a preview, Restart or Reopen where that is the action). Everything else is a plain `surface2` button.
- **State marks:** Paseo's `WorkspaceRowBadge` with tone `warning` (Paused, Needs reply) or `danger` (Coordinator stopped). No hand-drawn pills.
- **Confirmations:** Paseo's `Modal`. A delete names what it removes and lists what it leaves; its button is `statusDanger` with `accentForeground` text.
- **Settings:** Paseo's `SettingsSection`, `SettingsCard`, `SettingsRow` and inputs.
- **Pick, don't type:** a setting chosen from a list (a stream's thread model, its repositories) shows what it holds in a row and opens a picker in a `Modal`. The picker's list scrolls inside a window-bounded area, and its buttons stay pinned below it (`client/pickers.tsx`). Text fields save through one Discard and Save changes pair per section, shown only while the section differs from what is saved; long text gets a multi-line box.

## Do's and Don'ts

- Do build tab lists from `client/list-parts.tsx` (section header, group header, row, file row) and the sidebar's marks instead of copying them.
- Do put every user-facing string in English and Korean in `client/i18n.ts`.
- Don't write colour literals such as `#fff`; use a theme token.
- Don't build card grids, dashed "add" cards or in-row confirmations that swap a row's text.
- Don't add a second filled button to a view.
