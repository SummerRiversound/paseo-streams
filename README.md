# Streams for Paseo

One conversation runs a stream of work. Inspired by [Projects in Claude Code](https://code.claude.com/docs/en/claude-projects): a coordinator chat starts a thread per task, every thread shares the stream's instructions and memory, and an Overview pane shows what is working, what waits on you and what each thread produced.

Streams is an independent plugin, not made by or affiliated with Anthropic.

![Streams](assets/cover.png)

## Install

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

Requires Paseo 0.19.1 or later with the Claude provider. [OVERVIEW.md](OVERVIEW.md) describes the screens, the files a stream keeps and what data goes where.

## Develop

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## License

MIT
