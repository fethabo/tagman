# Design

## Context

El lift se calcula en dos lugares de `scan-and-select.ts` con `git log --format=%H <base>..HEAD` (trailing: `base` = commit seleccionado más reciente; graduación: `base` = último tag). `execute.ts` hace `git reset --hard HEAD~N`, con N = cantidad de commits del lift, escribe el release y después `git cherry-pick <lift>`. Con historia lineal, `HEAD~N` es exactamente la base. Con un merge en el rango no lo es (ver proposal.md, Why).

Los drafts con reorden ya se bloquean si HEAD cambió desde que se guardaron (`draft-resume-safety`). Este cambio no toca eso.

## Goals / Non-Goals

**Goals:**
- Que nunca se planifique ni se ejecute un reorden con merges en el rango.

**Non-Goals:**
- Soportar el reorden con merges.
- Cambiar el comportamiento con historia lineal.

## Decisions

### 1. Bloquear en lugar de linealizar
- *Alternativa: levantar solo la cadena de primer padre (`rev-list --first-parent`) y hacer `cherry-pick -m 1` de los merges.* Reescribe la estructura de merges de la rama local. Si el commit seleccionado está dentro de la rama mergeada, el primer padre nunca pasa por la base, y el diff del merge contra su primer padre reaplica cambios que la base ya tiene, lo que produce conflictos. Descartada.
- *Alternativa: levantar solo los commits que no son merge.* Pierde los merges y cualquier resolución de conflictos que contengan. Descartada.
- *Elegida:* no ofrecer el reorden. Quien tenga merges en el rango puede agregar los commits trailing al release o continuar sin ellos, como hoy cuando hay commits pusheados.

### 2. Un helper para calcular el lift
`getLiftCommits(base)` en `src/git/index.ts` devuelve `{ hashes, hasMerges }`: los hashes en orden cronológico (los mismos que hoy) y si `git rev-list --merges <base>..HEAD` devuelve algo. Las dos llamadas de `scan-and-select.ts` lo usan, así que el cálculo y la detección no pueden divergir.

### 3. Chequeo en `execute` antes del reset
`findMergeCommits(hashes)` corre `git rev-list --no-walk --merges <hashes>` y devuelve los que son merge. `execute.ts` lo llama justo antes del `reset --hard`. Si encuentra alguno, lanza `ReportedError` después de loguear el motivo, sin escribir nada. Cubre planes guardados por versiones anteriores (drafts o checkpoints) y cualquier camino futuro que arme `liftCommits`.

En el camino de recuperación (`isRecovered`) el reset ya ocurrió antes del crash, así que el chequeo no aplica.

## Risks / Trade-offs

- [Usuarios con flujo de merges pierden la opción de reordenar] → Hoy esa opción falla siempre (el cherry-pick del merge aborta), así que no se pierde nada que funcione. El aviso explica por qué no aparece.
- [Un proceso `git rev-list` extra por cálculo de lift] → Solo corre cuando hay commits trailing o una graduación con deselección.
