# Proposal

## Why

En el issue #79, el commit de release y los tags de un release quedaron firmados como `t <t@t>`. La causa no fue tagman: el repo tenía un `[user]` local en `.git/config` (escrito por una sesión de un agente un mes antes) que pisaba la identidad global. tagman commitea y taggea con la identidad que git resuelve, sin mostrarla, así que nadie lo notó hasta ver el commit en GitHub, cuando ya estaba pusheado y corregirlo implicaba reescribir `main`.

Además, si git no tiene identidad configurada, hoy el release escribe `package.json` y `CHANGELOG.md` y recién falla en `git commit`, dejando el trabajo en manos del rollback.

## What Changes

- Antes de la confirmación final del release, tagman muestra con qué identidad se van a crear el commit y los tags (`Commit y tags como: <nombre> <email>`).
- Si el email de esa identidad no tiene un dominio con punto (`t@t`, `root@localhost`), muestra además un aviso de que parece una identidad de prueba y cómo revisarla. No bloquea.
- En `--yes` / `--json` se muestran las mismas líneas (por stderr) y el release sigue.
- Si git no puede resolver una identidad, el release falla antes de escribir nada, con exit 1 en todos los modos y un `reason` estable nuevo en el JSON: `git-identity-unknown`.
- `--dry-run` no cambia: no resuelve ni muestra la identidad.

## Capabilities

### New Capabilities
- `release-identity`: qué identidad de git informa tagman antes de commitear y taggear, cuándo la marca como sospechosa y qué pasa si no existe.

### Modified Capabilities
- `json-output`: la lista de `reason` del documento de fallo suma `git-identity-unknown`.

## Impact

- `src/git/index.ts`: helper que lee la identidad de autor y de committer con `git var`.
- `src/core/identity.ts` (nuevo): parseo de la salida de `git var` y regla de email sospechoso, como funciones puras.
- `src/commands/wizard/steps/execute.ts`: resuelve y muestra la identidad antes de la confirmación (y antes del camino de recovery).
- `src/ui/mode.ts`: `FailureReason` suma `git-identity-unknown`.
- i18n (`types.ts`, `en.ts`, `es.ts`): línea de identidad, aviso y error.
- `CLAUDE.md`: lista de `reason` del JSON y nota del chequeo.
- Sin dependencias nuevas.
