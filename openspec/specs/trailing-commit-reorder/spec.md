# trailing-commit-reorder Specification

## Purpose
Define cuándo tagman ofrece reordenar commits trailing (levantarlos por encima del commit de release) y qué verifica antes de reescribir la historia local, para que un release nunca se cree sobre un código distinto del seleccionado.

## Requirements

### Requirement: Reorder is not offered when the lift range contains merges
Cuando hay commits trailing y el rango a levantar (desde el commit seleccionado más reciente hasta HEAD) contiene al menos un merge commit, el wizard SHALL NOT ofrecer la opción de reordenar y SHALL mostrar un aviso que explique que el reorden no es posible por los merges. Las demás opciones (agregar todos, continuar sin ellos, volver) SHALL seguir disponibles.

#### Scenario: Merge entre la selección y HEAD
- **WHEN** el usuario deselecciona los commits más nuevos de un paquete y entre el commit seleccionado más reciente y HEAD hay un merge commit
- **THEN** la pregunta de commits trailing no incluye "reordenar", se muestra el aviso de merges y la opción preseleccionada es "agregar todos"

#### Scenario: Historia lineal
- **WHEN** el rango a levantar no contiene merges y sus commits no fueron pusheados
- **THEN** la opción "reordenar" se ofrece y queda preseleccionada, igual que antes

### Requirement: Graduation reorder is blocked when the lift range contains merges
Cuando el usuario deselecciona todos los commits de un paquete en pre-release para graduarlo y el rango desde el último tag hasta HEAD contiene un merge commit, el wizard SHALL bloquear la graduación con un aviso y volver a la selección de commits, sin planificar ningún reorden.

#### Scenario: Graduación con un merge en el rango
- **WHEN** un paquete está en `1.0.0-rc.1`, el usuario deselecciona todos sus commits y entre `pkg@1.0.0-rc.1` y HEAD hay un merge commit
- **THEN** se muestra el aviso de merges y el wizard vuelve a la selección de commits de ese paquete

### Requirement: Execution refuses a reorder plan containing merges
Antes de reescribir la historia local para un reorden, la ejecución SHALL verificar que ningún commit del plan sea un merge. Si alguno lo es, SHALL fallar con un error (exit 1) sin modificar archivos, commits ni tags.

#### Scenario: Plan con merge cargado de un draft viejo
- **WHEN** se reanuda un plan de reorden que incluye un merge commit
- **THEN** el release falla antes de cualquier `reset`, el HEAD y el working tree quedan como estaban y no se crea ningún tag
