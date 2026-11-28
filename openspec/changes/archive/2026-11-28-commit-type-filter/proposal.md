# Proposal

## Why

En workspaces con mucho movimiento, las listas de selección de commits (las del paquete y las compartidas del workspace) se llenan de ruido: commits de `docs`, `chore`, `test` y, sobre todo, merges (`Merge pull request …`, `Merge branch …`). Hay que recorrer mucho para elegir lo importante (issue #69) y los merges terminan en el CHANGELOG sin aportar nada, porque los commits reales de la PR ya están listados (issue #63). En este repo, 24 de 173 commits son merges.

## What Changes

- Nueva sección de config `commits` con dos listas de tipos:
  - `exclude`: tipos que tagman saca de la lista **antes** de mostrarla y que nunca llegan al CHANGELOG ni al mensaje del tag. Aplica en modo interactivo y headless. Default `[]` (sin cambio de comportamiento).
  - `relevant`: tipos que muestra la vista "solo relevantes". Default `["feat", "fix", "perf"]`.
- Los tipos son el `type` convencional en minúsculas, más dos tokens especiales: `merge` (commit con más de un padre, sin importar el mensaje) y `other` (commit no convencional que no es merge).
- Un commit marcado como breaking (`type!:` o `BREAKING CHANGE`) nunca se excluye ni se oculta por tipo.
- Nueva tecla `[f]` en ambas listas de selección de commits: alterna entre "todos" y "solo relevantes". Es solo una vista:
  - los commits ocultos conservan su estado de selección y entran al release si estaban seleccionados;
  - el encabezado muestra cuántos commits están ocultos y cuántos de ellos están seleccionados;
  - `[a]` y `[n]` actúan solo sobre los commits visibles;
  - el estado del filtro se mantiene durante toda la corrida del wizard (no se guarda).
- El pseudo-commit de cascada (`chore: update dependency …`) siempre queda visible, aunque `chore` no sea relevante.
- Resuelve #69 y #63. `ignore-merge: true` del issue #63 se expresa como `"commits": { "exclude": ["merge"] }`.

## Capabilities

### New Capabilities
- `commit-filtering`: qué commits entran a las listas de selección según su tipo (exclusión por config) y cómo se filtra la vista durante la selección.

### Modified Capabilities
- `cascade-commit-visibility`: el pseudo-commit de cascada sigue visible cuando la vista "solo relevantes" está activa.

## Impact

- `src/config.ts`: nueva clave `commits` (`exclude`, `relevant`) en el schema `.strict()`.
- `src/git/index.ts`: las 4 funciones que listan commits marcan cuáles son merges; se unifica el filtro/mapeo duplicado.
- `src/core/commits.ts`: clasificación de un commit en tipo (`merge`, tipo convencional, `other`) y detección de breaking reutilizable.
- Nuevo `src/core/commit-filter.ts`: exclusión por config (función pura, testeable).
- `src/commands/wizard/steps/scan-and-select.ts`: aplica la exclusión tras cada búsqueda y pasa los tipos relevantes a `commitMultiSelect`.
- `src/commands/wizard/commit-multiselect.ts`: tecla `[f]`, contador de ocultos, `[a]`/`[n]` sobre visibles.
- i18n (`types.ts`, `en.ts`, `es.ts`): hint de `[f]`, contador y lista vacía.
- `README.md`: documentar `commits.exclude` y `commits.relevant`.
- Sin dependencias nuevas. Sin cambios en el JSON de salida ni en los códigos de salida.
