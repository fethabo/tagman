# Tasks

> Regla del proyecto: tras implementar se verifica con `pnpm typecheck`; `pnpm test`, `pnpm build` y las pruebas manuales las ejecuta el dueño, no el agente.

## 1. Dependencias

- [x] 1.1 En `package.json` subir `simple-git` a `^4.3.0`, `zod` a `^4.6.6`, `yaml` a `^2.8.3` y `fast-glob` a la última 3.x; verificar con `pnpm install` que `pnpm-lock.yaml` resuelve `simple-git@4.3.x` y `@simple-git/argv-parser@3.1.3`
- [x] 1.2 Verificar en el lockfile que `picomatch` (rama 2.x, vía `micromatch`) resuelve `>=2.3.2`; si no, actualizar `fast-glob`/`micromatch` hasta que lo haga, sin usar `overrides`
- [x] 1.3 Ejecutar `pnpm audit --prod` y verificar que no reporta moderate, high ni critical; documentar en `design.md` cualquier excepción que quede

## 2. Adaptación a simple-git 4

- [x] 2.1 Revisar cada llamada a `raw/tag/push/fetch/log/reset/add/commit` en `src/git/index.ts` y en `src/commands/wizard/steps/execute.ts`; verificar que ninguna usa opciones largas abreviadas (anotar el resultado de la revisión en un comentario del PR)
- [x] 2.2 Crear un helper puro que construya el entorno de red: copia de `process.env` sin claves guardadas (`GIT_*`, `EDITOR`, `VISUAL`, `PAGER`, `SSH_ASKPASS`, `PREFIX`, sin distinguir mayúsculas) más las variables propias; verificar con un test unitario (`src/git/network-env.test.ts`) que descarta cada clase guardada y conserva `PATH` y `HOME`
- [x] 2.3 Reescribir `networkGit()` para usar ese helper, `allowEnvironment` (`GIT_TERMINAL_PROMPT`, `GIT_SSH_COMMAND`, `GIT_CONFIG_COUNT`, `GIT_CONFIG_KEY_0`, `GIT_CONFIG_VALUE_0`) y `allowConfig: ["http.extraHeader"]`; verificar con `pnpm typecheck`
- [x] 2.4 Agregar `allowEnvironment` de identidad (`GIT_AUTHOR_*`, `GIT_COMMITTER_*`) a la instancia compartida `git`; verificar con `pnpm typecheck`
- [x] 2.5 Actualizar el comentario de `networkGit()` y `tokenAuthEnv()` para explicar el filtrado de v4 y por qué cada clave está permitida; verificar que `CLAUDE.md` (sección Remote sync check y HTTPS token auth) refleja el nuevo mecanismo

## 3. Tests del comportamiento

- [x] 3.1 Test sobre un repo temporal real: con `EDITOR` y `GIT_ASKPASS` definidos, `fetch` contra un remoto local por ruta de archivo se completa (escenario "Entorno con EDITOR definido"); el dueño ejecuta `pnpm test` y pasa
- [x] 3.2 Test: con un `GIT_SSH_COMMAND` ambiental distinto, la instancia de red usa el de tagman y no el ambiental (escenario "GIT_ASKPASS o GIT_SSH_COMMAND propios"); el dueño ejecuta `pnpm test` y pasa
- [x] 3.3 Test: sin `user.name`/`user.email` en el repo y con `GIT_AUTHOR_*`/`GIT_COMMITTER_*` definidos, `createReleaseCommit` y `createAnnotatedTag` crean el commit y el tag con esa identidad (escenario "Release headless con identidad por entorno"); el dueño ejecuta `pnpm test` y pasa
- [x] 3.4 Test: la inyección `tokenAuthEnv` con un token falso no lanza error de guarda de entorno ni de configuración al ejecutar una operación de red, y ninguna salida contiene el token; el dueño ejecuta `pnpm test` y pasa
- [x] 3.5 Test: una clave de configuración distinta de `http.extraHeader` inyectada por entorno es rechazada (escenario "Solo se permite la cabecera de autorización"); el dueño ejecuta `pnpm test` y pasa
- [x] 3.6 Confirmar con la suite existente (`lift-commits`, `merge-detection`, `tag-lookup`) que sigue pasando con `simple-git@4`; el dueño ejecuta `pnpm test`

## 4. Verificación integrada y release

- [ ] 4.1 Prueba manual del dueño: `tagman release --dry-run`, un release real con push por SSH y otro por HTTPS con token, en un shell con `EDITOR` y `GIT_*` definidos; sin errores de `allowEnvironment` ni warnings `SIMPLE_GIT_UNLISTED_CONFIG`
- [x] 4.2 Verificado con `tagman release --dry-run --yes --json` bajo `EDITOR` y `GIT_ASKPASS` definidos: exit 0, stdout es solo el documento JSON y no hay errores de guarda ni warnings `SIMPLE_GIT_UNLISTED_CONFIG`
- [x] 4.3 `CHANGELOG.md` y la versión los genera el propio flujo de release de tagman (commits `chore(release)`): no se editan a mano; verificar que el siguiente `tagman release` propone `1.4.12` con los commits de este change
- [ ] 4.4 Tras publicar, el dueño revisa el reporte de Socket para `1.4.12`: las CVE críticas y altas desaparecen; anotar en el PR qué alertas quedan (Acceso Shell, typosquat, "potencial") y cuáles se marcan como falso positivo

## Workflow follow-up

- Decidir si se elimina `package-lock.json` (el repo declara pnpm y versiona ambos lockfiles); si se elimina, hacerlo en un commit aparte.
- Archivar el change tras la revisión y verificar que las specs `dependency-security`, `remote-access-resilience` y `git-https-token-auth` quedan actualizadas.
