# Tasks

## 1. Lógica pura de identidad

- [x] 1.1 Crear `src/core/identity.ts` con `parseGitIdent(raw)` (`"t <t@t> 1796224302 -0300"` → `{ name: "t", email: "t@t" }`, `null` si no matchea) e `isPlaceholderEmail(email)` (vacío, sin `@`, o dominio sin punto); verificar con `src/core/identity.test.ts`: `t@t`, `root@localhost`, `""` y `sin-arroba` dan `true`; `x@gmail.com`, `nombre@empresa.gob.ar` y `123+u@users.noreply.github.com` dan `false`; nombres con espacios se parsean enteros

## 2. Helper de git

- [x] 2.1 Agregar `getGitIdentity()` en `src/git/index.ts`: corre `git var GIT_AUTHOR_IDENT` y `git var GIT_COMMITTER_IDENT` con la instancia compartida, parsea con `parseGitIdent` y devuelve `{ author, committer }` o `null` si alguno falla; verificar con un test en `src/git/` sobre un repo temporal que con `user.name`/`user.email` locales devuelve esa identidad, y que con `GIT_AUTHOR_EMAIL` en el entorno gana la variable

## 3. Error y i18n

- [x] 3.1 Sumar `"git-identity-unknown"` a `FailureReason` en `src/ui/mode.ts`; verificar con `pnpm typecheck`
- [x] 3.2 Agregar en `types.ts`, `en.ts` y `es.ts`: línea de identidad (`Commit y tags como: …` / `Commit and tags as: …`), línea de identidad de tags cuando difiere, aviso de identidad de prueba (con `git config --show-origin user.email`) y error de identidad desconocida (con `git config --global user.name/user.email`); verificar con `pnpm typecheck`

## 4. Ejecución

- [x] 4.1 En `executeRelease()` (`execute.ts`), después del return de `--dry-run` y antes de `if (!isRecovered)`: resolver la identidad, lanzar `HeadlessError("git-identity-unknown", …, 1)` si es `null`, mostrar la(s) línea(s) con `p.log.info` y el aviso con `p.log.warn` si `isPlaceholderEmail` da `true` para autor o committer; verificar con `pnpm typecheck`
- [x] 4.2 En un repo de prueba con `git config user.email t@t`: release interactivo muestra la línea y el aviso antes de "¿Ejecutar el release?" y termina normalmente; con `--yes --json` el aviso sale por stderr y stdout es solo el JSON de éxito
- [x] 4.3 En un repo de prueba sin identidad (`HOME` temporal, `GIT_CONFIG_NOSYSTEM=1`, sin `user.*` local, `user.useConfigOnly=true`): `--yes --json` devuelve `reason: "git-identity-unknown"` con exit 1 y `git status` sigue limpio; `--dry-run` termina con exit 0

## 5. Documentación y verificación

- [x] 5.1 Actualizar `CLAUDE.md`: sumar `git-identity-unknown` a la lista de `reason` del JSON y una nota sobre la identidad mostrada antes de ejecutar (sección de `tagman release`)
- [x] 5.2 Correr `pnpm test`, `pnpm typecheck` y `pnpm build` en verde
