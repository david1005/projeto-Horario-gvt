from enum import StrEnum


class BaseCurricular(StrEnum):
    COMUM = "comum"
    TECNICA = "tecnica"


class TipoProfessor(StrEnum):
    BASE_COMUM = "base_comum"
    BASE_TECNICA = "base_tecnica"


class TipoAtividadeForaSala(StrEnum):
    PLANEJAMENTO = "planejamento"
    PCA = "pca"
    DIRETOR_TURMA = "diretor_turma"
    ESTAGIO = "estagio"
    OUTRA = "outra"


class TipoRestricao(StrEnum):
    INDISPONIVEL = "indisponivel"
    PREFERENCIA = "preferencia"
    EVITAR = "evitar"

