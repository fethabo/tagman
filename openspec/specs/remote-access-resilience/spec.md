# remote-access-resilience

## Purpose

Garantiza que las operaciones git de red iniciadas por tagman nunca cuelguen indefinidamente y que el chequeo de sincronización con el remoto degrade de forma elegante, distinguiendo explícitamente entre un remoto "verificado" y uno "no verificado" en lugar de bloquear o asumir silenciosamente que el repositorio está sincronizado.

## Requirements

### Requirement: El acceso al remoto nunca cuelga indefinidamente
Toda operación git de red iniciada por tagman (fetch de sincronización, fetch de tags, push) SHALL tener un timeout efectivo y SHALL correr con los prompts interactivos de git deshabilitados, de modo que una falta de credenciales, un host desconocido o una red inalcanzable produzcan un fallo acotado en el tiempo en lugar de un spinner infinito.

#### Scenario: Fetch sobre HTTPS sin credenciales no cuelga
- **WHEN** el remoto está configurado por HTTPS y no hay credenciales disponibles (ni credential helper ni token)
- **THEN** la operación de red falla de forma inmediata (git no espera input de usuario/contraseña) y el flujo continúa sin quedar cargando

#### Scenario: Red inalcanzable expira por timeout
- **WHEN** el remoto es inalcanzable y la operación no produce output
- **THEN** el proceso git se termina al alcanzar el timeout configurado y la operación se resuelve como fallida, sin spinner infinito

#### Scenario: Primera conexión SSH a un host desconocido no cuelga
- **WHEN** el remoto es SSH y el host no está en `known_hosts`
- **THEN** la operación no queda esperando la confirmación interactiva de host-key; falla o continúa de forma acotada

### Requirement: Degradación elegante del chequeo de sincronización
El chequeo de sincronización con el remoto SHALL distinguir entre "verificado" y "no verificado", y SHALL tratar el estado "no verificado" como una advertencia no fatal que permite continuar el flujo, en lugar de bloquear o de asumir silenciosamente que el repositorio está sincronizado.

#### Scenario: Remoto verificado y al día
- **WHEN** el fetch de sincronización tiene éxito y la rama local no está detrás del upstream
- **THEN** el flujo continúa normalmente sin advertencias

#### Scenario: Remoto verificado y detrás
- **WHEN** el fetch de sincronización tiene éxito y la rama local está `N` commits detrás del upstream
- **THEN** se aplica el comportamiento de sincronización existente (bloquear si `requireRemoteSync`, o advertir y pedir confirmación en caso contrario)

#### Scenario: Remoto no verificable
- **WHEN** el fetch de sincronización falla por timeout, falta de credenciales, ausencia de remoto o error de red
- **THEN** se muestra una advertencia no fatal indicando que no se pudo verificar el estado del remoto y el flujo continúa (tratando el estado como no bloqueante)

#### Scenario: No se confunde "no verificado" con "sincronizado"
- **WHEN** el fetch de sincronización no se pudo completar
- **THEN** tagman NO reporta el repositorio como sincronizado de forma silenciosa; la condición de "no verificado" es explícita para el usuario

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
