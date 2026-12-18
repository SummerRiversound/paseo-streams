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
rounded:
  avatar: 5px
  row: 7px
  control: 8px
spacing:
  row-padding: 8px
  pane-x: 32px
  pane-y: 22px
  list-width: 320px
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
  metric-tile:
    backgroundColor: "{colors.dark.surface1}"
    textColor: "{colors.dark.foreground}"
    rounded: "{rounded.control}"
    padding: 12px
---

## Overview

Streams is a Paseo plugin, so it has no brand of its own: every screen should look like a Paseo screen that happens to be about streams. It takes its colours from Paseo's theme, its controls from `@getpaseo/plugin/client/ui`, and its list shapes from Paseo's sidebar. The Streams screen is the reference for how this looks: see `@docs/design-reference/streams-list/README.md` and its mock `@docs/design-reference/streams-list/split.html`. The New stream dialog follows `@docs/design-reference/new-stream/README.md`.

## Colors

The hex values here are Paseo's dark theme, for reading the mock only. Code never writes a colour literal: it reads `theme.colors` (`surface0`, `surface1`, `surface2`, `border`, `foreground`, `foregroundMuted`, `accent`, `accentForeground`, `statusSuccess`, `statusWarning`, `statusDanger`), so the light theme and user themes work unchanged.

- **Primary (accent):** the one filled button of a view.
- **Warning:** something waits on the user (Needs reply, Paused).
- **Danger:** something stopped, and destructive confirms.
- **Surfaces:** `surface0` is the screen, `surface1` cards and tiles, `surface2` the selected row and plain buttons.
- **Muted text** is `foregroundMuted`, never lowered opacity, so contrast holds.

## Typography

The system font at Paseo's sizes: 20px semibold for a preview's title, 17px for the list heading, 14px for row titles and body, 13px for buttons and notes, 12px for sub-lines and times.

## Layout

Lists follow Paseo's sidebar: a left column 320px wide with a border on its right, rows with a 20px rounded initial, a title, one muted sub-line and a right-aligned time. The right pane is padded 22px by 32px. While Paseo's sidebar shows the Streams view, wide layouts leave the list out and the preview fills the screen; with nothing selected it shows "Pick a stream". On compact layouts the list fills the screen and a row opens its preview full screen with a back control. A stream's initial takes the accent or a neutral surface (`foregroundMuted`, `surface2`), never a status colour, so a healthy stream never reads as stopped or waiting. While a pane is open beside the chat and the full list would leave the chat under 480px, the list folds to a 56px column of initials (a `statusWarning` dot marks one that waits on you); the side buttons drop their names for their icons when the names do not fit, and the Inbox button carries its count. With no stream yet, the right pane (the list itself on compact layouts) shows a centred welcome: a 44px `surface2` square with the Waves icon, a 17px title, a two-line muted explanation, the filled **New stream** button and two example prompts as `surface1` cards that open New stream filled in.

A thread shown in place of the coordinator chat gets a slim 36px row above it with a `border` line under it: a plain **← Coordinator** button, the thread's title at 14px weight 600 on one line, its group mark and group name, its pull request number in 12px `foregroundMuted`, then plain **Mark resolved** (or **Reopen**) and **Open in workspace** buttons at the right. No filled button there: **Open** stays the preview's only one.

### Sidebar view

The Streams sidebar view sits in Paseo's sidebar, so it is quieter than the screen: hierarchy comes from size, brightness and indent, not boxes. A **Workspaces** back row (30px, 13px `foregroundMuted`) and a 1px `border` line sit above a **By stream | By status** toggle: a `surface1` track rounded 8px, the selected half `surface2` with 13px weight 500 `foreground` text. By stream is a tree: the stream name at 14px weight 600 in a 32px row, a 3px status bar under it whose segments are waiting (`statusWarning`), working (`accent`), ready and landing (`statusSuccess`) and idle (`foregroundMuted`), then, when open, a 1px `border` guide line, a Coordinator row with an `accent` Bot icon, 12px `foregroundMuted` group headers with a plain right-aligned count, and 30px thread rows at 13px. A thread's one leading mark states its group: a pulsing `statusWarning` dot for waiting, filled 8px dots for working, ready and idle, a merge icon for landing and a check for resolved. Its right side is 12px `foregroundMuted`: the pull request number, else the time since its last activity; on hover it becomes Mark resolved or Reopen. By status lists every stream's threads under 13px section headers with a 6px dot and a `surface2` count chip; idle and resolved share the bottom section, folded. Only waiting rows there take a second line (stream and age); the others show the stream name on the right. Hover is `surface1`, the selected row `surface2`: on the Streams screen, the stream or thread it shows; in a workspace tab, the active agent. No hover cards, no bordered chips, no colour beyond the theme's status tokens. The references are in `@docs/design-reference/sidebar/README.md`.

## Shapes

Rows round at 7px, buttons, tiles and cards at 8px, the initial square at 5px.

## Components

- **Buttons:** one filled `accent` button per view (New stream on the list, Open on a preview, Restart or Reopen where that is the action). Everything else is a plain `surface2` button.
- **State marks:** Paseo's `WorkspaceRowBadge` with tone `warning` (Paused, Needs reply) or `danger` (Coordinator stopped). No hand-drawn pills.
- **Confirmations:** Paseo's `Modal`. A delete names what it removes and lists what it leaves; its button is `statusDanger` with `accentForeground` text.
- **Settings:** Paseo's `SettingsSection`, `SettingsCard`, `SettingsRow` and inputs.
- **Pick, don't type:** a setting chosen from a list (a stream's thread model, its repositories) shows what it holds in a row or as chips and opens a picker in a `Modal`. The picker's list scrolls inside a window-bounded area, and its buttons stay pinned below it (`client/pickers.tsx`). Text fields save through one Discard and Save changes pair per section, shown only while the section differs from what is saved; long text gets a multi-line box.

## Do's and Don'ts

- Do reuse the Overview pane's pieces (thread groups, artifact cards) instead of copying them.
- Do put every user-facing string in English and Korean in `client/i18n.ts`.
- Don't write colour literals such as `#fff`; use a theme token.
- Don't build card grids, dashed "add" cards or in-row confirmations that swap a row's text.
- Don't add a second filled button to a view.
