# Design

## Context

Las listas de commits salen de 4 funciones de `src/git/index.ts` (`getCommitsForPath`, `getUnreleasedCommitsForPath`, `getUnreleasedRepoCommits`, `getRepoCommitsSince`). Las 4 repiten el mismo filtro escrito a mano (`chore(release):`, `chore(pre-release):`) y el mismo mapeo a `CommitInfo`. Ninguna sabe si un commit es merge: el formato por defecto de `simple-git` no trae los padres.

`commitMultiSelect` (`src/commands/wizard/commit-multiselect.ts`) extiende `MultiSelectPrompt` de `@clack/core`. Maneja las teclas en un listener de `key` y dibuja con `p.limitOptions` sobre `allOptions`. `[a]` hoy asigna `value = commitValues` (todos).

El reorden de commits trailing calcula los commits a levantar con un `git log` crudo propio (`scan-and-select.ts`, `computedLiftCommits`), sin pasar por estas listas. Por eso excluir commits de las listas no cambia qué se levanta en un reorden.

## Goals / Non-Goals

**Goals:**
- Exclusión por tipo en la capa de datos, como función pura y testeable.
- Filtro de vista en el prompt sin romper el cursor, la selección ni las teclas actuales.

**Non-Goals:**
- Flags de CLI para `exclude` o `relevant`: el config cubre headless. Se puede agregar después sin cambiar los specs.
- Corregir el reorden cuando hay merges en el rango a levantar (`reset --hard HEAD~N` cuenta commits de la rama mergeada y `cherry-pick` de un merge necesita `-m`). Es un bug previo, va aparte.
- Agrupar el CHANGELOG por tipo.

## Decisions

### 1. Detectar merges con `git rev-list --merges`, no por mensaje
Cada función de listado corre además `git rev-list --merges <mismo rango y paths>` y marca `isMerge: true` en los hashes que aparezcan. `CommitInfo` gana `isMerge?: boolean`: es opcional porque `CommitInfo` se persiste en checkpoints y drafts, y los guardados antes de este cambio no lo tienen (se leen como "no merge").

`conventional-commits-parser` no reconoce el header `type!:` (devuelve `type: null`), así que `commitType()` cae a una regex propia para ese caso antes de devolver `other`.

- *Alternativa: regex sobre `Merge branch|Merge pull request`.* No detecta `Merge remote-tracking branch` ni mensajes editados. Descartada.
- *Alternativa: formato propio de `git.log` con `%P`.* Cambia el parseo de `simple-git` del que dependen `message`, `body` y `date`. Más riesgo por un solo campo.
- Costo: un proceso `git` extra por listado. Los listados ya corren una vez por paquete, es aceptable.

### 2. Unificar las 4 funciones en un helper interno
`toCommitInfos(log, mergeSet)` aplica el filtro de `chore(release)`/`chore(pre-release)` y el mapeo. Así `isMerge` se agrega en un solo lugar.

### 3. La exclusión vive en `src/core/commit-filter.ts`, fuera de la capa git
`excludeCommits(commits, exclude)` es una función pura que se llama en `scan-and-select.ts` justo después de cada búsqueda. La capa git queda sin dependencia del config y los tests no necesitan un repo.

- *Alternativa: pasar `exclude` a las funciones de git.* Mezcla política con acceso a datos y obliga a tests con repo real. Descartada.

### 4. Clasificación y breaking en `src/core/commits.ts`
- `commitType(commit): string`: `merge` si `isMerge`; si no, `parseCommitMessage(...).type` en minúsculas; si no, `other`.
- `isBreaking(message): boolean`: se extrae la detección que hoy está dentro de `suggestBump` y `suggestBump` la reutiliza. El comportamiento de `suggestBump` no cambia (lo cubren los tests existentes).

`excludeCommits` y el filtro de vista usan las mismas dos funciones, así que exclusión y vista nunca difieren en qué es breaking.

### 5. Config
```ts
commits: z.object({
  exclude: z.array(z.string()).default([]),
  relevant: z.array(z.string()).default(["feat", "fix", "perf"]),
}).strict().optional()
```
Los valores se pasan a minúsculas al usarlos. Un tipo desconocido no es error: simplemente no matchea. El acceso usa `config.commits?.exclude ?? []` para que `DEFAULTS` no cambie.

### 6. Filtro de vista: reemplazar `options` del prompt
`commitMultiSelect` recibe un nuevo parámetro `filter?: { isRelevant: (value) => boolean }`. Si falta (llamadas existentes), `[f]` no se muestra.

Verificado en `@clack/core` 1.1.0 (`dist/index.mjs`): `MultiSelectPrompt.options` es un campo público que se lee en cada tecla (`this.options[this.cursor]`), así que se puede reasignar. El core además registra sus propias teclas `a` (alterna todos) e `i` (invierte), que corren **antes** que el listener de tagman y operan sobre `this.options`.

**Modelo: la selección oculta vive fuera del prompt.** `commitMultiSelect` guarda un `hiddenSelected: Set<string>`.

Al presionar `[f]` para activar:
1. `hiddenSelected = value ∩ ocultos`; `value = value − ocultos`.
2. `options = visibles`; el cursor vuelve al hash que tenía si sigue visible, si no al índice 0.

Al presionar `[f]` para desactivar: `value = value ∪ hiddenSelected`, `hiddenSelected = ∅`, `options = allOptions`, mismo manejo del cursor.

Con este modelo, `prompt.value` contiene solo selecciones visibles, y entonces `[a]`, `[n]` y la `i` del core actúan solo sobre lo visible sin lógica extra (`[a]` sigue reasignando `value = visibles` como hoy). Al resolver el prompt, el resultado es `value ∪ hiddenSelected`. El render de `submit`, el contador y `validate` (cuando `allowEmpty` es falso) usan esa misma unión.

- *Alternativa: mantener todo en `value` y corregir `[a]`/`[n]` a mano.* No funciona: el `toggleAll` y el `toggleInvert` del core ya sobrescribieron `value` con solo los visibles cuando corre el listener de tagman, y la selección oculta se pierde.

**Lista visible vacía.** `toggleValue` del core hace `this.options[this.cursor].value` sin chequear, así que `space` con `options = []` tira excepción, y el listener propio no puede cancelar el evento `cursor` del core. Se usa una opción placeholder `{ value: "__tagman_empty__", disabled: true }` (el `x()` del core no mueve el cursor si todas están deshabilitadas). El render la dibuja como el aviso de lista vacía, y el placeholder se quita de `value` en cada tecla y al resolver.

### 7. Estado del filtro por corrida
Una variable de módulo en `commit-multiselect.ts` (`let relevantOnly = false`) que lee y escribe cada llamada. Vive lo que vive el proceso, que es una corrida. No va a la config ni al draft.

- *Alternativa: pasarla por `scan-and-select` como estado del wizard.* Más explícita pero toca todas las firmas por un booleano de UI. Si se agrega un test que corra dos wizards en el mismo proceso, se agrega un `resetCommitFilter()`.

### 8. Pseudo-commit de cascada
Tiene `hash: "cascade"` y no sale de git, así que `excludeCommits` nunca lo ve. Para la vista, `isRelevant` devuelve `true` para `value === "cascade"`.

## Risks / Trade-offs

- [Un usuario excluye un tipo y pierde commits del CHANGELOG sin darse cuenta] → el default de `exclude` es `[]`, los breaking nunca se excluyen y el README lo documenta con un ejemplo.
- [Commits ocultos y seleccionados entran al release sin que el usuario los vea] → contador de ocultos/seleccionados en el encabezado mientras el filtro está activo. El resumen al confirmar ya lista todo lo elegido.
- [El trailing detection usa `pkgInfo.commits` ya sin excluidos] → un commit excluido más nuevo que la selección no dispara el aviso de trailing. Es el mismo comportamiento que hoy tienen los `chore(release)` filtrados, y el reorden sigue calculando lo que levanta con `git log` crudo, así que no se pierde código.
- [Proceso `git rev-list` extra por listado] → costo bajo; se mide en un workspace grande al probar.
- [El filtro depende de internals de `@clack/core` 1.1.0 (campo `options`, teclas `a`/`i` del core, `toggleValue` sin chequeo)] → los tests del filtro cubren la lógica de conjuntos como función pura; un upgrade de `@clack/core` requiere probar `[f]` a mano. Mismo riesgo que ya asume `commit-multiselect.ts` con `(prompt as any)`.

## Migration Plan

Sin migración. Sin `commits` en el config, nada cambia. Quien quería `ignore-merge: true` (#63) configura `"commits": { "exclude": ["merge"] }`.
