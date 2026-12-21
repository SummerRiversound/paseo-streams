# Streams for Paseo

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | **繁體中文** | [Español](README.es.md) | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

一段對話，帶動一條任務流。靈感來自 [Claude Code 的 Projects](https://code.claude.com/docs/en/claude-projects)：協調者聊天為每項任務啟動一個執行緒，每個執行緒共用任務流的指示和記憶，總覽窗格則顯示什麼正在進行、什麼在等你處理，以及每個執行緒產出了什麼。

Streams 是獨立的外掛，並非 Anthropic 所開發，也與 Anthropic 沒有關聯。

![Streams](assets/cover.png)

## 安裝

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

需要 Paseo 0.19.1 或更新版本，並使用 Claude 提供者。[OVERVIEW.zh-TW.md](OVERVIEW.zh-TW.md) 說明了各個畫面、任務流保存的檔案，以及資料會送到哪裡。

## 開發

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## 支持

如果這個外掛幫你節省了時間，可以[請我喝杯咖啡](https://ko-fi.com/riversound) ☕ 謝謝！

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## 授權

MIT
