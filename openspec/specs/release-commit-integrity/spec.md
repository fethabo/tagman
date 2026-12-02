# release-commit-integrity Specification

## Purpose
TBD - created by archiving change fix-release-commit-skip. Update Purpose after archive.
## Requirements
### Requirement: Un release nuevo siempre crea su commit de release
En un release que no retoma un checkpoint, tagman SHALL crear el commit de release después de escribir los archivos, sin importar el mensaje del commit actual en HEAD.

#### Scenario: Dos releases seguidos del mismo paquete
- **WHEN** HEAD es `chore(release): [empleado]` de un release anterior, no hay commits nuevos, y se hace un release nuevo de `empleado` de 0.5.0 a 0.5.1
- **THEN** se crea un commit `chore(release): [empleado]` nuevo cuyo padre es el HEAD anterior, y ese commit contiene `package.json` en 0.5.1 y la entrada 0.5.1 del CHANGELOG

#### Scenario: Working tree limpio después del release
- **WHEN** un release nuevo termina sin errores
- **THEN** `package.json` y `CHANGELOG.md` de los paquetes liberados no quedan con cambios sin commitear

### Requirement: Los tags se crean solo sobre el commit de release
Antes de crear el primer tag, tagman SHALL verificar que HEAD es el commit de release de esta ejecución: su padre es el HEAD previo al commit y su mensaje es el esperado. Si la verificación falla, el release SHALL fallar con código de salida 1 sin crear ningún tag.

#### Scenario: HEAD no es el commit de release
- **WHEN** al llegar a la creación de tags el padre de HEAD no es el HEAD previo al commit guardado en el checkpoint
- **THEN** no se crea ningún tag, el release termina con exit 1, y el checkpoint se conserva

#### Scenario: Release normal
- **WHEN** el commit de release se creó correctamente
- **THEN** cada tag del release apunta a ese commit

### Requirement: Un release nuevo no reutiliza tags existentes
En un release que no retoma un checkpoint, si alguno de los tags que se van a crear ya existe en el repositorio local, tagman SHALL fallar antes de escribir archivos, crear el checkpoint o commitear. SHALL terminar con exit 1 en todos los modos y, con `--json`, emitir `{ "success": false, "reason": "tag-exists", "message": <texto>, "tags": [<tags en conflicto>] }`. El mensaje SHALL estar en el idioma de `--lang` e indicar los tags en conflicto.

#### Scenario: Tag local viejo con el mismo nombre
- **WHEN** existe localmente el tag `empleado@0.5.1` y el plan de un release nuevo incluye `empleado@0.5.1`
- **THEN** el release termina con exit 1 antes de la confirmación final, no se modifica ningún archivo y no se crea `.tagman-checkpoint.json`

#### Scenario: Tag existente con --json
- **WHEN** se ejecuta con `--yes --json` y el tag planificado ya existe
- **THEN** stdout contiene `{ "success": false, "reason": "tag-exists", "tags": ["empleado@0.5.1"], ... }` y el código de salida es 1

#### Scenario: Dry run
- **WHEN** se ejecuta `--dry-run` y el tag planificado ya existe
- **THEN** el dry run no falla por esa razón

