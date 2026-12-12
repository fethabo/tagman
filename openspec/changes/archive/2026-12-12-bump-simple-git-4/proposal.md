# Proposal

## Why

Socket.dev marca `@fethabo/tagman@1.4.11` con 2 CVE críticas y 2 altas. Todas vienen de `simple-git@3.36.0` (la última 3.x) y de su dependencia `@simple-git/argv-parser@1.1.1`; ninguna tiene fix en la rama 3.x (los parches están en `simple-git >= 4.0.1`). Como `tsup` no empaqueta las dependencias, cada instalación de tagman hereda ese árbol vulnerable. Además `zod`, `yaml` y `picomatch` (vía `fast-glob`) tienen advisories ya corregidos dentro de sus rangos, pero el lockfile y los mínimos declarados siguen apuntando a versiones afectadas.

## What Changes

- **BREAKING (interno):** subir `simple-git` de `^3.33.0` a `^4.3.0`. v4 quita el default export, bloquea opciones git abreviadas y filtra el entorno de los procesos hijo: descarta o rechaza las variables `GIT_*`, `EDITOR`, `VISUAL`, `PAGER`, `SSH_ASKPASS` y `PREFIX` salvo que se declaren en `allowEnvironment`.
- Adaptar `src/git/index.ts` a ese filtrado:
  - `networkGit()` deja de hacer `...process.env` a ciegas (con `EDITOR`/`GIT_*` ambientales v4 rechaza la tarea) y declara `allowEnvironment` / `allowConfig` para lo que tagman inyecta a propósito (`GIT_TERMINAL_PROMPT`, `GIT_SSH_COMMAND`, `GIT_CONFIG_COUNT/KEY_0/VALUE_0`, `http.extraHeader`).
  - La instancia compartida `git` permite explícitamente las variables de identidad (`GIT_AUTHOR_*`, `GIT_COMMITTER_*`), para que `git commit` y `git tag -a` sigan funcionando en CI/headless que dependen de ellas.
- Subir los mínimos declarados: `zod ^4.6.6`, `yaml ^2.8.3`, `fast-glob` a la última 3.x y regenerar `pnpm-lock.yaml` para que `picomatch` resuelva `>=2.3.2`.
- Documentar que las alertas de typosquat (`string-width`, `wrap-ansi`, `json-bigint-string`) son falsos positivos de dependencias transitivas legítimas de `@clack/*` y `@octokit/*`: sin cambio de código.
- Publicar `1.4.12` y re-verificar el escaneo en Socket.

## Capabilities

### New Capabilities
- `dependency-security`: línea base de seguridad de dependencias de producción: los rangos mínimos declarados no incluyen versiones con advisories conocidos y el árbol resuelto pasa `pnpm audit --prod` sin hallazgos moderate o superiores.

### Modified Capabilities
- `remote-access-resilience`: las operaciones git de red siguen sin prompts interactivos y con timeout aunque el entorno ambiental del usuario contenga variables que `simple-git@4` considera protegidas (`EDITOR`, `GIT_*`, etc.).
- `git-https-token-auth`: la inyección efímera del token por entorno (`GIT_CONFIG_*` → `http.extraHeader`) debe seguir funcionando bajo el filtrado de entorno y de configuración de `simple-git@4`, sin persistir ni exponer el token.

## Impact

- **Código:** `src/git/index.ts` (construcción de `simpleGit` y `networkGit`); revisión de los argumentos de `raw/tag/push/log` por si alguno usa opciones abreviadas (hoy todos parecen largos o cortos válidos).
- **Dependencias:** `package.json`, `pnpm-lock.yaml`. `package-lock.json` también existe en el repo: decidir si se mantiene o se elimina (ver design).
- **Release:** nueva versión patch `1.4.12`; entrada en `CHANGELOG.md`.
- **Riesgo principal:** regresión silenciosa en entornos con `GIT_*`/`EDITOR` ambientales (CI, agentes). Mitigado con allowlists explícitas y tests que simulen ese entorno.
- **Fuera de alcance:** alertas "Acceso Shell" (inherente a `simple-git`) y "Vulnerabilidad potencial" sin detalle: se revisan en Socket tras publicar.
