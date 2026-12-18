# Spec Delta

## Purpose

Define qué verifica el repositorio de forma automática sobre cada pull request y cada push a `main`, y en qué entornos, para que una regresión se detecte antes del merge y no al publicar.

## ADDED Requirements

### Requirement: Cada PR y cada push a main se verifican automáticamente
Todo pull request contra `main` y todo push a `main` SHALL disparar la verificación de CI: typecheck, tests y build del paquete.

#### Scenario: PR con error de tipos
- **WHEN** se abre un PR que introduce un error que `tsc --noEmit` detecta
- **THEN** el check de CI del PR falla

#### Scenario: PR de Dependabot
- **WHEN** Dependabot abre un PR que actualiza el SHA de una action
- **THEN** el CI corre sobre ese PR igual que sobre uno manual

### Requirement: La verificación corre en Linux y en Windows
Typecheck, tests y build SHALL correr en Ubuntu y en Windows. La falla en un sistema operativo no SHALL cancelar la verificación en el otro.

#### Scenario: Regresión solo en Windows
- **WHEN** un cambio rompe un test únicamente en Windows
- **THEN** el check de Windows falla, el de Ubuntu reporta su propio resultado y el PR no puede mergearse

### Requirement: Las dependencias se instalan exactamente desde el lockfile
El CI SHALL instalar las dependencias sin modificar el lockfile y SHALL fallar si `package.json` y el lockfile no coinciden.

#### Scenario: Lockfile desactualizado
- **WHEN** un PR cambia un rango en `package.json` sin actualizar `pnpm-lock.yaml`
- **THEN** la instalación del CI falla

### Requirement: Se ejecutan todos los archivos de test en todos los sistemas operativos
El comando de tests SHALL ejecutar todos los archivos `*.test.ts` bajo `src/`, a cualquier profundidad, y el mismo conjunto en Linux y en Windows.

#### Scenario: Test en un subdirectorio profundo
- **WHEN** existe `src/commands/wizard/commit-view-filter.test.ts`
- **THEN** `pnpm test` lo ejecuta en Linux y en Windows

### Requirement: Las dependencias de producción se auditan en cada PR
El CI SHALL ejecutar una auditoría de las dependencias de producción y fallar ante advisories de severidad moderate o mayor, en un check separado de los tests.

#### Scenario: Advisory nuevo en una dependencia
- **WHEN** se publica un advisory moderate que afecta a una dependencia de producción resuelta en el lockfile
- **THEN** el check de auditoría falla y los checks de test y build no se ven afectados

### Requirement: Los checks de CI son obligatorios para mergear a main
La regla de protección de `main` SHALL requerir que los checks de CI pasen antes de mergear un PR.

#### Scenario: PR con CI en rojo
- **WHEN** algún check requerido de CI falla en un PR
- **THEN** GitHub no permite mergearlo sin bypass de administrador
