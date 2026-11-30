# Design

## Context

Motivación: ver proposal.md, "Why". Restricciones del estado actual:

- `README.md` tiene las dos versiones en un solo archivo, separadas por `<a name="english">` y `<a name="español">`. Cada versión tiene ~600 líneas y 43 encabezados.
- La versión inglesa es la más completa: incluye el PR #76. La española no.
- `package.json` publica solo `dist`. npm agrega `README.md` al tarball por convención, pero no `README.es.md`. La página de npm muestra solo `README.md`.
- La fuente de verdad del comportamiento es el código, `CLAUDE.md` y `openspec/specs/`, no el README actual. Hay al menos una sección del README que describe un comportamiento viejo (el selector de tags del GitHub Release).

## Goals / Non-Goals

**Goals:**
- Un lector nuevo llega a un caso de uso parecido al suyo antes de la línea ~120 del README.
- `README.md` y `README.es.md` tienen exactamente la misma lista de encabezados, en el mismo orden y nivel.
- Cada sección del README actual tiene un destino explícito en la estructura nueva.

**Non-Goals:**
- Sitio de documentación (VitePress, GitHub Pages) o carpeta `docs/`.
- Cambiar comportamiento del CLI, mensajes de i18n o `CLAUDE.md` más allá de referencias al README.
- Automatizar el chequeo de paridad ES/EN con un test en `src/`. Se verifica con un comando puntual durante la implementación.

## Decisions

### 1. Un archivo por idioma, no un archivo bilingüe

`README.md` (inglés) y `README.es.md` (español).

- Por qué: con dos versiones de 600 líneas en un archivo, editar una y olvidar la otra pasa desapercibido. Así quedó atrás el español. Un archivo por idioma vuelve visible en el diff qué idioma se tocó.
- Alternativa descartada: reordenar dentro del archivo actual. Es menos trabajo, pero mantiene el problema de la desincronización y un archivo de 1200+ líneas.
- Alternativa descartada: `docs/en/*.md` + `docs/es/*.md` con README corto. Agrega navegación entre archivos y enlaces que se rompen en npm (ver decisión 2). El issue pide orden, no fragmentación.

### 2. Enlaces entre idiomas

- `README.md` → `README.es.md` con URL absoluta de GitHub (`https://github.com/fethabo/tagman/blob/main/README.es.md`). En npmjs.com `README.es.md` no está en el tarball, y una ruta relativa podría no resolver.
- `README.es.md` → `README.md` con ruta relativa: solo se lee en GitHub.
- `README.md` conserva un `<a name="español"></a>` junto al enlace de idioma, así los enlaces viejos a `#español` llegan al enlace hacia la versión en español en lugar del principio de la página.

### 3. Esqueleto común (orden de lectura)

Misma estructura en los dos archivos. Títulos en español entre paréntesis.

```
# tagman                                   banner, tagline, enlace de idioma
## What is tagman (Qué es tagman)          2 párrafos + 5 highlights como máximo
## Quick Start (Inicio rápido)             npx/dlx, menú principal, instalar como dev dependency
## Use cases (Casos de uso)
### Release packages in a pnpm monorepo                (Use case pnpm + Walkthrough 1)
### npm, yarn, bun or custom package directories       (Use case npm/Rush)
### Release from CI or an AI agent                     (Walkthrough 2 + ejemplo headless)
### Publish to GitHub Releases and npm                 (Use case GitHub + npm)
### Create a GitHub Release for an existing tag        (Walkthrough 3, corregido)
### Pre-release on a branch, then graduate             (Walkthrough 4)
### Release a library and the packages that use it     (Walkthrough 5, cascade)
### Run custom logic after a release                   (Use case Plugin)
## Reference (Referencia)
### The release wizard, step by step       mapa de pasos 1/2/2b/3/4/5/6 + back navigation
### Features                               lista completa actual
### Configuration                          JSON + tabla + Commit types
### Keyboard shortcuts
### Bump options                           + sub-flujo de pre-release
### Packages with shared-only commits
### Partial commit selection & reordering  + restricción de merges
### Pre-release graduation                 + guard de merges
### Drafts                                 nuevo
### Interrupted releases                   nuevo: checkpoint, retomar, rollback
### CLI commands & flags                   headless, gates (+ invalid-config), exit codes, JSON
### GitHub token
### Remote access requirements
### Plugins                                API afterRelease + ReleaseResult
### Security model
## About this project (Sobre el proyecto)  nota de origen (antes al principio)
## Roadmap (Hoja de ruta)
```

- Por qué los casos de uso primero: es lo que pide el issue y es la pregunta del lector nuevo ("¿me sirve para mi caso?").
- Por qué fusionar Use Cases y Walkthroughs: hoy son dos secciones sobre "cómo se usa", con ejemplos que se pisan (pnpm estándar aparece en ambas). Cada caso queda como escenario → config (si hace falta) → pasos → resultado.
- Por qué el mapa de pasos abre la referencia: el texto dice "Step 2b" o "Step 5" en muchos lugares y hoy nunca se define qué es cada paso.
- La nota de origen se mueve al final, sin cambiar su texto: es contexto, no algo que se necesite para usar la herramienta.
- Los casos de uso no repiten la referencia: enlazan a la sección correspondiente (por ejemplo, el caso pre-release enlaza a "Pre-release graduation").

### 4. Inglés primero, español como traducción sección por sección

Se escribe primero `README.md` completo y verificado, y después `README.es.md` traduciendo sección por sección.

- Por qué: la versión inglesa es la más actualizada, y una sola fuente evita que las dos diverjan durante la implementación.
- Los datos (flags, `reason`, defaults, atajos) se verifican contra `CLAUDE.md`, `src/config.ts` y los specs, no contra el README viejo.

### 5. Verificación de paridad con un comando puntual

Durante la implementación se compara la estructura de encabezados de los dos archivos. Por ejemplo, contar encabezados por nivel con `grep -c '^## '` / `'^### '` / `'^#### '` en ambos y comparar la secuencia de niveles. No se agrega un test al repo (ver Non-Goals). En `CLAUDE.md` se agrega una regla corta: al cambiar uno de los dos README, actualizar el otro.

## Risks / Trade-offs

- [Se rompen enlaces externos a `#english` / `#español`] → se conserva el anchor `español` en `README.md` (decisión 2). `#english` deja de hacer falta porque `README.md` entero está en inglés.
- [Se pierde contenido al reescribir] → antes de dar por cerrado el cambio, se recorre la lista de los 43 encabezados actuales y se anota el destino de cada uno.
- [La traducción vuelve a divergir con el tiempo] → regla en `CLAUDE.md` + misma estructura de encabezados, que hace evidente cuando falta una sección.
- [Documentar el comportamiento actual de `npm.publish` (siempre `pnpm publish`) lo "consagra"] → se documenta tal cual con una nota, y se propone por separado un cambio para el posible bug.
- [El README queda largo igual (~600 líneas por idioma)] → es aceptable: el orden resuelve el problema del issue, y el lector que llega por un caso de uso no necesita leer la referencia.

## Migration Plan

Un solo PR con los dos README y el ajuste de `CLAUDE.md`. Rollback: revertir el PR. No afecta el paquete publicado hasta el próximo release, que sube el `README.md` nuevo a npm.
