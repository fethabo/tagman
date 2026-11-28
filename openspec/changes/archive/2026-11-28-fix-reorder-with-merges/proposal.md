# Proposal

## Why

El reorden de commits trailing (levantar los commits más nuevos que la selección por encima del commit de release) se rompe cuando el rango a levantar contiene un merge commit:

- El plan lista todos los commits de `base..HEAD`, incluidos los de la rama mergeada, pero `execute` resetea con `git reset --hard HEAD~N`, que retrocede solo por el primer padre. El reset va más atrás que la base, y el commit de release y sus tags se crean sobre un código que no incluye los commits seleccionados.
- Después, `git cherry-pick` de un merge falla sin `-m`. El rollback a `origHead` deshace todo, pero la única razón de que no se publique un tag sobre el código equivocado es que el cherry-pick falla.

Reproducido: con `base → docs(main) + f1,f2(rama) → merge`, el plan tiene 4 commits, `HEAD~4` cae dos commits antes de la base y el cherry-pick aborta en el merge.

## What Changes

- El wizard no ofrece "reordenar" cuando el rango a levantar contiene un merge commit. Muestra un aviso con el motivo, y siguen disponibles "agregar todos", "continuar sin ellos" y "volver".
- La graduación con commits deseleccionados (que usa el mismo mecanismo de reorden) se bloquea con un aviso cuando el rango contiene merges, igual que hoy se bloquea si hay commits pusheados.
- Antes del `reset --hard`, `execute` verifica que ningún commit del plan sea un merge. Si alguno lo es (por ejemplo, un draft o checkpoint guardado por una versión anterior), falla sin escribir nada.
- Sin cambios para historias lineales.

## Capabilities

### New Capabilities
- `trailing-commit-reorder`: cuándo se ofrece y cuándo se rechaza el reorden de commits trailing, y qué garantiza antes de modificar la historia.

### Modified Capabilities
<!-- ninguna -->

## Impact

- `src/git/index.ts`: helper para calcular los commits a levantar desde una base e informar si el rango contiene merges.
- `src/commands/wizard/steps/scan-and-select.ts`: los dos cálculos del lift (trailing y graduación) usan el helper y bloquean el reorden si hay merges.
- `src/commands/wizard/steps/execute.ts`: chequeo previo al `reset --hard`.
- i18n (`types.ts`, `en.ts`, `es.ts`): avisos nuevos.
- `CLAUDE.md`: sección "Trailing commit reorder".
