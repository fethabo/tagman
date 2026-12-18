# Design

## Context

Hay un solo workflow, `.github/workflows/publish.yml`, con un único job `publish` (disparado por `release: published` y `workflow_dispatch`). No existe un workflow de CI que corra en PRs. Estado actual del repo en GitHub: `allowed_actions: all`, `sha_pinning_required: false`, `default_workflow_permissions: read`. Trusted Publisher en npm está vinculado al archivo `publish.yml`. Motivación: ver proposal.md, sección Why. Requisitos: `specs/ci-workflow-security/spec.md`.

## Goals / Non-Goals

**Goals:**
- Que el código de terceros que corre en el job de publish quede fijado a un commit concreto y solo cambie vía PR revisado.
- Que la política del repo impida volver a introducir referencias por tag.

**Non-Goals:**
- Actualizar de versión mayor alguna action (p. ej. `checkout` v5 → v6). Se fija lo que hoy resuelve cada tag mayor; los saltos de versión los propone Dependabot después.
- Los follow-ups listados en proposal.md (separar jobs, versión exacta de pnpm, environments, zizmor).

## Decisions

### D1. Fijar el SHA al que apunta hoy el tag mayor, comentado con el tag exacto
Para cada action: resolver `vN` → SHA, y buscar el tag `vN.x.y` que apunta a ese mismo SHA para el comentario.

```bash
sha=$(gh api repos/actions/checkout/commits/v5 --jq .sha)
gh api repos/actions/checkout/tags --paginate \
  --jq ".[] | select(.commit.sha==\"$sha\") | .name"
```

- Se usa `commits/<ref>` y no `git/refs/tags/<ref>`: para tags anotados, el endpoint de refs devuelve el SHA del **objeto tag**, no del commit. `commits/<ref>` resuelve el commit.
- Se fija lo que el workflow ya ejecuta hoy. Así el cambio es neutro en comportamiento y cualquier diferencia de versión llega aparte, como PR de Dependabot.
- Alternativa descartada: elegir "la última release". Mezcla endurecimiento con upgrade, y si algo se rompe no se sabe cuál de las dos cosas fue.
- Si ningún tag exacto coincide con el SHA, se fija igual y se comenta con el tag mayor (`# v5`), dejando la discrepancia anotada en el PR.

### D2. Dependabot y no Renovate
Dependabot es nativo, no requiere instalar una app y entiende el formato `@sha # vX.Y.Z`: actualiza SHA y comentario juntos. `cooldown.default-days: 7` hace que las versiones recién publicadas no se adopten de inmediato, que es justamente cuando un tag recién comprometido es más peligroso. Alternativa descartada: Renovate (`pinDigests`), más flexible pero agrega otra integración a mantener para un solo workflow.

### D3. `permissions: {}` a nivel workflow + permisos por job
El default del repo ya es `read`, pero depende de una configuración externa al código. Declararlo en el YAML lo vuelve explícito y revisable, y cubre jobs futuros. Los `permissions` del job reemplazan (no suman) a los del workflow, así que `publish` conserva `id-token: write` + `contents: read`.

### D4. `persist-credentials: false` en checkout
El job no hace ninguna operación git autenticada (no push, no fetch posterior), así que el token guardado en `.git/config` solo sirve como superficie de exposición para los pasos siguientes, incluidos los scripts de lifecycle de `pnpm install`.

### D5. La política `sha_pinning_required` se activa después del merge
Activarla antes rompería el workflow actual (que todavía usa tags). Orden: merge del workflow fijado → activar política → verificar.

## Risks / Trade-offs

- [Sin CI en PRs, un PR de Dependabot que rompe el workflow no se detecta hasta el próximo publish] → revisar el changelog de la action en cada PR de Dependabot; el follow-up de separar jobs podría sumar un workflow de build en PRs.
- [Un SHA fijado deja de recibir parches de seguridad de la action] → Dependabot los propone; el cooldown de 7 días retrasa también los parches legítimos, trade-off aceptado.
- [El SHA no fija lo que la action descarga en runtime (p. ej. `pnpm/action-setup` baja pnpm `version: 9`, rango flotante)] → fuera de alcance, anotado como follow-up.
- [La política `sha_pinning_required` es configuración del repo, no está en git, puede desactivarse sin dejar rastro en el código] → se documenta en tasks.md y se verifica con `gh api`.
- [Verificar el workflow exige dispararlo, y dispararlo puede publicar] → el smoke test vía `workflow_dispatch` solo se hace si la versión de `package.json` ya está publicada en npm, de modo que `npm publish` falle sin publicar nada.

## Migration Plan

1. PR con `publish.yml` fijado + `dependabot.yml`.
2. Merge a `main`.
3. Activar "Require actions to be pinned to a full-length commit SHA" en Settings → Actions → General del repo.
4. Verificar (ver tasks.md).

Rollback: primero desactivar la política y después revertir el commit del workflow. En el orden inverso, el workflow revertido (con tags) no correría.
