# Streams for Paseo

[English](README.md) | [한국어](README.ko.md) | **日本語** | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

1 つの会話で、ひとまとまりの作業を回します。[Claude Code の Projects](https://code.claude.com/docs/en/claude-projects) にヒントを得ています。コーディネーターのチャットがタスクごとにスレッドを開始し、すべてのスレッドがストリームの指示とメモリを共有し、概要ペインで、実行中のもの、あなたの対応待ちのもの、各スレッドが生み出したものを確認できます。

Streams は独立したプラグインで、Anthropic が作ったものでも、Anthropic と提携しているものでもありません。

![Streams](assets/cover.png)

## インストール

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

Paseo 0.19.1 以降と Claude プロバイダーが必要です。[OVERVIEW.ja.md](OVERVIEW.ja.md) で、画面、ストリームが保持するファイル、データの行き先を説明しています。

## 開発

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## サポート

このプラグインが役に立ったら、[コーヒーを一杯](https://ko-fi.com/riversound)おごっていただけるとうれしいです ☕ ありがとうございます！

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## ライセンス

MIT
