import csv
from io import BytesIO, StringIO
from pathlib import Path
import unicodedata
from urllib.parse import unquote

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response, status
from openpyxl import Workbook, load_workbook
from openpyxl.comments import Comment
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.worksheet.datavalidation import DataValidation
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.atividade_fora_sala import AtividadeForaSala
from app.models.alocacao_atividade import AlocacaoAtividadeProfessor
from app.models.atribuicao import Atribuicao
from app.models.curso import Curso
from app.models.disciplina import Disciplina
from app.models.grade import HorarioSalvo
from app.models.matriz_curricular import MatrizCurricularItem
from app.models.periodo_letivo import PeriodoLetivo
from app.models.professor import Professor
from app.models.turma import Turma
from app.models.tipo_atividade import TipoAtividade
from app.models.usuario import Usuario
from app.models.versao_matriz import ComponenteMatrizCurricular, VersaoMatrizCurricular
from app.routers.auth import exigir_admin
from app.schemas import (
    AlocacaoAtividadeCreate,
    AlocacaoAtividadeRead,
    AtivacaoMatrizCreate,
    AtivacaoMatrizRead,
    AtividadeForaSalaCreate,
    AtividadeForaSalaRead,
    AulaProfessorRead,
    AproveitarPeriodoCreate,
    AproveitarPeriodoRead,
    AtribuicaoCreate,
    AtribuicaoLoteCreate,
    AtribuicaoLoteRead,
    AtribuicaoRead,
    ComponenteMatrizCreate,
    ComponenteMatrizRead,
    CursoCreate,
    CursoRead,
    DisciplinaCreate,
    DisciplinaRead,
    HorarioSalvoCreate,
    HorarioPdfRequest,
    HorarioSalvoRead,
    GradeIndividualProfessorRead,
    MatrizCurricularCreate,
    MatrizCurricularLoteCreate,
    MatrizCurricularLoteRead,
    MatrizCurricularRead,
    OcupacaoAtividadeRead,
    PeriodoLetivoCreate,
    PeriodoLetivoRead,
    ProfessorCreate,
    ProfessorRead,
    TurmaCreate,
    TurmaRead,
    TipoAtividadeCreate,
    TipoAtividadeRead,
    VersaoMatrizCreate,
    VersaoMatrizRead,
)
from app.services.pdf_export import gerar_pdf_horario_geral, gerar_pdf_horario_professor, gerar_pdf_horario_turma

router = APIRouter(prefix="/cadastros", tags=["cadastros"])
MAX_IMPORT_BYTES = 10 * 1024 * 1024


@router.get("/cursos", response_model=list[CursoRead])
def listar_cursos(incluir_inativos: bool = False, db: Session = Depends(get_db)) -> list[Curso]:
    query = db.query(Curso)
    if not incluir_inativos:
        query = query.filter(Curso.ativo.is_(True))
    return query.order_by(Curso.sigla).all()


@router.post("/cursos", response_model=CursoRead, status_code=status.HTTP_201_CREATED)
def criar_curso(payload: CursoCreate, db: Session = Depends(get_db)) -> Curso:
    nome = payload.nome.strip()
    sigla = payload.sigla.strip().upper()
    _ensure_unique_curso(nome, sigla, db)
    curso = Curso(
        nome=nome,
        sigla=sigla,
        ativo=payload.ativo,
        observacoes=payload.observacoes.strip() if payload.observacoes else None,
    )
    db.add(curso)
    db.commit()
    db.refresh(curso)
    return curso


@router.put("/cursos/{curso_id}", response_model=CursoRead)
def atualizar_curso(curso_id: int, payload: CursoCreate, db: Session = Depends(get_db)) -> Curso:
    curso = db.get(Curso, curso_id)
    if curso is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    nome = payload.nome.strip()
    sigla = payload.sigla.strip().upper()
    _ensure_unique_curso(nome, sigla, db, curso_id)
    curso.nome = nome
    curso.sigla = sigla
    curso.ativo = payload.ativo
    curso.observacoes = payload.observacoes.strip() if payload.observacoes else None
    db.commit()
    db.refresh(curso)
    return curso


@router.delete("/cursos/{curso_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_curso(curso_id: int, db: Session = Depends(get_db)) -> None:
    curso = db.get(Curso, curso_id)
    if curso is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    if db.query(Turma).filter(Turma.curso_id == curso_id).first():
        raise HTTPException(status_code=400, detail="Curso possui turmas vinculadas; inative-o para preservar o historico")
    if db.query(VersaoMatrizCurricular).filter(VersaoMatrizCurricular.curso_id == curso_id).first():
        raise HTTPException(status_code=400, detail="Curso possui matrizes vinculadas; inative-o para preservar o historico")
    if db.query(MatrizCurricularItem).filter(MatrizCurricularItem.curso_id == curso_id).first():
        raise HTTPException(status_code=400, detail="Curso possui ofertas vinculadas; inative-o para preservar o historico")
    db.delete(curso)
    db.commit()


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


@router.get("/professores/importacao/modelo")
def baixar_modelo_professores(_: Usuario = Depends(exigir_admin)) -> Response:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Professores"
    worksheet.append(["nome", "tipo", "observacoes"])
    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = "A1:C1"
    worksheet.column_dimensions["A"].width = 36
    worksheet.column_dimensions["B"].width = 24
    worksheet.column_dimensions["C"].width = 52

    for cell in worksheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="1F6B63")
    worksheet["A1"].comment = Comment("Nome completo do professor.", "Horario GVT")
    worksheet["B1"].comment = Comment("Escolha base_comum ou base_tecnica.", "Horario GVT")
    worksheet["C1"].comment = Comment("Campo opcional, com ate 500 caracteres.", "Horario GVT")

    validacao_tipo = DataValidation(
        type="list",
        formula1='"base_comum,base_tecnica"',
        allow_blank=False,
        error="Escolha base_comum ou base_tecnica.",
        errorTitle="Tipo invalido",
    )
    worksheet.add_data_validation(validacao_tipo)
    validacao_tipo.add("B2:B1000")

    conteudo = BytesIO()
    workbook.save(conteudo)
    return Response(
        content=conteudo.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="modelo-professores.xlsx"'},
    )


@router.post("/professores/importacao/validar")
async def validar_importacao_professores(
    request: Request,
    x_import_filename: str | None = Header(default=None, alias="X-Import-Filename"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(exigir_admin),
) -> dict[str, object]:
    conteudo = await _ler_arquivo_importacao(request)
    return _analisar_importacao_professores(conteudo, x_import_filename or "", db)


@router.post("/professores/importacao")
async def importar_professores(
    request: Request,
    x_import_filename: str | None = Header(default=None, alias="X-Import-Filename"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(exigir_admin),
) -> dict[str, object]:
    conteudo = await _ler_arquivo_importacao(request)
    resultado = _analisar_importacao_professores(conteudo, x_import_filename or "", db)
    if resultado["erros"]:
        raise HTTPException(status_code=400, detail="Corrija os erros da planilha antes de importar")

    validos = resultado["validos"]
    for item in validos:
        db.add(
            Professor(
                nome=item["nome"],
                tipo=item["tipo"],
                observacoes=item["observacoes"],
            )
        )
    db.commit()
    return {
        "criados": len(validos),
        "ignorados": resultado["ignorados"],
        "total_linhas": resultado["total_linhas"],
    }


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


@router.get("/disciplinas/importacao/modelo")
def baixar_modelo_disciplinas(_: Usuario = Depends(exigir_admin)) -> Response:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Disciplinas"
    worksheet.append(["nome", "base_curricular"])
    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = "A1:B1"
    worksheet.column_dimensions["A"].width = 48
    worksheet.column_dimensions["B"].width = 24

    for cell in worksheet[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="1F6B63")
    worksheet["A1"].comment = Comment("Nome da disciplina.", "Horario GVT")
    worksheet["B1"].comment = Comment("Escolha comum ou tecnica.", "Horario GVT")

    validacao_base = DataValidation(
        type="list",
        formula1='"comum,tecnica"',
        allow_blank=False,
        error="Escolha comum ou tecnica.",
        errorTitle="Base curricular invalida",
    )
    worksheet.add_data_validation(validacao_base)
    validacao_base.add("B2:B1000")

    conteudo = BytesIO()
    workbook.save(conteudo)
    return Response(
        content=conteudo.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="modelo-disciplinas.xlsx"'},
    )


@router.post("/disciplinas/importacao/validar")
async def validar_importacao_disciplinas(
    request: Request,
    x_import_filename: str | None = Header(default=None, alias="X-Import-Filename"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(exigir_admin),
) -> dict[str, object]:
    conteudo = await _ler_arquivo_importacao(request)
    return _analisar_importacao_disciplinas(conteudo, x_import_filename or "", db)


@router.post("/disciplinas/importacao")
async def importar_disciplinas(
    request: Request,
    x_import_filename: str | None = Header(default=None, alias="X-Import-Filename"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(exigir_admin),
) -> dict[str, object]:
    conteudo = await _ler_arquivo_importacao(request)
    resultado = _analisar_importacao_disciplinas(conteudo, x_import_filename or "", db)
    if resultado["erros"]:
        raise HTTPException(status_code=400, detail="Corrija os erros da planilha antes de importar")

    validos = resultado["validos"]
    for item in validos:
        db.add(Disciplina(nome=item["nome"], base_curricular=item["base_curricular"]))
    db.commit()
    return {
        "criados": len(validos),
        "ignorados": resultado["ignorados"],
        "total_linhas": resultado["total_linhas"],
    }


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
    if db.query(ComponenteMatrizCurricular).filter(ComponenteMatrizCurricular.disciplina_id == disciplina_id).first():
        raise HTTPException(status_code=400, detail="Disciplina pertence a uma versao de matriz")
    db.delete(disciplina)
    db.commit()


@router.get("/matrizes-versoes", response_model=list[VersaoMatrizRead])
def listar_versoes_matriz(db: Session = Depends(get_db)) -> list[VersaoMatrizRead]:
    matrizes = (
        db.query(VersaoMatrizCurricular)
        .join(Curso)
        .order_by(Curso.nome, VersaoMatrizCurricular.ano_referencia.desc(), VersaoMatrizCurricular.nome)
        .all()
    )
    return [_versao_matriz_read(matriz) for matriz in matrizes]


@router.post("/matrizes-versoes", response_model=VersaoMatrizRead, status_code=status.HTTP_201_CREATED)
def criar_versao_matriz(payload: VersaoMatrizCreate, db: Session = Depends(get_db)) -> VersaoMatrizRead:
    curso = db.get(Curso, payload.curso_id)
    if curso is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    _ensure_unique_versao_matriz(payload.curso_id, payload.nome, db)
    matriz = VersaoMatrizCurricular(**payload.model_dump())
    db.add(matriz)
    db.commit()
    db.refresh(matriz)
    return _versao_matriz_read(matriz)


@router.put("/matrizes-versoes/{matriz_id}", response_model=VersaoMatrizRead)
def atualizar_versao_matriz(
    matriz_id: int,
    payload: VersaoMatrizCreate,
    db: Session = Depends(get_db),
) -> VersaoMatrizRead:
    matriz = db.get(VersaoMatrizCurricular, matriz_id)
    if matriz is None:
        raise HTTPException(status_code=404, detail="Versao de matriz nao encontrada")
    if db.get(Curso, payload.curso_id) is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    _ensure_unique_versao_matriz(payload.curso_id, payload.nome, db, matriz_id)
    for campo, valor in payload.model_dump().items():
        setattr(matriz, campo, valor)
    db.commit()
    db.refresh(matriz)
    return _versao_matriz_read(matriz)


@router.delete("/matrizes-versoes/{matriz_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_versao_matriz(matriz_id: int, db: Session = Depends(get_db)) -> None:
    matriz = db.get(VersaoMatrizCurricular, matriz_id)
    if matriz is None:
        raise HTTPException(status_code=404, detail="Versao de matriz nao encontrada")
    db.delete(matriz)
    db.commit()


@router.get("/matrizes-versoes/importacao/modelo")
def baixar_modelo_matriz(_: Usuario = Depends(exigir_admin)) -> Response:
    workbook = Workbook()
    worksheet = workbook.active
    worksheet.title = "Matriz"
    worksheet.sheet_view.showGridLines = False
    cabecalhos = [
        "disciplina",
        "base_curricular",
        "ano",
        "semestre",
        "aulas_semanais",
        "carga_horaria_total",
        "observacoes",
    ]
    worksheet.append(cabecalhos)
    worksheet.freeze_panes = "A2"
    worksheet.auto_filter.ref = "A1:G1"
    larguras = {"A": 46, "B": 20, "C": 12, "D": 14, "E": 20, "F": 24, "G": 52}
    for coluna, largura in larguras.items():
        worksheet.column_dimensions[coluna].width = largura

    borda = Border(bottom=Side(style="thin", color="D8D3C7"))
    for cell in worksheet[1]:
        cell.font = Font(bold=True, color="FFFFFF", size=10)
        cell.fill = PatternFill("solid", fgColor="1F6B63")
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = borda
    worksheet.row_dimensions[1].height = 22

    comentarios = {
        "A1": "Nome da disciplina. Repita o nome quando ela aparecer em mais de um semestre.",
        "B1": "Escolha comum ou tecnica.",
        "C1": "Serie do curso: 1, 2 ou 3.",
        "D1": "Semestre dentro da serie: 1 ou 2.",
        "E1": "Quantidade de aulas por semana.",
        "F1": "Carga horaria total da disciplina. Campo opcional.",
        "G1": "Adaptacoes ou observacoes da escola. Campo opcional.",
    }
    for celula, texto in comentarios.items():
        worksheet[celula].comment = Comment(texto, "Horario GVT")

    validacoes = [
        (DataValidation(type="list", formula1='"comum,tecnica"', allow_blank=False), "B2:B1000"),
        (DataValidation(type="list", formula1='"1,2,3"', allow_blank=False), "C2:C1000"),
        (DataValidation(type="list", formula1='"1,2"', allow_blank=False), "D2:D1000"),
        (DataValidation(type="whole", operator="between", formula1="1", formula2="45", allow_blank=False), "E2:E1000"),
        (DataValidation(type="whole", operator="between", formula1="1", formula2="5000", allow_blank=True), "F2:F1000"),
    ]
    for validacao, intervalo in validacoes:
        validacao.error = "Valor fora do formato aceito."
        validacao.errorTitle = "Valor invalido"
        validacao.showErrorMessage = True
        worksheet.add_data_validation(validacao)
        validacao.add(intervalo)

    instrucoes = workbook.create_sheet("Instrucoes")
    instrucoes.sheet_view.showGridLines = False
    instrucoes.column_dimensions["A"].width = 4
    instrucoes.column_dimensions["B"].width = 92
    instrucoes["B2"] = "Preenchimento da matriz curricular"
    instrucoes["B2"].font = Font(bold=True, size=14, color="1F4F4A")
    instrucoes["B2"].border = Border(bottom=Side(style="thin", color="B9C9C6"))
    instrucoes["B3"] = "Instrucoes"
    instrucoes["B5"] = "Use uma linha para cada disciplina, serie e semestre."
    instrucoes["B6"] = "A planilha pode conter os tres anos e os seis semestres do curso."
    instrucoes["B7"] = "O curso e a versao da matriz serao escolhidos no sistema antes da importacao."
    instrucoes["B8"] = "Disciplinas que ainda nao existem serao cadastradas apos a confirmacao."
    instrucoes["B9"] = "Nao altere os nomes das colunas da aba Matriz."

    conteudo = BytesIO()
    workbook.save(conteudo)
    return Response(
        content=conteudo.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="modelo-matriz-curricular.xlsx"'},
    )


@router.post("/matrizes-versoes/{matriz_id}/importacao/validar")
async def validar_importacao_matriz(
    matriz_id: int,
    request: Request,
    x_import_filename: str | None = Header(default=None, alias="X-Import-Filename"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(exigir_admin),
) -> dict[str, object]:
    matriz = db.get(VersaoMatrizCurricular, matriz_id)
    if matriz is None:
        raise HTTPException(status_code=404, detail="Versao de matriz nao encontrada")
    conteudo = await _ler_arquivo_importacao(request)
    return _analisar_importacao_matriz(conteudo, x_import_filename or "", matriz, db)


@router.post("/matrizes-versoes/{matriz_id}/importacao")
async def importar_matriz(
    matriz_id: int,
    request: Request,
    x_import_filename: str | None = Header(default=None, alias="X-Import-Filename"),
    db: Session = Depends(get_db),
    _: Usuario = Depends(exigir_admin),
) -> dict[str, object]:
    matriz = db.get(VersaoMatrizCurricular, matriz_id)
    if matriz is None:
        raise HTTPException(status_code=404, detail="Versao de matriz nao encontrada")
    conteudo = await _ler_arquivo_importacao(request)
    resultado = _analisar_importacao_matriz(conteudo, x_import_filename or "", matriz, db)
    if resultado["erros"]:
        raise HTTPException(status_code=400, detail="Corrija os erros da planilha antes de importar")

    disciplinas_criadas = 0
    componentes_criados = 0
    disciplinas_por_nome = {
        disciplina.nome.strip().casefold(): disciplina
        for disciplina in db.query(Disciplina).all()
    }
    for item in resultado["validos"]:
        chave_nome = str(item["disciplina"]).casefold()
        disciplina = disciplinas_por_nome.get(chave_nome)
        if disciplina is None:
            disciplina = Disciplina(
                nome=str(item["disciplina"]),
                base_curricular=str(item["base_curricular"]),
            )
            db.add(disciplina)
            db.flush()
            disciplinas_por_nome[chave_nome] = disciplina
            disciplinas_criadas += 1
        componente = ComponenteMatrizCurricular(
            matriz_id=matriz.id,
            disciplina_id=disciplina.id,
            ano=int(item["ano"]),
            semestre=int(item["semestre"]),
            aulas_semanais=int(item["aulas_semanais"]),
            carga_horaria_total=item["carga_horaria_total"],
            observacoes=item["observacoes"],
        )
        db.add(componente)
        componentes_criados += 1
    db.commit()
    return {
        "disciplinas_criadas": disciplinas_criadas,
        "componentes_criados": componentes_criados,
        "ignorados": resultado["ignorados"],
        "total_linhas": resultado["total_linhas"],
    }


@router.get("/matrizes-versoes/{matriz_id}/componentes", response_model=list[ComponenteMatrizRead])
def listar_componentes_matriz(matriz_id: int, db: Session = Depends(get_db)) -> list[ComponenteMatrizRead]:
    if db.get(VersaoMatrizCurricular, matriz_id) is None:
        raise HTTPException(status_code=404, detail="Versao de matriz nao encontrada")
    componentes = (
        db.query(ComponenteMatrizCurricular)
        .filter(ComponenteMatrizCurricular.matriz_id == matriz_id)
        .join(Disciplina)
        .order_by(ComponenteMatrizCurricular.ano, ComponenteMatrizCurricular.semestre, Disciplina.nome)
        .all()
    )
    return [_componente_matriz_read(componente) for componente in componentes]


@router.post(
    "/matrizes-versoes/{matriz_id}/componentes",
    response_model=ComponenteMatrizRead,
    status_code=status.HTTP_201_CREATED,
)
def criar_componente_matriz(
    matriz_id: int,
    payload: ComponenteMatrizCreate,
    db: Session = Depends(get_db),
) -> ComponenteMatrizRead:
    if db.get(VersaoMatrizCurricular, matriz_id) is None:
        raise HTTPException(status_code=404, detail="Versao de matriz nao encontrada")
    if db.get(Disciplina, payload.disciplina_id) is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    _ensure_unique_componente_matriz(matriz_id, payload, db)
    componente = ComponenteMatrizCurricular(matriz_id=matriz_id, **payload.model_dump())
    db.add(componente)
    db.commit()
    db.refresh(componente)
    return _componente_matriz_read(componente)


@router.put("/matrizes-versoes/{matriz_id}/componentes/{componente_id}", response_model=ComponenteMatrizRead)
def atualizar_componente_matriz(
    matriz_id: int,
    componente_id: int,
    payload: ComponenteMatrizCreate,
    db: Session = Depends(get_db),
) -> ComponenteMatrizRead:
    componente = db.get(ComponenteMatrizCurricular, componente_id)
    if componente is None or componente.matriz_id != matriz_id:
        raise HTTPException(status_code=404, detail="Componente da matriz nao encontrado")
    if db.get(Disciplina, payload.disciplina_id) is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    _ensure_unique_componente_matriz(matriz_id, payload, db, componente_id)
    for campo, valor in payload.model_dump().items():
        setattr(componente, campo, valor)
    db.commit()
    db.refresh(componente)
    return _componente_matriz_read(componente)


@router.delete("/matrizes-versoes/{matriz_id}/componentes/{componente_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_componente_matriz(matriz_id: int, componente_id: int, db: Session = Depends(get_db)) -> None:
    componente = db.get(ComponenteMatrizCurricular, componente_id)
    if componente is None or componente.matriz_id != matriz_id:
        raise HTTPException(status_code=404, detail="Componente da matriz nao encontrado")
    db.delete(componente)
    db.commit()


@router.post("/matrizes-versoes/ativar-periodo", response_model=AtivacaoMatrizRead)
def ativar_matrizes_no_periodo(
    payload: AtivacaoMatrizCreate,
    db: Session = Depends(get_db),
) -> AtivacaoMatrizRead:
    _validar_codigo_periodo(payload.periodo_letivo)
    if db.query(PeriodoLetivo).filter(PeriodoLetivo.codigo == payload.periodo_letivo).first() is None:
        raise HTTPException(status_code=404, detail="Periodo letivo nao encontrado")

    semestre = _semestre_do_periodo(payload.periodo_letivo)
    matrizes_ids = [selecao.matriz_id for selecao in payload.selecoes]
    if len(matrizes_ids) != len(set(matrizes_ids)):
        raise HTTPException(status_code=400, detail="A mesma matriz foi selecionada mais de uma vez")

    matrizes = (
        db.query(VersaoMatrizCurricular)
        .filter(VersaoMatrizCurricular.id.in_(matrizes_ids))
        .all()
    )
    matrizes_por_id = {matriz.id: matriz for matriz in matrizes}
    faltando = [matriz_id for matriz_id in matrizes_ids if matriz_id not in matrizes_por_id]
    if faltando:
        raise HTTPException(status_code=404, detail=f"Matrizes nao encontradas: {faltando}")

    cursos_ids = [matrizes_por_id[matriz_id].curso_id for matriz_id in matrizes_ids]
    if len(cursos_ids) != len(set(cursos_ids)):
        raise HTTPException(status_code=400, detail="Selecione apenas uma matriz para cada curso")

    selecoes_normalizadas: list[tuple[VersaoMatrizCurricular, list[int]]] = []
    for selecao in payload.selecoes:
        anos = sorted(set(selecao.anos))
        if any(ano not in {1, 2, 3} for ano in anos):
            raise HTTPException(status_code=400, detail="As series devem ser 1, 2 ou 3")
        matriz = matrizes_por_id[selecao.matriz_id]
        componentes_por_ano = {
            ano: [
                componente
                for componente in matriz.componentes
                if componente.ano == ano and componente.semestre == semestre
            ]
            for ano in anos
        }
        anos_sem_componentes = [ano for ano, componentes in componentes_por_ano.items() if not componentes]
        if anos_sem_componentes:
            series = ", ".join(f"{ano}o ano" for ano in anos_sem_componentes)
            raise HTTPException(
                status_code=400,
                detail=f"{matriz.curso.sigla} - {matriz.nome} nao possui componentes para {series} no {semestre}o semestre",
            )
        selecoes_normalizadas.append((matriz, anos))

    ofertas_criadas = 0
    ofertas_ignoradas = 0
    for matriz, anos in selecoes_normalizadas:
        componentes = [
            componente
            for componente in matriz.componentes
            if componente.ano in anos and componente.semestre == semestre
        ]
        for componente in componentes:
            existente = (
                db.query(MatrizCurricularItem)
                .filter(
                    MatrizCurricularItem.curso_id == matriz.curso_id,
                    MatrizCurricularItem.ano == componente.ano,
                    MatrizCurricularItem.semestre == semestre,
                    MatrizCurricularItem.disciplina_id == componente.disciplina_id,
                    MatrizCurricularItem.periodo_letivo == payload.periodo_letivo,
                )
                .first()
            )
            if existente is not None:
                ofertas_ignoradas += 1
                continue
            db.add(
                MatrizCurricularItem(
                    curso_id=matriz.curso_id,
                    disciplina_id=componente.disciplina_id,
                    ano=componente.ano,
                    semestre=semestre,
                    aulas_semanais=componente.aulas_semanais,
                    periodo_letivo=payload.periodo_letivo,
                    versao=matriz.nome[:80],
                    observacoes=componente.observacoes[:255] if componente.observacoes else None,
                )
            )
            ofertas_criadas += 1

    db.commit()
    return AtivacaoMatrizRead(
        ofertas_criadas=ofertas_criadas,
        ofertas_ignoradas=ofertas_ignoradas,
        cursos_processados=len(selecoes_normalizadas),
        series_processadas=sum(len(anos) for _, anos in selecoes_normalizadas),
        semestre=semestre,
    )


@router.post("/matriz-curricular", response_model=MatrizCurricularRead, status_code=status.HTTP_201_CREATED)
def criar_matriz_curricular(payload: MatrizCurricularCreate, db: Session = Depends(get_db)) -> MatrizCurricularRead:
    disciplina = db.get(Disciplina, payload.disciplina_id)
    if disciplina is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    _validar_oferta_curricular(payload.curso_id, payload.periodo_letivo, payload.semestre, [disciplina], db)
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
        .outerjoin(Curso)
        .join(Disciplina)
        .order_by(
            MatrizCurricularItem.periodo_letivo.desc(),
            Curso.sigla,
            MatrizCurricularItem.ano,
            MatrizCurricularItem.semestre,
            Disciplina.nome,
        )
        .all()
    )
    return [_matriz_curricular_read(item) for item in itens]


@router.post("/matriz-curricular/lote", response_model=MatrizCurricularLoteRead, status_code=status.HTTP_201_CREATED)
def criar_matriz_curricular_lote(payload: MatrizCurricularLoteCreate, db: Session = Depends(get_db)) -> MatrizCurricularLoteRead:
    if not payload.disciplinas:
        raise HTTPException(status_code=400, detail="Marque pelo menos uma disciplina")

    disciplinas_ids = [item.disciplina_id for item in payload.disciplinas]
    disciplinas = db.query(Disciplina).filter(Disciplina.id.in_(disciplinas_ids)).all()
    disciplinas_por_id = {disciplina.id: disciplina for disciplina in disciplinas}
    faltando = [disciplina_id for disciplina_id in disciplinas_ids if disciplina_id not in disciplinas_por_id]
    if faltando:
        raise HTTPException(status_code=404, detail=f"Disciplinas nao encontradas: {faltando}")
    _validar_oferta_curricular(
        payload.curso_id,
        payload.periodo_letivo,
        payload.semestre,
        list(disciplinas_por_id.values()),
        db,
    )

    criadas: list[MatrizCurricularRead] = []
    ignoradas: list[str] = []

    for disciplina_item in payload.disciplinas:
        item_payload = MatrizCurricularCreate(
            curso_id=payload.curso_id,
            ano=payload.ano,
            semestre=payload.semestre,
            disciplina_id=disciplina_item.disciplina_id,
            aulas_semanais=disciplina_item.aulas_semanais,
            periodo_letivo=payload.periodo_letivo,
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
        raise HTTPException(status_code=404, detail="Oferta curricular nao encontrada")
    db.delete(item)
    db.commit()


@router.put("/matriz-curricular/{item_id}", response_model=MatrizCurricularRead)
def atualizar_matriz_curricular(
    item_id: int,
    payload: MatrizCurricularCreate,
    db: Session = Depends(get_db),
) -> MatrizCurricularRead:
    item = db.get(MatrizCurricularItem, item_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Oferta curricular nao encontrada")
    disciplina = db.get(Disciplina, payload.disciplina_id)
    if disciplina is None:
        raise HTTPException(status_code=404, detail="Disciplina nao encontrada")
    _validar_oferta_curricular(payload.curso_id, payload.periodo_letivo, payload.semestre, [disciplina], db)
    _ensure_unique_matriz_curricular(payload, db, item_id)
    for campo, valor in payload.model_dump().items():
        setattr(item, campo, valor)
    db.commit()
    db.refresh(item)
    return _matriz_curricular_read(item)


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
    _validar_carga_com_oferta(
        payload.disciplina_id,
        turma,
        payload.periodo_letivo,
        payload.semestre,
        payload.aulas_semanais,
        db,
    )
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
        _validar_carga_com_oferta(
            payload.disciplina_id,
            turma,
            payload.periodo_letivo,
            payload.semestre,
            aulas_semanais,
            db,
        )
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
    turma = db.get(Turma, payload.turma_id)
    if turma is None:
        raise HTTPException(status_code=404, detail="Turma nao encontrada")
    _validar_carga_com_oferta(
        payload.disciplina_id,
        turma,
        payload.periodo_letivo,
        payload.semestre,
        payload.aulas_semanais,
        db,
    )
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
    _validar_tipo_atividade_ativo(payload.tipo, db)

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
    if payload.tipo != atividade.tipo:
        _validar_tipo_atividade_ativo(payload.tipo, db)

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


@router.get("/tipos-atividade", response_model=list[TipoAtividadeRead])
def listar_tipos_atividade(
    incluir_inativos: bool = False,
    db: Session = Depends(get_db),
) -> list[TipoAtividade]:
    query = db.query(TipoAtividade)
    if not incluir_inativos:
        query = query.filter(TipoAtividade.ativo.is_(True))
    return query.order_by(TipoAtividade.nome).all()


@router.post("/tipos-atividade", response_model=TipoAtividadeRead, status_code=status.HTTP_201_CREATED)
def criar_tipo_atividade(
    payload: TipoAtividadeCreate,
    db: Session = Depends(get_db),
) -> TipoAtividade:
    nome = payload.nome.strip()
    _ensure_unique_tipo_atividade(nome, db)
    tipo = TipoAtividade(
        codigo=_gerar_codigo_tipo_atividade(nome, db),
        nome=nome,
        ativo=payload.ativo,
    )
    db.add(tipo)
    db.commit()
    db.refresh(tipo)
    return tipo


@router.put("/tipos-atividade/{tipo_id}", response_model=TipoAtividadeRead)
def atualizar_tipo_atividade(
    tipo_id: int,
    payload: TipoAtividadeCreate,
    db: Session = Depends(get_db),
) -> TipoAtividade:
    tipo = db.get(TipoAtividade, tipo_id)
    if tipo is None:
        raise HTTPException(status_code=404, detail="Tipo de atividade nao encontrado")
    nome = payload.nome.strip()
    _ensure_unique_tipo_atividade(nome, db, tipo_id)
    tipo.nome = nome
    tipo.ativo = payload.ativo
    db.commit()
    db.refresh(tipo)
    return tipo


@router.delete("/tipos-atividade/{tipo_id}", status_code=status.HTTP_204_NO_CONTENT)
def excluir_tipo_atividade(tipo_id: int, db: Session = Depends(get_db)) -> None:
    tipo = db.get(TipoAtividade, tipo_id)
    if tipo is None:
        raise HTTPException(status_code=404, detail="Tipo de atividade nao encontrado")
    if db.query(AtividadeForaSala).filter(AtividadeForaSala.tipo == tipo.codigo).first():
        raise HTTPException(
            status_code=400,
            detail="Tipo utilizado em atividades; inative-o para preservar o historico",
        )
    db.delete(tipo)
    db.commit()


@router.get(
    "/professores/{professor_id}/grade-individual",
    response_model=GradeIndividualProfessorRead,
)
def obter_grade_individual_professor(
    professor_id: int,
    periodo_letivo: str,
    horario_id: int | None = None,
    db: Session = Depends(get_db),
) -> GradeIndividualProfessorRead:
    professor = db.get(Professor, professor_id)
    if professor is None:
        raise HTTPException(status_code=404, detail="Professor nao encontrado")
    _validar_codigo_periodo(periodo_letivo)
    horario = _horario_referencia(periodo_letivo, horario_id, db)
    aulas = _aulas_professor_no_horario(horario, professor_id, db)
    alocacoes = (
        db.query(AlocacaoAtividadeProfessor)
        .join(AtividadeForaSala)
        .filter(
            AtividadeForaSala.professor_id == professor_id,
            AtividadeForaSala.periodo_letivo == periodo_letivo,
        )
        .order_by(AlocacaoAtividadeProfessor.periodo, AlocacaoAtividadeProfessor.dia_semana)
        .all()
    )
    conflitos: list[str] = []
    slots_aula = {(aula.dia_semana, aula.periodo) for aula in aulas}
    slots_atividade: set[tuple[str, int]] = set()
    for alocacao in alocacoes:
        slot = (alocacao.dia_semana, alocacao.periodo)
        if slot in slots_aula:
            conflitos.append(
                f"{alocacao.dia_semana}, {alocacao.periodo}a aula: atividade coincide com aula da grade geral"
            )
        if slot in slots_atividade:
            conflitos.append(
                f"{alocacao.dia_semana}, {alocacao.periodo}a aula: duas atividades no mesmo horario"
            )
        slots_atividade.add(slot)
    return GradeIndividualProfessorRead(
        professor_id=professor.id,
        professor_nome=professor.nome,
        periodo_letivo=periodo_letivo,
        horario_id=horario.id if horario else None,
        horario_nome=horario.nome if horario else None,
        aulas=aulas,
        atividades=[_alocacao_atividade_read(alocacao, db) for alocacao in alocacoes],
        conflitos=conflitos,
    )


@router.post(
    "/atividades/{atividade_id}/alocacoes",
    response_model=AlocacaoAtividadeRead,
    status_code=status.HTTP_201_CREATED,
)
def alocar_atividade_professor(
    atividade_id: int,
    payload: AlocacaoAtividadeCreate,
    db: Session = Depends(get_db),
) -> AlocacaoAtividadeRead:
    atividade = db.get(AtividadeForaSala, atividade_id)
    if atividade is None:
        raise HTTPException(status_code=404, detail="Atividade nao encontrada")
    dia_semana = payload.dia_semana.strip().title()
    if dia_semana not in {"Segunda", "Terca", "Quarta", "Quinta", "Sexta"}:
        raise HTTPException(status_code=400, detail="Dia da semana invalido")
    if len(atividade.alocacoes) >= atividade.aulas_semanais:
        raise HTTPException(
            status_code=400,
            detail="Todos os horarios semanais desta atividade ja foram distribuidos",
        )
    conflito_atividade = (
        db.query(AlocacaoAtividadeProfessor)
        .join(AtividadeForaSala)
        .filter(
            AtividadeForaSala.professor_id == atividade.professor_id,
            AtividadeForaSala.periodo_letivo == atividade.periodo_letivo,
            AlocacaoAtividadeProfessor.dia_semana == dia_semana,
            AlocacaoAtividadeProfessor.periodo == payload.periodo,
        )
        .first()
    )
    if conflito_atividade is not None:
        raise HTTPException(
            status_code=400,
            detail="Professor ja possui outra atividade nesse horario",
        )
    horario = _horario_referencia(atividade.periodo_letivo, payload.horario_id, db)
    aulas = _aulas_professor_no_horario(horario, atividade.professor_id, db)
    if any(aula.dia_semana == dia_semana and aula.periodo == payload.periodo for aula in aulas):
        raise HTTPException(
            status_code=400,
            detail="Professor possui aula da grade geral nesse horario",
        )
    alocacao = AlocacaoAtividadeProfessor(
        atividade_id=atividade.id,
        dia_semana=dia_semana,
        periodo=payload.periodo,
    )
    db.add(alocacao)
    db.commit()
    db.refresh(alocacao)
    return _alocacao_atividade_read(alocacao, db)


@router.delete(
    "/atividades/{atividade_id}/alocacoes/{alocacao_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def excluir_alocacao_atividade(
    atividade_id: int,
    alocacao_id: int,
    db: Session = Depends(get_db),
) -> None:
    alocacao = db.get(AlocacaoAtividadeProfessor, alocacao_id)
    if alocacao is None or alocacao.atividade_id != atividade_id:
        raise HTTPException(status_code=404, detail="Horario da atividade nao encontrado")
    db.delete(alocacao)
    db.commit()


@router.get("/ocupacoes-atividades", response_model=list[OcupacaoAtividadeRead])
def listar_ocupacoes_atividades(periodo_letivo: str, db: Session = Depends(get_db)) -> list[OcupacaoAtividadeRead]:
    _validar_codigo_periodo(periodo_letivo)
    return _ocupacoes_atividades(periodo_letivo, db)


@router.post("/horarios", response_model=HorarioSalvoRead, status_code=status.HTTP_201_CREATED)
def salvar_horario(payload: HorarioSalvoCreate, db: Session = Depends(get_db)) -> HorarioSalvoRead:
    """
    Salva um novo horário ou atualiza um existente se o nome já existe.
    
    Se o nome do horário já existe no sistema (case-insensitive), o horário existente 
    é atualizado com os novos dados em vez de criar um duplicado.
    """
    _validar_grade_sem_choque_com_atividades(payload, db)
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
    
    _validar_grade_sem_choque_com_atividades(payload, db)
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


def _horario_referencia(
    periodo_letivo: str,
    horario_id: int | None,
    db: Session,
) -> HorarioSalvo | None:
    if horario_id is not None:
        horario = db.get(HorarioSalvo, horario_id)
        if horario is None:
            raise HTTPException(status_code=404, detail="Horario geral nao encontrado")
        if horario.periodo_letivo != periodo_letivo:
            raise HTTPException(status_code=400, detail="Horario geral pertence a outro periodo letivo")
        return horario
    horarios = (
        db.query(HorarioSalvo)
        .filter(HorarioSalvo.periodo_letivo == periodo_letivo)
        .all()
    )
    prioridade = {"oficial": 0, "revisao": 1, "rascunho": 2}
    return min(
        horarios,
        key=lambda item: (prioridade.get(item.status, 3), -item.criado_em.timestamp()),
        default=None,
    )


def _aulas_professor_no_horario(
    horario: HorarioSalvo | None,
    professor_id: int,
    db: Session,
) -> list[AulaProfessorRead]:
    if horario is None or not horario.grade:
        return []
    atribuicoes_ids = {int(valor) for valor in horario.grade.values()}
    atribuicoes = (
        db.query(Atribuicao)
        .filter(
            Atribuicao.id.in_(atribuicoes_ids),
            Atribuicao.professor_id == professor_id,
        )
        .all()
    )
    atribuicoes_por_id = {atribuicao.id: atribuicao for atribuicao in atribuicoes}
    aulas: list[AulaProfessorRead] = []
    for chave, atribuicao_id in horario.grade.items():
        atribuicao = atribuicoes_por_id.get(int(atribuicao_id))
        if atribuicao is None:
            continue
        partes = str(chave).rsplit("-", 2)
        if len(partes) != 3:
            continue
        _, dia_semana, periodo_texto = partes
        try:
            periodo = int(periodo_texto)
        except ValueError:
            continue
        aulas.append(
            AulaProfessorRead(
                atribuicao_id=atribuicao.id,
                disciplina_nome=atribuicao.disciplina.nome,
                turma_nome=f"{atribuicao.turma.ano}{atribuicao.turma.curso.sigla} - {atribuicao.turma.nome}",
                dia_semana=dia_semana,
                periodo=periodo,
            )
        )
    return sorted(aulas, key=lambda aula: (aula.periodo, aula.dia_semana))


def _alocacao_atividade_read(
    alocacao: AlocacaoAtividadeProfessor,
    db: Session,
) -> AlocacaoAtividadeRead:
    atividade = alocacao.atividade
    tipo = db.query(TipoAtividade).filter(TipoAtividade.codigo == atividade.tipo).first()
    return AlocacaoAtividadeRead(
        id=alocacao.id,
        atividade_id=atividade.id,
        professor_id=atividade.professor_id,
        professor_nome=atividade.professor.nome,
        tipo=atividade.tipo,
        tipo_nome=tipo.nome if tipo else atividade.tipo,
        aulas_semanais=atividade.aulas_semanais,
        dia_semana=alocacao.dia_semana,
        periodo=alocacao.periodo,
    )


def _ocupacoes_atividades(periodo_letivo: str, db: Session) -> list[OcupacaoAtividadeRead]:
    ocupacoes = (
        db.query(
            AtividadeForaSala.professor_id,
            AlocacaoAtividadeProfessor.dia_semana,
            AlocacaoAtividadeProfessor.periodo,
            func.coalesce(TipoAtividade.nome, AtividadeForaSala.tipo),
        )
        .select_from(AlocacaoAtividadeProfessor)
        .join(AtividadeForaSala, AlocacaoAtividadeProfessor.atividade_id == AtividadeForaSala.id)
        .outerjoin(TipoAtividade, TipoAtividade.codigo == AtividadeForaSala.tipo)
        .filter(AtividadeForaSala.periodo_letivo == periodo_letivo)
        .order_by(AlocacaoAtividadeProfessor.id)
        .all()
    )
    return [
        OcupacaoAtividadeRead(professor_id=professor, dia_semana=dia, periodo=periodo, tipo_nome=tipo)
        for professor, dia, periodo, tipo in ocupacoes
    ]


def _validar_grade_sem_choque_com_atividades(payload: HorarioSalvoCreate, db: Session) -> None:
    if not payload.grade:
        return
    ocupacoes = {
        (item.professor_id, item.dia_semana, item.periodo): item.tipo_nome
        for item in _ocupacoes_atividades(payload.periodo_letivo, db)
    }
    if not ocupacoes:
        return
    professores_por_atribuicao = dict(
        db.query(Atribuicao.id, Atribuicao.professor_id)
        .filter(Atribuicao.id.in_(set(payload.grade.values())))
        .all()
    )
    for chave, atribuicao_id in payload.grade.items():
        partes = chave.rsplit("-", 2)
        if len(partes) != 3:
            continue
        turma_id, dia, periodo_texto = partes
        try:
            periodo = int(periodo_texto)
        except ValueError:
            continue
        atividade = ocupacoes.get((professores_por_atribuicao.get(atribuicao_id), dia, periodo))
        if atividade is not None:
            raise HTTPException(
                status_code=409,
                detail=f"Turma {turma_id}, {dia}, {periodo}a aula: professor ocupado com {atividade}.",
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
        curso_nome=item.curso.nome if item.curso else "Todos os cursos",
        curso_sigla=item.curso.sigla if item.curso else "*",
        ano=item.ano,
        semestre=item.semestre,
        disciplina_id=item.disciplina_id,
        disciplina_nome=item.disciplina.nome,
        base_curricular=item.disciplina.base_curricular,
        aulas_semanais=item.aulas_semanais,
        periodo_letivo=item.periodo_letivo,
        versao=item.versao,
        observacoes=item.observacoes,
    )


def _versao_matriz_read(matriz: VersaoMatrizCurricular) -> VersaoMatrizRead:
    semestres = {(componente.ano, componente.semestre) for componente in matriz.componentes}
    return VersaoMatrizRead(
        id=matriz.id,
        curso_id=matriz.curso_id,
        curso_nome=matriz.curso.nome,
        curso_sigla=matriz.curso.sigla,
        nome=matriz.nome,
        ano_referencia=matriz.ano_referencia,
        status=matriz.status,
        observacoes=matriz.observacoes,
        total_componentes=len(matriz.componentes),
        semestres_preenchidos=len(semestres),
        criado_em=matriz.criado_em.isoformat(),
    )


def _componente_matriz_read(componente: ComponenteMatrizCurricular) -> ComponenteMatrizRead:
    return ComponenteMatrizRead(
        id=componente.id,
        matriz_id=componente.matriz_id,
        disciplina_id=componente.disciplina_id,
        disciplina_nome=componente.disciplina.nome,
        base_curricular=componente.disciplina.base_curricular,
        ano=componente.ano,
        semestre=componente.semestre,
        aulas_semanais=componente.aulas_semanais,
        carga_horaria_total=componente.carga_horaria_total,
        observacoes=componente.observacoes,
    )


async def _ler_arquivo_importacao(request: Request) -> bytes:
    conteudo = bytearray()
    async for bloco in request.stream():
        conteudo.extend(bloco)
        if len(conteudo) > MAX_IMPORT_BYTES:
            raise HTTPException(status_code=413, detail="A planilha excede o limite de 10 MB")
    if not conteudo:
        raise HTTPException(status_code=400, detail="A planilha esta vazia")
    return bytes(conteudo)


def _normalizar_texto(valor: object) -> str:
    texto = unicodedata.normalize("NFKD", str(valor or "").strip().casefold())
    return "".join(caractere for caractere in texto if not unicodedata.combining(caractere))


def _normalizar_cabecalho(valor: object) -> str:
    return _normalizar_texto(valor).replace(" ", "_")


def _normalizar_tipo_professor(valor: object) -> str | None:
    tipo = _normalizar_texto(valor).replace("/", " ").replace("-", " ").replace("_", " ")
    tipo = " ".join(tipo.split())
    if tipo in {"base comum", "comum"}:
        return "base_comum"
    if tipo in {"base tecnica", "base tecnica horista", "tecnica", "horista"}:
        return "base_tecnica"
    return None


def _normalizar_base_curricular(valor: object) -> str | None:
    base = _normalizar_texto(valor).replace("-", " ").replace("_", " ")
    base = " ".join(base.split())
    if base in {"comum", "base comum"}:
        return "comum"
    if base in {"tecnica", "base tecnica"}:
        return "tecnica"
    return None


def _linhas_arquivo_cadastro(
    conteudo: bytes,
    nome_arquivo: str,
    aliases: dict[str, str],
    colunas_obrigatorias: set[str],
) -> list[tuple[int, dict[str, object]]]:
    nome = unquote(nome_arquivo)
    if not nome or Path(nome).name != nome:
        raise HTTPException(status_code=400, detail="Nome de arquivo invalido")
    extensao = Path(nome).suffix.lower()

    if extensao == ".xlsx":
        try:
            workbook = load_workbook(BytesIO(conteudo), read_only=True, data_only=True)
            worksheet = workbook.active
            linhas_brutas = list(worksheet.iter_rows(values_only=True))
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Nao foi possivel ler a planilha XLSX") from exc
    elif extensao == ".csv":
        try:
            texto = conteudo.decode("utf-8-sig")
        except UnicodeDecodeError:
            texto = conteudo.decode("cp1252")
        try:
            dialect = csv.Sniffer().sniff(texto[:4096], delimiters=";,\t,")
            leitor = csv.reader(StringIO(texto), dialect)
        except csv.Error:
            leitor = csv.reader(StringIO(texto), delimiter=";")
        linhas_brutas = list(leitor)
    else:
        raise HTTPException(status_code=400, detail="Use uma planilha .xlsx ou .csv")

    if not linhas_brutas:
        raise HTTPException(status_code=400, detail="A planilha nao possui cabecalho")

    cabecalhos = [aliases.get(_normalizar_cabecalho(valor), "") for valor in linhas_brutas[0]]
    colunas_ausentes = colunas_obrigatorias.difference(cabecalhos)
    if colunas_ausentes:
        nomes = " e ".join(sorted(colunas_ausentes))
        raise HTTPException(status_code=400, detail=f"A planilha deve possuir as colunas {nomes}")

    linhas: list[tuple[int, dict[str, object]]] = []
    for numero, valores in enumerate(linhas_brutas[1:], start=2):
        if not any(str(valor or "").strip() for valor in valores):
            continue
        item = {
            cabecalho: valores[indice] if indice < len(valores) else None
            for indice, cabecalho in enumerate(cabecalhos)
            if cabecalho
        }
        linhas.append((numero, item))
    return linhas


def _linhas_arquivo_professores(conteudo: bytes, nome_arquivo: str) -> list[tuple[int, dict[str, object]]]:
    return _linhas_arquivo_cadastro(
        conteudo,
        nome_arquivo,
        aliases={
            "nome": "nome",
            "nome_do_professor": "nome",
            "professor": "nome",
            "tipo": "tipo",
            "base": "tipo",
            "vinculo": "tipo",
            "observacoes": "observacoes",
            "observacao": "observacoes",
        },
        colunas_obrigatorias={"nome", "tipo"},
    )


def _linhas_arquivo_disciplinas(conteudo: bytes, nome_arquivo: str) -> list[tuple[int, dict[str, object]]]:
    return _linhas_arquivo_cadastro(
        conteudo,
        nome_arquivo,
        aliases={
            "nome": "nome",
            "nome_da_disciplina": "nome",
            "disciplina": "nome",
            "base_curricular": "base_curricular",
            "base": "base_curricular",
            "tipo": "base_curricular",
        },
        colunas_obrigatorias={"nome", "base_curricular"},
    )


def _linhas_arquivo_matriz(conteudo: bytes, nome_arquivo: str) -> list[tuple[int, dict[str, object]]]:
    return _linhas_arquivo_cadastro(
        conteudo,
        nome_arquivo,
        aliases={
            "disciplina": "disciplina",
            "nome_da_disciplina": "disciplina",
            "componente": "disciplina",
            "componente_curricular": "disciplina",
            "base_curricular": "base_curricular",
            "base": "base_curricular",
            "tipo": "base_curricular",
            "ano": "ano",
            "serie": "ano",
            "semestre": "semestre",
            "aulas_semanais": "aulas_semanais",
            "aulas_por_semana": "aulas_semanais",
            "carga_semanal": "aulas_semanais",
            "carga_horaria_total": "carga_horaria_total",
            "carga_total": "carga_horaria_total",
            "observacoes": "observacoes",
            "observacao": "observacoes",
        },
        colunas_obrigatorias={"disciplina", "base_curricular", "ano", "semestre", "aulas_semanais"},
    )


def _inteiro_planilha(valor: object) -> int | None:
    if valor is None or str(valor).strip() == "":
        return None
    try:
        numero = float(str(valor).strip().replace(",", "."))
    except (TypeError, ValueError):
        return None
    return int(numero) if numero.is_integer() else None


def _analisar_importacao_matriz(
    conteudo: bytes,
    nome_arquivo: str,
    matriz: VersaoMatrizCurricular,
    db: Session,
) -> dict[str, object]:
    linhas = _linhas_arquivo_matriz(conteudo, nome_arquivo)
    disciplinas_existentes = {
        disciplina.nome.strip().casefold(): disciplina
        for disciplina in db.query(Disciplina).all()
    }
    componentes_existentes = {
        (componente.disciplina.nome.strip().casefold(), componente.ano, componente.semestre)
        for componente in db.query(ComponenteMatrizCurricular)
        .filter(ComponenteMatrizCurricular.matriz_id == matriz.id)
        .join(Disciplina)
        .all()
    }
    bases_encontradas: dict[str, str] = {}
    novas_disciplinas_encontradas: set[str] = set()
    chaves_encontradas: set[tuple[str, int, int]] = set()
    validos: list[dict[str, object]] = []
    ignorados: list[dict[str, object]] = []
    erros: list[dict[str, object]] = []

    for numero, item in linhas:
        disciplina_nome = str(item.get("disciplina") or "").strip()
        base_curricular = _normalizar_base_curricular(item.get("base_curricular"))
        ano = _inteiro_planilha(item.get("ano"))
        semestre = _inteiro_planilha(item.get("semestre"))
        aulas_semanais = _inteiro_planilha(item.get("aulas_semanais"))
        carga_total = _inteiro_planilha(item.get("carga_horaria_total"))
        observacoes = str(item.get("observacoes") or "").strip() or None
        erros_linha: list[str] = []

        if len(disciplina_nome) < 2 or len(disciplina_nome) > 160:
            erros_linha.append("disciplina deve possuir entre 2 e 160 caracteres")
        if base_curricular is None:
            erros_linha.append("base_curricular deve ser comum ou tecnica")
        if ano not in {1, 2, 3}:
            erros_linha.append("ano deve ser 1, 2 ou 3")
        if semestre not in {1, 2}:
            erros_linha.append("semestre deve ser 1 ou 2")
        if aulas_semanais is None or not 1 <= aulas_semanais <= 45:
            erros_linha.append("aulas_semanais deve ser um numero inteiro entre 1 e 45")
        if item.get("carga_horaria_total") not in {None, ""} and (
            carga_total is None or not 1 <= carga_total <= 5000
        ):
            erros_linha.append("carga_horaria_total deve ser um numero inteiro entre 1 e 5000")
        if observacoes and len(observacoes) > 500:
            erros_linha.append("observacoes deve possuir no maximo 500 caracteres")

        chave_nome = disciplina_nome.casefold()
        existente = disciplinas_existentes.get(chave_nome)
        if existente is not None and base_curricular is not None and existente.base_curricular != base_curricular:
            erros_linha.append(
                f"disciplina ja cadastrada como base {existente.base_curricular}"
            )
        base_anterior = bases_encontradas.get(chave_nome)
        if base_anterior is not None and base_curricular is not None and base_anterior != base_curricular:
            erros_linha.append("disciplina aparece com bases curriculares diferentes na planilha")

        if erros_linha:
            erros.append({"linha": numero, "nome": disciplina_nome, "mensagem": "; ".join(erros_linha)})
            continue

        bases_encontradas[chave_nome] = str(base_curricular)
        chave_componente = (chave_nome, int(ano), int(semestre))
        if chave_componente in componentes_existentes:
            ignorados.append({
                "linha": numero,
                "nome": disciplina_nome,
                "motivo": "ja cadastrada nesse ano e semestre da matriz",
            })
            continue
        if chave_componente in chaves_encontradas:
            ignorados.append({"linha": numero, "nome": disciplina_nome, "motivo": "repetida na planilha"})
            continue

        chaves_encontradas.add(chave_componente)
        disciplina_nova = existente is None and chave_nome not in novas_disciplinas_encontradas
        if existente is None:
            novas_disciplinas_encontradas.add(chave_nome)
        validos.append(
            {
                "linha": numero,
                "disciplina": disciplina_nome,
                "base_curricular": base_curricular,
                "ano": ano,
                "semestre": semestre,
                "aulas_semanais": aulas_semanais,
                "carga_horaria_total": carga_total,
                "observacoes": observacoes,
                "disciplina_nova": disciplina_nova,
            }
        )

    return {
        "total_linhas": len(linhas),
        "validos": validos,
        "ignorados": ignorados,
        "erros": erros,
    }


def _analisar_importacao_professores(conteudo: bytes, nome_arquivo: str, db: Session) -> dict[str, object]:
    linhas = _linhas_arquivo_professores(conteudo, nome_arquivo)
    existentes = {
        professor.nome.strip().casefold()
        for professor in db.query(Professor).all()
    }
    encontrados: set[str] = set()
    validos: list[dict[str, object]] = []
    ignorados: list[dict[str, object]] = []
    erros: list[dict[str, object]] = []

    for numero, item in linhas:
        nome = str(item.get("nome") or "").strip()
        tipo = _normalizar_tipo_professor(item.get("tipo"))
        observacoes = str(item.get("observacoes") or "").strip() or None
        erros_linha: list[str] = []
        if len(nome) < 2 or len(nome) > 160:
            erros_linha.append("nome deve possuir entre 2 e 160 caracteres")
        if tipo is None:
            erros_linha.append("tipo deve ser base_comum ou base_tecnica")
        if observacoes and len(observacoes) > 500:
            erros_linha.append("observacoes deve possuir no maximo 500 caracteres")
        if erros_linha:
            erros.append({"linha": numero, "nome": nome, "mensagem": "; ".join(erros_linha)})
            continue

        chave = nome.casefold()
        if chave in existentes:
            ignorados.append({"linha": numero, "nome": nome, "motivo": "ja cadastrado"})
            continue
        if chave in encontrados:
            ignorados.append({"linha": numero, "nome": nome, "motivo": "repetido na planilha"})
            continue

        encontrados.add(chave)
        validos.append(
            {
                "linha": numero,
                "nome": nome,
                "tipo": tipo,
                "observacoes": observacoes,
            }
        )

    return {
        "total_linhas": len(linhas),
        "validos": validos,
        "ignorados": ignorados,
        "erros": erros,
    }


def _analisar_importacao_disciplinas(conteudo: bytes, nome_arquivo: str, db: Session) -> dict[str, object]:
    linhas = _linhas_arquivo_disciplinas(conteudo, nome_arquivo)
    existentes = {
        disciplina.nome.strip().casefold()
        for disciplina in db.query(Disciplina).all()
    }
    encontrados: set[str] = set()
    validos: list[dict[str, object]] = []
    ignorados: list[dict[str, object]] = []
    erros: list[dict[str, object]] = []

    for numero, item in linhas:
        nome = str(item.get("nome") or "").strip()
        base_curricular = _normalizar_base_curricular(item.get("base_curricular"))
        erros_linha: list[str] = []
        if len(nome) < 2 or len(nome) > 160:
            erros_linha.append("nome deve possuir entre 2 e 160 caracteres")
        if base_curricular is None:
            erros_linha.append("base_curricular deve ser comum ou tecnica")
        if erros_linha:
            erros.append({"linha": numero, "nome": nome, "mensagem": "; ".join(erros_linha)})
            continue

        chave = nome.casefold()
        if chave in existentes:
            ignorados.append({"linha": numero, "nome": nome, "motivo": "ja cadastrada"})
            continue
        if chave in encontrados:
            ignorados.append({"linha": numero, "nome": nome, "motivo": "repetida na planilha"})
            continue

        encontrados.add(chave)
        validos.append(
            {
                "linha": numero,
                "nome": nome,
                "base_curricular": base_curricular,
            }
        )

    return {
        "total_linhas": len(linhas),
        "validos": validos,
        "ignorados": ignorados,
        "erros": erros,
    }


def _validar_tipo_atividade_ativo(codigo: str, db: Session) -> TipoAtividade:
    tipo = db.query(TipoAtividade).filter(TipoAtividade.codigo == codigo).first()
    if tipo is None:
        raise HTTPException(status_code=404, detail="Tipo de atividade nao encontrado")
    if not tipo.ativo:
        raise HTTPException(status_code=400, detail="Tipo de atividade inativo")
    return tipo


def _ensure_unique_tipo_atividade(
    nome: str,
    db: Session,
    ignore_id: int | None = None,
) -> None:
    query = db.query(TipoAtividade).filter(func.lower(TipoAtividade.nome) == nome.lower())
    if ignore_id is not None:
        query = query.filter(TipoAtividade.id != ignore_id)
    if query.first():
        raise HTTPException(status_code=400, detail="Tipo de atividade ja cadastrado")


def _gerar_codigo_tipo_atividade(nome: str, db: Session) -> str:
    base = "_".join(_normalizar_texto(nome).replace("/", " ").replace("-", " ").split())
    base = (base or "atividade")[:52]
    codigo = base
    sequencia = 2
    while db.query(TipoAtividade).filter(TipoAtividade.codigo == codigo).first():
        sufixo = f"_{sequencia}"
        codigo = f"{base[:60 - len(sufixo)]}{sufixo}"
        sequencia += 1
    return codigo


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


def _ensure_unique_curso(
    nome: str,
    sigla: str,
    db: Session,
    ignore_id: int | None = None,
) -> None:
    query = db.query(Curso).filter(
        (func.lower(Curso.nome) == nome.lower()) | (func.lower(Curso.sigla) == sigla.lower())
    )
    if ignore_id is not None:
        query = query.filter(Curso.id != ignore_id)
    existente = query.first()
    if existente:
        if existente.nome.lower() == nome.lower():
            raise HTTPException(status_code=400, detail="Curso ja cadastrado")
        raise HTTPException(status_code=400, detail="Codigo do curso ja utilizado")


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


def _ensure_unique_versao_matriz(
    curso_id: int,
    nome: str,
    db: Session,
    ignore_id: int | None = None,
) -> None:
    query = db.query(VersaoMatrizCurricular).filter(
        VersaoMatrizCurricular.curso_id == curso_id,
        func.lower(VersaoMatrizCurricular.nome) == nome.strip().lower(),
    )
    if ignore_id is not None:
        query = query.filter(VersaoMatrizCurricular.id != ignore_id)
    if query.first():
        raise HTTPException(status_code=400, detail="Ja existe uma matriz com esse nome para o curso")


def _ensure_unique_componente_matriz(
    matriz_id: int,
    payload: ComponenteMatrizCreate,
    db: Session,
    ignore_id: int | None = None,
) -> None:
    query = db.query(ComponenteMatrizCurricular).filter(
        ComponenteMatrizCurricular.matriz_id == matriz_id,
        ComponenteMatrizCurricular.disciplina_id == payload.disciplina_id,
        ComponenteMatrizCurricular.ano == payload.ano,
        ComponenteMatrizCurricular.semestre == payload.semestre,
    )
    if ignore_id is not None:
        query = query.filter(ComponenteMatrizCurricular.id != ignore_id)
    if query.first():
        raise HTTPException(status_code=400, detail="Disciplina ja cadastrada nesse ano e semestre da matriz")


def _ensure_unique_matriz_curricular(
    payload: MatrizCurricularCreate,
    db: Session,
    ignore_id: int | None = None,
) -> None:
    if _find_matriz_curricular(payload, db, ignore_id) is not None:
        raise HTTPException(status_code=400, detail="Disciplina ja cadastrada nessa oferta curricular")


def _find_matriz_curricular(
    payload: MatrizCurricularCreate,
    db: Session,
    ignore_id: int | None = None,
) -> MatrizCurricularItem | None:
    query = db.query(MatrizCurricularItem).filter(
            MatrizCurricularItem.curso_id == payload.curso_id,
            MatrizCurricularItem.ano == payload.ano,
            MatrizCurricularItem.semestre == payload.semestre,
            MatrizCurricularItem.disciplina_id == payload.disciplina_id,
            MatrizCurricularItem.periodo_letivo == payload.periodo_letivo,
        )
    if ignore_id is not None:
        query = query.filter(MatrizCurricularItem.id != ignore_id)
    return query.first()


def _validar_oferta_curricular(
    curso_id: int | None,
    periodo_letivo: str,
    semestre: int,
    disciplinas: list[Disciplina],
    db: Session,
) -> None:
    _validar_codigo_periodo(periodo_letivo)
    if db.query(PeriodoLetivo).filter(PeriodoLetivo.codigo == periodo_letivo).first() is None:
        raise HTTPException(status_code=404, detail="Periodo letivo nao encontrado")
    if semestre != _semestre_do_periodo(periodo_letivo):
        raise HTTPException(status_code=400, detail="O semestre da oferta deve corresponder ao periodo letivo")
    if curso_id is not None and db.get(Curso, curso_id) is None:
        raise HTTPException(status_code=404, detail="Curso nao encontrado")
    tecnicas_sem_curso = [disciplina.nome for disciplina in disciplinas if disciplina.base_curricular == "tecnica" and curso_id is None]
    if tecnicas_sem_curso:
        nomes = ", ".join(tecnicas_sem_curso[:5])
        raise HTTPException(status_code=400, detail=f"Disciplinas tecnicas exigem um curso: {nomes}")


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


def _oferta_para_turma(
    disciplina_id: int,
    turma: Turma,
    periodo_letivo: str,
    db: Session,
) -> MatrizCurricularItem | None:
    semestre = _semestre_do_periodo(periodo_letivo)
    ofertas = (
        db.query(MatrizCurricularItem)
        .filter(
            MatrizCurricularItem.disciplina_id == disciplina_id,
            MatrizCurricularItem.ano == turma.ano,
            MatrizCurricularItem.semestre == semestre,
            MatrizCurricularItem.periodo_letivo == periodo_letivo,
            (MatrizCurricularItem.curso_id == turma.curso_id) | (MatrizCurricularItem.curso_id.is_(None)),
        )
        .all()
    )
    return next((oferta for oferta in ofertas if oferta.curso_id == turma.curso_id), ofertas[0] if ofertas else None)


def _validar_carga_com_oferta(
    disciplina_id: int,
    turma: Turma,
    periodo_letivo: str,
    semestre: int,
    aulas_semanais: int,
    db: Session,
) -> None:
    semestre_periodo = _semestre_do_periodo(periodo_letivo)
    if semestre != semestre_periodo:
        raise HTTPException(status_code=400, detail="O semestre da carga deve corresponder ao periodo letivo")
    oferta = _oferta_para_turma(disciplina_id, turma, periodo_letivo, db)
    if oferta is None:
        raise HTTPException(
            status_code=400,
            detail="A disciplina nao possui oferta curricular para essa turma e periodo",
        )
    if aulas_semanais != oferta.aulas_semanais:
        raise HTTPException(
            status_code=400,
            detail=f"A carga deve usar as {oferta.aulas_semanais} aulas semanais definidas na oferta curricular",
        )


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
            db.query(MatrizCurricularItem).filter(MatrizCurricularItem.periodo_letivo == codigo).first(),
        ]
    )
