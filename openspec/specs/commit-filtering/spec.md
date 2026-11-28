# commit-filtering Specification

## Purpose
Define qué commits entran a las listas de selección del wizard según su tipo y cómo el usuario filtra la vista de esas listas, para reducir el ruido de merges y commits menores (issues #69 y #63).

## Requirements

### Requirement: Commit type classification
Cada commit listado SHALL tener un único tipo: `merge` si tiene más de un padre (sin importar su mensaje); si no, el `type` convencional de su encabezado en minúsculas; si no es convencional, `other`.

#### Scenario: Merge de PR
- **WHEN** un commit tiene dos padres y su mensaje es `Merge pull request #75 from org/rama`
- **THEN** su tipo es `merge`

#### Scenario: Merge con mensaje editado
- **WHEN** un commit tiene dos padres y su mensaje es `feat: integra rama de pagos`
- **THEN** su tipo es `merge`

#### Scenario: Commit convencional
- **WHEN** un commit de un padre tiene el mensaje `Docs(readme): corrige typo`
- **THEN** su tipo es `docs`

#### Scenario: Commit no convencional
- **WHEN** un commit de un padre tiene el mensaje `arreglo rápido`
- **THEN** su tipo es `other`

### Requirement: Excluded commit types
Los commits cuyo tipo esté en `commits.exclude` del config SHALL quitarse de todas las listas de commits (del paquete, compartidas del workspace y del ciclo de graduación) antes de mostrarlas, en modo interactivo y headless. Un commit excluido no SHALL aparecer en el CHANGELOG ni en el mensaje del tag.

#### Scenario: Excluir merges
- **WHEN** el config tiene `"commits": { "exclude": ["merge"] }` y hay commits sin liberar `feat: a`, `Merge pull request #1 …` y `fix: b`
- **THEN** la lista de selección muestra solo `feat: a` y `fix: b`, y el CHANGELOG generado no menciona el merge

#### Scenario: Exclusión en headless
- **WHEN** se corre `tagman release --packages pkg --yes` con `"exclude": ["docs"]` y el paquete tiene `feat: a` y `docs: b`
- **THEN** el release incluye solo `feat: a`

#### Scenario: Sin config
- **WHEN** el config no define `commits`
- **THEN** ningún commit se excluye por tipo

### Requirement: Breaking commits are never excluded
Un commit marcado como breaking (`type!:` / `type(scope)!:` en el encabezado, o `BREAKING CHANGE` en el mensaje) SHALL permanecer en las listas aunque su tipo esté en `commits.exclude`.

#### Scenario: Chore breaking con chore excluido
- **WHEN** `"exclude": ["chore"]` y existe el commit `chore!: elimina soporte de node 18`
- **THEN** el commit aparece en la lista de selección

### Requirement: Package with all commits excluded
Si la exclusión deja vacías las listas de un paquete, el paquete SHALL tratarse igual que un paquete sin commits nuevos.

#### Scenario: Solo docs excluidos
- **WHEN** `"exclude": ["docs"]` y los únicos commits sin liberar de `pkg` son de tipo `docs`
- **THEN** `pkg` no se ofrece como candidato con commits

### Requirement: Relevant-only view toggle
Las dos listas de selección de commits (del paquete y compartidas del workspace) SHALL ofrecer la tecla `[f]`, mostrada en la barra de ayuda, que alterna entre mostrar todos los commits y mostrar solo los relevantes. Un commit es relevante si su tipo está en `commits.relevant` (default `feat`, `fix`, `perf`) o si es breaking. La vista inicial muestra todos.

#### Scenario: Activar el filtro
- **WHEN** la lista tiene `feat: a`, `docs: b` y `fix: c`, y el usuario presiona `[f]`
- **THEN** la lista muestra solo `feat: a` y `fix: c`

#### Scenario: Volver a todos
- **WHEN** el filtro está activo y el usuario presiona `[f]` otra vez
- **THEN** la lista vuelve a mostrar los tres commits

#### Scenario: Relevantes configurados
- **WHEN** el config tiene `"relevant": ["feat"]` y el filtro está activo
- **THEN** `fix: c` queda oculto

### Requirement: Hidden commits keep their selection
Ocultar un commit con el filtro de vista SHALL NOT cambiar su estado de selección. Al confirmar, el resultado SHALL incluir los commits ocultos que estaban seleccionados.

#### Scenario: Seleccionado y oculto
- **WHEN** `docs: b` está seleccionado, el usuario activa el filtro y confirma
- **THEN** `docs: b` entra al release

### Requirement: Hidden commit counter
Mientras el filtro de vista está activo, la lista SHALL mostrar cuántos commits están ocultos y cuántos de esos están seleccionados. Si no queda ningún commit visible, SHALL mostrar un aviso de lista vacía en lugar de una lista en blanco.

#### Scenario: Contador
- **WHEN** el filtro oculta 5 commits y 3 de ellos están seleccionados
- **THEN** el encabezado indica 5 ocultos y 3 seleccionados entre los ocultos

#### Scenario: Ningún relevante
- **WHEN** todos los commits de la lista son de tipo `docs` y el filtro está activo
- **THEN** la lista muestra un aviso de que no hay commits relevantes y cuántos hay ocultos

### Requirement: Bulk selection acts on visible commits
Con el filtro de vista activo, `[a]` (seleccionar todos) y `[n]` (deseleccionar todos) SHALL afectar solo a los commits visibles y conservar el estado de los ocultos.

#### Scenario: Deseleccionar visibles
- **WHEN** todos los commits están seleccionados, el filtro está activo y el usuario presiona `[n]`
- **THEN** los commits visibles quedan deseleccionados y los ocultos siguen seleccionados

### Requirement: Filter state persists within a run
El estado del filtro de vista SHALL mantenerse entre todas las listas de selección de commits de una misma corrida del wizard, y SHALL NOT guardarse entre corridas.

#### Scenario: Siguiente paquete
- **WHEN** el usuario activa el filtro en la lista de `pkg-a` y avanza a la lista de `pkg-b`
- **THEN** la lista de `pkg-b` se abre con el filtro activo

#### Scenario: Nueva corrida
- **WHEN** el usuario termina la corrida con el filtro activo y vuelve a ejecutar `tagman release`
- **THEN** la primera lista se abre mostrando todos los commits
