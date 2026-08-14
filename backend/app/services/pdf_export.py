from io import BytesIO

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.models.atribuicao import Atribuicao
from app.models.professor import Professor
from app.models.turma import Turma

DIAS_SEMANA = ["Segunda", "Terca", "Quarta", "Quinta", "Sexta"]
PERIODOS = list(range(1, 10))


def gerar_pdf_horario_geral(
    *,
    nome: str,
    semestre: int,
    grade: dict[str, int],
    fixas: list[str],
    turmas: list[Turma],
    atribuicoes_por_id: dict[int, Atribuicao],
) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=8 * mm,
        rightMargin=8 * mm,
        topMargin=8 * mm,
        bottomMargin=8 * mm,
    )

    title_style = ParagraphStyle(
        "Title",
        alignment=TA_CENTER,
        fontName="Helvetica-Bold",
        fontSize=10,
        leading=12,
        spaceAfter=2,
    )
    day_style = ParagraphStyle(
        "Day",
        alignment=TA_CENTER,
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=13,
        spaceAfter=8,
    )
    cell_style = ParagraphStyle(
        "Cell",
        alignment=TA_CENTER,
        fontName="Helvetica",
        fontSize=6.2,
        leading=7.2,
    )
    cell_bold_style = ParagraphStyle(
        "CellBold",
        alignment=TA_CENTER,
        fontName="Helvetica-Bold",
        fontSize=6.2,
        leading=7.2,
    )

    story = []
    for page_index, dia in enumerate(DIAS_SEMANA):
        if page_index:
            story.append(PageBreak())
        story.append(Paragraph(nome or f"HORARIO ESCOLAR 2026.{semestre}", title_style))
        story.append(Paragraph(dia.upper(), day_style))
        story.append(_dia_table(dia, grade, fixas, turmas, atribuicoes_por_id, cell_style, cell_bold_style))
        story.append(Spacer(1, 6))
        story.append(_folgas_table(cell_style))

    doc.build(story)
    return buffer.getvalue()


def gerar_pdf_horario_turma(
    *,
    periodo_letivo: str,
    semestre: int,
    grade: dict[str, int],
    fixas: list[str],
    turma: Turma,
    atribuicoes_por_id: dict[int, Atribuicao],
) -> bytes:
    title = f"HORARIO DA TURMA - {turma.ano}{turma.curso.sigla} {turma.nome} - {periodo_letivo}"
    return _gerar_pdf_semana(
        title=title,
        grade=grade,
        fixas=fixas,
        cell_getter=lambda dia, periodo: _turma_cell(turma.id, dia, periodo, grade, fixas, atribuicoes_por_id),
    )


def gerar_pdf_horario_professor(
    *,
    periodo_letivo: str,
    semestre: int,
    grade: dict[str, int],
    professor: Professor,
    atribuicoes_por_id: dict[int, Atribuicao],
) -> bytes:
    title = f"HORARIO DO PROFESSOR - {professor.nome} - {periodo_letivo}"
    return _gerar_pdf_semana(
        title=title,
        grade=grade,
        fixas=[],
        cell_getter=lambda dia, periodo: _professor_cell(professor.id, dia, periodo, grade, atribuicoes_por_id),
        footer_title="FOLGAS E RESTRICOES",
    )


def _gerar_pdf_semana(
    *,
    title: str,
    grade: dict[str, int],
    fixas: list[str],
    cell_getter,
    footer_title: str = "FOLGAS",
) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=10 * mm,
        rightMargin=10 * mm,
        topMargin=10 * mm,
        bottomMargin=10 * mm,
    )
    title_style = ParagraphStyle("WeekTitle", alignment=TA_CENTER, fontName="Helvetica-Bold", fontSize=12, leading=14, spaceAfter=10)
    cell_style = ParagraphStyle("WeekCell", alignment=TA_CENTER, fontName="Helvetica", fontSize=7.2, leading=8.2)
    cell_bold_style = ParagraphStyle("WeekCellBold", alignment=TA_CENTER, fontName="Helvetica-Bold", fontSize=7.2, leading=8.2)
    rows = [[Paragraph("Aula", cell_bold_style), *[Paragraph(dia, cell_bold_style) for dia in DIAS_SEMANA]]]

    for periodo in PERIODOS:
        row = [Paragraph(f"{periodo}a", cell_bold_style)]
        for dia in DIAS_SEMANA:
            html = cell_getter(dia, periodo)
            row.append(Paragraph(html or "-", cell_style))
        rows.append(row)

    page_width = landscape(A4)[0] - (20 * mm)
    first_col = 16 * mm
    other_col = (page_width - first_col) / len(DIAS_SEMANA)
    table = Table(rows, colWidths=[first_col] + [other_col] * len(DIAS_SEMANA), rowHeights=[28] + [42] * len(PERIODOS))
    table.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.45, colors.black),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e6e6e2")),
                ("BACKGROUND", (0, 1), (0, -1), colors.HexColor("#f8f8f5")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ]
        )
    )

    story = [Paragraph(title, title_style), table, Spacer(1, 8), _restricoes_placeholder(cell_style, footer_title)]
    doc.build(story)
    return buffer.getvalue()


def _turma_cell(
    turma_id: int,
    dia: str,
    periodo: int,
    grade: dict[str, int],
    fixas: list[str],
    atribuicoes_por_id: dict[int, Atribuicao],
) -> str:
    key = f"{turma_id}-{dia}-{periodo}"
    atribuicao_id = grade.get(key)
    atribuicao = atribuicoes_por_id.get(atribuicao_id) if atribuicao_id is not None else None
    if atribuicao is None:
        return "-"
    marcador = "<br/><font size='6'>FIXA</font>" if key in fixas else ""
    return f"<b>{_escape(atribuicao.disciplina.nome)}</b><br/>{_escape(atribuicao.professor.nome)}{marcador}"


def _professor_cell(
    professor_id: int,
    dia: str,
    periodo: int,
    grade: dict[str, int],
    atribuicoes_por_id: dict[int, Atribuicao],
) -> str:
    for key, atribuicao_id in grade.items():
        parts = key.split("-")
        if len(parts) < 3:
            continue
        key_dia = parts[1]
        key_periodo = parts[2]
        if key_dia != dia or key_periodo != str(periodo):
            continue
        atribuicao = atribuicoes_por_id.get(atribuicao_id)
        if atribuicao and atribuicao.professor_id == professor_id:
            turma = atribuicao.turma
            return f"<b>{_escape(atribuicao.disciplina.nome)}</b><br/>{turma.ano}{turma.curso.sigla} - {_escape(turma.nome)}"
    return "-"


def _dia_table(
    dia: str,
    grade: dict[str, int],
    fixas: list[str],
    turmas: list[Turma],
    atribuicoes_por_id: dict[int, Atribuicao],
    cell_style: ParagraphStyle,
    cell_bold_style: ParagraphStyle,
) -> Table:
    header = [Paragraph("Aula", cell_bold_style)]
    for turma in turmas:
        header.append(Paragraph(f"{turma.ano}{turma.curso.sigla}<br/>{turma.nome}", cell_bold_style))

    rows = [header]
    for periodo in PERIODOS:
        row = [Paragraph(f"{periodo}a", cell_bold_style)]
        for turma in turmas:
            key = f"{turma.id}-{dia}-{periodo}"
            atribuicao_id = grade.get(key)
            atribuicao = atribuicoes_por_id.get(atribuicao_id) if atribuicao_id is not None else None
            if atribuicao is None:
                row.append(Paragraph("-", cell_style))
                continue
            marcador = "<br/><font size='5'>FIXA</font>" if key in fixas else ""
            row.append(
                Paragraph(
                    f"<b>{_escape(atribuicao.disciplina.nome)}</b><br/>{_escape(atribuicao.professor.nome)}{marcador}",
                    cell_style,
                )
            )
        rows.append(row)

    page_width = landscape(A4)[0] - (16 * mm)
    first_col = 13 * mm
    other_col = (page_width - first_col) / max(len(turmas), 1)
    table = Table(
        rows,
        colWidths=[first_col] + [other_col] * len(turmas),
        rowHeights=[27] + [38] * len(PERIODOS),
        repeatRows=1,
    )
    table.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.45, colors.black),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e6e6e2")),
                ("BACKGROUND", (0, 1), (0, -1), colors.HexColor("#f8f8f5")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("ROWBACKGROUNDS", (1, 1), (-1, -1), [colors.white, colors.HexColor("#fffdf7")]),
                ("FONTSIZE", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    return table


def _folgas_table(cell_style: ParagraphStyle) -> Table:
    table = Table(
        [
            [
                Paragraph("<b>FOLGAS</b>", cell_style),
                Paragraph("<b>MANHA</b><br/>-----------", cell_style),
                Paragraph("<b>TARDE</b><br/>A preencher nas restricoes dos professores", cell_style),
            ]
        ],
        colWidths=[70 * mm, 90 * mm, 110 * mm],
    )
    table.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.45, colors.black),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("FONTSIZE", (0, 0), (-1, -1), 6),
            ]
        )
    )
    return table


def _restricoes_placeholder(cell_style: ParagraphStyle, title: str) -> Table:
    table = Table(
        [[Paragraph(f"<b>{title}</b>", cell_style), Paragraph("A preencher quando as restricoes forem cadastradas.", cell_style)]],
        colWidths=[70 * mm, 190 * mm],
    )
    table.setStyle(
        TableStyle(
            [
                ("GRID", (0, 0), (-1, -1), 0.45, colors.black),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("FONTSIZE", (0, 0), (-1, -1), 7),
            ]
        )
    )
    return table


def _escape(value: str) -> str:
    return value.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
