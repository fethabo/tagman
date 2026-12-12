# Spec Delta

## ADDED Requirements

### Requirement: Las operaciones de red son independientes del entorno ambiental del usuario
Las operaciones git de red de tagman SHALL completarse (o fallar de forma acotada) con independencia de variables de entorno ambientales del usuario relacionadas con git o con editores (`EDITOR`, `VISUAL`, `PAGER`, `SSH_ASKPASS`, `GIT_*`). Esas variables NO SHALL provocar el rechazo de la operación, y NO SHALL anular los prompts deshabilitados ni el modo SSH no interactivo que tagman impone.

#### Scenario: Entorno con EDITOR definido
- **WHEN** el shell del usuario define `EDITOR` y tagman ejecuta el fetch de sincronización
- **THEN** la operación se ejecuta con normalidad y no falla por la presencia de `EDITOR`

#### Scenario: Entorno con GIT_ASKPASS o GIT_SSH_COMMAND propios
- **WHEN** el shell del usuario define `GIT_ASKPASS` o un `GIT_SSH_COMMAND` distinto y tagman ejecuta una operación de red
- **THEN** la operación mantiene los prompts de git deshabilitados y el modo SSH no interactivo de tagman, sin heredar el valor ambiental

#### Scenario: Operación de red sin credenciales en entorno cargado
- **WHEN** el entorno ambiental contiene variables `GIT_*` y no hay credenciales disponibles
- **THEN** la operación falla de forma acotada en el tiempo, sin quedar esperando input

### Requirement: Las operaciones git locales conservan la identidad definida por entorno
Las operaciones git locales que crean commits y tags anotados SHALL respetar la identidad de autor y committer definida mediante variables de entorno (`GIT_AUTHOR_*`, `GIT_COMMITTER_*`), para que el release funcione en CI y en modo headless sin configuración de identidad en el repositorio.

#### Scenario: Release headless con identidad por entorno
- **WHEN** el entorno define `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_COMMITTER_NAME` y `GIT_COMMITTER_EMAIL`, el repositorio no tiene `user.name`/`user.email`, y se ejecuta un release con `--yes`
- **THEN** el commit de release y los tags anotados se crean con esa identidad
