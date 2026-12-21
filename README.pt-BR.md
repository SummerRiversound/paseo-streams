# Streams for Paseo

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | **Português** | [Deutsch](README.de.md) | [Français](README.fr.md)

Uma conversa conduz um fluxo de trabalho. Inspirado nos [Projects no Claude Code](https://code.claude.com/docs/en/claude-projects): um chat do coordenador inicia uma thread para cada tarefa, todas as threads compartilham as instruções e a memória do fluxo, e um painel de visão geral mostra o que está em execução, o que aguarda você e o que cada thread produziu.

O Streams é um plugin independente, não feito pela Anthropic nem afiliado a ela.

![Streams](assets/cover.png)

## Instalação

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

Requer Paseo 0.19.1 ou posterior com o provedor Claude. O [OVERVIEW.pt-BR.md](OVERVIEW.pt-BR.md) descreve as telas, os arquivos que um fluxo mantém e quais dados vão para onde.

## Desenvolvimento

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## Apoio

Se este plugin economiza seu tempo, você pode [me pagar um café](https://ko-fi.com/riversound) ☕ Obrigado!

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## Licença

MIT
