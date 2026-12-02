## MODIFIED Requirements

### Requirement: Documento de fallo
Si el release no se completa, el documento SHALL tener la forma `{ "success": false, "reason": <código>, "message": <texto> }`. Los valores de `reason` son:
- `no-commits`
- `cancelled` (cancelación interactiva; código de salida 0)
- `packages-required`
- `package-not-found`
- `dirty-tree`
- `behind-remote`
- `pending-checkpoint`
- `interaction-required`
- `invalid-config` (combinación de config y workspace que ninguna respuesta corrige, en cualquier modo; #74)
- `tag-exists` (un tag planificado ya existe localmente, en cualquier modo; incluye `tags`)
- `git-identity-unknown` (git no puede resolver la identidad de autor o de committer, en cualquier modo; #79)
- `error`

#### Scenario: Nada para liberar
- **WHEN** no hay candidatos y se corre con `--yes --json`
- **THEN** stdout contiene `{ "success": false, "reason": "no-commits", ... }` y el código de salida es 0

#### Scenario: Faltan paquetes
- **WHEN** se corre `--yes --json` sin `--packages`
- **THEN** `reason` es `packages-required`, el documento incluye `candidates` con los nombres de los paquetes candidatos, y el código de salida es 1

#### Scenario: Prompt sin interacción
- **WHEN** se alcanza un prompt en modo no interactivo con `--json`
- **THEN** `reason` es `interaction-required` y el código de salida es 2

#### Scenario: Error inesperado
- **WHEN** ocurre un error no controlado con `--json`
- **THEN** `reason` es `error`, `message` contiene la descripción y el código de salida es 1

