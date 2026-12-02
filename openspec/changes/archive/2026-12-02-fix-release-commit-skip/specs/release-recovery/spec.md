## MODIFIED Requirements

### Requirement: El rollback resetea el commit de release para todos los tipos de release
El rollback SHALL reconocer el commit de release tanto con mensaje `chore(release): [...]` como `chore(pre-release): [...]`, usando el mismo constructor de mensaje que la ejecución. Un release `hotfix` genera mensaje `chore(release):` (es un release en caliente, no un pre-release) y MUST ser reconocido como tal. Cuando el checkpoint tiene `headBeforeCommit`, el rollback SHALL resetear HEAD solo si su padre es ese hash y su mensaje es el esperado; un commit con el mismo mensaje que no cumple esa condición (por ejemplo, el commit de un release anterior del mismo grupo de paquetes) NO SHALL resetearse.

#### Scenario: Rollback de un pre-release en fase committing
- **WHEN** un checkpoint en fase "committing" corresponde a un release con bump `prerelease` cuyo commit `chore(pre-release): [pkg]` ya fue creado, y el usuario elige rollback
- **THEN** el commit se resetea (`--mixed`) y los tags creados se eliminan, quedando el repo consistente

#### Scenario: Rollback cuando el crash fue antes del commit
- **WHEN** un checkpoint en fase "committing" tiene `headBeforeCommit` igual a HEAD, HEAD es `chore(release): [pkg]` de un release anterior, y el usuario elige rollback
- **THEN** HEAD no se resetea, los archivos del release abortado se restauran, y el commit del release anterior queda intacto

### Requirement: El resume en fase committing es idempotente
Reanudar un checkpoint en fase "committing" SHALL poder ejecutarse cualquiera sea el punto exacto del crash. Con `headBeforeCommit` en el checkpoint: si HEAD es igual a ese hash, se crea el commit de release; si el padre de HEAD es ese hash y el mensaje de HEAD es el esperado, se omite la creación del commit; en cualquier otro caso el resume SHALL fallar con exit 1 sin crear tags y conservando el checkpoint. Si un tag del release ya existe, se omite su creación y se continúa con los restantes.

#### Scenario: Crash después del commit, antes de los tags
- **WHEN** el crash ocurrió después de `createReleaseCommit` y el usuario reanuda
- **THEN** no se intenta un segundo commit (no falla con "nothing to commit") y se crean los tags pendientes

#### Scenario: Crash antes del commit con un release anterior del mismo grupo en HEAD
- **WHEN** el crash ocurrió después de escribir los archivos y antes del commit, HEAD es `chore(release): [pkg]` de un release anterior, y el usuario reanuda
- **THEN** se crea el commit de release nuevo y los tags se crean sobre ese commit

#### Scenario: HEAD movido por fuera de tagman
- **WHEN** entre el crash y el resume se hizo otro commit, de modo que HEAD no es `headBeforeCommit` ni su hijo directo con el mensaje esperado
- **THEN** el resume falla con exit 1, no crea commit ni tags, y el checkpoint se conserva para rollback

#### Scenario: Crash a mitad de la creación de tags
- **WHEN** el crash ocurrió con 1 de 3 tags ya creados y el usuario reanuda
- **THEN** el tag existente se omite sin error y se crean los 2 restantes

### Requirement: Compatibilidad con checkpoints previos
Un `.tagman-checkpoint.json` creado por una versión anterior (sin los campos `origHead` o `headBeforeCommit`) SHALL seguir siendo cargable. Sin `origHead`, el rollback y el resume omiten la restauración del HEAD original. Sin `headBeforeCommit`, el resume y el rollback reconocen el commit de release solo por su mensaje, como en versiones anteriores.

#### Scenario: Checkpoint viejo sin origHead
- **WHEN** se carga un checkpoint sin campo `origHead`
- **THEN** el resume y el rollback proceden sin error, omitiendo la restauración de HEAD original

#### Scenario: Checkpoint viejo sin headBeforeCommit
- **WHEN** se retoma un checkpoint en fase "committing" sin campo `headBeforeCommit` y el mensaje de HEAD coincide con el esperado
- **THEN** se omite la creación del commit y se continúa con los tags, como en versiones anteriores
