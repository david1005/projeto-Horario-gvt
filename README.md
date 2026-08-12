# Horario GVT

Sistema web para organizar matriz curricular, professores, turmas, cargas horarias e montagem de horarios escolares.

## Stack

- Backend: FastAPI + SQLAlchemy
- Banco: PostgreSQL em producao, SQLite opcional em desenvolvimento
- Frontend: React + TypeScript + Vite

## Rodar localmente

Banco PostgreSQL:

```bash
docker compose up -d
```

Backend:

```bash
cd backend
.\.venv\Scripts\python.exe run.py
```

Frontend:

```bash
cd frontend
npm run dev
```

Acesse:

- Frontend: `http://127.0.0.1:5173`
- API: `http://127.0.0.1:8000/docs`

## Login inicial

- Email: `admin@gvt.com`
- Senha: `admin1234`

## Migrar SQLite para PostgreSQL

```bash
cd backend
$env:DATABASE_URL="postgresql://horario_gvt:horario_gvt@127.0.0.1:5432/horario_gvt"
.\.venv\Scripts\python.exe migrate_sqlite_to_postgres.py --replace
```
