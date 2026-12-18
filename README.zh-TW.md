# Streams for Paseo

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | **繁體中文** | [Español](README.es.md) | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

一段對話，帶動一條工作流。靈感來自 [Claude Code 的 Projects](https://code.claude.com/docs/en/claude-projects)：協調者聊天為每項任務啟動一個執行緒，每個執行緒共用工作流的指示和記憶，總覽窗格則顯示什麼正在進行、什麼在等你處理，以及每個執行緒產出了什麼。

Streams 是獨立的外掛，並非 Anthropic 所開發，也與 Anthropic 沒有關聯。

![Streams](assets/cover.png)

## 安裝

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

需要 Paseo 0.19.1 或更新版本，並使用 Claude 提供者。[OVERVIEW.zh-TW.md](OVERVIEW.zh-TW.md) 說明了各個畫面、工作流保存的檔案，以及資料會送到哪裡。

## 開發

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## 授權

MIT
