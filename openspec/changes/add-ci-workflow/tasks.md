# Tasks

## 1. Arreglos de línea base

- [x] 1.1 Cambiar el script `test` de `package.json` a `tsx --test \"src/**/*.test.ts\"` (design.md D2); verificar que `pnpm test` reporta 18 archivos, incluido `commit-view-filter.test.ts`, y que pasan todos
- [x] 1.2 Subir `semver` a `^7.8.6` en `package.json` y el lockfile (D6); verificar `pnpm audit --prod --audit-level moderate` sin hallazgos y `pnpm typecheck`, `pnpm test` y `pnpm build` en verde

## 2. Separar build y publish

- [x] 2.1 Resolver SHA y tag exacto de `actions/upload-artifact` y `actions/download-artifact` (última release, mismo método que harden-publish-workflow D1); verificar que cada tag resuelve al SHA fijado
- [x] 2.2 Reestructurar `.github/workflows/publish.yml` en los jobs `build` y `publish` según D3, con `package-manager-cache: false` en ambos `setup-node` (D4) y `permissions` mínimos por job; verificar que `publish` no tiene checkout ni `pnpm`, que el archivo parsea y que se sigue llamando `publish.yml`
- [x] 2.3 Simular localmente el tramo build → publish: `pnpm build && npm pack`, y correr sobre el `.tgz` el mismo comando `tar -xzOf` que usa la validación; verificar que devuelve `@fethabo/tagman`, y con `npm publish <tgz> --dry-run` que el tarball contiene lo mismo que hoy

## 3. Workflow de CI

- [x] 3.1 Resolver SHA y tag exacto de `zizmorcore/zizmor-action` y elegir la versión exacta de zizmor (D5); verificar como en 2.1
- [x] 3.2 Crear `.github/workflows/ci.yml` con los jobs `test` (matriz Ubuntu/Windows, `fail-fast: false`), `audit` y `zizmor` según D1/D5; verificar que parsea y que todas las líneas `uses:` cumplen `@<sha40> # vX.Y.Z`
- [x] 3.3 Correr zizmor localmente (`pipx run zizmor==<versión de 3.1> .github/`) y corregir hallazgos; verificar 0 hallazgos sin suprimir en `ci.yml`, `publish.yml` y `dependabot.yml`

## 4. Integración

- [x] 4.1 Commitear por separado (`fix(deps)` semver, `test` glob, `ci` workflows + change), pushear la rama y abrir el PR; verificar que los cuatro checks (`test (ubuntu-latest)`, `test (windows-latest)`, `audit`, `zizmor`) pasan. Si Windows falla, pausar y decidir con el usuario (design.md, Risks)
- [x] 4.2 (Manual, usuario) Después del merge, agregar los cuatro checks como requeridos en el ruleset `main-branch`; verificar con `gh api repos/fethabo/tagman/rulesets/<id>` que aparece la regla `required_status_checks` con esos contextos
- [x] 4.3 Smoke test de `publish.yml`: con `npm view @fethabo/tagman version` igual a la versión de `package.json` en `main`, correr `gh workflow run publish.yml`; verificar que `build` pasa, que `publish` pasa la validación y que falla solo por "cannot publish over the previously published versions"

## Workflow follow-up

- Archivar `harden-publish-workflow` antes que este change: este change agrega requisitos a la capability `ci-workflow-security`, que ese change crea.
- Archivar este change después de un publish real con la estructura build → publish.
- Pendiente aparte: la misma solución (pin por SHA, permisos, Dependabot, CI) en `animated-ui`.
