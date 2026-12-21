# Streams for Paseo

**English** | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

One conversation runs a stream of work. Inspired by [Projects in Claude Code](https://code.claude.com/docs/en/claude-projects): a coordinator chat starts a thread per task, every thread shares the stream's instructions and memory, and an Overview pane shows what is working, what waits on you and what each thread produced.

Streams is an independent plugin, not made by or affiliated with Anthropic.

![Streams](assets/cover.png)

## Install

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

Requires Paseo 0.19.1 or later with any enabled Paseo agent provider. [OVERVIEW.md](OVERVIEW.md) describes the screens, the files a stream keeps and what data goes where. See [docs/main-coordinator.md](docs/main-coordinator.md) for the three-bucket Thread Board and provider-neutral coordinator/thread model selection, and [CHANGELOG.md](CHANGELOG.md) for fork changes over upstream v0.6.0 (`8afb70d`).

## Develop

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## Support

If Streams for Paseo saves you time, you can [buy me a coffee](https://ko-fi.com/riversound) ☕ — it helps keep the project going. Thank you!

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## License

MIT
