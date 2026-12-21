# Streams for Paseo

[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | **Español** | [Português](README.pt-BR.md) | [Deutsch](README.de.md) | [Français](README.fr.md)

Una conversación dirige un flujo de trabajo. Inspirado en [Projects in Claude Code](https://code.claude.com/docs/en/claude-projects): un chat de coordinador inicia un hilo por tarea, todos los hilos comparten las instrucciones y la memoria del flujo, y un panel de Vista general muestra qué está en ejecución, qué espera tu respuesta y qué produjo cada hilo.

Streams es un plugin independiente, no hecho por Anthropic ni afiliado a ella.

![Streams](assets/cover.png)

## Instalación

```bash
paseo plugin add git:SummerRiversound/paseo-streams
```

Requiere Paseo 0.19.1 o posterior con el proveedor Claude. [OVERVIEW.es.md](OVERVIEW.es.md) describe las pantallas, los archivos que guarda un flujo y a dónde van los datos.

## Desarrollo

```bash
npm ci
npm run typecheck
npm test
paseo plugin install "$PWD"
```

## Apoyo

Si este plugin te ahorra tiempo, puedes [invitarme a un café](https://ko-fi.com/riversound) ☕ ¡Gracias!

<a href="https://ko-fi.com/riversound"><img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Support me on Ko-fi" height="36"></a>

## Licencia

MIT
