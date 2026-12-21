# Streams for Paseo

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Português](README.pt-BR.md) | **Deutsch** | [Français](README.fr.md)

Eine Unterhaltung steuert einen Strom von Arbeit. Inspiriert von [Projects in Claude Code](https://code.claude.com/docs/en/claude-projects): Ein Koordinator-Chat startet für jede Aufgabe einen Thread, jeder Thread teilt die Anweisungen und das Memory des Streams, und ein Übersichtsbereich zeigt, was in Arbeit ist, was auf dich wartet und was jeder Thread erzeugt hat.

Streams ist ein unabhängiges Plugin, weder von Anthropic noch mit Anthropic verbunden.

![Streams](assets/cover.png)

## Installation

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

Erfordert Paseo 0.19.1 oder neuer mit dem Claude-Provider. [OVERVIEW.de.md](OVERVIEW.de.md) beschreibt die Ansichten, die Dateien, die ein Stream führt, und welche Daten wohin gehen.

## Entwicklung

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## Unterstützung

Wenn dir dieses Plugin Zeit spart, kannst du mir [einen Kaffee spendieren](https://ko-fi.com/riversound) ☕ Danke!

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## Lizenz

MIT
