# Proposal

## Why

El repo no tiene CI: los PRs (incluidos los que abre Dependabot desde `harden-publish-workflow`) se mergean sin que corra typecheck, test ni build, y una regresión recién aparece al publicar. Al medir la línea base aparecieron tres problemas que hoy pasan desapercibidos:

- `pnpm test` en Linux no corre `src/commands/wizard/commit-view-filter.test.ts`: `sh` expande `src/**/*.test.ts` sin globstar, como `src/*/*.test.ts`.
- `pnpm audit --prod` reporta GHSA-rfgr-cjwv-66j6 (ReDoS en `semver` `>=7.0.0 <7.8.6`, moderate), y `package.json` declara `semver: ^7.7.4`. Esto viola la spec `dependency-security`.
- zizmor marca `cache-poisoning` (high) en `publish.yml`, porque `setup-node` v5 activa la caché de pnpm por defecto en un workflow que publica.

Además, en `publish.yml` el mismo job que tiene `id-token: write` corre `pnpm install`, y con él los scripts de las dependencias.

## What Changes

- Nuevo workflow `ci.yml` (en `pull_request` y en `push` a `main`):
  - typecheck, test y build en Ubuntu y Windows (Node 24, `--frozen-lockfile`);
  - `pnpm audit --prod` en un job aparte;
  - zizmor sobre `.github/` en un job aparte.
  - Todas sus actions van fijadas por SHA y los permisos se declaran por job.
- `publish.yml` se separa en dos jobs:
  - `build`, sin permisos especiales: instala, compila, empaqueta con `npm pack` y sube el tarball como artifact;
  - `publish`, con `id-token: write`: no hace checkout ni instala dependencias, solo descarga el tarball y publica.
- `publish.yml` desactiva la caché del gestor de paquetes en `setup-node`.
- El script `test` pasa el glob entre comillas, para que lo expanda Node y corra el mismo conjunto de tests en todos los sistemas operativos.
- `semver` pasa a `^7.8.6` en `package.json` y el lockfile.
- Manual (configuración del repo): agregar los checks del CI como requeridos en el ruleset `main-branch`.

## Capabilities

### New Capabilities
- `continuous-integration`: qué verifica el repositorio automáticamente sobre cada PR y cada push a `main`, y en qué entornos.

### Modified Capabilities
- `ci-workflow-security`: se agregan requisitos. El job que obtiene el token OIDC no ejecuta código de dependencias; los workflows pasan el análisis estático de seguridad; los workflows de publicación no usan caché. Hoy esta capability vive en el change `harden-publish-workflow`, todavía sin archivar: hay que archivar ese change antes que este.

## Impact

- `.github/workflows/ci.yml` (nuevo), `.github/workflows/publish.yml` (reestructurado; el nombre del archivo no cambia porque Trusted Publisher lo referencia).
- `package.json` (script `test`, rango de `semver`) y `pnpm-lock.yaml`.
- Un test más corre en Linux. Si falla, hay que arreglarlo en este change.
- El ruleset `main-branch` gana checks requeridos: un PR con CI en rojo no se puede mergear (salvo bypass de admin).
- Con el `--prod` incluido, el cambio de `semver` llega a quienes instalan tagman: el commit `fix(deps)` entra en el próximo release.
