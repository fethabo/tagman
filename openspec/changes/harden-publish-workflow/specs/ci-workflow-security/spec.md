# Spec Delta

## Purpose

Define las garantías de supply chain de los workflows de GitHub Actions del repositorio, para que el código que corre en CI (en especial el que publica el paquete a npm) no pueda cambiar sin un cambio revisado en este repo.

## ADDED Requirements

### Requirement: Las actions se referencian por SHA de commit completo
Toda referencia `uses:` a una action externa en `.github/workflows/` SHALL apuntar al SHA completo (40 caracteres hexadecimales) de un commit, nunca a un tag ni a una rama.

#### Scenario: Workflow con actions fijadas
- **WHEN** se inspeccionan las líneas `uses:` de los archivos en `.github/workflows/`
- **THEN** cada referencia tiene la forma `owner/repo@<sha de 40 caracteres>`

#### Scenario: Referencia por tag rechazada
- **WHEN** un cambio introduce `uses: owner/repo@v1` o `uses: owner/repo@main`
- **THEN** GitHub rechaza la ejecución del workflow por la política de SHA obligatorio del repositorio

### Requirement: Cada SHA fijado documenta la versión exacta que representa
Cada referencia por SHA SHALL llevar un comentario en la misma línea con el tag de versión exacto (`# vX.Y.Z`) que apunta a ese commit, no un tag mayor flotante.

#### Scenario: Comentario de versión verificable
- **WHEN** se resuelve el tag del comentario contra el repositorio de la action
- **THEN** el tag apunta al mismo SHA fijado en la línea `uses:`

### Requirement: Las referencias fijadas se actualizan mediante PRs revisables
El repositorio SHALL tener configuradas actualizaciones automáticas para el ecosistema `github-actions` que propongan los nuevos SHAs como pull requests, con un período de espera mínimo de 7 días desde la publicación de cada versión.

#### Scenario: Nueva versión de una action
- **WHEN** una action usada publica una versión nueva y pasaron al menos 7 días
- **THEN** se abre un PR que actualiza el SHA y su comentario de versión, con mensaje de commit prefijado `ci`

#### Scenario: Versión recién publicada
- **WHEN** una action publica una versión hace menos de 7 días
- **THEN** no se abre todavía un PR que la adopte

### Requirement: El token del workflow tiene permisos mínimos
Cada workflow SHALL declarar `permissions: {}` a nivel workflow, y cada job SHALL declarar solo los permisos que usa. El job de publicación SHALL tener únicamente `id-token: write` y `contents: read`.

#### Scenario: Job de publicación
- **WHEN** corre el job que publica a npm
- **THEN** su `GITHUB_TOKEN` solo puede leer contenido y pedir un token OIDC, sin ningún permiso de escritura sobre el repositorio

#### Scenario: Job nuevo sin permisos declarados
- **WHEN** se agrega un job que no declara `permissions`
- **THEN** su `GITHUB_TOKEN` no tiene ningún permiso

### Requirement: El checkout no deja credenciales persistidas
Los pasos de checkout SHALL deshabilitar la persistencia de credenciales, salvo que el job necesite operar git autenticado y lo declare explícitamente.

#### Scenario: Pasos posteriores al checkout
- **WHEN** un paso del job de publicación lee la configuración git local del workspace
- **THEN** no encuentra el `GITHUB_TOKEN` guardado en ella

### Requirement: La publicación sigue funcionando con Trusted Publisher
El endurecimiento SHALL preservar la publicación a npm vía OIDC con provenance desde el mismo archivo de workflow.

#### Scenario: Release publicado tras el endurecimiento
- **WHEN** se publica un GitHub Release de una versión nueva de `@fethabo/tagman`
- **THEN** el workflow publica el paquete en npm con provenance, igual que antes del cambio
