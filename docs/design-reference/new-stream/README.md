# New stream: one prompt, then edit the draft

The reference mock is [index.html](index.html) (styles in [shared.css](shared.css)). The built dialog is section "2. 한 화면에서 아래로 펼쳐지기" plus the shared failure state at the bottom ("공통: 초안이 실패했을 때"). The dialog it replaces is shown in [assets/new-stream.png](../../../assets/new-stream.png). The mock's colours are Paseo's dark theme values; the code uses `theme.colors` tokens only.

## Decisions

- **One prompt first.** The dialog opens on a single multiline input and **Draft**; nothing else asks for input until the user has said what the stream is for.
- **The prompt stays on top.** After Draft the input shrinks and the fields fill below it in the order of the old dialog (name, goal, repositories) plus instructions.
- **Rules fill at once.** Name from the first sentence (at most 40 characters, cut at a word), goal from the first sentence or two, repositories from the Paseo projects the prompt names as a whole word.
- **The AI draft replaces only untouched fields.** A field the user edited keeps the user's value through a later draft and through **↻ Draft again**.
- **No waiting on the draft.** While it is written, rule-filled fields show ✓ and the rest "Writing…"; **Create stream** works as soon as a name exists.
- **A repository the prompt does not name carries a reason.** The AI's short muted reason sits in the chip, so a wrong pick is removed at a glance; chips the prompt named carry none.
- **Instructions collapse to one row** ("Instructions · N lines") and expand to an editable input; they become the stream's `INSTRUCTIONS.md`.
- **The folder is a footer hint** ("Folder ~/Streams/<name>") with the existing **Change**.
- **Context stays one picker away:** "+ Files or folders" sits beside the repositories' "+".
- **A failed draft keeps the rule-filled values** and says so in one warning line with **↻ Try again**; the stream can still be created.
- **One filled button per step:** **Draft** first, **Create stream** after; ⌘↩ presses whichever is showing.
- **Avoided:** a two-step dialog that swaps screens, a single free-text draft document, hand-drawn colours.
