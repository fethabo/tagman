# Tasks

## 1. Helpers de git

- [x] 1.1 Agregar `getLiftCommits(base)` y `findMergeCommits(hashes)` en `src/git/index.ts`; verificar con un test en `src/git/` sobre un repo temporal que, con un merge en el rango, `hasMerges` es `true` y `findMergeCommits` devuelve solo el merge, y que con historia lineal `hasMerges` es `false` y los hashes salen en orden cronológico

## 2. Wizard

- [x] 2.1 Usar `getLiftCommits` en la detección de trailing de `scan-and-select.ts`: si `hasMerges`, no ofrecer "reordenar", mostrar el aviso nuevo y preseleccionar "agregar todos"; verificar con `pnpm typecheck` y, en un repo de prueba con un merge en el rango, que la pregunta no ofrece reordenar
- [x] 2.2 Usar `getLiftCommits` en el camino de graduación: si `hasMerges`, mostrar el aviso de graduación bloqueada y volver a la selección de commits; verificar con `pnpm typecheck`
- [x] 2.3 Agregar las claves i18n de los dos avisos en `types.ts`, `en.ts` y `es.ts`; verificar con `pnpm typecheck`

## 3. Ejecución

- [x] 3.1 En `execute.ts`, antes del `reset --hard`, llamar a `findMergeCommits(dedupedLift)` y fallar con `ReportedError` y un mensaje i18n si hay alguno; verificar en un repo de prueba que un plan con merge no mueve HEAD ni crea tags

## 4. Documentación y verificación

- [x] 4.1 Actualizar la sección "Trailing commit reorder" de `CLAUDE.md`; verificar que describe el bloqueo con merges
- [x] 4.2 Correr un release interactivo en un repo de prueba con un merge en el rango: la pregunta de trailing no ofrece reordenar, "agregar todos" termina el release y el tag apunta a un commit que contiene los commits seleccionados; `pnpm test`, `pnpm typecheck` y `pnpm build` en verde
