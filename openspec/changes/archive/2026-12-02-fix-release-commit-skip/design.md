## Context

Flujo actual de `executeRelease()` (`src/commands/wizard/steps/execute.ts`):

```
fresh:     confirm → [reset --hard si reorder] → checkpoint("writing") → escribir archivos
           → checkpoint("committing") → COMMIT? → tags → clearCheckpoint → cherry-pick → push
recovery:  (writing)    → escribir archivos → checkpoint("committing") → COMMIT? → tags → ...
           (committing) → COMMIT? → tags → ...

COMMIT? = if (HEAD.message !== buildReleaseCommitMessage(state)) createReleaseCommit()
```

`buildReleaseCommitMessage` devuelve `chore(release): [pkg-a, pkg-b]` o `chore(pre-release): [...]`: depende solo de los nombres y del tipo de bump. Dos releases consecutivos del mismo grupo producen el mismo mensaje.

Consecuencias del `COMMIT?` en un release nuevo con HEAD = release anterior del mismo grupo:
1. No se crea el commit; los archivos quedan modificados.
2. Los tags se crean sobre el commit anterior.
3. Si la creación de un tag falla, el manejo de error llama a `resetLastCommit()` y borra el commit de release **anterior**.

El rollback (`steps/checkpoint.ts`, fase `committing`) hace `resetLastCommit()` si el mensaje de HEAD coincide. Si el crash fue antes del commit y HEAD es un release anterior del mismo grupo, borra ese commit.

Los tags tienen un chequeo análogo: `if (!(await tagExists(tagName))) createAnnotatedTag(...)`, también activo en releases nuevos. Un tag local viejo con el mismo nombre se "reutiliza" y queda apuntando a otro commit.

`pushRelease()` (`src/git/index.ts`) hace `git push origin <branch> --follow-tags`, que publica todos los tags anotados locales alcanzables desde la rama, incluidos los de releases anteriores que el remoto rechaza.

## Goals / Non-Goals

**Goals:**
- Un release nuevo nunca reutiliza un commit ni un tag existente.
- El resume y el rollback reconocen el commit de release sin ambigüedad.
- El push solo publica lo que creó el release.
- Los checkpoints escritos por versiones anteriores siguen funcionando.

**Non-Goals:**
- Cambiar el formato del mensaje del commit de release (agregar versiones al mensaje cambiaría el historial y el filtro `chore(release):` de los listados).
- El cierre "¡Lanzamiento completado!" después de un push fallido.
- El release fantasma `0.5.0 → 0.5.0` por una graduación sin tag, y el re-listado de commits ya publicados. Se investigan aparte.
- Push atómico (`--atomic`).

## Decisions

### 1. Hash de HEAD previo al commit en el checkpoint

`Checkpoint` suma `headBeforeCommit?: string`. Se guarda en `saveCheckpoint("committing", …)`, que corre justo después de escribir los archivos y antes de commitear. En ese momento HEAD es la base del commit de release (en un reorder, ya después del `reset --hard`).

`saveCheckpoint` recibe un objeto de opciones `{ origHead?, headBeforeCommit? }` en lugar de un tercer parámetro posicional, para no encadenar posicionales.

*Alternativa descartada:* incluir versiones o un trailer (`Release-Id:`) en el mensaje. Cambia el formato del historial y sigue dependiendo de texto.

### 2. Una función pura decide el estado del commit de release

En `src/core/checkpoint.ts`:

```ts
type ReleaseCommitState = "missing" | "present" | "unexpected";

function classifyReleaseCommit(input: {
  head: string;
  headParent: string | null;
  headMessage: string;
  expectedMessage: string;
  headBeforeCommit?: string;
}): ReleaseCommitState
```

- Con `headBeforeCommit`:
  - `head === headBeforeCommit` → `missing`
  - `headParent === headBeforeCommit && headMessage === expectedMessage` → `present`
  - otro caso → `unexpected` (HEAD se movió por fuera de tagman)
- Sin `headBeforeCommit` (checkpoint viejo): `headMessage === expectedMessage` → `present`, si no → `missing`. Es el criterio actual, y queda acotado al resume.

Es pura para poder testearla con `node:test` sin un repo de git.

### 3. Commit en `executeRelease()`

- **Release nuevo** (`!isRecovered`): siempre `createReleaseCommit()`. No se consulta el mensaje de HEAD.
- **Resume**: `classifyReleaseCommit(...)` con el `headBeforeCommit` del checkpoint.
  - `missing` → commitear.
  - `present` → no commitear.
  - `unexpected` → `ReportedError` sin crear tags. El checkpoint se conserva para que el usuario elija rollback.

En el resume desde la fase `writing`, `saveCheckpoint("committing")` vuelve a correr y guarda el hash en ese momento, así que se aplica el mismo camino.

### 4. Verificación antes de crear tags

Después del paso de commit, antes del primer `createAnnotatedTag`: `HEAD^` MUST ser igual a `headBeforeCommit` y el mensaje de HEAD igual al esperado. Si no, `ReportedError` sin crear tags.

En un release nuevo, `headBeforeCommit` es el hash leído al guardar el checkpoint `committing`. En un resume con checkpoint viejo (sin hash) se omite la parte del padre y se verifica solo el mensaje, igual que hoy.

Con esto, el `resetLastCommit()` del manejo de error de tags solo puede deshacer un commit verificado como el de este release.

### 5. Tags existentes en un release nuevo: fallar antes de escribir

En un release nuevo, antes de la confirmación final, se calcula la lista de tags a crear (paquetes con `tagMessage`) y se consulta `tagExists` para cada uno. Si alguno existe: `HeadlessError("tag-exists", mensaje, 1, { tags })` en todos los modos, sin escribir nada. El mensaje lista los tags y sugiere revisar o borrar el tag local.

En el resume, el `tagExists` → omitir se mantiene (es el caso legítimo: el crash ocurrió a mitad de los tags).

*Alternativa descartada:* fallar recién al crear el tag. Para ese momento los archivos ya están escritos y el commit creado, y hay que revertir.

*Alternativa descartada:* `ReportedError` → `reason: "error"`. Un agente no podría distinguir el caso, y el `extra.tags` le dice qué tag está en conflicto.

### 6. Push con refs explícitas

`pushRelease(token, tags: string[])` hace:

```
git push origin <branch> refs/tags/<tag-1> refs/tags/<tag-2> ...
```

`createdTags` ya contiene los tags del release (incluidos los omitidos en un resume porque ya existían, que también son de este release). El mensaje `pushFallback` pasa a ser una función que recibe la rama y los tags y muestra ese mismo comando.

No se usa `--atomic`: el comportamiento por ref queda como hoy. Si el remoto rechaza un tag propio del release, la rama igual se publica, y el error lista qué ref falló.

*Alternativa descartada:* `git push --follow-tags` con `push.followTags` acotado. No hay forma de filtrar qué tags sigue.

## Risks / Trade-offs

- [Un checkpoint viejo (sin `headBeforeCommit`) sigue con el criterio por mensaje durante el resume] → Solo afecta a checkpoints creados antes de este fix y únicamente al retomarlos. Un release nuevo nunca usa ese criterio.
- [`tag-exists` puede frenar a alguien que tenía un tag local viejo y "funcionaba" por accidente] → Es justamente el caso que publica tags sobre el commit equivocado. El mensaje indica el tag y cómo borrarlo.
- [Con refs explícitas, tags locales de releases anteriores que nunca se pushearon dejan de publicarse automáticamente] → Era un efecto colateral de `--follow-tags`, no un comportamiento documentado. Quien los necesite los pushea a mano. Se menciona en `CLAUDE.md`.
- [`show-release-identity` también agrega lógica antes de la confirmación en `execute.ts`] → Implementar este change primero. Ambos agregan lecturas previas a la confirmación y no se pisan.

## Migration Plan

Sin migración de datos. Los checkpoints viejos se cargan igual (campo opcional). Rollback del cambio: revertir el commit. Los checkpoints nuevos con `headBeforeCommit` son legibles por la versión anterior, que ignora el campo.
