# Tasks

## 1. Fuente del token

- [ ] 1.1 Agregar `TokenSource` y `resolveGithubTokenWithSource()` en `src/core/token.ts`; `resolveGithubToken()` la usa y devuelve solo el token; verificar con `pnpm typecheck` y un test que, con `GITHUB_TOKEN` definido, la fuente es `env`, y con un `.npmrc` temporal como `HOME`, es `npmrc` con esa ruta

## 2. Helper de creación con recuperación

- [ ] 2.1 Agregar `createGithubReleases(requests, auth, deps)` en `src/integrations/github.ts` con el corte en el primer 401, `relogin`, reintento desde el request que falló y sin segundo login; verificar con `src/integrations/github.test.ts` (deps falsas, sin red): 401 en el primero de 3 → una sola llamada con ese token; 422 en el primero → se intenta el segundo; login aceptado → se crean todos con el token nuevo; login rechazado → nada más; 401 con el token del login → corta sin segundo `relogin`
- [ ] 2.2 Pasar `log` no-op al `Octokit` de `createGithubRelease` y del lookup de logins de `src/core/updater.ts`; verificar con `pnpm typecheck`

## 3. i18n

- [ ] 3.1 Agregar en `types.ts`, `en.ts` y `es.ts` el mensaje de 401 por fuente (`env`, `npmrc` con ruta, login) y la pregunta de login tras el 401; verificar con `pnpm typecheck`

## 4. Llamadores

- [ ] 4.1 `src/commands/github-release.ts`: resolver con fuente y usar `createGithubReleases`, con `relogin` que en modo interactivo pregunta y llama `interactiveGithubLogin()` (deteniendo y reanudando el spinner) y en no interactivo devuelve `null`; verificar con `pnpm typecheck`
- [ ] 4.2 `execute.ts`, paso de GitHub Releases: armar los `ReleaseRequest` (respetando los paquetes sin tag y los pre-release omitidos), usar `createGithubReleases` y actualizar `ghToken` con el token devuelto; `relogin` solo si `!yes` y el modo es interactivo; verificar con `pnpm typecheck`

## 5. Verificación

- [ ] 5.1 Con un `HOME` temporal cuyo `.npmrc` tiene `github_token=invalido`, correr `tagman github-release` interactivo sobre un tag: aparece un solo mensaje de 401 con la ruta del `.npmrc`, sin la línea de log de Octokit, y se ofrece el login (rechazarlo → 0 releases)
- [ ] 5.2 Actualizar `CLAUDE.md` (sección de token y GitHub Releases); correr `pnpm test`, `pnpm typecheck` y `pnpm build` en verde
