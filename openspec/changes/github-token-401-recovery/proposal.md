# Proposal

## Why

El 2026-12-02, `tagman github-release` falló dos veces seguidas con `GitHub release falló para el tag @fethabo/tagman@1.4.11: Bad credentials`. El token venía de `github_token` en `~/.npmrc` y había vencido. tagman no dijo de dónde sacó el token ni cómo corregirlo, y el login por navegador (device flow) solo se ofrece cuando no hay ningún token, así que la única salida era diagnosticar a mano y relanzar con otro token.

Además, el log de error de Octokit (`POST /repos/... - 401 with id ... in 635ms`) se imprime en medio del spinner, y con varios paquetes el mismo 401 se repite una vez por paquete.

## What Changes

- La resolución del token informa también su fuente: la variable `GITHUB_TOKEN` o `github_token` de un archivo `.npmrc` (con la ruta).
- Cuando la API de GitHub responde 401 al crear un GitHub Release, tagman deja de intentar los releases restantes con ese token y muestra un mensaje con la fuente del token y cómo corregirla.
- En modo interactivo, después de ese mensaje ofrece el login por navegador. Si el usuario acepta y el login funciona, reintenta los releases pendientes con el token nuevo, sin guardarlo.
- En modo no interactivo (`--yes`, sin TTY) solo se muestra el mensaje, sin prompt. Como hoy, un GitHub Release fallido no cambia el resultado del release.
- Aplica a los dos lugares que crean releases: el comando `tagman github-release` y el paso de GitHub Releases de `tagman release`.
- Octokit deja de imprimir sus logs de request; tagman reporta los errores con sus propios mensajes.

## Capabilities

### New Capabilities
- `github-token-recovery`: qué hace tagman cuando GitHub rechaza el token al crear releases (mensaje con la fuente, corte del loop, login y reintento).

### Modified Capabilities
<!-- ninguna: el comportamiento sin token (github-release-flow) y el push HTTPS (git-https-token-auth) no cambian -->

## Impact

- `src/core/token.ts`: función que devuelve token y fuente; `resolveGithubToken` sigue devolviendo solo el token para los demás llamadores.
- `src/integrations/github.ts`: Octokit sin logs propios; helper que crea una lista de releases con corte y recuperación ante 401.
- `src/commands/github-release.ts` y `src/commands/wizard/steps/execute.ts`: usan el helper.
- i18n (`types.ts`, `en.ts`, `es.ts`): mensaje de 401 por fuente y pregunta de login.
- `CLAUDE.md`: sección de token y GitHub Releases.
- Sin dependencias nuevas.
