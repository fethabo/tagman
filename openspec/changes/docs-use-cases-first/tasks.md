# Tasks

## 1. Inventario y verificación de datos

- [ ] 1.1 Listar los 43 encabezados de la versión inglesa del `README.md` actual con el destino de cada uno en el esqueleto de design.md (decisión 3), en una tabla de trabajo fuera del repo. Verificar que ningún encabezado queda sin destino.
- [ ] 1.2 Verificar contra el código los datos que el README nuevo afirma y que hoy faltan o están mal: selector de tags del GitHub Release (`src/commands/github-release.ts`, spec `github-release-tag-picker`), restricción de merges en reorden y graduación (spec `trailing-commit-reorder`), gate `invalid-config` de `version-only`, flujo de borradores (`src/core/draft.ts`, `wizard/index.ts`) y recuperación de checkpoint (`wizard/steps/checkpoint.ts`). Verificar anotando para cada uno el archivo y comportamiento confirmado.

## 2. README.md en inglés

- [ ] 2.1 Escribir encabezado, "What is tagman" y "Quick Start" según el esqueleto, con enlace absoluto a `README.es.md` y el anchor `<a name="español"></a>` junto al enlace de idioma. Verificar que "Use cases" empieza antes de la línea ~120.
- [ ] 2.2 Escribir "Use cases" fusionando Use Cases y Walkthroughs (8 casos del esqueleto), cada uno como escenario → config → pasos → resultado, enlazando a la referencia en lugar de repetirla. Corregir el caso del GitHub Release desde tag existente (selector en dos pasos, agrupado por paquete). Verificar que ningún ejemplo aparece dos veces.
- [ ] 2.3 Escribir "The release wizard, step by step" con la tabla de pasos 1/2/2b/3/4/5/6 y la back navigation. Verificar que cada mención a un paso en el resto del README coincide con la tabla.
- [ ] 2.4 Mover a "Reference" las secciones existentes (Features, Configuration + Commit types, Keyboard shortcuts, Bump options, Shared-only, Partial selection, Graduation, CLI, GitHub token, Remote access, Plugins, Security model) sin perder contenido. Agregar la restricción de merges del PR #77 en la nota de reorder y en la tabla de guards de graduación, `invalid-config` en la lista de `reason` y en las gates, y una nota de que `npm.publish` ejecuta `pnpm publish`. Verificar comparando con `CLAUDE.md` (CLI Reference, Trailing commit reorder).
- [ ] 2.5 Escribir las secciones nuevas "Drafts" e "Interrupted releases" a partir de lo verificado en 1.2. Verificar que describen las opciones que muestra hoy el wizard (proceed / save as draft / go back; resume / discard; resume / rollback).
- [ ] 2.6 Mover la nota de origen a "About this project" y dejar "Roadmap" al final. Verificar contra la tabla de 1.1 que los 43 encabezados tienen su contenido en el archivo nuevo.

## 3. README.es.md en español

- [ ] 3.1 Crear `README.es.md` traduciendo `README.md` sección por sección, con enlace relativo a `README.md` arriba. Incluir lo que hoy falta en español: `commits.exclude` / `commits.relevant`, "Tipos de commit" y la tecla `f`. Verificar que la secuencia de niveles de encabezado (`##`, `###`, `####`) es idéntica a la de `README.md`.
- [ ] 3.2 Revisar que los anchors internos de `README.es.md` apuntan a los encabezados en español. Verificar abriendo los enlaces en la vista previa de GitHub o recorriendo cada `](#...)` contra los encabezados.

## 4. Referencias y convención

- [ ] 4.1 Buscar referencias al README o a `#english` / `#español` en `CLAUDE.md`, `agents.md`, `ROADMAP.md` y `.github/` y actualizarlas. Verificar con una búsqueda de `README` y `#espa` que no quedan referencias rotas.
- [ ] 4.2 Agregar en `CLAUDE.md` una regla corta: `README.md` (inglés) y `README.es.md` (español) mantienen la misma estructura de encabezados, y cambiar uno implica actualizar el otro. Verificar releyendo la sección.

## 5. Verificación final

- [ ] 5.1 Revisar los dos README en la vista previa de Markdown (render de tablas, bloques de código y enlaces entre idiomas). Verificar que el enlace de `README.md` a `README.es.md` usa la URL absoluta de GitHub.

## Workflow follow-up

- Proponer aparte el posible bug de `npm.publish` con `workspace` distinto de pnpm (`src/integrations/npm.ts:6`).
- Cerrar el issue #36 con el PR.
- Archivar el cambio con `/opsx:archive` después del merge.
