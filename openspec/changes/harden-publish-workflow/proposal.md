# Proposal

## Why

`.github/workflows/publish.yml` referencia sus actions por tag mayor (`actions/checkout@v5`, `pnpm/action-setup@v4`, `actions/setup-node@v5`). Un tag es mutable: si la cuenta del maintainer de una action se compromete, el tag puede moverse a código malicioso (caso `tj-actions/changed-files`, marzo 2025) y la próxima corrida lo ejecuta sin ningún cambio en este repo.

En tagman el impacto es mayor que una fuga de secretos: el job tiene `id-token: write` para npm Trusted Publishing con `--provenance`. Código ajeno ejecutado en ese job puede publicar un `@fethabo/tagman` alterado **con provenance válida** que apunta a este repo, y tagman corre con permisos de commit, tag y push en los repos de quienes lo usan. Referencia: https://www.stephane-robert.info/en/docs/github-actions/security/pin-by-sha/

## What Changes

- Fijar las tres actions de `publish.yml` al SHA completo (40 caracteres) del commit, con la versión exacta como comentario (`# vX.Y.Z`).
- Agregar `.github/dependabot.yml` para el ecosistema `github-actions` (semanal, con `cooldown` de 7 días y prefijo de commit `ci`), para que los SHAs fijados reciban actualizaciones revisables en lugar de quedar congelados.
- Reducir permisos: `permissions: {}` a nivel workflow (el job `publish` conserva solo `id-token: write` y `contents: read`) y `persist-credentials: false` en `actions/checkout`.
- Configuración del repo (manual, fuera de git): activar "Require actions to be pinned to a full-length commit SHA" en `fethabo/tagman` (hoy `sha_pinning_required: false`), para que un tag no pueda volver a entrar.

Follow-ups detectados, **fuera de alcance** de este change:
- Separar build y publish en dos jobs, para que `pnpm install` (scripts de lifecycle de dependencias) no corra con `id-token: write`.
- Fijar la versión exacta de pnpm (`version: 9` es flotante; `package.json` no declara `packageManager`).
- Restringir el disparo del publish (environment protegido en Trusted Publisher / `workflow_dispatch` desde cualquier rama).
- Análisis estático de workflows (`zizmor`) en CI.

## Capabilities

### New Capabilities
- `ci-workflow-security`: garantías de seguridad de supply chain de los workflows de GitHub Actions del repo: referencias inmutables a actions, permisos mínimos del token, credenciales no persistidas y actualización automatizada de las referencias fijadas.

### Modified Capabilities
<!-- Ninguna: `dependency-security` cubre las dependencias npm de producción, no los workflows de CI. -->

## Impact

- Archivos: `.github/workflows/publish.yml` (modificado), `.github/dependabot.yml` (nuevo).
- Configuración del repositorio en GitHub: política de Actions (`sha_pinning_required`).
- Sin cambios en `src/`, en la CLI publicada ni en su comportamiento.
- El nombre del archivo `publish.yml` no cambia: Trusted Publisher en npm lo referencia.
- Aparecerán PRs periódicos de Dependabot sobre `.github/workflows/`.
