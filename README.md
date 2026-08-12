# Sistema de Horarios GVT

Sistema web para cadastrar professores, turmas, disciplinas, cargas horarias, restricoes e montar horarios semestrais da escola.

## Stack sugerida

- Backend: Python + FastAPI
- Banco: PostgreSQL
- ORM/migracoes: SQLAlchemy + Alembic
- Frontend: React + TypeScript + Vite
- Futuro motor de otimizacao: Google OR-Tools

## Primeiro MVP

O primeiro objetivo nao deve ser gerar o horario automaticamente. O MVP deve organizar os dados e impedir conflitos.

1. Cadastrar cursos: Enfermagem `A`, Informatica `B`, Redes de Computadores `C`, Regencia `D`.
2. Cadastrar turmas por ano: 1, 2 e 3.
3. Cadastrar disciplinas da base tecnica e da base comum.
4. Cadastrar professores e suas atribuicoes por disciplina/turma.
5. Cadastrar horas fora de sala: planejamento, PCA, diretor de turma, estagio e outras.
6. Cadastrar restricoes de disponibilidade por dia e aula.
7. Visualizar uma grade semanal com 9 aulas por dia.
8. Validar conflitos antes de salvar uma alocacao.

## Conceitos principais

- `Professor`: pessoa que recebe atribuicoes de aula ou horas fora de sala.
- `Curso`: curso tecnico com sigla, por exemplo Informatica `B`.
- `Turma`: combinacao de ano, curso e identificador, por exemplo `1B Informatica`.
- `Disciplina`: componente curricular da base tecnica ou comum.
- `Atribuicao`: carga horaria semanal de uma disciplina para uma turma com um professor.
- `AtividadeForaSala`: planejamento, PCA, diretor de turma, estagio ou outras cargas sem aula.
- `RestricaoProfessor`: indisponibilidade ou preferencia de horario.
- `HorarioSemanal`: uma aula alocada em dia e periodo.

## Rodando futuramente

```bash
docker compose up -d
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Em outro terminal:

```bash
cd frontend
npm install
npm run dev
```

