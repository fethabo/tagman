## ADDED Requirements

### Requirement: Un 401 al crear releases indica la fuente del token
Cuando la API de GitHub responde 401 al crear un GitHub Release (en `tagman github-release` o en el paso de GitHub Releases de `tagman release`), tagman SHALL mostrar un mensaje que indique de dónde tomó el token (la variable de entorno `GITHUB_TOKEN`, o `github_token` en un `.npmrc` con su ruta) y qué hacer con esa fuente. El mensaje NO SHALL incluir ninguna parte del token.

#### Scenario: Token vencido en ~/.npmrc
- **WHEN** el token viene de `github_token` en `~/.npmrc` y GitHub responde 401
- **THEN** el mensaje indica que el token se tomó de `github_token` en `~/.npmrc` (con la ruta completa) y sugiere reemplazar o borrar esa línea

#### Scenario: Token de la variable de entorno
- **WHEN** el token viene de `GITHUB_TOKEN` y GitHub responde 401
- **THEN** el mensaje indica que el token se tomó de la variable de entorno `GITHUB_TOKEN` y sugiere actualizarla o quitarla

### Requirement: Un 401 corta los releases restantes con ese token
Después del primer 401, tagman NO SHALL intentar crear los releases restantes con el mismo token. Los errores que no son 401 SHALL seguir reportándose por paquete sin cortar el loop.

#### Scenario: Tres releases con token vencido
- **WHEN** se van a crear releases para 3 tags y el primero responde 401
- **THEN** se hace una sola llamada a la API con ese token y se muestra un solo mensaje de 401

#### Scenario: Error que no es 401
- **WHEN** el primero de 2 releases falla con 422 (el release ya existe)
- **THEN** se muestra el aviso de ese paquete y se intenta crear el segundo

### Requirement: En modo interactivo se ofrece el login y se reintenta
En modo interactivo, después del mensaje de 401 tagman SHALL ofrecer el login por navegador. Si el login devuelve un token, SHALL reintentar con ese token el release que dio 401 y los pendientes, sin guardar el token. Si el token del login también recibe 401, SHALL mostrar el mensaje y cortar sin ofrecer otro login.

#### Scenario: Login aceptado
- **WHEN** el primero de 2 releases responde 401, el usuario acepta el login y el login devuelve un token válido
- **THEN** se crean los 2 releases con el token nuevo y se muestran sus URLs

#### Scenario: Login rechazado
- **WHEN** el usuario rechaza el login después del 401
- **THEN** no se intenta ningún release más y el comando termina mostrando 0 releases creados

#### Scenario: El token del login también falla
- **WHEN** el login devuelve un token y el reintento responde 401
- **THEN** se muestra el mensaje de 401 y no se ofrece un segundo login

### Requirement: En modo no interactivo no hay prompt
Con `--yes` o sin TTY, tagman SHALL mostrar el mensaje de 401 con la fuente y NO SHALL preguntar ni abrir el login. El fallo de los GitHub Releases NO SHALL cambiar el resultado ni el código de salida del release.

#### Scenario: Release headless con token vencido
- **WHEN** se ejecuta `tagman release --packages pkg --yes --push` con `github.createRelease: true` y el token responde 401
- **THEN** el mensaje con la fuente sale por stderr, no hay prompt, y el release termina con éxito y código de salida 0

### Requirement: Los logs de Octokit no se imprimen
tagman NO SHALL imprimir los logs internos de Octokit (por ejemplo `POST /repos/... - 401 with id ...`). Los errores de la API SHALL reportarse solo con los mensajes de tagman.

#### Scenario: Release con 401
- **WHEN** la creación de un release responde 401
- **THEN** la salida no contiene la línea de log de request de Octokit
