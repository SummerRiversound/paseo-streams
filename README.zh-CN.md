# Streams for Paseo

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | **简体中文** | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

一个对话，带动一整条工作流。灵感来自 [Claude Code 中的 Projects](https://code.claude.com/docs/en/claude-projects)：协调者聊天为每项任务启动一个线程，每个线程共享任务流的指令和记忆，概览面板则显示哪些在工作、哪些在等你，以及每个线程产出了什么。

Streams 是一个独立的插件，不是 Anthropic 制作的，也与 Anthropic 无关。

![Streams](assets/cover.png)

## 安装

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

需要 Paseo 0.19.1 或更高版本，并带有 Claude provider。[OVERVIEW.zh-CN.md](OVERVIEW.zh-CN.md) 介绍了各个界面、任务流保存的文件，以及数据流向哪里。

## 开发

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## 支持

如果这个插件帮你节省了时间，可以[请我喝杯咖啡](https://ko-fi.com/riversound) ☕ 谢谢！

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## 许可证

MIT
