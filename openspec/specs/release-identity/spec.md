# release-identity Specification

## Purpose
TBD - created by archiving change show-release-identity. Update Purpose after archive.
## Requirements
### Requirement: El release muestra la identidad de git antes de escribir
Antes de escribir archivos, commitear o crear tags, el release SHALL mostrar la identidad de git con la que se va a crear el commit de release, en el formato `<nombre> <email>`, tal como la resuelve git (variables de entorno, config del repo, config global). Si la identidad de committer (usada para los tags) difiere de la de autor, SHALL mostrar también la de committer. Esto SHALL ocurrir en el flujo interactivo, con `--yes`, con `--json` (por stderr) y al retomar un checkpoint.

#### Scenario: Flujo interactivo
- **WHEN** el usuario llega a la confirmación final del release y git resuelve la identidad `fethabo <fborgna_52@hotmail.com>`
- **THEN** antes de la pregunta de confirmación se muestra `Commit y tags como: fethabo <fborgna_52@hotmail.com>`

#### Scenario: Modo headless con JSON
- **WHEN** se ejecuta `tagman release --packages pkg-a --yes --json`
- **THEN** la línea de identidad sale por stderr, stdout contiene solo el documento JSON, y el release continúa

#### Scenario: Identidad tomada de variables de entorno
- **WHEN** `GIT_AUTHOR_NAME=ci` y `GIT_AUTHOR_EMAIL=ci@empresa.com` están definidas y la config del repo tiene otra identidad
- **THEN** la identidad mostrada es `ci <ci@empresa.com>`

#### Scenario: Committer distinto del autor
- **WHEN** `GIT_COMMITTER_EMAIL` está definida con un valor distinto del email de autor
- **THEN** se muestran dos líneas: la identidad del commit y la de los tags

#### Scenario: Retomar un checkpoint
- **WHEN** el release se retoma desde un checkpoint en fase `writing` o `committing`
- **THEN** se muestra la identidad antes de continuar con la escritura o el commit

### Requirement: El release avisa cuando la identidad parece de prueba
El release SHALL mostrar un aviso cuando el email de la identidad de autor o de committer esté vacío, no tenga `@`, o su dominio (lo que sigue al último `@`) no contenga un punto. El aviso SHALL sugerir revisar el origen con `git config --show-origin user.email`. El aviso NO SHALL bloquear el release ni agregar una pregunta, en ningún modo.

#### Scenario: Identidad de prueba en .git/config
- **WHEN** la identidad resuelta es `t <t@t>`
- **THEN** se muestra `Commit y tags como: t <t@t>` seguido del aviso de identidad de prueba, y el flujo sigue con la confirmación habitual

#### Scenario: Identidad de prueba con --yes
- **WHEN** la identidad resuelta es `root <root@localhost>` y se ejecuta con `--yes`
- **THEN** el aviso sale por stderr y el release se ejecuta sin preguntar

#### Scenario: Identidades reales no generan aviso
- **WHEN** el email es `nombre@empresa.gob.ar` o `123+usuario@users.noreply.github.com`
- **THEN** no se muestra el aviso

### Requirement: El release falla antes de escribir si git no tiene identidad
Si git no puede resolver una identidad de autor o de committer, el release SHALL fallar antes de escribir archivos, crear el checkpoint, commitear o crear tags. SHALL terminar con código de salida 1 en todos los modos y, con `--json`, emitir `{ "success": false, "reason": "git-identity-unknown", "message": <texto> }`. El mensaje SHALL estar en el idioma de `--lang` y sugerir configurar `user.name` y `user.email`.

#### Scenario: Sin identidad en un release nuevo
- **WHEN** `git var GIT_AUTHOR_IDENT` falla y el usuario llega a la ejecución del release
- **THEN** el release termina con exit 1, no se modificó ningún `package.json` ni `CHANGELOG.md` y no existe `.tagman-checkpoint.json` nuevo

#### Scenario: Sin identidad con --json
- **WHEN** se ejecuta con `--yes --json` y git no tiene identidad
- **THEN** stdout contiene `{ "success": false, "reason": "git-identity-unknown", ... }` y el código de salida es 1

#### Scenario: Sin identidad al retomar un checkpoint
- **WHEN** se retoma un checkpoint y git no tiene identidad
- **THEN** el release falla con exit 1 sin modificar archivos y el checkpoint se conserva para reintentar

### Requirement: El dry run no depende de la identidad
`tagman release --dry-run` NO SHALL resolver ni mostrar la identidad de git, y NO SHALL fallar si git no tiene identidad.

#### Scenario: Dry run sin identidad
- **WHEN** se ejecuta `tagman release --dry-run` en un entorno donde git no tiene identidad
- **THEN** se muestra el preview de versiones y tags y el código de salida es 0

