# Streams for Paseo

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | **Français**

Une seule conversation pilote un flux de travail. Inspiré de [Projects in Claude Code](https://code.claude.com/docs/en/claude-projects) : un chat de coordinateur démarre un fil par tâche, chaque fil partage les instructions et la mémoire du flux, et un volet Vue d’ensemble montre ce qui est en cours, ce qui attend votre réponse et ce que chaque fil a produit.

Streams est un plugin indépendant, qui n’est ni créé par Anthropic ni affilié à Anthropic.

![Streams](assets/cover.png)

## Installation

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

Nécessite Paseo 0.19.1 ou version ultérieure avec le fournisseur Claude. [OVERVIEW.fr.md](OVERVIEW.fr.md) décrit les écrans, les fichiers que garde un flux et où vont les données.

## Développement

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## Soutien

Si ce plugin vous fait gagner du temps, vous pouvez [m'offrir un café](https://ko-fi.com/riversound) ☕ Merci !

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## Licence

MIT
