# dependency-security Specification

## Purpose
Define la línea base de seguridad de las dependencias de producción de tagman, para que quien instale el paquete no herede versiones con vulnerabilidades conocidas ni quede expuesto a ellas a través de los rangos declarados.

## Requirements

### Requirement: Las dependencias de producción no tienen advisories conocidos
El árbol de dependencias de producción resuelto desde el lockfile SHALL no contener advisories de severidad moderate, high o critical. Una excepción SHALL quedar documentada con su justificación en el change que la introduce.

#### Scenario: Auditoría de producción limpia
- **WHEN** se ejecuta `pnpm audit --prod` sobre el lockfile del repositorio
- **THEN** el resultado no reporta hallazgos moderate, high ni critical

#### Scenario: Excepción documentada
- **WHEN** un advisory de producción no puede resolverse (por ejemplo, no existe versión corregida)
- **THEN** el change que lo acepta documenta el advisory, su alcance real en tagman y el motivo de la excepción

### Requirement: Los rangos mínimos declarados excluyen versiones vulnerables
El `package.json` SHALL declarar rangos cuyo mínimo corresponda a una versión sin advisories conocidos, de modo que una instalación con resolución a la versión más baja permitida tampoco incluya versiones afectadas.

#### Scenario: Mínimo de un paquete con advisory corregido
- **WHEN** un advisory afecta a versiones por debajo de `X` de una dependencia directa de producción
- **THEN** el rango declarado en `package.json` para esa dependencia tiene como mínimo una versión `>= X`

#### Scenario: Dependencia transitiva con rango propio
- **WHEN** un advisory afecta a una dependencia transitiva cuyo rango permite una versión corregida
- **THEN** el lockfile del repositorio resuelve una versión corregida, sin necesidad de sobrescribir el rango del paquete intermedio

### Requirement: La actualización de dependencias no cambia el comportamiento observable
Una actualización de dependencias motivada por seguridad SHALL preservar el comportamiento observable de la CLI (flujos interactivos, modo headless, códigos de salida y documento JSON), salvo que el change declare explícitamente lo contrario.

#### Scenario: Flujo de release sin cambios
- **WHEN** se ejecuta un release con las dependencias actualizadas, en un entorno cuyo shell define variables como `EDITOR` o `GIT_*`
- **THEN** el release se completa con el mismo resultado que antes de la actualización
