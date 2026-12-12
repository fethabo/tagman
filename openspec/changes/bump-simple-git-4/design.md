# Design

## Context

`simple-git` se usa solo desde `src/git/index.ts` (más tres tests que crean repos reales). Hay dos instancias:

- `git` (compartida): `simpleGit({ timeout: { block } })`, para operaciones locales (`log`, `tag`, `commit`, `reset`, `raw`).
- `networkGit()` (efímera): agrega `.env({ ...process.env, GIT_TERMINAL_PROMPT, GIT_SSH_COMMAND, ...GIT_CONFIG_* })` para `fetch`/`push`.

`simple-git@4.3.0` (verificado leyendo su `dist` y `@simple-git/argv-parser@3.1.3`) cambia tres cosas que nos tocan:

1. **Guarda de entorno.** Toda variable que empiece con `git_` o sea `EDITOR`, `VISUAL`, `PAGER`, `SSH_ASKPASS` o `PREFIX` es "guardada". Si viene del entorno ambiental se **elimina en silencio**. Si la pasamos por `.env()` y no está en `allowEnvironment`, la tarea **se rechaza** con error `allowEnvironment`.
2. **Escaneo de entorno y config.** Variables como `GIT_SSH_COMMAND` y `GIT_CONFIG_COUNT` se tratan como vulnerabilidades salvo que estén en `allowEnvironment`; las claves inyectadas por `GIT_CONFIG_KEY_n` se evalúan como si fueran `-c`. Una clave fuera de `allowConfig` emite solo un warning de proceso (`SIMPLE_GIT_UNLISTED_CONFIG`), pero con `strict: true` se rechaza.
3. **Opciones abreviadas bloqueadas.** Un `--conf` por `--config` lanza `GitConfigurationError`. Las opciones largas completas y los flags cortos no se ven afectados.

Los 3 hechos que importan sobre uso actual:

- `networkGit()` hoy hace `...process.env`: con `EDITOR`, `GIT_ASKPASS` o cualquier `GIT_*` ambiental, v4 lo rechazaría. Un `EDITOR` definido es lo más común en máquinas de desarrollo.
- La instancia `git` no usa `.env()`: sus variables guardadas ambientales se descartan. El caso crítico es `GIT_AUTHOR_*` / `GIT_COMMITTER_*`, que CI y agentes usan para dar identidad a `commit` y `tag -a`.
- Todos los argumentos actuales de `raw`/`tag`/`push`/`fetch` son opciones largas completas (`--tags`, `--quiet`, `--no-tags`, `--merges`, `--count`, `--no-walk`, `--format`, `--sort`, `--follow-tags`) o flags cortos (`-l`, `-d`).

El motivo del change (CVEs en 3.x) está en `proposal.md`.

## Goals / Non-Goals

**Goals:**
- Resolver `simple-git >= 4.3.0` y `@simple-git/argv-parser >= 3.1.3` sin cambiar el comportamiento observable de tagman.
- Declarar de forma explícita y mínima lo que tagman necesita del entorno y de la configuración de git, en vez de depender de la herencia de `process.env`.
- Dejar `pnpm audit --prod` limpio.

**Non-Goals:**
- No habilitar `unsafe.recommended` ni `strict: true` (el propio `simple-git` indica que `strict` será default en la próxima major; se evalúa en otro change).
- No migrar a otra librería git ni quitar `simple-git`.
- No tocar las alertas "Acceso Shell", typosquat ni "Vulnerabilidad potencial" más allá de documentarlas.

## Decisions

### D1. Allowlists explícitas en lugar de `unsafe.*`
Usar `allowEnvironment` y `allowConfig` (API vigente desde 4.1) y evitar los flags `unsafe.allowUnsafeSshCommand` / `allowUnsafeConfigEnvCount`.
- *Por qué:* un flag `unsafe.*` habilita una categoría completa (por ejemplo, cualquier `GIT_SSH`, `core.sshCommand`); la allowlist habilita solo nombres exactos.
- *Alternativa:* `unsafe.allowUnsafeSshCommand`. Descartada por amplia y marcada como deprecada en la propia doc.
- *Excepción posible:* `GIT_CONFIG_COUNT` se mapea a la categoría `allowUnsafeConfigEnvCount`. Si la allowlist por nombre no basta al probarlo, habilitar solo ese flag y documentarlo aquí.

### D2. `networkGit()` construye el entorno sin variables guardadas ambientales
Construir el entorno base copiando `process.env` y **descartando** las claves guardadas (`GIT_*`, `EDITOR`, `VISUAL`, `PAGER`, `SSH_ASKPASS`, `PREFIX`), para luego agregar las propias (`GIT_TERMINAL_PROMPT`, `GIT_SSH_COMMAND`, y `GIT_CONFIG_*` cuando hay token). Declarar `allowEnvironment` con exactamente esas claves y `allowConfig: ["http.extraHeader"]`.
- *Por qué:* replica lo que v4 haría por defecto con el entorno ambiental (descartarlo) pero evita el rechazo, y mantiene `PATH`, `HOME`, `SSH_AUTH_SOCK`, proxies, etc.
- *Efecto aceptado:* un `GIT_SSH_COMMAND`/`GIT_ASKPASS` propio del usuario no se hereda en operaciones de red. Ya ocurría con `GIT_SSH_COMMAND` (lo pisamos) y es el comportamiento seguro por defecto de v4.
- *Alternativa:* `allowEnvironment` con todo el entorno ambiental. Descartada: reintroduce la superficie que v4 cierra.
- La lista de claves guardadas se define en un solo helper con test, para no duplicar la regla en cada llamada.

### D3. La instancia compartida permite solo variables de identidad
`simpleGit({ timeout, allowEnvironment: ["GIT_AUTHOR_NAME","GIT_AUTHOR_EMAIL","GIT_AUTHOR_DATE","GIT_COMMITTER_NAME","GIT_COMMITTER_EMAIL","GIT_COMMITTER_DATE"] })`.
- *Por qué:* si no, en CI sin `user.name` en el repo, `commit` y `tag -a` fallarían con "Please tell me who you are". Estas variables no están en el mapa de categorías peligrosas, así que son seguras de permitir.
- *No se permite:* `GIT_DIR`, `GIT_WORK_TREE`, `GIT_EXEC_PATH`, `GIT_EDITOR`, etc.: tagman siempre opera sobre el cwd y no las necesita.

### D4. Subir mínimos, no agregar `overrides`
Subir `simple-git ^4.3.0`, `zod ^4.6.6`, `yaml ^2.8.3` y `fast-glob` a la última 3.x en `package.json`; regenerar `pnpm-lock.yaml` para que `picomatch` resuelva `>=2.3.2`.
- *Por qué:* los mínimos protegen también instalaciones con lockfile propio. `picomatch` ya está cubierto por el rango de `micromatch`; un `overrides` ocultaría el problema en lugar de corregirlo.
- *Alternativa:* `pnpm.overrides` para `picomatch`. Descartada: los overrides de `pnpm` no se publican a los consumidores.

### D5. Un solo lockfile
El repo versiona `package-lock.json` y `pnpm-lock.yaml`, y el proyecto declara pnpm. Mantener ambos obliga a regenerar dos veces y Socket/otros escáneres pueden leer el equivocado.
- *Decisión provisional:* actualizar `pnpm-lock.yaml` y **preguntar al dueño** si `package-lock.json` se elimina; ver Open Questions.

### D6. Tests que reproducen el entorno hostil
Agregar tests (node:test + repos temporales reales, como los existentes) que ejecuten las operaciones con `EDITOR`, `GIT_ASKPASS` y `GIT_AUTHOR_*` definidos. Las operaciones de red se prueban contra un remoto local por ruta de archivo (sin red real) o con un `GIT_SSH_COMMAND` ambiental para verificar que no se hereda.

## Risks / Trade-offs

- **[Regresión silenciosa en CI/agentes por variables descartadas]** → allowlist de identidad (D3) y test headless con `GIT_AUTHOR_*` y sin `user.name`.
- **[`GIT_CONFIG_COUNT` rechazado aunque esté en `allowEnvironment`]** → probar `fetch` con token simulado antes de publicar; fallback documentado en D1.
- **[Warning `SIMPLE_GIT_UNLISTED_CONFIG` en la salida]** → declarar `http.extraHeader` en `allowConfig`; en modo `--json` ningún warning debe llegar a stdout (los warnings de proceso van a stderr, verificar).
- **[Algún `raw()` usa opción abreviada]** → revisión manual de cada llamada y test de humo ejecutando cada operación una vez.
- **[Mínimo de `git` requerido por v4]** → v4 fija `GIT_TEST_DISALLOW_ABBREVIATED_OPTIONS` en el hijo; confirmar en la doc que no exige una versión de git mayor a la que ya soportamos antes de publicar.
- **[Socket sigue marcando algo]** → esperado para "Acceso Shell", typosquat y "potencial"; se documentan, no se corrigen.

## Migration Plan

1. Implementar en una rama; correr `typecheck` y `test`.
2. Probar a mano `tagman release --dry-run` y un push real en un repo de prueba con `EDITOR` y `GIT_*` definidos.
3. Publicar `1.4.12` por el workflow existente y esperar el re-escaneo de Socket.
4. **Rollback:** `npm deprecate` de 1.4.12 y publicar `1.4.13` revirtiendo solo `src/git/index.ts`. No se puede volver a `simple-git@3` sin reintroducir los CVE, así que el rollback es corregir hacia adelante.

## Open Questions

- ¿Se elimina `package-lock.json` del repo? No cambia specs ni tareas de código, solo una tarea de limpieza.
