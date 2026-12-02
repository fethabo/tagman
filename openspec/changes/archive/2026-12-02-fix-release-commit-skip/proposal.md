# Proposal

## Why

El 2026-12-02, en un monorepo real, un release nuevo de `empleado` (0.5.0 → 0.5.1) no creó el commit de release, creó el tag `empleado@0.5.1` sobre el commit del release anterior (con `package.json` en 0.5.0) y lo pusheó. `package.json` y `CHANGELOG.md` quedaron modificados sin commitear. El remoto rechazaba recrear tags borrados, así que la versión 0.5.1 quedó inutilizable.

La causa es un chequeo pensado para retomar un release después de un crash (`execute.ts`, desde 1.4.7): si el mensaje de HEAD es igual al del commit a crear, se saltea el commit. El mensaje solo lista los paquetes (`chore(release): [empleado]`), así que dos releases seguidos del mismo grupo de paquetes sin commits en el medio siempre coinciden, y el chequeo corre también en releases nuevos. El rollback de un checkpoint usa el mismo criterio y puede resetear el commit de release anterior.

En el mismo incidente, el push con `--follow-tags` intentó publicar un tag local viejo que el remoto rechaza, y ese tag hace fallar cualquier push posterior hecho por tagman.

## What Changes

- Un release nuevo siempre crea su commit de release. La detección "el commit ya existe" queda solo para el resume de un checkpoint.
- El checkpoint guarda el hash de HEAD previo al commit. El resume y el rollback reconocen el commit de release por ese hash (HEAD^ igual al hash guardado y mensaje igual), no solo por el mensaje. Un checkpoint viejo sin el hash sigue funcionando con el criterio anterior.
- Antes de crear tags se verifica que HEAD sea el commit de release (su padre es el HEAD previo). Si no lo es, el release falla sin crear tags.
- Un release nuevo falla antes de escribir archivos si alguno de los tags que va a crear ya existe localmente, en lugar de reutilizarlo en silencio.
- El push publica solo la rama actual y los tags creados en ese release, con refs explícitas, en lugar de `--follow-tags`. El mensaje de push manual muestra ese mismo comando.

## Capabilities

### New Capabilities
- `release-commit-integrity`: garantías de un release nuevo sobre su commit y sus tags (siempre se commitea, los tags apuntan al commit de release, no se reutilizan tags existentes).
- `release-push`: qué refs publica tagman al pushear un release y qué comando sugiere si el push falla.

### Modified Capabilities
- `release-recovery`: el resume y el rollback reconocen el commit de release por hash además del mensaje, y la compatibilidad con checkpoints previos cubre el campo nuevo.

## Impact

- `src/core/checkpoint.ts`: campo nuevo `headBeforeCommit` en `Checkpoint`; función pura que decide si el commit de release falta, existe o HEAD se movió.
- `src/commands/wizard/steps/execute.ts`: commit incondicional en releases nuevos, verificación antes de los tags, chequeo de tags existentes antes de escribir, push con refs explícitas.
- `src/commands/wizard/steps/checkpoint.ts`: rollback con el mismo criterio.
- `src/git/index.ts`: `pushRelease` recibe los tags a publicar.
- `src/ui/mode.ts`: `FailureReason` suma `tag-exists`.
- i18n (`types.ts`, `en.ts`, `es.ts`): errores nuevos y mensaje de push manual.
- `CLAUDE.md`: secciones de checkpoint, push y lista de `reason`.
- Relación con `show-release-identity`: ambos tocan `execute.ts` antes de la confirmación. Este change va primero por criticidad.
