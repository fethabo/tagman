# release-push Specification

## Purpose
TBD - created by archiving change fix-release-commit-skip. Update Purpose after archive.
## Requirements
### Requirement: El push publica solo la rama y los tags del release
Al pushear un release, tagman SHALL publicar la rama actual y, con refs explícitas, solo los tags creados (o ya existentes al retomar) en ese release. NO SHALL usar `--follow-tags` ni publicar otros tags locales.

#### Scenario: Tag local viejo que el remoto rechaza
- **WHEN** existe localmente `empleado@0.5.0`, que no está en el remoto y el remoto rechaza crear, y se pushea el release que creó `empleado@0.5.2`
- **THEN** el push incluye la rama actual y `refs/tags/empleado@0.5.2`, no intenta publicar `empleado@0.5.0`, y termina sin error

#### Scenario: Release de varios paquetes
- **WHEN** el release creó `pkg-a@1.2.0` y `pkg-b@0.3.0`
- **THEN** el push publica la rama actual, `refs/tags/pkg-a@1.2.0` y `refs/tags/pkg-b@0.3.0`

### Requirement: El comando de push manual corresponde a lo que publica tagman
Si el push falla, el mensaje que sugiere hacerlo a mano SHALL mostrar el comando con la rama actual y los tags del release, no `git push --follow-tags`.

#### Scenario: Push fallido
- **WHEN** el push del release `empleado@0.5.2` desde `main` falla
- **THEN** el mensaje sugiere `git push origin main refs/tags/empleado@0.5.2`

