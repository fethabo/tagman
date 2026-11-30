# Proposal

## Why

El issue #36 dice que la documentación está "realmente caótica" y pide priorizar los casos de uso antes del detalle de pasos y del listado completo de features. Hoy `README.md` (1256 líneas, inglés y español en un mismo archivo) abre con 20 bullets de features y llega a "Use Cases" recién en la línea 404, después de toda la referencia. Además, la mitad en español quedó atrás de la inglesa (le faltan el filtro por tipo de commit del PR #76 y la tecla `f`), y ninguna de las dos refleja cambios recientes (PR #77, `invalid-config`, borradores).

## What Changes

- **BREAKING (enlaces):** el README se separa por idioma. `README.md` queda en inglés y `README.es.md` en español, con un enlace cruzado al principio de cada uno. Los anchors `#english` y `#español` dejan de existir.
- Cada archivo sigue el mismo orden: qué es + Quick Start → casos de uso → guías paso a paso → referencia completa. Ambos idiomas tienen la misma estructura de encabezados.
- "Use Cases" y "Walkthroughs" se fusionan en una sola sección de casos de uso, sin ejemplos repetidos.
- La referencia presenta una sola vez el mapa de pasos del wizard (1, 2, 2b, 3, 4 cascade, 5, 6), así las menciones a "Step 2b" o "Step 5" tienen a qué remitir.
- El caso de uso de plugins sale de "Remote access requirements", donde quedó mal anidado.
- No se pierde contenido: cada sección actual tiene un lugar en la estructura nueva.
- Se corrigen brechas:
  - Español: config `commits.exclude` / `commits.relevant`, subsección "Tipos de commit" y tecla `f`.
  - Ambos idiomas: `invalid-config` en la lista de `reason`, y el chequeo de `tagName: "version-only"` con más de un paquete.
  - Guía del GitHub Release desde tag existente: el selector de tags tiene dos pasos y agrupa por paquete (hoy dice "lists all local tags").
  - Reorden trailing: no se ofrece si el rango tiene merges, y la graduación por deselección se bloquea en ese caso (PR #77).
  - Secciones nuevas de borradores (`.tagman-draft.json`) y de recuperación de un release interrumpido (retomar o rollback del checkpoint).

Fuera de alcance: `npm.publish` siempre ejecuta `pnpm publish` (`src/integrations/npm.ts:6`) aunque `workspace` sea npm, yarn o bun. Es un posible bug de comportamiento y va en un cambio aparte; este cambio documenta el comportamiento actual tal como es.

## Capabilities

### New Capabilities
<!-- ninguna: cambio solo de documentación -->

### Modified Capabilities
<!-- ninguna: no cambia el comportamiento del CLI -->

Sin deltas de spec: el cambio no modifica comportamiento, así que `.openspec.yaml` lleva `skip_specs: true`.

## Impact

- `README.md`: reescrito en inglés con el orden nuevo.
- `README.es.md` (nuevo): versión en español con la misma estructura.
- `CLAUDE.md`: revisar si menciona el README o sus anchors; agregar `README.es.md` si corresponde.
- Enlaces externos a `README.md#español` (por ejemplo, desde issues o la página de npm) dejan de apuntar a la sección.
- Sin cambios en `src/`, tests ni en el paquete publicado. `files` en `package.json` es `["dist"]`: npm incluye `README.md` pero no `README.es.md`.
