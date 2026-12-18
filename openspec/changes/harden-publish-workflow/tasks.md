# Tasks

## 1. Fijar las actions por SHA

- [x] 1.1 Resolver el SHA de commit de `actions/checkout@v5`, `pnpm/action-setup@v4` y `actions/setup-node@v5` con `gh api repos/<owner>/<repo>/commits/<tag> --jq .sha`, y el tag exacto `vX.Y.Z` que apunta a cada SHA (design.md D1); verificar que cada SHA tiene 40 caracteres hex y que el tag exacto resuelve al mismo SHA
- [x] 1.2 Reemplazar las tres líneas `uses:` de `.github/workflows/publish.yml` por `owner/repo@<sha> # vX.Y.Z`; verificar que `grep -nE 'uses: ' .github/workflows/*.yml | grep -vE '@[0-9a-f]{40} # v[0-9]'` no devuelve nada

## 2. Reducir permisos y credenciales

- [x] 2.1 Agregar `permissions: {}` a nivel workflow en `publish.yml`, manteniendo en el job `publish` solo `id-token: write` y `contents: read`; verificar leyendo el YAML que no hay otros permisos declarados
- [x] 2.2 Agregar `with: persist-credentials: false` al paso de `actions/checkout`; verificar que ningún paso posterior del job usa git autenticado (`grep -n 'git ' .github/workflows/publish.yml`)
- [x] 2.3 Validar la sintaxis del workflow (`actionlint .github/workflows/publish.yml` si está disponible; si no, `node -e` con el parser `yaml` del proyecto para confirmar que el archivo parsea) y verificar que el nombre del archivo sigue siendo `publish.yml`

## 3. Actualizaciones automáticas

- [x] 3.1 Crear `.github/dependabot.yml` con `version: 2`, un update `package-ecosystem: github-actions`, `directory: "/"`, `schedule.interval: weekly`, `cooldown.default-days: 7` y `commit-message.prefix: ci`; verificar que el archivo parsea como YAML

## 4. Integración y política del repositorio

- [x] 4.1 Abrir el PR con los cambios de los grupos 1–3 y mergearlo a `main`; verificar en Insights → Dependency graph → Dependabot que el ecosistema `github-actions` aparece monitoreado
- [x] 4.2 (Manual, usuario) Activar en Settings → Actions → General de `fethabo/tagman` la opción "Require actions to be pinned to a full-length commit SHA"; verificar que `gh api repos/fethabo/tagman/actions/permissions --jq .sha_pinning_required` devuelve `true`
- [x] 4.3 Smoke test del workflow: confirmar con `npm view @fethabo/tagman version` que la versión de `package.json` en `main` **ya está publicada**, recién entonces disparar `gh workflow run publish.yml`; verificar que todos los pasos hasta `npm publish` pasan (incluido "Validate Trusted Publisher context") y que `npm publish` falla solo por versión ya existente. Si la versión no está publicada, saltar este paso y verificar en el próximo release real

## Workflow follow-up

- Archivar el change una vez verificado el primer publish real con el workflow endurecido.
- Evaluar como changes separados: separar build/publish en dos jobs, fijar versión exacta de pnpm (`packageManager`), environment protegido para Trusted Publisher, `zizmor` en CI.
