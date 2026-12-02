# Tasks

## 1. Checkpoint y decisión pura

- [x] 1.1 Sumar `headBeforeCommit?: string` a `Checkpoint` y cambiar `saveCheckpoint(step, state, opts?: { origHead?, headBeforeCommit? })`; actualizar los llamados existentes; verificar con `pnpm typecheck`
- [x] 1.2 Agregar `classifyReleaseCommit()` en `src/core/checkpoint.ts` (`missing` / `present` / `unexpected`, con y sin `headBeforeCommit`); verificar con `src/core/checkpoint.test.ts` cubriendo: HEAD = base → `missing`; padre = base y mensaje igual → `present`; mismo mensaje pero padre distinto → `unexpected`; sin hash y mensaje igual → `present`; sin hash y mensaje distinto → `missing`

## 2. Ejecución

- [x] 2.1 En `execute.ts`, guardar `headBeforeCommit` (con `getHeadHash()`) al llamar `saveCheckpoint("committing", …)`; verificar con `pnpm typecheck`
- [x] 2.2 Reemplazar el chequeo por mensaje: en release nuevo commitear siempre; en resume usar `classifyReleaseCommit` y fallar con `ReportedError` en `unexpected`; verificar con `pnpm typecheck`
- [x] 2.3 Antes del primer tag, verificar que el padre de HEAD es `headBeforeCommit` (si existe) y que el mensaje de HEAD es el esperado; si no, `ReportedError` sin crear tags; verificar con `pnpm typecheck`
- [x] 2.4 En release nuevo, antes de la confirmación final, consultar `tagExists` para cada tag planificado y lanzar `HeadlessError("tag-exists", …, 1, { tags })` si alguno existe; sumar `"tag-exists"` a `FailureReason`; verificar con `pnpm typecheck`

## 3. Rollback

- [x] 3.1 En `steps/checkpoint.ts`, usar `classifyReleaseCommit` para decidir el `resetLastCommit()` del rollback en fase `committing` (resetear solo en `present`); verificar con `pnpm typecheck`

## 4. Push

- [x] 4.1 Cambiar `pushRelease(token, tags)` para hacer `push origin <branch> refs/tags/<tag>...` sin `--follow-tags`, y pasarle `createdTags` desde los dos llamados de `execute.ts`; verificar con un test en `src/git/` sobre un repo temporal con un remoto bare local: un tag anotado viejo no pusheado queda fuera del remoto y el tag del release llega
- [x] 4.2 Convertir `pushFallback` en función (rama, tags) que muestre `git push origin <rama> refs/tags/<tag>...`; actualizar `types.ts`, `en.ts` y `es.ts`; verificar con `pnpm typecheck`

## 5. i18n de errores

- [x] 5.1 Agregar en `types.ts`, `en.ts` y `es.ts`: error de HEAD inesperado en resume, error de verificación antes de los tags, y error `tag-exists` con la lista de tags y cómo borrarlos (`git tag -d <tag>`); verificar con `pnpm typecheck`

## 6. Verificación end-to-end

- [x] 6.1 Reproducir el bug en un repo de prueba (monorepo con un paquete, release 0.1.0 y sin commits nuevos, release forzado con `--packages pkg --bump patch --yes`): se crea un commit nuevo, el tag apunta a él y `git status` queda limpio
- [x] 6.2 En el mismo repo, crear a mano el tag `pkg@0.1.2` y correr otro release patch: falla con `reason: "tag-exists"` (con `--json`), sin archivos modificados
- [x] 6.3 Simular un crash en fase `committing` (checkpoint con `headBeforeCommit` = HEAD, archivos escritos, HEAD = release anterior del mismo paquete): el resume crea el commit nuevo; el rollback restaura los archivos y deja intacto el commit anterior

## 7. Documentación y cierre

- [x] 7.1 Actualizar `CLAUDE.md`: sección "Checkpoint integration" (`headBeforeCommit`), "Push gate" (refs explícitas, sin `--follow-tags`), y lista de `reason` con `tag-exists`
- [x] 7.2 Correr `pnpm test`, `pnpm typecheck` y `pnpm build` en verde
