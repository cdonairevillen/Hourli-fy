# Atajos de desarrollo. Uso: make <acción>
# Las recetas solo usan "cd x && comando" para funcionar igual con sh (Git Bash) que con cmd.

.PHONY: up down db-reset install dev dev-api dev-web

# En Windows, npm.cmd: "npm" a secas es un script de bash y make lo lanzaría con el bash de WSL.
NPM := $(if $(filter Windows_NT,$(OS)),npm.cmd,npm)

# Arranca Postgres local y espera a que esté sano.
up:
	docker compose up -d --wait db

# Para los contenedores (los datos se conservan en el volumen).
down:
	docker compose down

# BORRA la BD local (volumen incluido), la vuelve a crear y aplica las migraciones.
db-reset:
	docker compose down -v
	docker compose up -d --wait db
	cd backend && uv run python -m alembic upgrade head

# Instala dependencias de backend y frontend.
install:
	cd backend && uv sync
	cd frontend && $(NPM) install

# BD + API (:8000) + front (:5173) a la vez. Ctrl+C para todo.
dev: up
	"$(MAKE)" -j2 dev-api dev-web

# Con "python -m": Windows bloquea fastapi.exe (como pytest.exe y alembic.exe).
dev-api:
	cd backend && uv run python -m fastapi dev app/main.py

dev-web:
	cd frontend && $(NPM) run dev
