## Context

Dos lugares crean GitHub Releases:

- `runGithubReleaseFlow()` (`src/commands/github-release.ts`): resuelve el token al inicio; si no hay, ofrece login por navegador o aborta. Después crea un release por tag seleccionado, y cada error es un `p.log.warn` por tag.
- El paso de GitHub Releases de `executeRelease()` (`src/commands/wizard/steps/execute.ts`): misma lógica sin token (login si no es `--yes`), y un `p.log.warn` por paquete que falla. Un release fallido no cambia el resultado del release.

`resolveGithubToken()` (`src/core/token.ts`) devuelve solo el string: `GITHUB_TOKEN` del entorno → `github_token` de `~/.npmrc`. El `.npmrc` del proyecto y `config.github.token` solo generan un aviso. La fuente se pierde.

`createGithubRelease()` (`src/integrations/github.ts`) crea un `Octokit` sin opción `log`. El plugin de request log escribe los errores con `console.error`, en medio del spinner.

El login por navegador (`interactiveGithubLogin()`) ya existe y devuelve un token no persistido.

## Goals / Non-Goals

**Goals:**
- Ante un 401, decir de dónde salió el token y qué hacer con esa fuente.
- No repetir el mismo 401 por cada paquete.
- En modo interactivo, recuperarse en la misma corrida con el login por navegador.
- Sin ruido de Octokit en la salida.

**Non-Goals:**
- Guardar el token nuevo en `~/.npmrc` u otro lugar.
- Validar el token al inicio del comando (agrega una llamada de red a cada corrida).
- El 401 del push HTTPS: ya ofrece login (`git-https-token-auth`).
- Otros errores de la API (403 por permisos, 422 por release existente): siguen como aviso por paquete.

## Decisions

### 1. `resolveGithubTokenWithSource()` y `resolveGithubToken()` como wrapper

```ts
type TokenSource = { kind: "env" } | { kind: "npmrc"; path: string };
async function resolveGithubTokenWithSource(configToken?: string):
  Promise<{ token: string; source: TokenSource } | null>
```

`resolveGithubToken()` pasa a llamarla y devolver `.token`. Los otros llamadores (chequeo de sync, scan, tag-messages) no cambian.

*Alternativa descartada:* cambiar el tipo de retorno de `resolveGithubToken()`. Toca cinco llamadores que no necesitan la fuente.

### 2. Un helper de creación con recuperación, con dependencias inyectables

En `src/integrations/github.ts`:

```ts
type ReleaseRequest = { key: string; tagName: string; body: string; prerelease: boolean };

async function createGithubReleases(
  requests: ReleaseRequest[],
  auth: { token: string; source: TokenSource | null },
  deps: {
    create: (req: ReleaseRequest, token: string) => Promise<string>;   // devuelve html_url
    relogin: () => Promise<string | null>;                             // null = no hubo login
    onFailure: (req: ReleaseRequest, message: string) => void;         // aviso por paquete (no 401)
    onBadCredentials: (source: TokenSource | null) => void;            // mensaje con la fuente
  },
): Promise<{ urls: string[]; token: string }>
```

Comportamiento:
1. Recorre `requests` en orden. Error no-401 → `onFailure` y sigue.
2. Primer 401 → `onBadCredentials(source)` y deja de usar ese token. Llama `relogin()`.
   - Token nuevo → reintenta desde el request que dio 401 (incluido) con el token nuevo. Fuente del token nuevo: `null` (login por navegador).
   - `null` → los requests restantes no se intentan.
3. Un 401 con el token del login → `onBadCredentials(null)` y corta, sin un segundo login.

Devuelve el token final para que `execute.ts` pueda actualizar `ghToken` / `ghContext`.

La inyección permite testear el orden, el corte y el reintento con `node:test`, sin red. Los llamadores pasan el `create` real (Octokit) y su `relogin`.

*Alternativa descartada:* poner la lógica de reintento en cada llamador. Hoy los dos loops ya están duplicados; sumar la recuperación duplicaría también eso.

### 3. Cómo se detecta un 401

`(error as { status?: number }).status === 401`. Octokit lanza `RequestError` con `status`. No se compara el texto `Bad credentials`, que depende de la API.

### 4. `relogin` según el modo

- Interactivo (`getRunMode().interactive`): `ui.confirm(t().githubToken.reloginPrompt)` → si acepta, `interactiveGithubLogin()`. El spinner se detiene antes de la pregunta y se reanuda para el reintento.
- No interactivo: `relogin` devuelve `null` sin preguntar (un `ui.confirm` lanzaría `interaction-required`).

En `execute.ts` se usa `!yes && interactive`, igual que el login por falta de token del mismo paso.

### 5. Mensaje con la fuente

`t().githubToken.badCredentials(source)`:
- `env` → "GitHub rechazó el token (401). Se tomó de la variable de entorno GITHUB_TOKEN: probablemente venció o fue revocado. Actualizala o quitala."
- `npmrc` → "… Se tomó de github_token en <ruta>: … Reemplazá o borrá esa línea."
- `null` (token del login) → "GitHub rechazó el token obtenido con el login."

No se muestra ninguna parte del token.

### 6. Octokit sin logs propios

`new Octokit({ auth, log: { debug() {}, info() {}, warn() {}, error() {} } })`, en `createGithubRelease` y en el lookup de logins del CHANGELOG (`updater.ts`), que ya ignora sus errores. Los errores llegan igual como excepciones.

## Risks / Trade-offs

- [El token del login no se guarda: la próxima corrida vuelve a usar el token vencido y a pedir login] → Es intencional (no persistir credenciales). El mensaje indica cómo corregir la fuente para que no vuelva a pasar.
- [Silenciar Octokit oculta logs útiles para depurar] → Los errores siguen llegando como excepciones con mensaje y status, y tagman los muestra.
- [Un 401 por un token válido sin acceso al repo (fine-grained token de otro owner)] → GitHub responde 404/403 en ese caso, no 401, así que no dispara el corte. Si llegara un 401, el mensaje igual apunta a la fuente correcta.
