# Spec Delta

## ADDED Requirements

### Requirement: Cascade pseudo-commit ignores type filters
El pseudo-commit "cascade" SHALL quedar visible con el filtro de vista "solo relevantes" activo y SHALL NOT quitarse por `commits.exclude`, aunque su tipo (`chore`) no sea relevante o esté excluido.

#### Scenario: Filtro de vista activo
- **WHEN** el usuario acepta la cascada de un dependiente y el filtro "solo relevantes" está activo con los relevantes por defecto
- **THEN** el paso 2 del dependiente muestra el pseudo-commit "cascade"

#### Scenario: Chore excluido por config
- **WHEN** el config tiene `"commits": { "exclude": ["chore"] }` y el usuario acepta la cascada de un dependiente
- **THEN** el pseudo-commit "cascade" aparece en el paso 2 y entra al CHANGELOG del dependiente si queda seleccionado
