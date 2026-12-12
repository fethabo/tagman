# Spec Delta

## ADDED Requirements

### Requirement: La inyección por entorno del token no es bloqueada ni degradada por las protecciones de git
La inyección efímera del token mediante variables de entorno de configuración de git SHALL seguir funcionando con las protecciones de seguridad de la librería de git en vigor, permitiendo únicamente la clave de configuración estrictamente necesaria para la cabecera de autorización y ninguna otra.

#### Scenario: Fetch autenticado por token
- **WHEN** el remoto es HTTPS+GitHub, existe un token resuelto y se ejecuta el fetch de sincronización
- **THEN** la operación se autentica con el token y no es rechazada por las protecciones de entorno o de configuración

#### Scenario: Push autenticado por token tras login
- **WHEN** el push falla por credenciales, el usuario completa el login interactivo y se reintenta
- **THEN** el reintento se autentica con el token inyectado y el push se completa

#### Scenario: Solo se permite la cabecera de autorización
- **WHEN** se inyecta el token por entorno
- **THEN** la única clave de configuración que tagman habilita para esa inyección es la de la cabecera HTTP de autorización; cualquier otra clave inyectada por entorno es rechazada

#### Scenario: El token no aparece en advertencias ni errores
- **WHEN** la librería de git emite una advertencia o error relativo a configuración o entorno durante una operación autenticada
- **THEN** el mensaje mostrado al usuario no contiene el valor del token
