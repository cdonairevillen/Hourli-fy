# Changelog

Qué se añade o cambia en cada paso, y por qué. Lo más reciente arriba.
Formato: `## AAAA-MM-DD · rama · resumen`, con una sección por commit.

## 2026-12-05 · main · Color en las labels y donut de doble anillo

Para ver en el donut qué parte se ha ido a cada label, igual que ya pasaba con los proyectos.

- **BD**: `categories.color` (migración `7ac276b23e8e`). Las labels que ya había reciben los 8
  colores de la paleta por orden de creación dentro de su espacio (con más de 8, se repiten).
- **API**: crear y editar una label admite `color` (#RRGGBB, como los proyectos; 422 si no lo
  es). Sin color, la nueva toma el siguiente de la paleta (`services/catalog.py`, también en el
  importador de Clockify), para que dos labels seguidas no salgan iguales. El desglose devuelve el
  color de la label al agrupar por label y, por sublabel, el de su label.
- **Catálogo**: cada label tiene la misma fila de 8 colores que los proyectos. El selector y la
  paleta se comparten (`ColorPicker.tsx`, `lib/palette.ts`).
- **Gráficas**: cada una usa el color de lo que agrupa (proyecto, label, sublabel; las personas,
  la paleta por nombre). Si varios grupos visibles comparten color (las sublabels de una label),
  los siguientes salen en tonos más claros (`color-mix` con el fondo).
- **Donut de doble anillo** con segundo nivel: dentro el primer nivel, fuera el segundo, cada
  trozo dentro del hueco de su grupo. Al señalar uno, el centro dice «Proyecto › Label · horas · %»
  y se atenúa lo que no es de su grupo. Las filas del segundo nivel de la tabla llevan su color.
- Labels sumadas: test con persona + label + sublabel de otra label (se suman, no se cruzan).
- 5 tests nuevos (241 en total). Revisado en el navegador, en claro y oscuro.

## 2026-12-05 · main · Filtros del panel con casillas: combinar personas, proyectos y labels

Para ver el panel de muchas maneras: p. ej. cuánto se ha dedicado a «arte» (Animación 2D + 3D
juntas), o solo lo de tres personas concretas.

- **API**: los filtros de `/reports/*` admiten varios valores repitiendo el parámetro
  (`?user_id=a&user_id=b`); uno solo sigue funcionando. En SQL, `IN (...)`.
- **Labels en árbol**: un registro entra si su label está marcada (con cualquier sublabel o sin
  ella) **o** si su sublabel está marcada. Así se mezcla «toda la 3D» con «solo Fondos de 2D».
  Entre filtros distintos (personas, proyectos, labels) sigue siendo AND.
- **Front** (`FilterPickers.tsx`, con el Popover de Radix): Personas, Proyectos y Labels pasan a
  ser listas con casillas, con «Marcar todo» / «Quitar filtro» y buscador si la lista es larga.
  Las labels van en árbol; una label con solo algunas sublabels marcadas sale «a medias», y con
  todas marcadas cuenta como entera. Sustituye a los desplegables Label y Sublabel.
- Una persona marcada sin horas no cambia el total. Barras, desglose, donut y lista de tareas
  usan siempre la misma combinación.
- 5 tests nuevos (236 en total). Revisado en el navegador con los datos demo.

## 2026-12-05 · main · `make dev` funciona en Windows

- La API se lanza con `python -m fastapi dev` (Windows bloquea `fastapi.exe`, como `pytest.exe`).
- El front, con `npm.cmd` en Windows: con `npm` a secas, el make de GnuWin32 ejecutaba ese script
  de bash con el `bash.exe` de WSL (`C:\Windows\System32`), que no tiene Linux instalado.

## 2026-12-04 · main · Panel con barras apiladas, desglose y donut; labels sin asignar ocultas

**Panel del dueño**: los filtros se quedan igual; cambia cómo se ven los datos (estilo Clockify).

- **Desglose** (`GET /reports/breakdown?group_by=…&then_by=…`, mismos filtros que `/summary`):
  agrupa por proyecto, persona, label o sublabel, con un segundo nivel opcional, y da las horas de
  cada grupo por día. Todo en SQL (GROUP BY); las sublabels vacías salen como «sin sublabel».
- **Barras por día apiladas** por la agrupación elegida, con el total del día encima (si cabe) y
  tooltip con el desglose. **Tabla agrupada** (nº de tareas, color, horas, %) que se despliega al
  segundo nivel, y **donut** con el total en el centro. Sustituyen a las tarjetas «Por persona /
  proyecto / label». Por defecto, Proyecto → Label.
- **Colores**: los proyectos usan el suyo; personas y labels, una paleta de 8 tonos en orden fijo
  (`--series-1…8` en `index.css`) pasada por el validador de daltonismo en claro y oscuro. Con más
  de 8 grupos, los 7 mayores llevan color y el resto va a «Otros» (gris). El color se reparte por
  nombre, no por puesto, para que no cambie al reordenarse (`lib/chartSeries.ts`).
- Revisado en el navegador (claro, oscuro y móvil) con datos de prueba.

**Labels**: una label sin nadie asignado ya no la ve todo el mundo, solo el dueño (menos lioso).
La forma de trabajar: «Rellenar desde el historial» en `/admin/labels` y luego retoques a mano.
Atajos para marcar a todos: «todos» por fila en el admin y «Marcar a todos» en «Personas».
Los tests que registraban con un miembro ahora le asignan antes las labels (`give_labels`).
- 7 tests nuevos del desglose (231 en total).

## 2026-12-04 · main · Labels asignadas a personas

Para que quien trabaja en 2D no vea las labels de 3D (y al revés).

- **Regla**: una label sin nadie asignado la ve todo el mundo (así las que ya existían siguen
  igual); con personas asignadas, solo ellas. El dueño usa siempre todas. Las sublabels van con su
  label.
- **BD**: tabla `category_members` (label, persona), migración `dc2183815f6c`. Son permisos, no
  registros: al cambiar la lista se borran y se reescriben.
- **API**: `GET /categories` devuelve `user_ids` en cada label (vacía = todos). Se siguen
  devolviendo todas: hacen falta para poner nombre a registros antiguos. `PUT
  /categories/{id}/members` (solo el dueño) sustituye la lista; 422 si alguien no es miembro.
- **Al registrar** (manual, cronómetro o editar): elegir una label no asignada da 422. Como con
  las archivadas, solo al elegirla: un registro antiguo se puede seguir editando.
- **Expulsar o eliminar una cuenta** quita a esa persona de las labels; **reclamar un fantasma**
  le pasa sus labels; **borrar un espacio** borra también sus asignaciones.
- **Front**: botón «Personas» en cada label del Catálogo (lista de miembros con casillas). En la
  hoja de tareas los desplegables muestran solo `myCategories`; una label antigua que ya no se
  puede elegir sale como «(no disponible)» en vez de «(archivada)».
- **Admin** (`/admin/labels`, plantilla `admin_labels.html`): se elige un espacio y sale una tabla
  labels × miembros con casillas que se guarda de una vez. Botón «Rellenar desde el historial»:
  asigna a cada persona las labels con las que ya tiene horas (solo añade; el dueño no cuenta).
  Es un botón y no una migración para decidir cuándo y en qué espacio, y revisar el resultado.
  La lógica está en `services/access.py` (`replace_category_users`,
  `assign_categories_from_history`), compartida con la ruta del dueño.
- 17 tests nuevos en `tests/test_category_access.py` (224 en total).

## 2026-11-20 · main · Makefile y documentación al día

- **Desplegado**: el importador de Clockify ya está en producción.
- `Makefile` en la raíz con `up`, `down`, `db-reset` (borra la BD local), `install` y `dev` (BD,
  API y web a la vez; `dev-api` y `dev-web` por separado). `make dev` necesita GNU Make 4: el 3.81
  de GnuWin32 no sabe lanzar el `make` interno si su ruta tiene espacios.
- `README.md`: estado de las fases (5 y 9 hechas, la app en producción), sección «Importar desde
  Clockify», fantasmas y links para reclamar (vocabulario, permisos, modelo de datos, admin),
  emails por Gmail en vez de Resend, módulos que faltaban (`frontend.py`, `imports.py`,
  `clockify_*`, `ghosts.py`, `ThemeToggle`, `floatingWindow`, `ImportCard`), 207 tests y `make`.
- `docs/REQUISITOS.md`: despliegue marcado como hecho (Cloud Run, Supabase, copias, Gmail, sin
  dominio), privacidad rellenada, variables de email al día y presupuesto con alerta aplazado.
- **Privacidad** (`PrivacyPage.tsx`): explica que se guardan el nombre y las horas importadas de
  Clockify de quien aún no tiene cuenta, cómo reclamarlas y cómo pedir que se borren.
- **Datos reales fuera del repo** (es público): los tests y comentarios del importador usaban
  nombres de personas y textos de tareas de los PDF reales; ahora son inventados.
- `CLAUDE.md`: comandos de `make`.

## 2026-11-20 · main · Importador de PDFs de Clockify y usuarios fantasma

Para meter de golpe las horas de 2024-2026 que estaban en Clockify (solo quedan los PDF
«Informe detallado»).

- **Sin IA**: el PDF tiene texto real con una maqueta fija. `pdfplumber` da la posición de cada
  palabra: la X dice la columna (fecha, descripción, duración, usuario) y el color separa la
  descripción (negro) de «proyecto - tarea» (gris). Descripciones partidas en varias líneas, `+1`
  (acaba al día siguiente), `(Sin Descripción)` y entradas que cruzan de página incluidas.
- **Comprobación**: la suma de las entradas tiene que cuadrar al segundo con el `Total:` del PDF;
  si no, no se importa nada. Con los 3 PDFs reales cuadra (90, 1588 y 1583 entradas).
- **Traducción al modelo**: todo va a un proyecto (se elige o se crea). «Guion y música - Banda
  sonora - Tema 1» → label «Guion y música», sublabel «Banda sonora - Tema 1»; se pueden cambiar
  en la vista previa. Horas de España → UTC; el fin es inicio + duración (así cuadra también el día
  del cambio de hora).
- **Lo que la BD no admite y Clockify sí**: solapes de una misma persona (se mueve detrás, con la
  misma duración: así los totales no cambian), entradas de más de 24 h (se parten) y de 0 s (no se
  guardan). Se cuentan en el resultado.
- **Sin duplicados**: cada registro guarda la huella de su entrada original (`import_key`, único por
  espacio); reimportar el mismo PDF no crea nada.
- **Usuarios fantasma**: quien no tiene cuenta queda como fantasma (no puede entrar). El dueño (en
  Equipo) o el admin generan un «Link para reclamar» de un solo uso; quien lo acepta se queda sus
  horas y sus accesos. Si alguna se solapa con las suyas, no se mueve nada (409).
- **Dos entradas**: pestaña **Importar** del dueño y `/admin/import` (cualquier espacio). Las dos
  usan el mismo servicio. Migración `4aa43a9bfaee`.

## 2026-11-06 · main · Fase 9: peticiones de los usuarios

Detalle, plan y decisiones en [CHANGELOG-fase-9.md](CHANGELOG-fase-9.md). Desde aquí se trabaja en
`main`.

- **Paso 1 · Copias de seguridad**: primera copia hecha y restauración probada. El workflow recorta
  los secretos, `.gitignore` ignora las copias y la guía explica cómo restaurar en una BD vacía.
- **Paso 2 · Modo oscuro**: botón luna/sol en la cabecera; se recuerda en el navegador y, sin
  elección, sigue al sistema.
- **Paso 3 · Periodos de 14 días**: bloques seguidos desde el sábado 7-nov-2026 en vez de
  quincenas A/B; `period=AAAA-MM-DD`. Panel y Mi hoja con "2 semanas".
- **Paso 4 · Autocompletar**: al escribir una tarea se sugieren las mías anteriores en ese
  proyecto; al elegir una se ponen su label y sublabel.
- **Paso 5 · Ventanita del cronómetro**: botón ⧉ que abre el cronómetro en una ventana siempre
  encima (Chrome/Edge) o emergente (resto), y el tiempo en el título de la pestaña.
- **Paso 5b · Rango en Mi hoja**: botón "Rango" con desde/hasta, hasta 31 días.
- **Paso 6 · Desplegado** en Cloud Run y comprobado.
- **Paso 6b · Desplegables en modo oscuro**: la lista abierta salía blanca con letras blancas.
- **Paso 7 · Recuperar la contraseña**: los emails no salían en producción (`console`). Ahora se
  envían por Gmail (SMTP) y el admin puede generar un link a mano desde `/admin`.
- Ideas para más adelante: labels con color y estadísticas del proyecto (ver el detalle).

## 2026-10-10 · master · Despliegue: la web pasa a Cloud Run (sin Cloudflare)

- **Motivo**: desde España, las IPs de Cloudflare de `hourli-fy.pages.dev` estaban bloqueadas (los
  bloqueos de LaLiga en partido): la web no cargaba, aunque la API sí respondía.
- **Ahora la API sirve también la web** (`backend/app/frontend.py`, activo solo con `STATIC_DIR`):
  `/assets` y los archivos de `public/` tal cual, y cualquier otra ruta que no sea `/api` ni
  `/admin` devuelve `index.html` (React Router). Una ruta de la API inexistente sigue siendo un 404
  JSON. Con test (`tests/test_frontend.py`, 4).
- `Dockerfile` en la raíz (antes `backend/Dockerfile`): compila la web con Node 22 y la mete en la
  imagen de la API. Se despliega con `gcloud run deploy --source .`. `.dockerignore` y
  `.gcloudignore` dejan fuera `.env`, `.git`, `node_modules`, etc.
- Fuera la Pages Function de Cloudflare (`frontend/functions/`).
- Probado en local con la imagen completa: login, rutas de React, `/api`, `/admin` y registro.
- `docs/DESPLIEGUE.md` actualizado, con una sección para pasar del despliegue con Cloudflare.

## 2026-10-10 · master · Preparar el despliegue y copias de seguridad

Guía paso a paso en [DESPLIEGUE.md](DESPLIEGUE.md), pensada para hacerlo solo y desde el navegador.

- `backend/Dockerfile` y `.dockerignore`: imagen para Cloud Run. Al arrancar aplica
  `alembic upgrade head`, así una BD vacía (Supabase nueva) se crea sola. Probada en local contra
  una BD vacía: crea las tablas, registra y el admin redirige con `https://`.
- `frontend/functions/api/[[path]].js`: Pages Function que reenvía `/api/*` a Cloud Run. La web y
  la API comparten dominio, así que la cookie es "propia" (Safari y los bloqueadores no la tiran)
  y no hace falta CORS ni `SameSite=None`.
- Enlace "Admin" con `VITE_ADMIN_URL`: en producción el panel se abre directamente en Cloud Run.
- `alembic/env.py`: el `%` de una contraseña ya no rompe la URL.
- `.github/workflows/backup-db.yml`: copia diaria de la BD (`pg_dump` cifrado con gpg, 30 días
  como artefacto). El plan gratuito de Supabase no da copias descargables. Copia y restauración
  probadas en local.
- "Salir" y "Eliminar cuenta" llevan al login (detalle en la fase 8).

## 2026-10-10 · master · Fase 8: acceso por proyecto y borrar espacios/proyectos

Detalle en [CHANGELOG-fase-8.md](CHANGELOG-fase-8.md). Va antes del despliegue.

## 2026-10-08 · master · Fase 7: cuentas con email y contraseña, y panel de admin

Detalle en [CHANGELOG-fase-7.md](CHANGELOG-fase-7.md). Va antes del despliegue.

## 2026-10-07 · master · Fase 6 (parte): gráficas del panel

Detalle en [CHANGELOG-fase-6.md](CHANGELOG-fase-6.md). Supabase Realtime queda para después del despliegue.

## 2026-10-07 · master · Fase 5 (parte de código): eliminar la cuenta y privacidad

Detalle en [CHANGELOG-fase-5.md](CHANGELOG-fase-5.md). El despliegue en sí se hará en pareja.

## 2026-10-07 · master · Fase 4: panel del dueño

Detalle completo, qué hay que saber y commits propuestos en [CHANGELOG-fase-4.md](CHANGELOG-fase-4.md).

## 2026-10-05 · master · Fase 3: registro de tareas, cronómetro y hoja de horas

Detalle completo, qué hay que saber y commits propuestos en [CHANGELOG-fase-3.md](CHANGELOG-fase-3.md).

## 2026-10-05 · master · Fase 2: catálogo (proyectos, labels y sublabels)

Detalle completo, qué hay que saber y commits propuestos en [CHANGELOG-fase-2.md](CHANGELOG-fase-2.md).

## 2026-10-02 · master · Fase 1: login con Google y espacios

Detalle completo, qué hay que saber y commits propuestos en [CHANGELOG-fase-1.md](CHANGELOG-fase-1.md).

## 2026-10-02 · master · Fase 0: todo arranca en local

### chore: cierre de la Fase 0 tras la prueba en local
- Probado: Postgres 16 en Docker sano, `alembic upgrade head`, `pytest`, `ruff`, API en `:8000` y front en `:5173` mostrando "API: ok" a través del proxy de Vite.
- `backend/alembic/versions/.gitkeep`: git no guarda carpetas vacías y sin ella `alembic revision` falla en un clon nuevo.
- `alembic/env.py` pasado por `ruff format` para que `ruff format --check` quede limpio.
- Los `.env` se crean en local desde los `.env.example` (no se suben al repo).

### docs: estructura del repositorio y convenciones
- `README.md` raíz, `CLAUDE.md`, `.gitignore` raíz.
- `docs/development-workflow.md`: flujo de `ft_trascendance` adaptado a un solo autor (`main` + `feature/*`, `fix/*`, `poc/*`, `hotfix/*`).
- `docs/CHANGELOG.md` (este archivo) y `specs/` (`api/` y `workflows/`), con la misma estructura que trascendance.

### backend: esqueleto FastAPI con config y endpoint de salud
- Proyecto uv con Python 3.12: FastAPI, SQLModel, Alembic, psycopg 3, pydantic-settings; dev: pytest, httpx2, ruff.
- `app/main.py` con CORS y router `/api`; `app/core/config.py` (Settings desde `.env`); `app/db.py` (engine + sesión).
- `GET /api/health` y su test (`tests/test_health.py`).
- `scripts/export_openapi.py` genera `specs/api/openapi.yaml` desde la app, para que el contrato no se desincronice.
- `backend/.env.example` con `DATABASE_URL`, `SECRET_KEY`, `CORS_ORIGINS`.

### backend: Alembic configurado sobre SQLModel
- `alembic/env.py` usa `SQLModel.metadata` y la URL de `settings`; `alembic.ini` ya no lleva credenciales.
- `app/models/` vacío: las tablas llegan en la Fase 1 con su migración.
- Se ejecuta con `uv run python -m alembic` porque Smart App Control bloquea `alembic.exe` en este equipo.

### infra: Postgres local con Docker Compose
- `docker-compose.yml`: servicio `db` (postgres:16, puerto 5432, volumen persistente, healthcheck).
- `.env.example` raíz con las credenciales del Postgres local.

### frontend: React + Vite + TS con Tailwind, shadcn/ui y TanStack Query
- Plantilla Vite 8 `react-ts`, Tailwind v4 (`@tailwindcss/vite`), shadcn/ui (`button`, `card`), TanStack Query.
- Proxy de Vite `/api` → `127.0.0.1:8000` y alias `@/` → `src/`.
- Página inicial que consulta `/api/health` y muestra el estado de la API.
- ESLint en lugar de oxlint: Smart App Control bloquea el binario nativo de oxlint.
