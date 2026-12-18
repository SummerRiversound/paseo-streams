# Streams sidebar view

The sidebar view combines a quiet tree with a clear type hierarchy, a thin status bar under each stream, and a **By stream | By status** toggle whose second half lists every stream's threads by state.

## Decisions

- Type hierarchy 14 / 13 / 12: stream name, thread title, meta and group headers.
- Filled marks instead of hollow rings: one leading mark per thread states its group.
- A 3px status bar under each stream instead of cards or chips.
- The status view sits behind a toggle instead of reordering the shared groups, which stay in the Threads tab's order.
- Theme tokens only, no colour literals.
- No hover cards. No second line on a row, except waiting rows in the status view.

## References

| Reference | Take | Avoid |
| --- | --- | --- |
| Tree Sidebar for Paseo (Paseo plugin) | The 1px vertical guide line and the compact collapsed summary | Per-worktree colour bars and bordered chips |
| Sidebar+ group by status (Paseo plugin) | Status section headers as colour dot, name and right count chip | A metadata line on every row |
| Linear app sidebar | Hierarchy by size, brightness and indentation; small neutral count chips | Brand purple |
| Cursor 3 Agents window ([blog](https://cursor.com/blog/cursor-3), [forum](https://forum.cursor.com/t/cursor-3-agents-window/156509)) | A leading status mark and a right-aligned time, calm spacing | Grey dots that mix idle and done |
| [Conductor 0.44](https://www.conductor.build/changelog/0.44.0-new-sidebar-rebuilt-composer-codex-checkpoints) | One leading mark whose colour states the status | The hover popover card and its 8-colour palette |
| [OpenAI Codex app](https://openai.com/index/introducing-the-codex-app/) | The relative time column and quiet indentation | |
