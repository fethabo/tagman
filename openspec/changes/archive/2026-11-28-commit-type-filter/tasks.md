# Tasks

## 1. Clasificación de commits

- [x] 1.1 Extraer `isBreaking(message)` de `suggestBump` en `src/core/commits.ts` y hacer que `suggestBump` la use; verificar que `pnpm test` pasa sin tocar los tests existentes de `suggestBump`
- [x] 1.2 Agregar `commitType(commit)` en `src/core/commits.ts` (`merge` si `isMerge`, tipo convencional en minúsculas, si no `other`) con tests en `commits.test.ts` para los 4 escenarios de "Commit type classification"

## 2. Detección de merges en la capa git

- [x] 2.1 Agregar `isMerge: boolean` a `CommitInfo` y un helper interno que unifique el filtro `chore(release)`/`chore(pre-release)` y el mapeo de las 4 funciones de listado en `src/git/index.ts`; verificar con `pnpm typecheck` que todos los lugares que construyen `CommitInfo` (incluido el pseudo-commit `cascade` en `scan-and-select.ts`) compilan
- [x] 2.2 En cada función de listado, correr `git rev-list --merges` con el mismo rango y paths y marcar `isMerge`; agregar un test en `src/git/` con un repo temporal (mismo patrón que `tag-lookup.test.ts`) que crea un merge y verifica que solo ese commit tiene `isMerge: true`

## 3. Exclusión por config

- [x] 3.1 Agregar `commits: { exclude, relevant }` al schema de `src/config.ts` (objeto `.strict().optional()`, defaults `[]` y `["feat","fix","perf"]`); verificar con un test o `pnpm typecheck` que un config con `"commits": { "exclude": ["merge"] }` valida y que una clave desconocida dentro de `commits` falla
- [x] 3.2 Crear `src/core/commit-filter.ts` con `excludeCommits(commits, exclude)` (normaliza a minúsculas, nunca quita breaking) y `commit-filter.test.ts` que cubra los escenarios de "Excluded commit types" y "Breaking commits are never excluded"
- [x] 3.3 Aplicar `excludeCommits` en `scan-and-select.ts` tras cada búsqueda (commits del paquete, `extraCommits`, ciclo de graduación, extra-only y el re-fetch de graduación) antes de clasificar candidatos; verificar en un repo de prueba que con `"exclude": ["docs"]` un paquete con solo commits `docs` queda como sin commits, y que `tagman release --packages <pkg> --yes --dry-run --json` no lista el commit excluido
- [x] 3.4 Documentar `commits.exclude` en la tabla de config de `README.md`, con el ejemplo `"exclude": ["merge"]` que reemplaza al `ignore-merge` del issue #63; verificar que el ejemplo JSON del README valida contra el schema

## 4. Filtro de vista `[f]`

- [x] 4.1 Extraer la lógica de conjuntos del filtro a funciones puras (activar/desactivar: `value`, `hiddenSelected`, opciones visibles, cursor por hash, placeholder de lista vacía) con tests que cubran "Hidden commits keep their selection", "Bulk selection acts on visible commits" y el placeholder
- [x] 4.2 Integrar en `commitMultiSelect`: nuevo parámetro opcional `filter`, tecla `[f]` en el listener `key`, reasignación de `options`, unión `value ∪ hiddenSelected` al resolver, en el render de `submit` y en `validate`; sin `filter`, `[f]` no aparece. Verificar con `pnpm test` (incluido `prompts.test.ts`) y `pnpm typecheck`
- [x] 4.3 Agregar al render el contador de ocultos/seleccionados y el aviso de lista vacía; agregar las claves i18n en `types.ts`, `en.ts` y `es.ts` (hint de `[f]` en ambos estados, contador, lista vacía); verificar que `pnpm typecheck` falla si falta alguna clave en un locale
- [x] 4.4 Persistir el estado del filtro por corrida con una variable de módulo en `commit-multiselect.ts`; verificar a mano que activar `[f]` en un paquete lo deja activo en la lista del siguiente
- [x] 4.5 Pasar `filter` desde las 3 llamadas a `commitMultiSelect` en `scan-and-select.ts`, con `isRelevant` = tipo en `commits.relevant` o breaking o `value === "cascade"`; verificar a mano (`pnpm dev`) en ambas listas que `[f]` oculta `docs`/`chore`/`merge`, que el pseudo-commit de cascada sigue visible y que un commit oculto seleccionado aparece en el resumen al confirmar
- [x] 4.6 Documentar la tecla `[f]` y `commits.relevant` en `README.md` y en la sección "Navigation hints" de `CLAUDE.md`; verificar que la barra de hints descrita coincide con la que se ve en `pnpm dev`

## 5. Verificación integrada

- [x] 5.1 Correr un release interactivo de punta a punta en un repo de prueba con merges, `"exclude": ["merge"]` y el filtro activo: verificar que el CHANGELOG y el mensaje del tag no contienen merges, sí contienen los commits ocultos seleccionados, y que `pnpm test` y `pnpm typecheck` pasan

## Workflow follow-up

- Cerrar los issues #63 y #69 con referencia al PR.
- Abrir un issue aparte para el reorden de commits trailing con merges en el rango (`reset --hard HEAD~N` y `cherry-pick` sin `-m`).
- Archivar el cambio después de mergear.
