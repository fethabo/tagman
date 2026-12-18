# Design

## Context

Hoy `.github/workflows/` tiene solo `publish.yml`: un job que hace checkout, `pnpm install`, build y `npm publish --provenance` vía Trusted Publisher (OIDC). Las actions están fijadas por SHA, el repo exige SHA (`sha_pinning_required: true`) y Dependabot actualiza `github-actions`. El ruleset `main-branch` exige PR (0 aprobaciones, bypass de admin), pero no exige checks. `package.json` ya limita los scripts de build de dependencias con `pnpm.onlyBuiltDependencies`. Motivación: ver proposal.md. Requisitos: `specs/continuous-integration/spec.md` y `specs/ci-workflow-security/spec.md`.

## Goals / Non-Goals

**Goals:**
- CI que falle por motivos distinguibles: código (test/build), dependencias (audit) y seguridad de workflows (zizmor), en checks separados.
- Que el job con `id-token: write` no ejecute código de terceros más allá de las actions fijadas.

**Non-Goals:**
- Matriz de versiones de Node (solo 24, la misma que publica) y declarar `engines`.
- Fijar la versión exacta de pnpm (`version: 9`): sigue como follow-up.
- Dependabot para el ecosistema npm.
- Environment protegido para Trusted Publisher.

## Decisions

### D1. `ci.yml` con tres jobs independientes
- `test`: matriz `os: [ubuntu-latest, windows-latest]`, `fail-fast: false`. Pasos: checkout (`persist-credentials: false`), pnpm, Node 24, `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
- `audit`: Ubuntu, `pnpm audit --prod --audit-level moderate`. No necesita `install`: audita el lockfile.
- `zizmor`: `zizmorcore/zizmor-action` fijada por SHA.
- Triggers: `pull_request` (a `main`) y `push` (a `main`). `permissions: {}` a nivel workflow y `contents: read` en cada job. `concurrency` por ref con `cancel-in-progress` solo en PRs.
- Alternativa descartada: un solo job secuencial. Un advisory nuevo pondría en rojo el "test" sin que el código haya cambiado, y la causa quedaría escondida en el log.

### D2. El glob de tests lo expande Node, no el shell
`"test": "tsx --test \"src/**/*.test.ts\""`. Las comillas dobles escapadas funcionan en `sh` y en `cmd.exe`: el patrón llega literal a `node --test`, que soporta globs (Node ≥ 21) y entiende `**` recursivo en todos los sistemas operativos.
- Alternativa descartada: `shopt -s globstar` o un script de Node que liste los archivos. Lo primero no existe en Windows; lo segundo agrega un archivo para algo que Node ya hace.

### D3. `publish.yml` se separa en `build` → `publish` mediante un tarball
- `build` (`contents: read`): checkout, pnpm, Node, `pnpm install --frozen-lockfile`, `pnpm run build` y `npm pack`. Sube el `.tgz` con `actions/upload-artifact`, con retención de 1 día.
- `publish` (`id-token: write` y nada más; `needs: build`): `setup-node` (npm ≥ 11.5.1 y `registry-url`), `actions/download-artifact`, la validación de Trusted Publisher leyendo `package.json` **del tarball** (`tar -xzOf … package/package.json`) y `npm publish <tgz> --provenance --access public`.
- Sin checkout en `publish`: no hay código del repo ni `node_modules` en ese job.
- Límite reconocido: un script de instalación malicioso todavía puede alterar el tarball dentro de `build`. Lo que se elimina es que pueda **pedir el token OIDC**, es decir, publicar otra versión, otro contenido fuera de este flujo o en otro momento. `onlyBuiltDependencies` ya reduce qué dependencias ejecutan scripts.
- Alternativa descartada: `pnpm install --ignore-scripts` en el mismo job. Rompe dependencias con binarios nativos (esbuild vía tsup) y no aísla el token.

### D4. Sin caché en publish
`package-manager-cache: false` en los dos `setup-node` de `publish.yml` (hallazgo `cache-poisoning` de zizmor). En `ci.yml` la caché queda activa: no publica nada, y las cachés de un PR quedan aisladas a su ref.

### D5. zizmor con versión fija y sin Advanced Security
Inputs de la action: `version: <exacta>` (el default `latest` descargaría una herramienta sin fijar) y `advanced-security: false` (los hallazgos se ven en el log y fallan el job sin pedir `security-events: write`). `online-audits` queda activo con el `GITHUB_TOKEN` de solo lectura. La versión se toma de la que se use para limpiar localmente (`pipx run zizmor`), así el resultado local y el de CI coinciden.

### D6. `semver` a `^7.8.6` en un commit propio
Es un cambio de dependencia de producción, así que va como commit `fix(deps)`: el wizard de tagman lo ofrece en el próximo release, separado de los commits `ci` y `test` del mismo PR, que no generan bump.

### D7. Checks requeridos en el ruleset, después del primer run verde
Los nombres de los checks (`test (ubuntu-latest)`, `test (windows-latest)`, `audit`, `zizmor`) solo se pueden elegir en el ruleset después de que corrieron una vez. Se agregan a mano, después de ver el PR en verde.

## Risks / Trade-offs

- [Los tests nunca corrieron en Windows: rutas, CRLF y git en el runner pueden romperlos] → si el primer run falla en Windows, se pausa y se decide entre arreglarlo en este change o abrir uno aparte. Nunca con `continue-on-error`, que dejaría un check verde falso.
- [`commit-view-filter.test.ts` nunca corrió en Linux y podría fallar] → se corre localmente en la tarea 1.1, antes de abrir el PR.
- [El check `audit` es requerido: un advisory nuevo bloquea todos los PRs hasta corregirlo] → trade-off aceptado: es lo que exige `dependency-security`. El PR que corrige pasa, porque audita su propio lockfile.
- [`npm publish` de un tarball con `--provenance` no se ejercitó todavía con Trusted Publisher] → smoke test post-merge con una versión ya publicada: valida build, artifact, OIDC y la validación de Trusted Publisher, y falla por "cannot publish over". **No** valida la firma de provenance: npm rechaza la versión repetida antes de firmar (run 50358316235, sin "Signed provenance" en el log). La provenance con tarball se confirma en el primer release real, verificando el badge en npmjs.com; por eso este change se archiva recién después de ese release.
- [La simulación local no reproducía el runner: dos fallas del smoke test (`--pack-destination` no crea la carpeta, #90; npm lee `pkg/x.tgz` como atajo de GitHub `owner/repo`, #91)] → simular cada paso con el comando exacto, desde el mismo directorio de trabajo y partiendo del mismo estado que el runner.
- [Actions nuevas (`upload-artifact`, `download-artifact`, `zizmor-action`) amplían la superficie] → fijadas por SHA, cubiertas por Dependabot y auditadas por zizmor.

## Migration Plan

1. PR con los commits separados (`fix(deps)`, `test`, `ci`) y el change.
2. Verificar los cuatro checks en verde en el PR, Windows incluido.
3. Merge.
4. Agregar los checks requeridos al ruleset `main-branch` (manual).
5. Smoke test de `publish.yml` con `workflow_dispatch` (versión ya publicada).

Rollback: revertir el commit de `publish.yml` vuelve al job único. `ci.yml` se puede borrar sin efectos laterales, pero antes hay que quitar los checks requeridos del ruleset.
