# Streams screen tabs

Every tab of the Streams screen (Summary, Inbox, Threads, Artifacts, Usage, Settings) and every pane beside the chat is a quiet list that reads as an extension of the Streams sidebar view (`@docs/design-reference/sidebar/README.md`). The shared pieces are in `client/list-parts.tsx`.

## Decisions

- Type scale 14 / 13 / 12, as in the sidebar: row titles 14px (13px in the 360px pane), buttons, section titles and notes 13px, times, meta and group titles 12px. Only the screen title (20px) and the Usage total (48px weight 600, the `hero-figure` token) are larger. No heading repeats its tab's name.
- One section header: 13px weight 600 title, a `surface2` count chip, an optional text button at the right (See all). 24px between sections, 8px down to the first row.
- Group headers inside a section: 12px weight 500 `foregroundMuted`, a plain count at the right, the collapse chevron in the mark column.
- One row: a 12px mark column, a one-line title, one 12px `foregroundMuted` item at the right (pull request number, else time). 34px in a tab, 30px in the pane, rounded 7px, hover `surface1`, selected `surface2`, no dividers and no bordered cards. Rows of several lines (the inbox) use 1px `border` dividers.
- The sidebar's marks, and only those: filled dots, the pulsing waiting dot, the merge icon, the check, the coordinator's Bot. No hollow rings or spinners. Status colours mean state, never a data bar.
- Files as rows with an icon by extension instead of preview cards.
- Empty is an icon and one muted line; unknown is "—" with a reason, never 0; a refetch keeps what is shown.
- A tab's body stops at 720px, left-aligned with the tab bar. The pane has no padded box inside it. The header's Open stays the one filled button.
- Usage is one total and a ranked bar list, because the data is one cumulative cost per agent: no time chart, period picker or legend.

## References

| Reference | Take | Avoid |
| --- | --- | --- |
| Vercel AI Gateway usage table (https://vercel.com/docs/ai-gateway) | A ranked list with the amount right-aligned in tabular figures | Columns the data does not have |
| Vercel usage graphs | One large total above the breakdown | A time chart without time-series data |
| Linear settings (https://linear.app/changelog) | One narrow column, quiet section titles, controls ending at one right edge | Brand colour |
| Claude Projects settings | Instructions and memory as plain text areas with a character count | Bordered boxes around every field |
