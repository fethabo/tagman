## Context

`createReleaseCommit()` (`src/git/index.ts`) hace `git.add` + `git.commit(message)` y `createAnnotatedTag()` hace `git tag -a`. Ninguno pasa identidad: el autor del commit sale de `GIT_AUTHOR_IDENT` y el tagger de `GIT_COMMITTER_IDENT`, que git resuelve en este orden: variables de entorno (`GIT_AUTHOR_NAME`, `GIT_COMMITTER_EMAIL`, …) → config del repo (`.git/config`) → includes → `~/.gitconfig` → sistema.

En el issue #79, `.git/config` del repo tenía `user.name = t` / `user.email = t@t`. tagman no lo mostró en ningún momento.

La confirmación final del release está en `executeRelease()` (`src/commands/wizard/steps/execute.ts`), dentro de `if (!isRecovered)`, y se saltea con `--yes`. El camino de recovery (checkpoint `writing`/`committing`) también commitea y taggea, pero no pasa por esa confirmación.

## Goals / Non-Goals

**Goals:**
- Que la identidad que va a firmar el commit y los tags esté visible antes de escribir nada, en todos los modos que commitean.
- Marcar una identidad de prueba evidente sin falsos positivos con identidades reales.
- Fallar antes de escribir archivos cuando git no tiene identidad.

**Non-Goals:**
- Fijar o corregir la identidad desde tagman (no se pasa `--author`, no se toca la config de git).
- Bloquear el release por una identidad sospechosa.
- Avisar cuando la identidad local difiere de la global: tener identidad por repo es un uso legítimo (`includeIf`, `.git/config` de trabajo).
- Agregar la identidad al documento JSON de éxito.
- Prevenir que un agente escriba `.git/config` (eso se resuelve con un hook de Claude Code, fuera de este repo).

## Decisions

### 1. Leer la identidad con `git var`, no con `git config`

`git var GIT_AUTHOR_IDENT` y `git var GIT_COMMITTER_IDENT` devuelven exactamente lo que `git commit` y `git tag -a` van a usar, incluidas las variables de entorno. `git config user.name` no ve `GIT_AUTHOR_NAME` y no aplica la detección automática de git.

Salida: `t <t@t> 1796224302 -0300`. Se parsea con una función pura (`parseGitIdent`) que separa nombre y email y descarta timestamp y zona.

Si `git var` sale con error (git no pudo resolver o autodetectar la identidad, por ejemplo `unable to auto-detect email address`), el helper devuelve `null`.

*Alternativa descartada:* `git config --get user.name/user.email`. No refleja el entorno ni la autodetección, y mostraría algo distinto de lo que firma el commit.

### 2. Una sola regla de sospecha: dominio del email sin punto

`isPlaceholderEmail(email)` devuelve `true` si el email está vacío, no tiene `@`, o la parte después del último `@` no contiene `.`. Detecta `t@t`, `test@localhost`, `root@localhost`. No marca `x@gmail.com`, `nombre@empresa.gob.ar` ni `123+user@users.noreply.github.com`.

No se evalúa el nombre: nombres cortos o raros son legítimos, y en el caso del issue el email ya alcanza.

Los emails autodetectados por git del tipo `user@host.(none)` no llegan a esta regla: con ellos `git var` falla y aplica la decisión 4.

*Alternativa descartada:* comparar contra la identidad global o contra una lista de nombres de prueba. Más falsos positivos y más mantenimiento.

### 3. Dónde y cuándo se muestra

En `executeRelease()`, después del early return de `--dry-run` y **antes** de `if (!isRecovered)`:

1. Resolver autor y committer.
2. Si alguno es `null` → error (decisión 4).
3. `p.log.info(t().execute.identity(name, email))` → `Commit y tags como: t <t@t>`.
4. Si el committer difiere del autor (solo pasa con variables de entorno), mostrar una segunda línea con la identidad de los tags.
5. Si `isPlaceholderEmail` da `true` para alguno de los dos → `p.log.warn(t().execute.identitySuspicious)`, con la sugerencia `git config --show-origin user.email`.

Va antes de `if (!isRecovered)` para que el recovery también la muestre y también falle temprano: sin identidad, el resume no puede commitear de todas formas, y el checkpoint queda intacto para reintentar después de configurarla.

Va antes del chequeo de merges del lift y de la confirmación, así el usuario ve la identidad junto a la pregunta "¿Ejecutar el release?".

`p.log` ya escribe en stderr con `--json` (`reserveStdoutForJson`), así que el modo headless no necesita nada aparte.

*Alternativa descartada:* mostrarla en la pantalla de resumen post-scan (`scan-summary-prompt.ts`). Esa pantalla no aparece con `--yes`, ni al retomar un borrador, ni en recovery.

### 4. Identidad desconocida: `HeadlessError("git-identity-unknown", …, 1)` en todos los modos

Se lanza en modo interactivo y headless, igual que `invalid-config`: ninguna respuesta del usuario lo arregla dentro de la corrida. `runCommand()` ya lo convierte en exit 1 y, con `--json`, en `{ success: false, reason: "git-identity-unknown", message }`. El mensaje (i18n) sugiere `git config --global user.name/user.email`.

Se agrega `"git-identity-unknown"` a `FailureReason` en `src/ui/mode.ts`.

*Alternativa descartada:* `ReportedError` → `reason: "error"`. Un agente no podría distinguir este caso de un fallo genérico.

### 5. `--dry-run` no resuelve la identidad

El dry run sale antes del paso 3 y no commitea. Así un dry run en CI sin identidad configurada no empieza a fallar.

## Risks / Trade-offs

- [Una identidad sospechosa en `--yes` solo genera un aviso en stderr, que un agente o CI puede ignorar] → Es la decisión acordada (no bloquear por una heurística). Si hiciera falta, se puede sumar un `--strict-identity` más adelante sin romper nada.
- [El reason nuevo extiende la lista de `reason` del contrato JSON (spec `json-output`)] → Este change incluye un delta de `json-output` que suma `git-identity-unknown` a la lista.
- [`git var` agrega una llamada a git por release] → Es local y rápida; se hace dos veces (autor y committer) una sola vez por release.
- [Un `git` muy viejo sin `git var GIT_AUTHOR_IDENT`] → Existe desde git 1.x; no es un riesgo real para un repo que usa `GIT_CONFIG_*` (git ≥ 2.31).
