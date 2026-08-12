from fastapi import APIRouter

from app.core.config import settings

router = APIRouter(prefix="/catalogo", tags=["catalogo"])


@router.get("/configuracao-escolar")
def configuracao_escolar() -> dict[str, object]:
    return {
        "dias_da_semana": settings.school_days,
        "aulas_por_dia": settings.lessons_per_day,
        "cursos": [
            {"nome": "Enfermagem", "sigla": "A"},
            {"nome": "Informatica", "sigla": "B"},
            {"nome": "Redes de Computadores", "sigla": "C"},
            {"nome": "Regencia", "sigla": "D"},
        ],
        "anos": [1, 2, 3],
    }

