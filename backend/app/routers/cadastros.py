from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.atividade_fora_sala import AtividadeForaSala
from app.models.atribuicao import Atribuicao
from app.models.curso import Curso
from app.models.disciplina import Disciplina
from app.models.grade import HorarioSalvo
from app.models.matriz_curricular import MatrizCurricularItem
from app.models.periodo_letivo import PeriodoLetivo
from app.models.professor import Professor
from app.models.turma import Turma
from app.schemas import (
    AtividadeForaSalaCreate,
    AtividadeForaSalaRead,
    AproveitarPeriodoCreate,
    AproveitarPeriodoRead,
    AtribuicaoCreate,
    AtribuicaoLoteCreate,
    AtribuicaoLoteRead,
    AtribuicaoRead,
    CursoRead,
    DisciplinaCreate,
    DisciplinaRead,
    HorarioSalvoCreate,
    HorarioPdfRequest,
    HorarioSalvoRead,
    MatrizCurricularCreate,
    MatrizCurricularLoteCreate,
    MatrizCurricularLoteRead,
    MatrizCurricularRead,
    PeriodoLetivoCreate,
    PeriodoLetivoRead,
    ProfessorCreate,
    ProfessorRead,
    TurmaCreate,
    TurmaRead,
)
from app.services.pdf_export import gerar_pdf_horario_geral, gerar_pdf_horario_professor, gerar_pdf_horario_turma

router = APIRouter(prefix="/cadastros", tags=["cadastros"])


@router.get("/cursos", response_model=list[CursoRead])
def listar_cursos(db: Session = Depends(get_db)) -> list[Curso]:
    return db.query(Curso).order_by(Curso.sigla).all()


@router.get("/periodos-letivos", response_model=list[PeriodoLetivoRead])
def listar_periodos_letivos(db: Session = Depends(get_db)) -> list[PeriodoLetivo]:
    return db.query(PeriodoLetivo).order_by(PeriodoLetivo.codigo.desc()).all()


@router.post("/periodos-letivos", response_model=PeriodoLetivoRead, status_code=status.HTTP_201_CREATED)
def criar_periodo_letivo(payload: PeriodoLetivoCreate, db: Session = Depends(get_db)) -> PeriodoLetivo:
    _validar_codigo_periodo(payload.codigo)
    if db.query(PeriodoLetivo).filter(func.lower(PeriodoLetivo.codigo) == payload.codigo.lower()).first():
        raise HTTPException(status_code=400, detail="Periodo letivo ja cadastrado")
    if payload.ativo:
        _desativar_periodos(db)
    periodo = PeriodoLetivo(**payload.model_dump())
    db.add(periodo)
    db.commit()
    db.refresh(periodo)
    return periodo


@router.put("/periodos-letivos/{periodo_id}", response_model=PeriodoLetivoRead)
def atualizar_periodo_letivo(periodo_id: int, payload: PeriodoLetivoCreate, db: Session = Depends(get_db)) -> PeriodoLetivo:
    _validar_codigo_periodo(payload.codigo)
    periodo = db.get(PeriodoLetivo, periodo_id)
    if periodo is None:
        raise HTTPException(status_code=404, detail="Periodo letivo nao encontrado")
    duplicado = (
        db.query(PeriodoLetivo)
        .filter(func.lower(PeriodoLetivo.codigo) == payload.codigo.lower(), PeriodoLetivo.id != periodo_id)
        .first()
    )
    if duplicado:
        raise HTTPException(status_code=400, detail="Periodo letivo ja cadastrado")
    if periodo.codigo != payload.codigo and _periodo_em_uso(periodo.codigo, db):
        raise HTTPException(status_code=400, detail="Periodo em uso nao pode ter o codigo alterado")
    if payload.ativo:
        _desativar_periodos(db)
    periodo.codigo = payload.codigo
    periodo.descricao = payload.descricao
    periodo.ativo = payload.ativo
    db.commit()
    db.refresh(periodo)
    return periodo


@router.post("/periodos-letivos/{periodo_id}/ativar", response_model=PeriodoLetivoRead)
def ativar_periodo_letivo(periodo_id: int, db: Session = Depends(get_db)) -> PeriodoLetivo:
    periodo = db.get(PeriodoLetivo, periodo_id)
    if periodo is None:
        raise HTTPException(status_code=404, detail="Periodo letivo nao encontrado")
    _desativar_periodos(db)
    periodo.ativo = True
    db.commit()
    db.refresh(periodo)
    return periodo


@router.delete("/periodos-letivos/{periodo_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_periodo_letivo(periodo_id: int, db: Session = Depends(get_db)) -> None:
    periodo = db.get(PeriodoLetivo, periodo_id)
    if periodo is None:
        raise HTTPException(status_code=404, detail="Periodo letivo nao encontrado")
    if _periodo_em_uso(periodo.codigo, db):
        raise HTTPException(status_code=400, detail="Periodo letivo possui cargas, atividades ou horarios vinculados")
    db.delete(periodo)
    db.commit()


@router.post("/periodos-letivos/aproveitar", response_model=AproveitarPeriodoRead)
def aproveitar_periodo_letivo(payload: AproveitarPeriodoCreate, db: Session = Depends(get_db)) -> AproveitarPeriodoRead:
    _validar_codigo_periodo(payload.origem)
    _validar_codigo_periodo(payload.destino)
    if payload.origem == payload.destino:
        raise HTTPException(status_code=400, detail="Origem e destino devem ser diferentes")
    if db.query(PeriodoLetivo).filter(PeriodoLetivo.codigo == payload.origem).first() is None:
        raise HTTPException(status_code=404, detail="Periodo de origem nao encontrado")
    if db.query(PeriodoLetivo).filter(PeriodoLetivo.codigo == payload.destino).first() is None:
        raise HTTPException(status_code=404, detail="Periodo de destino nao encontrado")

    resultado = {
        "cargas_criadas": 0,
        "cargas_ignoradas": 0,
        "atividades_criadas": 0,
        "atividades_ignoradas": 0,
        "horarios_criados": 0,
        "horarios_ignorados": 0,
    }
    semestre_destino = _semestre_do_periodo(payload.destino)
    atribuicao_id_map: dict[int, int] = {}

    if payload.copiar_cargas:
        cargas = db.query(Atribuicao).filter(Atribuicao.periodo_letivo == payload.origem).all()
        for carga in cargas:
            existente = _find_atribuicao(
                carga.professor_id,
                carga.disciplina_id,
                carga.turma_id,
                payload.destino,
                db,
            )
            if existente is not None:
                atribuicao_id_map[carga.id] = existente.id
                resultado["cargas_ignoradas"] += 1
                continue
            nova_carga = Atribuicao(
                professor_id=carga.professor_id,
                disciplina_id=carga.disciplina_id,
                turma_id=carga.turma_id,
                aulas_semanais=carga.aulas_semanais,
                prefere_aula_dupla=carga.prefere_aula_dupla,
                periodo_letivo=payload.destino,
                semestre=semestre_destino,
                observacoes=carga.observacoes,
            )
            db.add(nova_carga)
            db.flush()
            atribuicao_id_map[carga.id] = nova_carga.id
            resultado["cargas_criadas"] += 1
    elif payload.copiar_horarios:
        cargas = db.query(Atribuicao).filter(Atribuicao.periodo_letivo == payload.origem).all()
        for carga in cargas:
            existente = _find_atribuicao(
                carga.professor_id,
                carga.disciplina_id,
                carga.turma_id,
                payload.destino,
                db,
            )
            if existente is not None:
                atribuicao_id_map[carga.id] = existente.id

    if payload.copiar_atividades:
        atividades = db.query(AtividadeForaSala).filter(AtividadeForaSala.periodo_letivo == payload.origem).all()
        for atividade in atividades:
            existe_atividade = (
                db.query(AtividadeForaSala)
                .filter(
                    AtividadeForaSala.professor_id == atividade.professor_id,
                    AtividadeForaSala.tipo == atividade.tipo,
                    AtividadeForaSala.periodo_letivo == payload.destino,
                )
                .first()
            )
            if existe_atividade is not None:
                resultado["atividades_ignoradas"] += 1
                continue
            db.add(
                AtividadeForaSala(
                    professor_id=atividade.professor_id,
                    tipo=atividade.tipo,
                    aulas_semanais=atividade.aulas_semanais,
                    periodo_letivo=payload.destino,
                    semestre=semestre_destino,
                    observacoes=atividade.observacoes,
                )
            )
            resultado["atividades_criadas"] += 1

    if payload.copiar_horarios:
        horarios = db.query(HorarioSalvo).filter(HorarioSalvo.periodo_letivo == payload.origem).all()
        for horario in horarios:
            grade_destino = {
                slot: atribuicao_id_map[atribuicao_id]
                for slot, atribuicao_id in horario.grade.items()
                if atribuicao_id in atribuicao_id_map
            }
            if len(grade_destino) != len(horario.grade):
                resultado["horarios_ignorados"] += 1
                continue
            nome_destino = f"{horario.nome} - {payload.destino}"
            existe_horario = (
                db.query(HorarioSalvo)
                .filter(
                    func.lower(HorarioSalvo.nome) == nome_destino.lower(),
                    HorarioSalvo.periodo_letivo == payload.destino,
                )
                .first()
            )
            if existe_horario is not None:
                resultado["horarios_ignorados"] += 1
                continue
            db.add(
                HorarioSalvo(
                    nome=nome_destino,
                    periodo_letivo=payload.destino,
                    semestre=semestre_destino,
                    grade=grade_destino,
                    fixas=horario.fixas,
                    status="rascunho",
                    observacoes=horario.observacoes,
                )
            )
            resultado["horarios_criados"] += 1

    db.commit()
    return AproveitarPeriodoRead(**resultado)


@router.post("/professores", response_model=ProfessorRead, status_code=status.HTTP_201_CREATED)
def criar_professor(payload: ProfessorCreate, db: Session = Depends(get_db)) -> Professor:
    _ensure_unique_professor(payload.nome, db)
    professor = Professor(**payload.model_dump())
    db.add(professor)
    db.commit()
    db.refresh(professor)
    return professor


@router.get("/professores", response_model=list[ProfessorRead])
def listar_professores(db: Session = Depends(get_db)) -> list[Professor]:
    return db.query(Professor).order_by(Professor.nome).all()


@router.put("/professores/{professor_id}", response_model=ProfessorRead)
def atualizar_professor(professor_id: int, payload: ProfessorCreate, db: Session = Depends(get_db)) -> Professor:
    professor = db.get(Professor, professor_id)
    if professor is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")
    _ensure_unique_professor(payload.nome, db, professor_id)
    professor.nome = payload.nome
    professor.tipo = payload.tipo
    professor.observacoes = payload.observacoes
    db.commit()
    db.refresh(professor)
    return professor


@router.delete("/professores/{professor_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_professor(professor_id: int, db: Session = Depends(get_db)) -> None:
    professor = db.get(Professor, professor_id)
    if professor is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")
    if db.query(Atribuicao).filter(Atribuicao.professor_id == professor_id).first():
        raise HTTPException(status_code=400, detail="Professor possui cargas vinculadas")
    if db.query(AtividadeForaSala).filter(AtividadeForaSala.professor_id == professor_id).first():
        raise HTTPException(status_code=400, detail="Professor possui atividades fora de sala vinculadas")
    db.delete(professor)
    db.commit()


@router.post("/disciplinas", response_model=DisciplinaRead, status_code=status.HTTP_201_CREATED)
def criar_disciplina(payload: DisciplinaCreate, db: Session = Depends(get_db)) -> Disciplina:
    _ensure_unique_disciplina(payload.nome, db)
    disciplina = Disciplina(**payload.model_dump())
    db.add(disciplina)
    db.commit()
    db.refresh(disciplina)
    return disciplina


@router.get("/disciplinas", response_model=list[DisciplinaRead])
def listar_disciplinas(db: Session = Depends(get_db)) -> list[Disciplina]:
    return db.query(Disciplina).order_by(Disciplina.nome).all()


@router.put("/disciplinas/{disciplina_id}", response_model=DisciplinaRead)
def atualizar_disciplina(disciplina_id: int, payload: DisciplinaCreate, db: Session = Depends(get_db)) -> Disciplina:
    disciplina = db.get(Disciplina, disciplina_id)
    if disciplina is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    _ensure_unique_disciplina(payload.nome, db, disciplina_id)
    disciplina.nome = payload.nome
    disciplina.base_curricular = payload.base_curricular
    db.commit()
    db.refresh(disciplina)
    return disciplina


@router.delete("/disciplinas/{disciplina_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_disciplina(disciplina_id: int, db: Session = Depends(get_db)) -> None:
    disciplina = db.get(Disciplina, disciplina_id)
    if disciplina is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    if db.query(Atribuicao).filter(Atribuicao.disciplina_id == disciplina_id).first():
        raise HTTPException(status_code=400, detail="Disciplina possui cargas vinculadas")
    if db.query(MatrizCurricularItem).filter(MatrizCurricularItem.disciplina_id == disciplina_id).first():
        raise HTTPException(status_code=400, detail="Disciplina esta na matriz curricular")
    db.delete(disciplina)
    db.commit()


@router.post("/matriz-curricular", response_model=MatrizCurricularRead, status_code=status.HTTP_201_CREATED)
def criar_matriz_curricular(payload: MatrizCurricularCreate, db: Session = Depends(get_db)) -> MatrizCurricularRead:
    curso = db.get(Curso, payload.curso_id)
    disciplina = db.get(Disciplina, payload.disciplina_id)
    if curso is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    if disciplina is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    _ensure_unique_matriz_curricular(payload, db)

    item = MatrizCurricularItem(**payload.model_dump())
    db.add(item)
    db.commit()
    db.refresh(item)
    return _matriz_curricular_read(item)


@router.get("/matriz-curricular", response_model=list[MatrizCurricularRead])
def listar_matriz_curricular(db: Session = Depends(get_db)) -> list[MatrizCurricularRead]:
    itens = (
        db.query(MatrizCurricularItem)
        .join(Curso)
        .join(Disciplina)
        .order_by(Curso.sigla, MatrizCurricularItem.ano, MatrizCurricularItem.semestre, Disciplina.nome)
        .all()
    )
    return [_matriz_curricular_read(item) for item in itens]


@router.post("/matriz-curricular/lote", response_model=MatrizCurricularLoteRead, status_code=status.HTTP_201_CREATED)
def criar_matriz_curricular_lote(payload: MatrizCurricularLoteCreate, db: Session = Depends(get_db)) -> MatrizCurricularLoteRead:
    curso = db.get(Curso, payload.curso_id)
    if curso is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    if not payload.disciplinas:
        raise HTTPException(status_code=400, detail="Marque pelo menos uma disciplina")

    disciplinas_ids = [item.disciplina_id for item in payload.disciplinas]
    disciplinas = db.query(Disciplina).filter(Disciplina.id.in_(disciplinas_ids)).all()
    disciplinas_por_id = {disciplina.id: disciplina for disciplina in disciplinas}
    faltando = [disciplina_id for disciplina_id in disciplinas_ids if disciplina_id not in disciplinas_por_id]
    if faltando:
        raise HTTPException(status_code=404, detail=f"Disciplinas nao encontradas: {faltando}")

    criadas: list[MatrizCurricularRead] = []
    ignoradas: list[str] = []

    for disciplina_item in payload.disciplinas:
        item_payload = MatrizCurricularCreate(
            curso_id=payload.curso_id,
            ano=payload.ano,
            semestre=payload.semestre,
            disciplina_id=disciplina_item.disciplina_id,
            aulas_semanais=disciplina_item.aulas_semanais,
            versao=payload.versao,
            observacoes=payload.observacoes,
        )
        if _find_matriz_curricular(item_payload, db) is not None:
            ignoradas.append(disciplinas_por_id[disciplina_item.disciplina_id].nome)
            continue
        item = MatrizCurricularItem(**item_payload.model_dump())
        db.add(item)
        db.flush()
        criadas.append(_matriz_curricular_read(item))

    db.commit()
    return MatrizCurricularLoteRead(criadas=criadas, ignoradas=ignoradas)


@router.delete("/matriz-curricular/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_matriz_curricular(item_id: int, db: Session = Depends(get_db)) -> None:
    item = db.get(MatrizCurricularItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Item da matriz nao encontrado")
    db.delete(item)
    db.commit()


@router.post("/turmas", response_model=TurmaRead, status_code=status.HTTP_201_CREATED)
def criar_turma(payload: TurmaCreate, db: Session = Depends(get_db)) -> TurmaRead:
    curso = db.get(Curso, payload.curso_id)
    if curso is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    _ensure_unique_turma(payload.ano, payload.curso_id, payload.nome, db)

    turma = Turma(**payload.model_dump())
    db.add(turma)
    db.commit()
    db.refresh(turma)
    return _turma_read(turma)


@router.get("/turmas", response_model=list[TurmaRead])
def listar_turmas(db: Session = Depends(get_db)) -> list[TurmaRead]:
    turmas = db.query(Turma).join(Curso).order_by(Turma.ano, Curso.sigla, Turma.nome).all()
    return [_turma_read(turma) for turma in turmas]


@router.put("/turmas/{turma_id}", response_model=TurmaRead)
def atualizar_turma(turma_id: int, payload: TurmaCreate, db: Session = Depends(get_db)) -> TurmaRead:
    turma = db.get(Turma, turma_id)
    if turma is None:
        raise HTTPException(status_code=404, detail="Turma nao encontrada")
    if db.get(Curso, payload.curso_id) is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    _ensure_unique_turma(payload.ano, payload.curso_id, payload.nome, db, turma_id)
    turma.ano = payload.ano
    turma.nome = payload.nome
    turma.curso_id = payload.curso_id
    turma.semestre_estagio = payload.semestre_estagio
    turma.turno_estagio = payload.turno_estagio
    db.commit()
    db.refresh(turma)
    return _turma_read(turma)


@router.delete("/turmas/{turma_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_turma(turma_id: int, db: Session = Depends(get_db)) -> None:
    turma = db.get(Turma, turma_id)
    if turma is None:
        raise HTTPException(status_code=404, detail="Turma nao encontrada")
    if db.query(Atribuicao).filter(Atribuicao.turma_id == turma_id).first():
        raise HTTPException(status_code=400, detail="Turma possui cargas vinculadas")
    db.delete(turma)
    db.commit()


@router.post("/atribuicoes", response_model=AtribuicaoRead, status_code=status.HTTP_201_CREATED)
def criar_atribuicao(payload: AtribuicaoCreate, db: Session = Depends(get_db)) -> AtribuicaoRead:
    professor = db.get(Professor, payload.professor_id)
    disciplina = db.get(Disciplina, payload.disciplina_id)
    turma = db.get(Turma, payload.turma_id)

    if professor is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")
    if disciplina is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    if turma is None:
        raise HTTPException(status_code=404, detail="Turma nao encontrada")
    _ensure_unique_atribuicao(payload.professor_id, payload.disciplina_id, payload.turma_id, payload.periodo_letivo, db)

    atribuicao = Atribuicao(**payload.model_dump())
    db.add(atribuicao)
    db.commit()
    db.refresh(atribuicao)
    return _atribuicao_read(atribuicao)


@router.post("/atribuicoes/lote", response_model=AtribuicaoLoteRead, status_code=status.HTTP_201_CREATED)
def criar_atribuicoes_lote(payload: AtribuicaoLoteCreate, db: Session = Depends(get_db)) -> AtribuicaoLoteRead:
    professor = db.get(Professor, payload.professor_id)
    disciplina = db.get(Disciplina, payload.disciplina_id)
    itens = payload.turmas or [
        {"turma_id": turma_id, "aulas_semanais": payload.aulas_semanais}
        for turma_id in payload.turma_ids
    ]

    if professor is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")
    if disciplina is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    if not itens:
        raise HTTPException(status_code=400, detail="Informe pelo menos uma turma")

    turma_ids = [item.turma_id if hasattr(item, "turma_id") else item["turma_id"] for item in itens]
    turmas = db.query(Turma).filter(Turma.id.in_(turma_ids)).all()
    turmas_por_id = {turma.id: turma for turma in turmas}
    turmas_faltando = [turma_id for turma_id in turma_ids if turma_id not in turmas_por_id]
    if turmas_faltando:
        raise HTTPException(status_code=404, detail=f"Turmas nao encontradas: {turmas_faltando}")

    criadas: list[AtribuicaoRead] = []
    ignoradas: list[str] = []

    for item in itens:
        turma_id = item.turma_id if hasattr(item, "turma_id") else item["turma_id"]
        aulas_semanais = item.aulas_semanais if hasattr(item, "aulas_semanais") else item["aulas_semanais"]
        turma = turmas_por_id[turma_id]
        existente = _find_atribuicao(payload.professor_id, payload.disciplina_id, turma_id, payload.periodo_letivo, db)
        if existente is not None:
            ignoradas.append(f"{turma.ano}{turma.curso.sigla} - {turma.nome}")
            continue

        atribuicao = Atribuicao(
            professor_id=payload.professor_id,
            disciplina_id=payload.disciplina_id,
            turma_id=turma_id,
            aulas_semanais=aulas_semanais,
            prefere_aula_dupla=payload.prefere_aula_dupla,
            periodo_letivo=payload.periodo_letivo,
            semestre=payload.semestre,
            observacoes=payload.observacoes,
        )
        db.add(atribuicao)
        db.flush()
        criadas.append(_atribuicao_read(atribuicao))

    db.commit()
    return AtribuicaoLoteRead(criadas=criadas, ignoradas=ignoradas)


@router.get("/atribuicoes", response_model=list[AtribuicaoRead])
def listar_atribuicoes(db: Session = Depends(get_db)) -> list[AtribuicaoRead]:
    atribuicoes = (
        db.query(Atribuicao)
        .join(Professor)
        .join(Disciplina)
        .join(Turma)
        .order_by(Professor.nome, Disciplina.nome)
        .all()
    )
    return [_atribuicao_read(atribuicao) for atribuicao in atribuicoes]


@router.put("/atribuicoes/{atribuicao_id}", response_model=AtribuicaoRead)
def atualizar_atribuicao(atribuicao_id: int, payload: AtribuicaoCreate, db: Session = Depends(get_db)) -> AtribuicaoRead:
    atribuicao = db.get(Atribuicao, atribuicao_id)
    if atribuicao is None:
        raise HTTPException(status_code=404, detail="Carga horaria nao encontrada")
    if db.get(Professor, payload.professor_id) is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")
    if db.get(Disciplina, payload.disciplina_id) is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    if db.get(Turma, payload.turma_id) is None:
        raise HTTPException(status_code=404, detail="Turma nao encontrada")
    _ensure_unique_atribuicao(payload.professor_id, payload.disciplina_id, payload.turma_id, payload.periodo_letivo, db, atribuicao_id)
    for key, value in payload.model_dump().items():
        setattr(atribuicao, key, value)
    db.commit()
    db.refresh(atribuicao)
    return _atribuicao_read(atribuicao)


@router.delete("/atribuicoes/{atribuicao_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_atribuicao(atribuicao_id: int, db: Session = Depends(get_db)) -> None:
    atribuicao = db.get(Atribuicao, atribuicao_id)
    if atribuicao is None:
        raise HTTPException(status_code=404, detail="Carga horaria nao encontrada")
    db.delete(atribuicao)
    db.commit()


@router.post("/atividades", response_model=AtividadeForaSalaRead, status_code=status.HTTP_201_CREATED)
def criar_atividade(payload: AtividadeForaSalaCreate, db: Session = Depends(get_db)) -> AtividadeForaSalaRead:
    professor = db.get(Professor, payload.professor_id)
    if professor is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")

    atividade = AtividadeForaSala(**payload.model_dump())
    db.add(atividade)
    db.commit()
    db.refresh(atividade)
    return _atividade_read(atividade)


@router.get("/atividades", response_model=list[AtividadeForaSalaRead])
def listar_atividades(db: Session = Depends(get_db)) -> list[AtividadeForaSalaRead]:
    atividades = (
        db.query(AtividadeForaSala)
        .join(Professor)
        .order_by(Professor.nome, AtividadeForaSala.semestre, AtividadeForaSala.tipo)
        .all()
    )
    return [_atividade_read(atividade) for atividade in atividades]


@router.put("/atividades/{atividade_id}", response_model=AtividadeForaSalaRead)
def atualizar_atividade(atividade_id: int, payload: AtividadeForaSalaCreate, db: Session = Depends(get_db)) -> AtividadeForaSalaRead:
    atividade = db.get(AtividadeForaSala, atividade_id)
    if atividade is None:
        raise HTTPException(status_code=404, detail="Atividade nao encontrada")
    if db.get(Professor, payload.professor_id) is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")

    for key, value in payload.model_dump().items():
        setattr(atividade, key, value)
    db.commit()
    db.refresh(atividade)
    return _atividade_read(atividade)


@router.delete("/atividades/{atividade_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_atividade(atividade_id: int, db: Session = Depends(get_db)) -> None:
    atividade = db.get(AtividadeForaSala, atividade_id)
    if atividade is None:
        raise HTTPException(status_code=404, detail="Atividade nao encontrada")
    db.delete(atividade)
    db.commit()


@router.post("/horarios", response_model=HorarioSalvoRead, status_code=status.HTTP_201_CREATED)
def salvar_horario(payload: HorarioSalvoCreate, db: Session = Depends(get_db)) -> HorarioSalvoRead:
    """
    Salva um novo horário ou atualiza um existente se o nome já existe.
    
    Se o nome do horário já existe no sistema (case-insensitive), o horário existente 
    é atualizado com os novos dados em vez de criar um duplicado.
    """
    existente = (
        db.query(HorarioSalvo)
        .filter(
            func.lower(HorarioSalvo.nome) == func.lower(payload.nome),
            HorarioSalvo.periodo_letivo == payload.periodo_letivo,
        )
        .first()
    )
    
    if existente is not None:
        # Horário com este nome já existe, atualizar em vez de duplicar
        for key, value in payload.model_dump().items():
            setattr(existente, key, value)
        db.commit()
        db.refresh(existente)
        return _horario_read(existente)

    # Novo horário
    horario = HorarioSalvo(**payload.model_dump())
    db.add(horario)
    db.commit()
    db.refresh(horario)
    return _horario_read(horario)


@router.get("/horarios", response_model=list[HorarioSalvoRead])
def listar_horarios(db: Session = Depends(get_db)) -> list[HorarioSalvoRead]:
    horarios = db.query(HorarioSalvo).order_by(HorarioSalvo.criado_em.desc()).all()
    return [_horario_read(horario) for horario in horarios]


@router.get("/horarios/{horario_id}", response_model=HorarioSalvoRead)
def obter_horario(horario_id: int, db: Session = Depends(get_db)) -> HorarioSalvoRead:
    horario = db.get(HorarioSalvo, horario_id)
    if horario is None:
        raise HTTPException(status_code=404, detail="Horario nao encontrado")
    return _horario_read(horario)


@router.put("/horarios/{horario_id}", response_model=HorarioSalvoRead)
def atualizar_horario(horario_id: int, payload: HorarioSalvoCreate, db: Session = Depends(get_db)) -> HorarioSalvoRead:
    """
    Atualiza um horário existente pelo ID.
    
    Use este endpoint quando você tem o ID do horário que quer atualizar.
    Todos os campos são sobrescritos com os novos valores.
    """
    horario = db.get(HorarioSalvo, horario_id)
    if horario is None:
        raise HTTPException(status_code=404, detail="Horario nao encontrado")
    
    for key, value in payload.model_dump().items():
        setattr(horario, key, value)
    db.commit()
    db.refresh(horario)
    return _horario_read(horario)


@router.delete("/horarios/{horario_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_horario(horario_id: int, db: Session = Depends(get_db)) -> None:
    horario = db.get(HorarioSalvo, horario_id)
    if horario is None:
        raise HTTPException(status_code=404, detail="Horario nao encontrado")
    db.delete(horario)
    db.commit()


@router.post("/horarios-pdf")
def exportar_horario_pdf(payload: HorarioPdfRequest, db: Session = Depends(get_db)) -> Response:
    turmas = db.query(Turma).join(Curso).order_by(Turma.ano, Curso.sigla, Turma.nome).all()
    atribuicoes = db.query(Atribuicao).filter(Atribuicao.periodo_letivo == payload.periodo_letivo).all()
    atribuicoes_por_id = {atribuicao.id: atribuicao for atribuicao in atribuicoes}
    pdf = gerar_pdf_horario_geral(
        nome=payload.nome or f"HORARIO ESCOLAR {payload.periodo_letivo}",
        semestre=payload.semestre,
        grade=payload.grade,
        fixas=payload.fixas,
        turmas=turmas,
        atribuicoes_por_id=atribuicoes_por_id,
    )
    filename = f"horario-geral-{payload.periodo_letivo}.pdf"
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/horarios-pdf/turma")
def exportar_horario_turma_pdf(payload: HorarioPdfRequest, db: Session = Depends(get_db)) -> Response:
    if payload.turma_id is None:
        raise HTTPException(status_code=400, detail="Turma obrigatoria")
    turma = db.get(Turma, payload.turma_id)
    if turma is None:
        raise HTTPException(status_code=404, detail="Turma nao encontrada")
    atribuicoes = db.query(Atribuicao).filter(Atribuicao.periodo_letivo == payload.periodo_letivo).all()
    pdf = gerar_pdf_horario_turma(
        periodo_letivo=payload.periodo_letivo,
        semestre=payload.semestre,
        grade=payload.grade,
        fixas=payload.fixas,
        turma=turma,
        atribuicoes_por_id={atribuicao.id: atribuicao for atribuicao in atribuicoes},
    )
    filename = f"horario-turma-{turma.ano}{turma.curso.sigla}-{payload.periodo_letivo}.pdf"
    return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.post("/horarios-pdf/professor")
def exportar_horario_professor_pdf(payload: HorarioPdfRequest, db: Session = Depends(get_db)) -> Response:
    if payload.professor_id is None:
        raise HTTPException(status_code=400, detail="Professor obrigatorio")
    professor = db.get(Professor, payload.professor_id)
    if professor is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")
    atribuicoes = db.query(Atribuicao).filter(Atribuicao.periodo_letivo == payload.periodo_letivo).all()
    pdf = gerar_pdf_horario_professor(
        periodo_letivo=payload.periodo_letivo,
        semestre=payload.semestre,
        grade=payload.grade,
        professor=professor,
        atribuicoes_por_id={atribuicao.id: atribuicao for atribuicao in atribuicoes},
    )
    filename = f"horario-professor-{professor.id}-{payload.periodo_letivo}.pdf"
    return Response(content=pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{filename}"'})


def _turma_read(turma: Turma) -> TurmaRead:
    return TurmaRead(
        id=turma.id,
        ano=turma.ano,
        nome=turma.nome,
        curso_id=turma.curso_id,
        curso_nome=turma.curso.nome,
        curso_sigla=turma.curso.sigla,
        semestre_estagio=turma.semestre_estagio,
        turno_estagio=turma.turno_estagio,
    )


def _atribuicao_read(atribuicao: Atribuicao) -> AtribuicaoRead:
    return AtribuicaoRead(
        id=atribuicao.id,
        professor_id=atribuicao.professor_id,
        professor_nome=atribuicao.professor.nome,
        disciplina_id=atribuicao.disciplina_id,
        disciplina_nome=atribuicao.disciplina.nome,
        turma_id=atribuicao.turma_id,
        turma_nome=f"{atribuicao.turma.ano}{atribuicao.turma.curso.sigla} - {atribuicao.turma.nome}",
        aulas_semanais=atribuicao.aulas_semanais,
        prefere_aula_dupla=atribuicao.prefere_aula_dupla,
        periodo_letivo=atribuicao.periodo_letivo,
        semestre=atribuicao.semestre,
        observacoes=atribuicao.observacoes,
    )


def _atividade_read(atividade: AtividadeForaSala) -> AtividadeForaSalaRead:
    return AtividadeForaSalaRead(
        id=atividade.id,
        professor_id=atividade.professor_id,
        professor_nome=atividade.professor.nome,
        tipo=atividade.tipo,
        aulas_semanais=atividade.aulas_semanais,
        periodo_letivo=atividade.periodo_letivo,
        semestre=atividade.semestre,
        observacoes=atividade.observacoes,
    )


def _horario_read(horario: HorarioSalvo) -> HorarioSalvoRead:
    return HorarioSalvoRead(
        id=horario.id,
        nome=horario.nome,
        periodo_letivo=horario.periodo_letivo,
        semestre=horario.semestre,
        grade=horario.grade,
        fixas=horario.fixas,
        status=horario.status,
        observacoes=horario.observacoes,
        criado_em=horario.criado_em.isoformat(),
    )


def _matriz_curricular_read(item: MatrizCurricularItem) -> MatrizCurricularRead:
    return MatrizCurricularRead(
        id=item.id,
        curso_id=item.curso_id,
        curso_nome=item.curso.nome,
        curso_sigla=item.curso.sigla,
        ano=item.ano,
        semestre=item.semestre,
        disciplina_id=item.disciplina_id,
        disciplina_nome=item.disciplina.nome,
        base_curricular=item.disciplina.base_curricular,
        aulas_semanais=item.aulas_semanais,
        versao=item.versao,
        observacoes=item.observacoes,
    )


def _ensure_unique_professor(nome: str, db: Session, ignore_id: int | None = None) -> None:
    query = db.query(Professor).filter(func.lower(Professor.nome) == nome.lower())
    if ignore_id is not None:
        query = query.filter(Professor.id != ignore_id)
    if query.first():
        raise HTTPException(status_code=400, detail="Professor ja cadastrado")


def _ensure_unique_disciplina(nome: str, db: Session, ignore_id: int | None = None) -> None:
    query = db.query(Disciplina).filter(func.lower(Disciplina.nome) == nome.lower())
    if ignore_id is not None:
        query = query.filter(Disciplina.id != ignore_id)
    if query.first():
        raise HTTPException(status_code=400, detail="Disciplina ja cadastrada")


def _ensure_unique_turma(ano: int, curso_id: int, nome: str, db: Session, ignore_id: int | None = None) -> None:
    query = db.query(Turma).filter(
        Turma.ano == ano,
        Turma.curso_id == curso_id,
        func.lower(Turma.nome) == nome.lower(),
    )
    if ignore_id is not None:
        query = query.filter(Turma.id != ignore_id)
    if query.first():
        raise HTTPException(status_code=400, detail="Turma ja cadastrada")


def _ensure_unique_matriz_curricular(payload: MatrizCurricularCreate, db: Session) -> None:
    if _find_matriz_curricular(payload, db) is not None:
        raise HTTPException(status_code=400, detail="Disciplina ja cadastrada nessa matriz, ano e semestre")


def _find_matriz_curricular(payload: MatrizCurricularCreate, db: Session) -> MatrizCurricularItem | None:
    return (
        db.query(MatrizCurricularItem)
        .filter(
            MatrizCurricularItem.curso_id == payload.curso_id,
            MatrizCurricularItem.ano == payload.ano,
            MatrizCurricularItem.semestre == payload.semestre,
            MatrizCurricularItem.disciplina_id == payload.disciplina_id,
            func.lower(MatrizCurricularItem.versao) == payload.versao.lower(),
        )
        .first()
    )


def _ensure_unique_atribuicao(
    professor_id: int,
    disciplina_id: int,
    turma_id: int,
    periodo_letivo: str,
    db: Session,
    ignore_id: int | None = None,
) -> None:
    if _find_atribuicao(professor_id, disciplina_id, turma_id, periodo_letivo, db, ignore_id):
        raise HTTPException(status_code=400, detail="Carga horaria ja cadastrada para esse professor, disciplina, turma e periodo letivo")


def _find_atribuicao(
    professor_id: int,
    disciplina_id: int,
    turma_id: int,
    periodo_letivo: str,
    db: Session,
    ignore_id: int | None = None,
) -> Atribuicao | None:
    query = db.query(Atribuicao).filter(
        Atribuicao.professor_id == professor_id,
        Atribuicao.disciplina_id == disciplina_id,
        Atribuicao.turma_id == turma_id,
        Atribuicao.periodo_letivo == periodo_letivo,
    )
    if ignore_id is not None:
        query = query.filter(Atribuicao.id != ignore_id)
    return query.first()


def _validar_codigo_periodo(codigo: str) -> None:
    partes = codigo.split(".")
    if len(partes) != 2 or not partes[0].isdigit() or partes[1] not in {"1", "2"}:
        raise HTTPException(status_code=400, detail="Use o formato AAAA.1 ou AAAA.2")


def _semestre_do_periodo(codigo: str) -> int:
    _validar_codigo_periodo(codigo)
    return int(codigo.split(".")[1])


def _desativar_periodos(db: Session) -> None:
    db.query(PeriodoLetivo).update({PeriodoLetivo.ativo: False})


def _periodo_em_uso(codigo: str, db: Session) -> bool:
    return any(
        [
            db.query(Atribuicao).filter(Atribuicao.periodo_letivo == codigo).first(),
            db.query(AtividadeForaSala).filter(AtividadeForaSala.periodo_letivo == codigo).first(),
            db.query(HorarioSalvo).filter(HorarioSalvo.periodo_letivo == codigo).first(),
        ]
    )
