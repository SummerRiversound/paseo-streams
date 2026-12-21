# Streams for Paseo

[English](README.md) | **한국어** | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

대화 하나가 일의 흐름 하나를 이끕니다. [Claude Code의 Projects](https://code.claude.com/docs/en/claude-projects)에서 영감을 얻었습니다. 코디네이터 채팅이 작업마다 스레드를 시작하고, 모든 스레드가 스트림의 지침과 메모리를 공유하며, 개요 창에서 지금 작업 중인 것, 내 응답을 기다리는 것, 각 스레드가 만든 결과를 볼 수 있습니다.

Streams는 독립 플러그인이며 Anthropic이 만들지 않았고 Anthropic과 관련이 없습니다.

![Streams](assets/cover.png)

## 설치

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

Claude provider가 있는 Paseo 0.19.1 이상이 필요합니다. 화면, 스트림이 보관하는 파일, 데이터가 어디로 가는지는 [OVERVIEW.ko.md](OVERVIEW.ko.md)에 있습니다.

## 개발

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## 후원

이 플러그인이 도움이 됐다면 [커피 한 잔](https://ko-fi.com/riversound)으로 응원해 주실 수 있어요 ☕ 고맙습니다!

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## 라이선스

MIT
