# Spec Delta

## ADDED Requirements

### Requirement: El job que publica no ejecuta código de dependencias
El job con `id-token: write` SHALL publicar un paquete construido por otro job sin ese permiso, y no SHALL hacer checkout, instalar dependencias ni correr scripts del proyecto.

#### Scenario: Script de instalación malicioso en una dependencia
- **WHEN** una dependencia ejecuta código durante `pnpm install`
- **THEN** ese código corre en un job que no puede pedir un token OIDC ni publicar a npm

#### Scenario: Publicación del paquete construido
- **WHEN** corre el workflow de publicación de una versión nueva
- **THEN** se publica exactamente el tarball generado por el job de build, con provenance

### Requirement: Los workflows de publicación no usan caché
Los workflows que publican artefactos SHALL deshabilitar toda caché de dependencias o de herramientas, para que una caché envenenada por otro workflow no llegue al paquete publicado.

#### Scenario: Setup de Node en el workflow de publish
- **WHEN** se inspecciona la configuración de `setup-node` en el workflow de publicación
- **THEN** la caché del gestor de paquetes está deshabilitada explícitamente

### Requirement: Los workflows pasan el análisis estático de seguridad
El CI SHALL analizar `.github/` con un auditor de seguridad de workflows y fallar ante hallazgos. La versión del auditor SHALL ser fija.

#### Scenario: Action sin fijar introducida en un PR
- **WHEN** un PR agrega a un workflow una action referenciada por tag, o un permiso de más
- **THEN** el check de análisis de workflows falla

#### Scenario: Versión del auditor
- **WHEN** corre el análisis de workflows
- **THEN** usa la versión exacta declarada en el workflow, no `latest`
