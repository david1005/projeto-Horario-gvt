import { ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  BookOpen,
  CalendarDays,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  GraduationCap,
  Plus,
  RefreshCw,
  RotateCcw,
  School,
  Search,
  Trash2,
  Upload,
  UserRound,
  UserCog,
  UsersRound,
  WandSparkles,
  LogOut,
  ClipboardList,
} from "lucide-react";
import { gerarHorario } from "./gerarHorario";
import { diagnosticarHorario } from "./diagnosticoHorario";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000";
const API_URL = `${API_BASE_URL}/api/cadastros`;
const AUTH_API_URL = `${API_BASE_URL}/api/auth`;
const BACKUP_API_URL = `${API_BASE_URL}/api/backups`;
const DIAS_SEMANA = ["Segunda", "Terca", "Quarta", "Quinta", "Sexta"];
const PERIODOS = Array.from({ length: 9 }, (_, index) => index + 1);
const PERIODOS_LETIVOS_FALLBACK = Array.from({ length: 6 }, (_, index) => {
  const ano = 2026 + Math.floor(index / 2);
  const semestre = (index % 2) + 1;
  return `${ano}.${semestre}`;
});
const PERIODOS_POR_TURNO: Record<string, number[]> = {
  manha: [1, 2, 3, 4, 5],
  tarde: [6, 7, 8, 9],
  noite: [],
};
const tiposAtividadeLegado = [
  { value: "planejamento_individual", label: "Planejamento individual" },
  { value: "planejamento_coletivo", label: "Planejamento coletivo" },
  { value: "pca_elaboracao_correcao", label: "PCA - elaboracao/correcao" },
  { value: "folga", label: "Folga" },
  { value: "ppdt_alunos", label: "PPDT - alunos" },
  { value: "ppdt_pais", label: "PPDT - pais" },
  { value: "ppdt_dossie", label: "PPDT - dossie" },
  { value: "ppc", label: "PPC" },
  { value: "ppc_enem", label: "PPC ENEM" },
  { value: "reducao_jornada", label: "Reducao de jornada" },
  { value: "estagio", label: "Estagio" },
  { value: "outra", label: "Outra" },
];

type View = "cadastros" | "cursos" | "matriz" | "cargas" | "periodos" | "professores" | "disciplinas" | "turmas" | "atividades" | "grade" | "por_turma" | "backups" | "usuarios";
type SidebarMenu = "cadastros" | "planejamento" | "professores" | "horarios" | "administracao";

type Curso = {
  id: number;
  nome: string;
  sigla: string;
  ativo: boolean;
  observacoes?: string | null;
};

type PeriodoLetivo = {
  id: number;
  codigo: string;
  descricao?: string | null;
  ativo: boolean;
};

type Professor = {
  id: number;
  nome: string;
  tipo: string;
  observacoes?: string | null;
};

type Disciplina = {
  id: number;
  nome: string;
  base_curricular: string;
};

type MatrizCurricularItem = {
  id: number;
  curso_id: number | null;
  curso_nome: string;
  curso_sigla: string;
  ano: number;
  semestre: number;
  disciplina_id: number;
  disciplina_nome: string;
  base_curricular: string;
  aulas_semanais: number;
  periodo_letivo: string;
  versao: string;
  observacoes?: string | null;
};

type VersaoMatriz = {
  id: number;
  curso_id: number;
  curso_nome: string;
  curso_sigla: string;
  nome: string;
  ano_referencia?: number | null;
  status: "rascunho" | "ativa" | "arquivada";
  observacoes?: string | null;
  total_componentes: number;
  semestres_preenchidos: number;
  criado_em: string;
};

type Turma = {
  id: number;
  ano: number;
  nome: string;
  curso_id: number;
  curso_nome: string;
  curso_sigla: string;
  semestre_estagio?: number | null;
  turno_estagio?: string | null;
};

type Atribuicao = {
  id: number;
  professor_id: number;
  professor_nome: string;
  disciplina_id: number;
  disciplina_nome: string;
  turma_id: number;
  turma_nome: string;
  aulas_semanais: number;
  prefere_aula_dupla: boolean;
  periodo_letivo: string;
  semestre: number;
  observacoes?: string | null;
};

type AtividadeForaSala = {
  id: number;
  professor_id: number;
  professor_nome: string;
  tipo: string;
  aulas_semanais: number;
  periodo_letivo: string;
  semestre: number;
  observacoes?: string | null;
};

type TipoAtividade = {
  id: number;
  codigo: string;
  nome: string;
  ativo: boolean;
};

type AulaGradeIndividual = {
  atribuicao_id: number;
  disciplina_nome: string;
  turma_nome: string;
  dia_semana: string;
  periodo: number;
};

type AlocacaoAtividade = {
  id: number;
  atividade_id: number;
  professor_id: number;
  professor_nome: string;
  tipo: string;
  tipo_nome: string;
  aulas_semanais: number;
  dia_semana: string;
  periodo: number;
};

type OcupacaoAtividade = Pick<AlocacaoAtividade, "professor_id" | "dia_semana" | "periodo" | "tipo_nome">;

type GradeIndividualProfessor = {
  professor_id: number;
  professor_nome: string;
  periodo_letivo: string;
  horario_id?: number | null;
  horario_nome?: string | null;
  aulas: AulaGradeIndividual[];
  atividades: AlocacaoAtividade[];
  conflitos: string[];
};

type HorarioSalvo = {
  id: number;
  nome: string;
  periodo_letivo: string;
  semestre: number;
  grade: Record<string, number>;
  fixas: string[];
  status: string;
  observacoes?: string | null;
  criado_em: string;
};

type BackupArquivo = {
  nome: string;
  tamanho_bytes: number;
  criado_em: string;
};

type ImportacaoLoteResultado = {
  total_linhas: number;
  validos: Array<{ linha: number; nome: string }>;
  ignorados: Array<{ linha: number; nome: string; motivo: string }>;
  erros: Array<{ linha: number; nome: string; mensagem: string }>;
};

type ImportacaoMatrizResultado = {
  total_linhas: number;
  validos: Array<{
    linha: number;
    disciplina: string;
    base_curricular: string;
    ano: number;
    semestre: number;
    aulas_semanais: number;
    carga_horaria_total?: number | null;
    disciplina_nova: boolean;
  }>;
  ignorados: Array<{ linha: number; nome: string; motivo: string }>;
  erros: Array<{ linha: number; nome: string; mensagem: string }>;
};

type UsuarioSistema = {
  id: number;
  nome: string;
  email: string;
  perfil: string;
  ativo: boolean;
  criado_em: string;
};

type EditingState =
  | { type: "professor"; item: Professor }
  | { type: "disciplina"; item: Disciplina }
  | { type: "turma"; item: Turma }
  | { type: "atribuicao"; item: Atribuicao }
  | { type: "atividade"; item: AtividadeForaSala }
  | null;

const SESSAO_EXPIRADA_EVENT = "horario-gvt:sessao-expirada";

function limparSessaoLocal() {
  localStorage.removeItem("token");
  localStorage.removeItem("usuario_nome");
  localStorage.removeItem("usuario_perfil");
}

async function fetchComTokenLocal(url: string, options?: RequestInit) {
  const token = localStorage.getItem("token");
  const headers: Record<string, string> = {
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(url, { ...options, headers });
  if (token && response.status === 401 && token === localStorage.getItem("token")) {
    limparSessaoLocal();
    window.dispatchEvent(new Event(SESSAO_EXPIRADA_EVENT));
  }
  return response;
}

function App() {
  const [autenticado, setAutenticado] = useState(!!localStorage.getItem("token"));
  const [usuarioAtual, setUsuarioAtual] = useState<{ nome: string; perfil: string } | null>(null);
  const [view, setView] = useState<View>("cadastros");
  const [sidebarRecolhida, setSidebarRecolhida] = useState(localStorage.getItem("sidebar_recolhida") === "true");
  const [menuAberto, setMenuAberto] = useState<SidebarMenu | null>(null);
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [todosCursos, setTodosCursos] = useState<Curso[]>([]);
  const [periodosLetivos, setPeriodosLetivos] = useState<PeriodoLetivo[]>([]);
  const [professores, setProfessores] = useState<Professor[]>([]);
  const [disciplinas, setDisciplinas] = useState<Disciplina[]>([]);
  const [matrizCurricular, setMatrizCurricular] = useState<MatrizCurricularItem[]>([]);
  const [versoesMatriz, setVersoesMatriz] = useState<VersaoMatriz[]>([]);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [atribuicoes, setAtribuicoes] = useState<Atribuicao[]>([]);
  const [atividades, setAtividades] = useState<AtividadeForaSala[]>([]);
  const [tiposAtividade, setTiposAtividade] = useState<TipoAtividade[]>([]);
  const [horarios, setHorarios] = useState<HorarioSalvo[]>([]);
  const [status, setStatus] = useState("Carregando dados...");
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<EditingState>(null);
  const periodosDisponiveis = useMemo(() => codigosPeriodosLetivos(periodosLetivos), [periodosLetivos]);

  // Recupera informações do usuário do localStorage
  useEffect(() => {
    const nomeUsuario = localStorage.getItem("usuario_nome");
    const perfilUsuario = localStorage.getItem("usuario_perfil") ?? "comum";
    if (nomeUsuario) {
      setUsuarioAtual({ nome: nomeUsuario, perfil: perfilUsuario });
    }
  }, []);

  useEffect(() => {
    function encerrarSessaoExpirada() {
      setAutenticado(false);
      setUsuarioAtual(null);
      setView("cadastros");
      setStatus("Sessao expirada. Entre novamente.");
    }

    window.addEventListener(SESSAO_EXPIRADA_EVENT, encerrarSessaoExpirada);
    return () => window.removeEventListener(SESSAO_EXPIRADA_EVENT, encerrarSessaoExpirada);
  }, []);

  useEffect(() => {
    if (localStorage.getItem("token")) {
      fetchComTokenLocal(`${AUTH_API_URL}/me`).catch(() => undefined);
    }
  }, []);

  function fazerLogout() {
    limparSessaoLocal();
    setAutenticado(false);
    setUsuarioAtual(null);
  }

  function alternarSidebar() {
    setSidebarRecolhida((atual) => {
      localStorage.setItem("sidebar_recolhida", String(!atual));
      return !atual;
    });
  }

  function alternarMenu(menu: SidebarMenu) {
    if (sidebarRecolhida) {
      setSidebarRecolhida(false);
      localStorage.setItem("sidebar_recolhida", "false");
      setMenuAberto(menu);
      return;
    }
    setMenuAberto((aberto) => aberto === menu ? null : menu);
  }

  const cargaPorProfessor = useMemo(() => {
    return atribuicoes.reduce<Record<number, number>>((total, atribuicao) => {
      total[atribuicao.professor_id] = (total[atribuicao.professor_id] ?? 0) + atribuicao.aulas_semanais;
      return total;
    }, {});
  }, [atribuicoes]);

  const totalAulas = useMemo(() => {
    return atribuicoes.reduce((total, item) => total + item.aulas_semanais, 0);
  }, [atribuicoes]);

  const totalAtividades = useMemo(() => {
    return atividades.reduce((total, item) => total + item.aulas_semanais, 0);
  }, [atividades]);

  async function loadData() {
    setLoading(true);
    try {
      const [cursosRes, todosCursosRes, periodosRes, professoresRes, disciplinasRes, matrizRes, versoesMatrizRes, turmasRes, atribuicoesRes, atividadesRes, tiposAtividadeRes, horariosRes] = await Promise.all([
        fetchComTokenLocal(`${API_URL}/cursos`),
        fetchComTokenLocal(`${API_URL}/cursos?incluir_inativos=true`),
        fetchComTokenLocal(`${API_URL}/periodos-letivos`),
        fetchComTokenLocal(`${API_URL}/professores`),
        fetchComTokenLocal(`${API_URL}/disciplinas`),
        fetchComTokenLocal(`${API_URL}/matriz-curricular`),
        fetchComTokenLocal(`${API_URL}/matrizes-versoes`),
        fetchComTokenLocal(`${API_URL}/turmas`),
        fetchComTokenLocal(`${API_URL}/atribuicoes`),
        fetchComTokenLocal(`${API_URL}/atividades`),
        fetchComTokenLocal(`${API_URL}/tipos-atividade?incluir_inativos=true`),
        fetchComTokenLocal(`${API_URL}/horarios`),
      ]);

      if (![cursosRes, todosCursosRes, periodosRes, professoresRes, disciplinasRes, matrizRes, versoesMatrizRes, turmasRes, atribuicoesRes, atividadesRes, tiposAtividadeRes, horariosRes].every((res) => res.ok)) {
        throw new Error("Nao foi possivel carregar todos os cadastros.");
      }

      setCursos(await cursosRes.json());
      setTodosCursos(await todosCursosRes.json());
      setPeriodosLetivos(await periodosRes.json());
      setProfessores(await professoresRes.json());
      setDisciplinas(await disciplinasRes.json());
      setMatrizCurricular(await matrizRes.json());
      setVersoesMatriz(await versoesMatrizRes.json());
      setTurmas(await turmasRes.json());
      setAtribuicoes(await atribuicoesRes.json());
      setAtividades(await atividadesRes.json());
      setTiposAtividade(await tiposAtividadeRes.json());
      setHorarios(await horariosRes.json());
      setStatus("Dados atualizados.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Erro ao carregar dados.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (autenticado) {
      loadData();
    }
  }, [autenticado]);

  async function submitJson(path: string, form: HTMLFormElement, payload: Record<string, unknown>) {
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel salvar.");
      }

      const data = await response.json().catch(() => null);
      form.reset();
      await loadData();
      if (path === "atribuicoes/lote" && data) {
        const criadas = Array.isArray(data.criadas) ? data.criadas.length : 0;
        const ignoradas = Array.isArray(data.ignoradas) ? data.ignoradas.length : 0;
        setStatus(`Cadastro em lote salvo: ${criadas} cargas criadas${ignoradas ? `, ${ignoradas} ja existiam` : ""}.`);
      } else {
        setStatus("Cadastro salvo.");
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Erro ao salvar cadastro.");
    } finally {
      setLoading(false);
    }
  }

  async function updateJson(path: string, payload: Record<string, unknown>) {
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/${path}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel atualizar.");
      }
      await loadData();
      setStatus("Cadastro atualizado.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Erro ao atualizar cadastro.");
    } finally {
      setLoading(false);
    }
  }

  async function deleteJson(path: string) {
    if (!window.confirm("Confirma excluir este registro?")) return;
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/${path}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel excluir.");
      }
      await loadData();
      setStatus("Registro excluido.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Erro ao excluir registro.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {!autenticado ? (
        <LoginScreen onLogin={(nome, perfil) => {
          setAutenticado(true);
          setUsuarioAtual({ nome, perfil });
        }} />
      ) : (
        <main className={sidebarRecolhida ? "app-shell sidebar-collapsed" : "app-shell"}>
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <strong>Horario GVT</strong>
            <span>Organizacao escolar</span>
            {usuarioAtual && <span className="sidebar-user">{usuarioAtual.nome}</span>}
          </div>
          <button
            className="sidebar-toggle"
            onClick={alternarSidebar}
            title={sidebarRecolhida ? "Expandir menu" : "Recolher menu"}
            type="button"
          >
            {sidebarRecolhida ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>
        <nav>
          <SidebarMenuGroup
            active={["cadastros", "cursos", "disciplinas", "turmas"].includes(view)}
            icon={<CalendarDays size={18} />}
            label="Cadastros"
            onToggle={() => alternarMenu("cadastros")}
            open={menuAberto === "cadastros"}
          >
            <NavButton active={view === "cadastros"} icon={<ClipboardList size={16} />} label="Cadastro geral" onClick={() => setView("cadastros")} />
            <NavButton active={view === "cursos"} icon={<School size={16} />} label="Cursos" onClick={() => setView("cursos")} />
            <NavButton active={view === "disciplinas"} icon={<GraduationCap size={16} />} label="Disciplinas" onClick={() => setView("disciplinas")} />
            <NavButton active={view === "turmas"} icon={<UsersRound size={16} />} label="Turmas" onClick={() => setView("turmas")} />
          </SidebarMenuGroup>

          <SidebarMenuGroup
            active={["periodos", "matriz", "cargas"].includes(view)}
            icon={<BookOpen size={18} />}
            label="Planejamento"
            onToggle={() => alternarMenu("planejamento")}
            open={menuAberto === "planejamento"}
          >
            <NavButton active={view === "periodos"} icon={<CalendarDays size={16} />} label="Periodos letivos" onClick={() => setView("periodos")} />
            <NavButton active={view === "matriz"} icon={<BookOpen size={16} />} label="Matrizes curriculares" onClick={() => setView("matriz")} />
            <NavButton active={view === "cargas"} icon={<ClipboardList size={16} />} label="Cargas horarias" onClick={() => setView("cargas")} />
          </SidebarMenuGroup>

          <SidebarMenuGroup
            active={["professores", "atividades"].includes(view)}
            icon={<UserRound size={18} />}
            label="Professores"
            onToggle={() => alternarMenu("professores")}
            open={menuAberto === "professores"}
          >
            <NavButton active={view === "professores"} icon={<UserRound size={16} />} label="Visao por professor" onClick={() => setView("professores")} />
            <NavButton active={view === "atividades"} icon={<ClipboardList size={16} />} label="Atividades" onClick={() => setView("atividades")} />
          </SidebarMenuGroup>

          <SidebarMenuGroup
            active={["grade", "por_turma"].includes(view)}
            icon={<WandSparkles size={18} />}
            label="Horarios"
            onToggle={() => alternarMenu("horarios")}
            open={menuAberto === "horarios"}
          >
            <NavButton active={view === "grade"} icon={<WandSparkles size={16} />} label="Grade geral" onClick={() => setView("grade")} />
            <NavButton active={view === "por_turma"} icon={<CalendarDays size={16} />} label="Por turma" onClick={() => setView("por_turma")} />
          </SidebarMenuGroup>

          {usuarioAtual?.perfil === "admin" && (
            <SidebarMenuGroup
              active={["backups", "usuarios"].includes(view)}
              icon={<UserCog size={18} />}
              label="Administracao"
              onToggle={() => alternarMenu("administracao")}
              open={menuAberto === "administracao"}
            >
              <NavButton active={view === "usuarios"} icon={<UserCog size={16} />} label="Usuarios" onClick={() => setView("usuarios")} />
              <NavButton active={view === "backups"} icon={<DatabaseBackup size={16} />} label="Backups" onClick={() => setView("backups")} />
            </SidebarMenuGroup>
          )}
        </nav>
        <button 
          className="secondary sidebar-logout" 
          onClick={fazerLogout}
          type="button"
        >
          <LogOut size={18} /> <span>Sair</span>
        </button>
      </aside>

      <section className="content">
        <header className="topbar">
          <div>
            <h1>{viewTitle(view)}</h1>
            <p>{viewDescription(view)}</p>
          </div>
          <button className="secondary" onClick={loadData} disabled={loading} type="button">
            <RefreshCw size={18} /> Atualizar
          </button>
        </header>

        <Summary professores={professores.length} turmas={turmas.length} disciplinas={disciplinas.length} aulas={totalAulas} atividades={totalAtividades} />
        <div className="status-line">{status}</div>

        {view === "cadastros" && (
          <CadastrosView
            cursos={cursos}
            professores={professores}
            disciplinas={disciplinas}
            turmas={turmas}
            cargaPorProfessor={cargaPorProfessor}
            onDelete={deleteJson}
            onEdit={setEditing}
            onSubmit={submitJson}
            onUpdate={updateJson}
          />
        )}

        {view === "professores" && (
          <ProfessoresView
            professores={professores}
            atribuicoes={atribuicoes}
            cargaPorProfessor={cargaPorProfessor}
            onReload={loadData}
            onStatus={setStatus}
            podeImportar={usuarioAtual?.perfil === "admin"}
          />
        )}

        {view === "cursos" && (
          <CursosView
            cursos={todosCursos}
            onDelete={deleteJson}
            onSubmit={submitJson}
            onUpdate={updateJson}
          />
        )}

        {view === "periodos" && (
          <PeriodosLetivosView
            onDelete={deleteJson}
            onReload={loadData}
            onSubmit={submitJson}
            onUpdate={updateJson}
            periodos={periodosLetivos}
          />
        )}

        {view === "disciplinas" && (
          <DisciplinasView
            disciplinas={disciplinas}
            atribuicoes={atribuicoes}
            onReload={loadData}
            onStatus={setStatus}
            podeImportar={usuarioAtual?.perfil === "admin"}
          />
        )}

        {view === "matriz" && (
          <ModelosMatrizView
            cursos={cursos}
            onDelete={deleteJson}
            onReload={loadData}
            onStatus={setStatus}
            onSubmit={submitJson}
            onUpdate={updateJson}
            periodosLetivos={periodosDisponiveis}
            podeImportar={usuarioAtual?.perfil === "admin"}
            versoes={versoesMatriz}
          />
        )}

        {view === "cargas" && (
          <CargasHorariasView
            atribuicoes={atribuicoes}
            disciplinas={disciplinas}
            matrizCurricular={matrizCurricular}
            onDelete={deleteJson}
            onEdit={setEditing}
            onSubmit={submitJson}
            periodosLetivos={periodosDisponiveis}
            professores={professores}
            turmas={turmas}
          />
        )}

        {view === "turmas" && (
          <TurmasView turmas={turmas} atribuicoes={atribuicoes} />
        )}

        {view === "atividades" && (
          <AtividadesView
            atividades={atividades}
            horarios={horarios}
            periodosLetivos={periodosDisponiveis}
            professores={professores}
            onDelete={deleteJson}
            onEdit={setEditing}
            onSubmit={submitJson}
            onUpdate={updateJson}
            tiposAtividade={tiposAtividade}
          />
        )}

        {view === "grade" && (
          <GradeView atividades={atividades} turmas={turmas} atribuicoes={atribuicoes} horarios={horarios} onHorariosChanged={loadData} periodosLetivos={periodosDisponiveis} />
        )}

        {view === "por_turma" && (
          <TurmaGradeView turmas={turmas} atribuicoes={atribuicoes} horarios={horarios} periodosLetivos={periodosDisponiveis} />
        )}

        {view === "backups" && (
          <BackupsView onStatus={setStatus} />
        )}

        {view === "usuarios" && usuarioAtual?.perfil === "admin" && (
          <UsuariosView onStatus={setStatus} />
        )}

        {editing && (
          <EditModal
            cursos={cursos}
            disciplinas={disciplinas}
            editing={editing}
            onClose={() => setEditing(null)}
            onSave={async (path, payload) => {
              await updateJson(path, payload);
              setEditing(null);
            }}
            professores={professores}
            periodosLetivos={periodosDisponiveis}
            tiposAtividade={tiposAtividade}
            turmas={turmas}
          />
        )}
      </section>
        </main>
      )}
    </>
  );
}

function LoginScreen({ onLogin }: { onLogin: (nome: string, perfil: string) => void }) {
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErro("");

    try {
      const response = await fetch(`${AUTH_API_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, senha }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Falha no login");
      }

      const data = await response.json();
      localStorage.setItem("token", data.access_token);
      localStorage.setItem("usuario_nome", data.usuario_nome);
      localStorage.setItem("usuario_perfil", data.usuario_perfil);
      onLogin(data.usuario_nome, data.usuario_perfil);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Erro ao fazer login");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-container">
      <div className="login-box">
        <h1>Horário GVT</h1>
        <p>Sistema de Organização Escolar</p>
        <form onSubmit={handleSubmit} autoComplete="off">
          <input
            type="email"
            name="login_email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={loading}
            autoComplete="off"
            required
          />
          <input
            type="password"
            name="login_password"
            placeholder="Senha"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            disabled={loading}
            autoComplete="new-password"
            required
          />
          {erro && <p className="error-message">{erro}</p>}
          <button type="submit" disabled={loading}>
            {loading ? "Fazendo login..." : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}

function CadastrosView({
  cursos,
  professores,
  disciplinas,
  turmas,
  cargaPorProfessor,
  onDelete,
  onEdit,
  onSubmit,
  onUpdate,
}: {
  cursos: Curso[];
  professores: Professor[];
  disciplinas: Disciplina[];
  turmas: Turma[];
  cargaPorProfessor: Record<number, number>;
  onDelete: DeleteHandler;
  onEdit: (editing: EditingState) => void;
  onSubmit: SubmitHandler;
  onUpdate: UpdateHandler;
}) {
  const [cadastroQuery, setCadastroQuery] = useState("");
  const [cadastroTipo, setCadastroTipo] = useState("todos");

  const normalizar = (valor: string | number | null | undefined) =>
    String(valor ?? "").toLowerCase().trim();
  const busca = normalizar(cadastroQuery);

  const professoresFiltrados = professores.filter((professor) =>
    [
      professor.nome,
      labelTipoProfessor(professor.tipo),
      cargaPorProfessor[professor.id] ?? 0,
    ].some((valor) => normalizar(valor).includes(busca))
  );
  const turmasFiltradas = turmas.filter((turma) =>
    [
      turma.ano,
      turma.nome,
      turma.curso_nome,
      turma.curso_sigla,
      turma.semestre_estagio ? `estagio ${turma.semestre_estagio}` : "regular",
    ].some((valor) => normalizar(valor).includes(busca))
  );
  const disciplinasFiltradas = disciplinas.filter((disciplina) =>
    [disciplina.nome, labelBase(disciplina.base_curricular)].some((valor) =>
      normalizar(valor).includes(busca)
    )
  );
  const mostrarProfessores = cadastroTipo === "todos" || cadastroTipo === "professores";
  const mostrarTurmas = cadastroTipo === "todos" || cadastroTipo === "turmas";
  const mostrarDisciplinas = cadastroTipo === "todos" || cadastroTipo === "disciplinas";

  return (
    <>
      <section className="form-grid">
        <ProfessorForm onSubmit={onSubmit} />
        <DisciplinaForm onSubmit={onSubmit} />
        <TurmaForm cursos={cursos} onSubmit={onSubmit} />
      </section>

      <section className="cadastro-filter-panel">
        <div className="search-field">
          <Search size={18} />
          <input
            aria-label="Filtrar cadastros"
            onChange={(event) => setCadastroQuery(event.target.value)}
            placeholder="Buscar professor, turma, curso ou disciplina"
            value={cadastroQuery}
          />
        </div>
        <select
          aria-label="Tipo de cadastro"
          onChange={(event) => setCadastroTipo(event.target.value)}
          value={cadastroTipo}
        >
          <option value="todos">Todos os cadastros</option>
          <option value="professores">Somente professores</option>
          <option value="turmas">Somente turmas</option>
          <option value="disciplinas">Somente disciplinas</option>
        </select>
        <button
          className="secondary"
          disabled={!cadastroQuery && cadastroTipo === "todos"}
          onClick={() => {
            setCadastroQuery("");
            setCadastroTipo("todos");
          }}
          type="button"
        >
          Limpar
        </button>
      </section>

      <section className="data-grid">
        {mostrarProfessores && <ListPanel title={`Professores (${professoresFiltrados.length})`} icon={<UserRound size={18} />}>
          {professores.length === 0 ? (
            <Empty text="Nenhum professor cadastrado." />
          ) : professoresFiltrados.length === 0 ? (
            <Empty text="Nenhum professor encontrado." />
          ) : (
            professoresFiltrados.map((professor) => (
              <div className="list-row" key={professor.id}>
                <div>
                  <strong>{professor.nome}</strong>
                  <span>{labelTipoProfessor(professor.tipo)}</span>
                </div>
                <b>{cargaPorProfessor[professor.id] ?? 0} aulas</b>
                <RowActions
                  onDelete={() => onDelete(`professores/${professor.id}`)}
                  onEdit={() => onEdit({ type: "professor", item: professor })}
                />
              </div>
            ))
          )}
        </ListPanel>}

        {mostrarTurmas && <ListPanel title={`Turmas (${turmasFiltradas.length})`} icon={<UsersRound size={18} />}>
          {turmas.length === 0 ? (
            <Empty text="Nenhuma turma cadastrada." />
          ) : turmasFiltradas.length === 0 ? (
            <Empty text="Nenhuma turma encontrada." />
          ) : (
            turmasFiltradas.map((turma) => (
              <div className="list-row" key={turma.id}>
                <div>
                  <strong>{turma.ano}{turma.curso_sigla} - {turma.nome}</strong>
                  <span>{turma.curso_nome}</span>
                </div>
                <b>{turma.semestre_estagio ? `Estagio S${turma.semestre_estagio}` : "Regular"}</b>
                <RowActions
                  onDelete={() => onDelete(`turmas/${turma.id}`)}
                  onEdit={() => onEdit({ type: "turma", item: turma })}
                />
              </div>
            ))
          )}
        </ListPanel>}

        {mostrarDisciplinas && <ListPanel title={`Disciplinas (${disciplinasFiltradas.length})`} icon={<BookOpen size={18} />}>
          {disciplinas.length === 0 ? (
            <Empty text="Nenhuma disciplina cadastrada." />
          ) : disciplinasFiltradas.length === 0 ? (
            <Empty text="Nenhuma disciplina encontrada." />
          ) : (
            disciplinasFiltradas.map((disciplina) => (
              <div className="list-row" key={disciplina.id}>
                <div>
                  <strong>{disciplina.nome}</strong>
                  <span>{labelBase(disciplina.base_curricular)}</span>
                </div>
                <RowActions
                  onDelete={() => onDelete(`disciplinas/${disciplina.id}`)}
                  onEdit={() => onEdit({ type: "disciplina", item: disciplina })}
                />
              </div>
            ))
          )}
        </ListPanel>}
      </section>

    </>
  );
}

function CargasHorariasView({
  atribuicoes,
  disciplinas,
  matrizCurricular,
  onDelete,
  onEdit,
  onSubmit,
  periodosLetivos,
  professores,
  turmas,
}: {
  atribuicoes: Atribuicao[];
  disciplinas: Disciplina[];
  matrizCurricular: MatrizCurricularItem[];
  onDelete: DeleteHandler;
  onEdit: (editing: EditingState) => void;
  onSubmit: SubmitHandler;
  periodosLetivos: string[];
  professores: Professor[];
  turmas: Turma[];
}) {
  return (
    <div className="cargas-page">
      <AtribuicaoForm
        professores={professores}
        disciplinas={disciplinas}
        matrizCurricular={matrizCurricular}
        periodosLetivos={periodosLetivos}
        turmas={turmas}
        onSubmit={onSubmit}
      />
      <AtribuicoesTable
        atribuicoes={atribuicoes}
        onDelete={onDelete}
        onEdit={onEdit}
        periodosLetivos={periodosLetivos}
      />
    </div>
  );
}

function ProfessoresView({
  professores,
  atribuicoes,
  cargaPorProfessor,
  onReload,
  onStatus,
  podeImportar,
}: {
  professores: Professor[];
  atribuicoes: Atribuicao[];
  cargaPorProfessor: Record<number, number>;
  onReload: () => Promise<void>;
  onStatus: (status: string) => void;
  podeImportar: boolean;
}) {
  const [query, setQuery] = useState("");
  const [tipo, setTipo] = useState("todos");
  const [carga, setCarga] = useState("todos");

  const professoresFiltrados = professores.filter((professor) => {
    const itens = atribuicoes.filter((item) => item.professor_id === professor.id);
    const texto = [
      professor.nome,
      labelTipoProfessor(professor.tipo),
      ...itens.flatMap((item) => [item.disciplina_nome, item.turma_nome]),
    ].join(" ").toLowerCase();
    const cargaTotal = cargaPorProfessor[professor.id] ?? 0;
    const matchBusca = texto.includes(query.trim().toLowerCase());
    const matchTipo = tipo === "todos" || professor.tipo === tipo;
    const matchCarga =
      carga === "todos" ||
      (carga === "com_carga" && cargaTotal > 0) ||
      (carga === "sem_carga" && cargaTotal === 0);

    return matchBusca && matchTipo && matchCarga;
  });

  return (
    <>
      {podeImportar && (
        <ImportacaoLotePanel
          endpoint="professores"
          modeloNome="modelo-professores.xlsx"
          onReload={onReload}
          onStatus={onStatus}
          rotuloPlural="professores"
          titulo="Importar professores"
        />
      )}

      {professores.length === 0 ? (
        <EmptyState title="Nenhum professor cadastrado" text="Use o cadastro individual ou importe a planilha de professores." />
      ) : <>
      <section className="filter-panel professor-filter-panel">
        <div className="search-field">
          <Search size={18} />
          <input
            aria-label="Buscar professores"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por professor, disciplina ou turma"
            value={query}
          />
        </div>
        <select aria-label="Filtrar tipo de professor" onChange={(event) => setTipo(event.target.value)} value={tipo}>
          <option value="todos">Todos os tipos</option>
          <option value="base_tecnica">Base tecnica / horista</option>
          <option value="base_comum">Base comum</option>
        </select>
        <select aria-label="Filtrar carga horaria" onChange={(event) => setCarga(event.target.value)} value={carga}>
          <option value="todos">Todas as cargas</option>
          <option value="com_carga">Com carga atribuida</option>
          <option value="sem_carga">Sem carga atribuida</option>
        </select>
        <span className="filter-count">{professoresFiltrados.length} de {professores.length}</span>
      </section>

      {professoresFiltrados.length === 0 ? (
        <EmptyState title="Nenhum professor encontrado" text="Ajuste a busca ou os filtros para ampliar o resultado." />
      ) : (
        <section className="insight-grid">
          {professoresFiltrados.map((professor) => {
            const itens = atribuicoes.filter((item) => item.professor_id === professor.id);
            const turmasAtendidas = new Set(itens.map((item) => item.turma_id)).size;
            return (
              <article className="detail-card" key={professor.id}>
                <div className="detail-card-header">
                  <div>
                    <h2>{professor.nome}</h2>
                    <span>{labelTipoProfessor(professor.tipo)}</span>
                  </div>
                  <b>{cargaPorProfessor[professor.id] ?? 0} aulas</b>
                </div>
                <div className="metric-row">
                  <span>{itens.length} disciplinas/turmas</span>
                  <span>{turmasAtendidas} turmas</span>
                </div>
                <AssignmentList itens={itens} empty="Sem carga horaria atribuida." />
              </article>
            );
          })}
        </section>
      )}
      </>}
    </>
  );
}

function ImportacaoLotePanel({
  endpoint,
  modeloNome,
  onReload,
  onStatus,
  rotuloPlural,
  titulo,
}: {
  endpoint: "professores" | "disciplinas";
  modeloNome: string;
  onReload: () => Promise<void>;
  onStatus: (status: string) => void;
  rotuloPlural: string;
  titulo: string;
}) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [resultado, setResultado] = useState<ImportacaoLoteResultado | null>(null);
  const [loading, setLoading] = useState(false);

  async function baixarModelo() {
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/${endpoint}/importacao/modelo`);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel baixar o modelo.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = modeloNome;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao baixar modelo.");
    } finally {
      setLoading(false);
    }
  }

  async function enviarPlanilha(path: string) {
    if (!arquivo) {
      throw new Error("Selecione uma planilha .xlsx ou .csv.");
    }
    return fetchComTokenLocal(`${API_URL}/${endpoint}/importacao${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Import-Filename": encodeURIComponent(arquivo.name),
      },
      body: arquivo,
    });
  }

  async function validarPlanilha() {
    setLoading(true);
    try {
      const response = await enviarPlanilha("/validar");
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel validar a planilha.");
      }
      const data: ImportacaoLoteResultado = await response.json();
      setResultado(data);
      onStatus(data.erros.length ? "A planilha possui linhas que precisam ser corrigidas." : "Planilha validada.");
    } catch (error) {
      setResultado(null);
      onStatus(error instanceof Error ? error.message : "Erro ao validar planilha.");
    } finally {
      setLoading(false);
    }
  }

  async function importarPlanilha() {
    if (!resultado || resultado.erros.length || resultado.validos.length === 0) {
      return;
    }
    if (!window.confirm(`Cadastrar ${resultado.validos.length} ${rotuloPlural} da planilha?`)) {
      return;
    }
    setLoading(true);
    try {
      const response = await enviarPlanilha("");
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? `Nao foi possivel importar ${rotuloPlural}.`);
      }
      const data: { criados: number; ignorados: unknown[] } = await response.json();
      await onReload();
      setArquivo(null);
      setResultado(null);
      onStatus(`${data.criados} ${rotuloPlural} cadastrados. ${data.ignorados.length} linhas ignoradas.`);
    } catch (error) {
      onStatus(error instanceof Error ? error.message : `Erro ao importar ${rotuloPlural}.`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel batch-import-panel">
      <div className="panel-title">
        <FileSpreadsheet size={18} />
        <h2>{titulo}</h2>
      </div>
      <div className="batch-import-controls">
        <button className="secondary" disabled={loading} onClick={baixarModelo} type="button">
          <Download size={16} /> Baixar modelo
        </button>
        <input
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          disabled={loading}
          onChange={(event) => {
            setArquivo(event.target.files?.[0] ?? null);
            setResultado(null);
          }}
          type="file"
        />
        <button className="secondary" disabled={loading || !arquivo} onClick={validarPlanilha} type="button">
          <FileSpreadsheet size={16} /> Validar
        </button>
        <button
          className="primary"
          disabled={loading || !resultado || resultado.erros.length > 0 || resultado.validos.length === 0}
          onClick={importarPlanilha}
          type="button"
        >
          <Upload size={16} /> Importar {resultado?.validos.length ?? 0}
        </button>
      </div>

      {resultado && (
        <div className="batch-import-result">
          <span>{resultado.total_linhas} linhas</span>
          <strong>{resultado.validos.length} prontas</strong>
          <span>{resultado.ignorados.length} ignoradas</span>
          <span className={resultado.erros.length ? "import-error-count" : ""}>{resultado.erros.length} erros</span>
        </div>
      )}
      {resultado && resultado.erros.length > 0 && (
        <div className="import-errors">
          {resultado.erros.slice(0, 8).map((erro) => (
            <span key={`${erro.linha}-${erro.nome}`}>Linha {erro.linha}: {erro.mensagem}</span>
          ))}
        </div>
      )}
    </section>
  );
}

function DisciplinasView({
  disciplinas,
  atribuicoes,
  onReload,
  onStatus,
  podeImportar,
}: {
  disciplinas: Disciplina[];
  atribuicoes: Atribuicao[];
  onReload: () => Promise<void>;
  onStatus: (status: string) => void;
  podeImportar: boolean;
}) {
  return (
    <>
      {podeImportar && (
        <ImportacaoLotePanel
          endpoint="disciplinas"
          modeloNome="modelo-disciplinas.xlsx"
          onReload={onReload}
          onStatus={onStatus}
          rotuloPlural="disciplinas"
          titulo="Importar disciplinas"
        />
      )}
      {disciplinas.length === 0 ? (
        <EmptyState title="Nenhuma disciplina cadastrada" text="Use o cadastro individual ou importe a planilha de disciplinas." />
      ) : (
      <section className="insight-grid">
      {disciplinas.map((disciplina) => {
        const itens = atribuicoes.filter((item) => item.disciplina_id === disciplina.id);
        const total = itens.reduce((sum, item) => sum + item.aulas_semanais, 0);
        return (
          <article className="detail-card" key={disciplina.id}>
            <div className="detail-card-header">
              <div>
                <h2>{disciplina.nome}</h2>
                <span>{labelBase(disciplina.base_curricular)}</span>
              </div>
              <b>{total} aulas</b>
            </div>
            <AssignmentList itens={itens} empty="Ainda nao vinculada a professor/turma." />
          </article>
        );
      })}
      </section>
      )}
    </>
  );
}

function TurmasView({ turmas, atribuicoes }: { turmas: Turma[]; atribuicoes: Atribuicao[] }) {
  if (turmas.length === 0) {
    return <EmptyState title="Nenhuma turma cadastrada" text="Cadastre turmas para acompanhar as cargas de cada sala." />;
  }

  return (
    <section className="insight-grid">
      {turmas.map((turma) => {
        const itens = atribuicoes.filter((item) => item.turma_id === turma.id);
        const total = itens.reduce((sum, item) => sum + item.aulas_semanais, 0);
        return (
          <article className="detail-card" key={turma.id}>
            <div className="detail-card-header">
              <div>
                <h2>{turma.ano}{turma.curso_sigla} - {turma.nome}</h2>
                <span>{turma.curso_nome}</span>
              </div>
              <b>{total} aulas</b>
            </div>
            <div className="metric-row">
              <span>{itens.length} componentes</span>
              <span>{turma.semestre_estagio ? `Estagio S${turma.semestre_estagio} ${turma.turno_estagio ?? ""}` : "Sem estagio cadastrado"}</span>
            </div>
            <AssignmentList itens={itens} empty="Ainda sem disciplinas atribuidas." />
          </article>
        );
      })}
    </section>
  );
}

function BackupsView({ onStatus }: { onStatus: (status: string) => void }) {
  const [backups, setBackups] = useState<BackupArquivo[]>([]);
  const [arquivoRestauracao, setArquivoRestauracao] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);

  async function carregarBackups() {
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(BACKUP_API_URL);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel carregar backups.");
      }
      setBackups(await response.json());
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao carregar backups.");
    } finally {
      setLoading(false);
    }
  }

  async function gerarBackup() {
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(BACKUP_API_URL, { method: "POST" });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel gerar backup.");
      }
      const backup: BackupArquivo = await response.json();
      await carregarBackups();
      onStatus(`Backup gerado: ${backup.nome}`);
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao gerar backup.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    carregarBackups();
  }, []);

  async function baixarBackup(backup: BackupArquivo) {
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(`${BACKUP_API_URL}/${encodeURIComponent(backup.nome)}`);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel baixar o backup.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = backup.nome;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao baixar backup.");
    } finally {
      setLoading(false);
    }
  }

  async function restaurarBackup() {
    if (!arquivoRestauracao) {
      onStatus("Selecione um arquivo .dump para restaurar.");
      return;
    }
    const confirmado = window.confirm(
      `Restaurar ${arquivoRestauracao.name}? Todos os dados atuais serao substituidos pelos dados do backup.`,
    );
    if (!confirmado) {
      return;
    }

    setLoading(true);
    try {
      const response = await fetchComTokenLocal(`${BACKUP_API_URL}/restore`, {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          "X-Backup-Filename": encodeURIComponent(arquivoRestauracao.name),
        },
        body: arquivoRestauracao,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel restaurar o backup.");
      }
      window.alert("Backup restaurado com sucesso. Entre novamente com os dados de acesso presentes no backup.");
      limparSessaoLocal();
      window.dispatchEvent(new Event(SESSAO_EXPIRADA_EVENT));
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao restaurar backup.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <section className="panel backup-panel">
        <div className="panel-title">
          <DatabaseBackup size={18} />
          <h2>Backup dos dados</h2>
        </div>
        <p className="panel-note">
          Gere uma copia completa do banco antes de mudar regras, importar ofertas ou fazer grandes alteracoes.
        </p>
        <div className="backup-actions">
          <button className="primary" disabled={loading} onClick={gerarBackup} type="button">
            <DatabaseBackup size={16} /> Gerar backup agora
          </button>
          <button className="secondary" disabled={loading} onClick={carregarBackups} type="button">
            <RefreshCw size={16} /> Atualizar lista
          </button>
        </div>
      </section>

      <section className="panel backup-panel">
        <div className="panel-title">
          <RotateCcw size={18} />
          <h2>Restaurar backup</h2>
        </div>
        <p className="panel-note">A restauracao substitui todos os dados atuais e cria antes um backup de seguranca.</p>
        <div className="restore-controls">
          <input
            accept=".dump,application/octet-stream"
            disabled={loading}
            onChange={(event) => setArquivoRestauracao(event.target.files?.[0] ?? null)}
            type="file"
          />
          <button className="primary" disabled={loading || !arquivoRestauracao} onClick={restaurarBackup} type="button">
            <RotateCcw size={16} /> {loading ? "Processando..." : "Restaurar backup"}
          </button>
        </div>
      </section>

      <section className="panel wide-panel">
        <div className="panel-title">
          <Download size={18} />
          <h2>Arquivos gerados</h2>
        </div>
        {backups.length === 0 ? (
          <Empty text="Nenhum backup gerado ainda." />
        ) : (
          <div className="table-scroll">
            <div className="backup-table">
              <div className="backup-table-head">
                <span>Arquivo</span>
                <span>Criado em</span>
                <span>Tamanho</span>
                <span>Acao</span>
              </div>
              {backups.map((backup) => (
                <div className="backup-table-row" key={backup.nome}>
                  <span>{backup.nome}</span>
                  <span>{formatDateTime(backup.criado_em)}</span>
                  <span>{formatBytes(backup.tamanho_bytes)}</span>
                  <span>
                    <button className="mini-button download-link" disabled={loading} onClick={() => baixarBackup(backup)} type="button">
                      Baixar
                    </button>
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

    </>
  );
}

function CursosView({
  cursos,
  onDelete,
  onSubmit,
  onUpdate,
}: {
  cursos: Curso[];
  onDelete: DeleteHandler;
  onSubmit: SubmitHandler;
  onUpdate: UpdateHandler;
}) {
  const [query, setQuery] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("todos");
  const [editando, setEditando] = useState<Curso | null>(null);
  const busca = query.trim().toLowerCase();
  const cursosFiltrados = cursos.filter((curso) => {
    const matchBusca = [curso.nome, curso.sigla, curso.observacoes ?? ""].join(" ").toLowerCase().includes(busca);
    const matchStatus = statusFiltro === "todos" || (statusFiltro === "ativos" ? curso.ativo : !curso.ativo);
    return matchBusca && matchStatus;
  });

  return (
    <>
      <section className="course-management-layout">
        <FormPanel title="Novo curso" icon={<School size={18} />}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              onSubmit("cursos", form, {
                nome: data.get("nome"),
                sigla: data.get("sigla"),
                ativo: data.get("ativo") === "on",
                observacoes: data.get("observacoes") || null,
              });
            }}
          >
            <label className="carga-field">
              <span>Nome do curso</span>
              <input name="nome" placeholder="Ex: Administracao" required />
            </label>
            <label className="carga-field">
              <span>Codigo ou sigla</span>
              <input maxLength={10} name="sigla" placeholder="Ex: E" required />
            </label>
            <label className="carga-field">
              <span>Observacoes</span>
              <input name="observacoes" placeholder="Informacao opcional" />
            </label>
            <label className="checkbox-line">
              <input defaultChecked name="ativo" type="checkbox" />
              Curso ativo
            </label>
            <button className="primary" type="submit"><Plus size={16} /> Salvar curso</button>
          </form>
        </FormPanel>

        <section className="panel course-overview">
          <div className="panel-title">
            <School size={18} />
            <h2>Resumo</h2>
          </div>
          <div className="summary-list">
            <span>{cursos.length} cursos cadastrados</span>
            <strong>{cursos.filter((curso) => curso.ativo).length} ativos</strong>
            <span>{cursos.filter((curso) => !curso.ativo).length} inativos</span>
          </div>
        </section>
      </section>

      <section className="course-filter-panel">
        <div className="search-field">
          <Search size={18} />
          <input onChange={(event) => setQuery(event.target.value)} placeholder="Buscar curso ou codigo" value={query} />
        </div>
        <select onChange={(event) => setStatusFiltro(event.target.value)} value={statusFiltro}>
          <option value="todos">Todos os status</option>
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
        </select>
        <span className="filter-count">{cursosFiltrados.length} de {cursos.length}</span>
      </section>

      <section className="panel wide-panel">
        <div className="panel-title">
          <School size={18} />
          <h2>Cursos cadastrados</h2>
        </div>
        {cursos.length === 0 ? (
          <Empty text="Nenhum curso cadastrado." />
        ) : cursosFiltrados.length === 0 ? (
          <Empty text="Nenhum curso encontrado com esses filtros." />
        ) : (
          <div className="course-list">
            {cursosFiltrados.map((curso) => {
              const estaEditando = editando?.id === curso.id;
              return (
                <div className={curso.ativo ? "course-row" : "course-row inactive"} key={curso.id}>
                  {estaEditando && editando ? (
                    <form
                      className="course-edit-form"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        await onUpdate(`cursos/${curso.id}`, {
                          nome: editando.nome,
                          sigla: editando.sigla,
                          ativo: editando.ativo,
                          observacoes: editando.observacoes ?? null,
                        });
                        setEditando(null);
                      }}
                    >
                      <input onChange={(event) => setEditando({...editando, sigla: event.target.value})} value={editando.sigla} />
                      <input onChange={(event) => setEditando({...editando, nome: event.target.value})} value={editando.nome} />
                      <input onChange={(event) => setEditando({...editando, observacoes: event.target.value})} placeholder="Observacoes" value={editando.observacoes ?? ""} />
                      <label className="checkbox-line compact-checkbox">
                        <input checked={editando.ativo} onChange={(event) => setEditando({...editando, ativo: event.target.checked})} type="checkbox" />
                        Ativo
                      </label>
                      <span className="row-actions">
                        <button className="mini-button" type="submit">Salvar</button>
                        <button className="mini-button" onClick={() => setEditando(null)} type="button">Cancelar</button>
                      </span>
                    </form>
                  ) : (
                    <>
                      <span className="course-code">{curso.sigla}</span>
                      <div className="course-main">
                        <strong>{curso.nome}</strong>
                        <span>{curso.observacoes || "Sem observacoes"}</span>
                      </div>
                      <span className={curso.ativo ? "course-status active" : "course-status"}>{curso.ativo ? "Ativo" : "Inativo"}</span>
                      <span className="row-actions">
                        <button
                          className="mini-button"
                          onClick={() => onUpdate(`cursos/${curso.id}`, {...curso, ativo: !curso.ativo})}
                          type="button"
                        >
                          {curso.ativo ? "Inativar" : "Ativar"}
                        </button>
                        <button className="mini-button" onClick={() => setEditando({...curso})} type="button">Editar</button>
                        <button className="mini-button danger" onClick={() => onDelete(`cursos/${curso.id}`)} type="button">Excluir</button>
                      </span>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}

function PeriodosLetivosView({
  onDelete,
  onReload,
  onSubmit,
  periodos,
}: {
  onDelete: DeleteHandler;
  onReload: () => Promise<void>;
  onSubmit: SubmitHandler;
  onUpdate: UpdateHandler;
  periodos: PeriodoLetivo[];
}) {
  const [codigo, setCodigo] = useState("");
  const [ativo, setAtivo] = useState(periodos.length === 0);
  const [origem, setOrigem] = useState("");
  const [destino, setDestino] = useState("");
  const [copiarCargas, setCopiarCargas] = useState(true);
  const [copiarAtividades, setCopiarAtividades] = useState(true);
  const [copiarHorarios, setCopiarHorarios] = useState(false);
  const [aproveitando, setAproveitando] = useState(false);
  const periodosOrdenados = [...periodos].sort((a, b) => b.codigo.localeCompare(a.codigo));
  const codigos = periodosOrdenados.map((periodo) => periodo.codigo);

  async function ativarPeriodo(periodo: PeriodoLetivo) {
    const response = await fetchComTokenLocal(`${API_URL}/periodos-letivos/${periodo.id}/ativar`, { method: "POST" });
    if (!response.ok) {
      window.alert("Nao foi possivel ativar este periodo.");
      return;
    }
    await onReload();
  }

  async function aproveitarDados() {
    if (!origem || !destino || origem === destino) {
      window.alert("Escolha periodos diferentes para origem e destino.");
      return;
    }
    setAproveitando(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/periodos-letivos/aproveitar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          origem,
          destino,
          copiar_cargas: copiarCargas,
          copiar_atividades: copiarAtividades,
          copiar_horarios: copiarHorarios,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.detail ?? "Nao foi possivel aproveitar os dados.");
      }
      await onReload();
      window.alert(
        `Aproveitamento concluido.\n` +
        `Cargas: ${data.cargas_criadas} criadas, ${data.cargas_ignoradas} ignoradas.\n` +
        `Atividades: ${data.atividades_criadas} criadas, ${data.atividades_ignoradas} ignoradas.\n` +
        `Horarios: ${data.horarios_criados} criados, ${data.horarios_ignorados} ignorados.`
      );
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Erro ao aproveitar dados.");
    } finally {
      setAproveitando(false);
    }
  }

  return (
    <>
      <section className="form-grid activity-form-grid">
        <FormPanel title="Periodo letivo" icon={<CalendarDays size={18} />}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              await onSubmit("periodos-letivos", form, {
                codigo,
                descricao: data.get("descricao") || codigo,
                ativo,
              });
              setCodigo("");
              setAtivo(false);
            }}
          >
            <input
              name="codigo"
              onChange={(event) => setCodigo(event.target.value)}
              pattern="^[0-9]{4}\.[12]$"
              placeholder="Ex: 2027.1"
              required
              value={codigo}
            />
            <input name="descricao" placeholder="Descricao opcional" />
            <label className="checkbox-line">
              <input checked={ativo} onChange={(event) => setAtivo(event.target.checked)} type="checkbox" />
              Definir como periodo ativo
            </label>
            <button className="primary" type="submit"><Plus size={16} /> Salvar periodo</button>
          </form>
        </FormPanel>

        <section className="panel">
          <div className="panel-title">
            <BookOpen size={18} />
            <h2>Como usar</h2>
          </div>
          <p className="empty">
            O periodo ativo vira a primeira opcao nos cadastros de carga, atividades e montagem da grade.
          </p>
        </section>
      </section>

      <section className="panel wide-panel">
        <div className="panel-title">
          <RefreshCw size={18} />
          <h2>Aproveitar dados de outro periodo</h2>
        </div>
        <div className="table-filter-panel">
          <select aria-label="Periodo de origem" onChange={(event) => setOrigem(event.target.value)} value={origem}>
            <option value="">Origem</option>
            {codigos.map((codigoPeriodo) => (
              <option key={codigoPeriodo} value={codigoPeriodo}>{codigoPeriodo}</option>
            ))}
          </select>
          <select aria-label="Periodo de destino" onChange={(event) => setDestino(event.target.value)} value={destino}>
            <option value="">Destino</option>
            {codigos.map((codigoPeriodo) => (
              <option key={codigoPeriodo} value={codigoPeriodo}>{codigoPeriodo}</option>
            ))}
          </select>
          <label className="checkbox-line compact-checkbox">
            <input checked={copiarCargas} onChange={(event) => setCopiarCargas(event.target.checked)} type="checkbox" />
            Cargas
          </label>
          <label className="checkbox-line compact-checkbox">
            <input checked={copiarAtividades} onChange={(event) => setCopiarAtividades(event.target.checked)} type="checkbox" />
            Atividades
          </label>
          <label className="checkbox-line compact-checkbox">
            <input checked={copiarHorarios} onChange={(event) => setCopiarHorarios(event.target.checked)} type="checkbox" />
            Horarios
          </label>
          <button className="primary" disabled={aproveitando || !origem || !destino || origem === destino} onClick={aproveitarDados} type="button">
            <RefreshCw size={16} /> Aproveitar dados
          </button>
        </div>
      </section>

      <section className="panel wide-panel">
        <div className="panel-title">
          <CalendarDays size={18} />
          <h2>Periodos cadastrados</h2>
        </div>
        {periodosOrdenados.length === 0 ? (
          <Empty text="Nenhum periodo cadastrado." />
        ) : (
          <div className="assignment-group-list">
            {periodosOrdenados.map((periodo) => (
              <article className="assignment-group" key={periodo.id}>
                <div className="assignment-group-header period-row-static">
                  <div>
                    <strong>{periodo.codigo}</strong>
                    <span>{periodo.descricao || "Sem descricao"}</span>
                  </div>
                  <div className="row-actions">
                    {periodo.ativo ? (
                      <span className="filter-count">Ativo</span>
                    ) : (
                      <button className="mini-button" onClick={() => ativarPeriodo(periodo)} type="button">Ativar</button>
                    )}
                    <button className="mini-button danger" onClick={() => onDelete(`periodos-letivos/${periodo.id}`)} type="button">Excluir</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function UsuariosView({ onStatus }: { onStatus: (status: string) => void }) {
  const [usuarios, setUsuarios] = useState<UsuarioSistema[]>([]);
  const [loading, setLoading] = useState(false);

  async function carregarUsuarios() {
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(`${AUTH_API_URL}/usuarios`);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel carregar usuarios.");
      }
      setUsuarios(await response.json());
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao carregar usuarios.");
    } finally {
      setLoading(false);
    }
  }

  async function salvarUsuario(path: string, method: "POST" | "PUT", payload: Record<string, unknown>) {
    setLoading(true);
    try {
      const response = await fetchComTokenLocal(`${AUTH_API_URL}/${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel salvar usuario.");
      }
      await carregarUsuarios();
      onStatus("Usuario salvo.");
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao salvar usuario.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    carregarUsuarios();
  }, []);

  return (
    <>
      <section className="form-grid compact-form-grid">
        <FormPanel title="Novo usuario" icon={<UserCog size={18} />}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              salvarUsuario("usuarios", "POST", {
                nome: data.get("nome"),
                email: data.get("email"),
                senha: data.get("senha"),
                perfil: data.get("perfil"),
              });
              form.reset();
            }}
          >
            <input name="nome" placeholder="Nome" required />
            <input name="email" placeholder="Email" required type="email" />
            <input name="senha" minLength={6} placeholder="Senha" required type="password" />
            <select name="perfil" defaultValue="comum">
              <option value="comum">Usuario comum</option>
              <option value="admin">Administrador</option>
            </select>
            <button className="primary" disabled={loading} type="submit"><Plus size={16} /> Criar usuario</button>
          </form>
        </FormPanel>

        <section className="panel matrix-summary">
          <div className="panel-title">
            <UserRound size={18} />
            <h2>Resumo</h2>
          </div>
          <div className="summary-list">
            <span>{usuarios.length} usuarios cadastrados</span>
            <strong>{usuarios.filter((usuario) => usuario.ativo).length} ativos</strong>
            <span>{usuarios.filter((usuario) => usuario.perfil === "admin").length} administradores</span>
          </div>
        </section>
      </section>

      <section className="panel wide-panel">
        <div className="panel-title">
          <UsersRound size={18} />
          <h2>Usuarios cadastrados</h2>
        </div>
        {usuarios.length === 0 ? (
          <Empty text="Nenhum usuario cadastrado." />
        ) : (
          <div className="user-list">
            {usuarios.map((usuario) => (
              <UsuarioRow key={usuario.id} loading={loading} onSave={salvarUsuario} usuario={usuario} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

function UsuarioRow({
  loading,
  onSave,
  usuario,
}: {
  loading: boolean;
  onSave: (path: string, method: "POST" | "PUT", payload: Record<string, unknown>) => void;
  usuario: UsuarioSistema;
}) {
  const [nome, setNome] = useState(usuario.nome);
  const [email, setEmail] = useState(usuario.email);
  const [perfil, setPerfil] = useState(usuario.perfil);
  const [ativo, setAtivo] = useState(usuario.ativo);
  const [senha, setSenha] = useState("");

  return (
    <form
      className="user-row"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(`usuarios/${usuario.id}`, "PUT", {
          nome,
          email,
          perfil,
          ativo,
          senha: senha || null,
        });
        setSenha("");
      }}
    >
      <input aria-label="Nome" onChange={(event) => setNome(event.target.value)} value={nome} />
      <input aria-label="Email" onChange={(event) => setEmail(event.target.value)} type="email" value={email} />
      <select aria-label="Perfil" onChange={(event) => setPerfil(event.target.value)} value={perfil}>
        <option value="comum">Comum</option>
        <option value="admin">Admin</option>
      </select>
      <select aria-label="Status" onChange={(event) => setAtivo(event.target.value === "true")} value={String(ativo)}>
        <option value="true">Ativo</option>
        <option value="false">Inativo</option>
      </select>
      <input
        aria-label="Nova senha"
        minLength={6}
        onChange={(event) => setSenha(event.target.value)}
        placeholder="Nova senha"
        type="password"
        value={senha}
      />
      <button className="mini-button" disabled={loading} type="submit">Salvar</button>
    </form>
  );
}

function ModelosMatrizView({
  cursos,
  onDelete,
  onReload,
  onStatus,
  onSubmit,
  onUpdate,
  periodosLetivos,
  podeImportar,
  versoes,
}: {
  cursos: Curso[];
  onDelete: DeleteHandler;
  onReload: () => Promise<void>;
  onStatus: (status: string) => void;
  onSubmit: SubmitHandler;
  onUpdate: UpdateHandler;
  periodosLetivos: string[];
  podeImportar: boolean;
  versoes: VersaoMatriz[];
}) {
  const [editando, setEditando] = useState<VersaoMatriz | null>(null);
  const [cursoFiltro, setCursoFiltro] = useState("todos");
  const [matrizImportacaoId, setMatrizImportacaoId] = useState("");
  const [arquivoImportacao, setArquivoImportacao] = useState<File | null>(null);
  const [resultadoImportacao, setResultadoImportacao] = useState<ImportacaoMatrizResultado | null>(null);
  const [importando, setImportando] = useState(false);
  const [periodoAtivacao, setPeriodoAtivacao] = useState(periodoLetivoPadrao(periodosLetivos));
  const [matrizPorCurso, setMatrizPorCurso] = useState<Record<number, string>>({});
  const [anosPorCurso, setAnosPorCurso] = useState<Record<number, number[]>>({});
  const [ativando, setAtivando] = useState(false);
  const [erroAtivacao, setErroAtivacao] = useState("");
  const versoesFiltradas = versoes.filter(
    (versao) => cursoFiltro === "todos" || String(versao.curso_id) === cursoFiltro
  );
  const cursosComMatriz = cursos.filter((curso) => versoes.some((versao) => versao.curso_id === curso.id));

  useEffect(() => {
    if (matrizImportacaoId && !versoes.some((versao) => String(versao.id) === matrizImportacaoId)) {
      setMatrizImportacaoId("");
      setResultadoImportacao(null);
    }
  }, [matrizImportacaoId, versoes]);

  useEffect(() => {
    if (!periodosLetivos.includes(periodoAtivacao)) {
      setPeriodoAtivacao(periodoLetivoPadrao(periodosLetivos));
    }
  }, [periodoAtivacao, periodosLetivos]);

  function versoesDoCurso(cursoId: number) {
    return versoes.filter((versao) => versao.curso_id === cursoId);
  }

  function matrizSelecionadaDoCurso(cursoId: number) {
    const versoesCurso = versoesDoCurso(cursoId);
    return matrizPorCurso[cursoId] || String(versoesCurso.find((versao) => versao.status === "ativa")?.id ?? versoesCurso[0]?.id ?? "");
  }

  function alternarAnoCurso(cursoId: number, ano: number) {
    setAnosPorCurso((atuais) => {
      const anos = atuais[cursoId] ?? [];
      return {
        ...atuais,
        [cursoId]: anos.includes(ano) ? anos.filter((item) => item !== ano) : [...anos, ano].sort(),
      };
    });
  }

  async function ativarMatrizesNoPeriodo() {
    setErroAtivacao("");
    const selecoes = cursosComMatriz
      .map((curso) => ({
        matriz_id: Number(matrizSelecionadaDoCurso(curso.id)),
        anos: anosPorCurso[curso.id] ?? [],
      }))
      .filter((selecao) => selecao.matriz_id && selecao.anos.length > 0);
    if (!periodoAtivacao || selecoes.length === 0) {
      const mensagem = "Escolha o periodo e marque pelo menos uma serie de uma matriz já importada.";
      setErroAtivacao(mensagem);
      onStatus(mensagem);
      return;
    }
    const totalSeries = selecoes.reduce((total, selecao) => total + selecao.anos.length, 0);
    if (!window.confirm(`Gerar as ofertas de ${totalSeries} series para o periodo ${periodoAtivacao}?`)) {
      return;
    }
    setAtivando(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/matrizes-versoes/ativar-periodo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ periodo_letivo: periodoAtivacao, selecoes }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.detail ?? "Nao foi possivel gerar as ofertas do periodo.");
      }
      await onReload();
      onStatus(`${data.ofertas_criadas} ofertas geradas para ${periodoAtivacao}. ${data.ofertas_ignoradas} ja existiam e foram preservadas.`);
    } catch (error) {
      const mensagem = error instanceof Error ? error.message : "Erro ao gerar ofertas do periodo.";
      setErroAtivacao(mensagem);
      onStatus(mensagem);
      window.alert(mensagem);
    } finally {
      setAtivando(false);
    }
  }

  async function baixarModeloMatriz() {
    setImportando(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/matrizes-versoes/importacao/modelo`);
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel baixar o modelo da matriz.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "modelo-matriz-curricular.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao baixar o modelo da matriz.");
    } finally {
      setImportando(false);
    }
  }

  async function enviarMatriz(path: string) {
    if (!matrizImportacaoId) {
      throw new Error("Selecione a matriz que recebera a planilha.");
    }
    if (!arquivoImportacao) {
      throw new Error("Selecione uma planilha .xlsx ou .csv.");
    }
    return fetchComTokenLocal(`${API_URL}/matrizes-versoes/${matrizImportacaoId}/importacao${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-Import-Filename": encodeURIComponent(arquivoImportacao.name),
      },
      body: arquivoImportacao,
    });
  }

  async function validarMatriz() {
    setImportando(true);
    try {
      const response = await enviarMatriz("/validar");
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel validar a matriz.");
      }
      const data: ImportacaoMatrizResultado = await response.json();
      setResultadoImportacao(data);
      onStatus(data.erros.length ? "A planilha possui linhas que precisam ser corrigidas." : "Matriz validada. Confira a previa antes de importar.");
    } catch (error) {
      setResultadoImportacao(null);
      onStatus(error instanceof Error ? error.message : "Erro ao validar a matriz.");
    } finally {
      setImportando(false);
    }
  }

  async function importarMatriz() {
    if (!resultadoImportacao || resultadoImportacao.erros.length || !resultadoImportacao.validos.length) {
      return;
    }
    const matriz = versoes.find((versao) => String(versao.id) === matrizImportacaoId);
    if (!window.confirm(`Importar ${resultadoImportacao.validos.length} componentes para ${matriz?.nome ?? "a matriz selecionada"}?`)) {
      return;
    }
    setImportando(true);
    try {
      const response = await enviarMatriz("");
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel importar a matriz.");
      }
      const data: { disciplinas_criadas: number; componentes_criados: number; ignorados: unknown[] } = await response.json();
      await onReload();
      setArquivoImportacao(null);
      setResultadoImportacao(null);
      onStatus(`${data.componentes_criados} componentes importados e ${data.disciplinas_criadas} disciplinas cadastradas.`);
    } catch (error) {
      onStatus(error instanceof Error ? error.message : "Erro ao importar a matriz.");
    } finally {
      setImportando(false);
    }
  }

  return (
    <>
      <section className="matrix-version-layout">
        <FormPanel title="Nova versao de matriz" icon={<BookOpen size={18} />}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              onSubmit("matrizes-versoes", form, {
                curso_id: Number(data.get("curso_id")),
                nome: data.get("nome"),
                ano_referencia: data.get("ano_referencia") ? Number(data.get("ano_referencia")) : null,
                status: data.get("status"),
                observacoes: data.get("observacoes") || null,
              });
            }}
          >
            <label className="carga-field">
              <span>Curso</span>
              <select name="curso_id" defaultValue="" required>
                <option value="" disabled>Selecione o curso</option>
                {cursos.map((curso) => (
                  <option key={curso.id} value={curso.id}>{curso.sigla} - {curso.nome}</option>
                ))}
              </select>
            </label>
            <div className="inline-fields">
              <label className="carga-field">
                <span>Nome da matriz</span>
                <input name="nome" placeholder="Ex: Matriz nova 2027" required />
              </label>
              <label className="carga-field">
                <span>Ano de referencia</span>
                <input name="ano_referencia" min="2000" max="2200" placeholder="2027" type="number" />
              </label>
            </div>
            <label className="carga-field">
              <span>Status</span>
              <select name="status" defaultValue="rascunho">
                <option value="rascunho">Rascunho</option>
                <option value="ativa">Ativa</option>
                <option value="arquivada">Arquivada</option>
              </select>
            </label>
            <label className="carga-field">
              <span>Observacoes</span>
              <input name="observacoes" placeholder="Ex: matriz recebida da SEDUC com adaptacoes da escola" />
            </label>
            <button className="primary" type="submit"><Plus size={16} /> Criar matriz</button>
          </form>
        </FormPanel>

        <section className="panel matrix-version-overview">
          <div className="panel-title">
            <ClipboardList size={18} />
            <h2>Visao geral</h2>
          </div>
          <div className="summary-list">
            <span>{versoes.length} versao(oes) cadastrada(s)</span>
            <strong>{versoes.filter((versao) => versao.status === "ativa").length} ativas</strong>
            <span>{new Set(versoes.map((versao) => versao.curso_id)).size} cursos com matriz</span>
          </div>
        </section>
      </section>

      {podeImportar && (
        <section className="panel matrix-import-panel">
          <div className="panel-title">
            <FileSpreadsheet size={18} />
            <h2>Importar grade do curso</h2>
          </div>
          <p className="panel-note">Baixe o modelo, preencha os seis semestres e valide antes de gravar na matriz escolhida.</p>
          <div className="matrix-import-controls">
            <button className="secondary" disabled={importando} onClick={baixarModeloMatriz} type="button">
              <Download size={16} /> Baixar modelo
            </button>
            <select
              aria-label="Matriz que recebera a planilha"
              disabled={importando || versoes.length === 0}
              onChange={(event) => {
                setMatrizImportacaoId(event.target.value);
                setResultadoImportacao(null);
              }}
              value={matrizImportacaoId}
            >
              <option value="">Selecione a matriz de destino</option>
              {versoes.map((versao) => (
                <option key={versao.id} value={versao.id}>{versao.curso_sigla} - {versao.nome}</option>
              ))}
            </select>
            <input
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              disabled={importando}
              onChange={(event) => {
                setArquivoImportacao(event.target.files?.[0] ?? null);
                setResultadoImportacao(null);
              }}
              type="file"
            />
            <button className="secondary" disabled={importando || !arquivoImportacao || !matrizImportacaoId} onClick={validarMatriz} type="button">
              <FileSpreadsheet size={16} /> Validar planilha
            </button>
            <button
              className="primary"
              disabled={importando || !resultadoImportacao || resultadoImportacao.erros.length > 0 || resultadoImportacao.validos.length === 0}
              onClick={importarMatriz}
              type="button"
            >
              <Upload size={16} /> Importar {resultadoImportacao?.validos.length ?? 0}
            </button>
          </div>

          {resultadoImportacao && (
            <>
              <div className="batch-import-result">
                <span>{resultadoImportacao.total_linhas} linhas</span>
                <strong>{resultadoImportacao.validos.length} prontas</strong>
                <span>{resultadoImportacao.validos.filter((item) => item.disciplina_nova).length} novas disciplinas</span>
                <span>{resultadoImportacao.ignorados.length} ignoradas</span>
                <span className={resultadoImportacao.erros.length ? "import-error-count" : ""}>{resultadoImportacao.erros.length} erros</span>
              </div>
              {resultadoImportacao.validos.length > 0 && (
                <div className="matrix-import-preview">
                  <div className="matrix-import-preview-head">
                    <span>Disciplina</span><span>Etapa</span><span>Aulas</span><span>Cadastro</span>
                  </div>
                  {resultadoImportacao.validos.slice(0, 12).map((item) => (
                    <div className="matrix-import-preview-row" key={`${item.linha}-${item.disciplina}-${item.ano}-${item.semestre}`}>
                      <span>{item.disciplina}</span>
                      <span>{item.ano}o ano / {item.semestre}o semestre</span>
                      <span>{item.aulas_semanais}</span>
                      <span>{item.disciplina_nova ? "Nova disciplina" : "Ja cadastrada"}</span>
                    </div>
                  ))}
                  {resultadoImportacao.validos.length > 12 && <p className="panel-note">Mais {resultadoImportacao.validos.length - 12} componentes prontos para importar.</p>}
                </div>
              )}
              {resultadoImportacao.erros.length > 0 && (
                <div className="import-errors">
                  {resultadoImportacao.erros.slice(0, 10).map((erro) => (
                    <span key={`${erro.linha}-${erro.nome}`}>Linha {erro.linha}: {erro.mensagem}</span>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      <section className="panel matrix-activation-panel">
        <div className="panel-title">
          <CalendarDays size={18} />
          <h2>Gerar oferta para um periodo</h2>
        </div>
        <p className="panel-note">Escolha as series que funcionarao no periodo. As disciplinas serao trazidas do semestre correspondente da matriz.</p>
        <div className="matrix-activation-toolbar">
          <label className="carga-field">
            <span>Periodo letivo</span>
            <select onChange={(event) => setPeriodoAtivacao(event.target.value)} value={periodoAtivacao}>
              {periodosLetivos.map((periodo) => <option key={periodo} value={periodo}>{periodo}</option>)}
            </select>
          </label>
          <div className="activation-semester-note">
            <strong>{periodoAtivacao ? `${semestreDoPeriodo(periodoAtivacao)}o semestre` : "Sem periodo"}</strong>
            <span>Somente esse semestre sera copiado</span>
          </div>
        </div>

        {cursosComMatriz.length === 0 ? (
          <Empty text="Cadastre e importe uma matriz antes de gerar ofertas." />
        ) : (
          <div className="matrix-activation-list">
            {cursosComMatriz.map((curso) => {
              const anosSelecionados = anosPorCurso[curso.id] ?? [];
              const versoesCurso = versoesDoCurso(curso.id);
              const matrizSelecionada = versoesCurso.find(
                (versao) => String(versao.id) === matrizSelecionadaDoCurso(curso.id)
              );
              const matrizVazia = !matrizSelecionada || matrizSelecionada.total_componentes === 0;
              return (
                <div className={anosSelecionados.length ? "matrix-activation-row selected" : "matrix-activation-row"} key={curso.id}>
                  <div className="activation-course">
                    <strong>{curso.sigla}</strong>
                    <span>{matrizVazia ? "Importe a planilha antes de selecionar as series" : curso.nome}</span>
                  </div>
                  <select
                    aria-label={`Matriz de ${curso.nome}`}
                    onChange={(event) => {
                      setMatrizPorCurso((atuais) => ({...atuais, [curso.id]: event.target.value}));
                      setAnosPorCurso((atuais) => ({...atuais, [curso.id]: []}));
                      setErroAtivacao("");
                    }}
                    value={matrizSelecionadaDoCurso(curso.id)}
                  >
                    {versoesCurso.map((versao) => (
                      <option key={versao.id} value={versao.id}>{versao.nome} - {labelStatusMatriz(versao.status)}</option>
                    ))}
                  </select>
                  <div className="activation-years" aria-label={`Series ofertadas de ${curso.nome}`}>
                    {[1, 2, 3].map((ano) => (
                      <label className={anosSelecionados.includes(ano) ? "active" : ""} key={ano}>
                        <input
                          checked={anosSelecionados.includes(ano)}
                          disabled={matrizVazia}
                          onChange={() => alternarAnoCurso(curso.id, ano)}
                          type="checkbox"
                        />
                        {ano}o ano
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {erroAtivacao && <div className="activation-error">{erroAtivacao}</div>}
        <div className="matrix-activation-actions">
          <span>{Object.values(anosPorCurso).reduce((total, anos) => total + anos.length, 0)} series selecionadas</span>
          <button
            className="primary"
            disabled={ativando || !periodoAtivacao || Object.values(anosPorCurso).every((anos) => anos.length === 0)}
            onClick={ativarMatrizesNoPeriodo}
            type="button"
          >
            <Plus size={16} /> Gerar ofertas do periodo
          </button>
        </div>
      </section>

      <section className="matrix-version-toolbar">
        <select aria-label="Filtrar matrizes por curso" onChange={(event) => setCursoFiltro(event.target.value)} value={cursoFiltro}>
          <option value="todos">Todos os cursos</option>
          {cursos.map((curso) => (
            <option key={curso.id} value={curso.id}>{curso.sigla} - {curso.nome}</option>
          ))}
        </select>
        <span className="filter-count">{versoesFiltradas.length} de {versoes.length}</span>
      </section>

      {versoes.length === 0 ? (
        <EmptyState title="Nenhuma matriz cadastrada" text="Crie a primeira versao para um dos cursos da escola." />
      ) : (
        <section className="matrix-version-grid">
          {versoesFiltradas.map((versao) => {
            const estaEditando = editando?.id === versao.id;
            return (
              <article className="matrix-version-card" key={versao.id}>
                {estaEditando && editando ? (
                  <form
                    onSubmit={async (event) => {
                      event.preventDefault();
                      await onUpdate(`matrizes-versoes/${versao.id}`, {
                        curso_id: editando.curso_id,
                        nome: editando.nome,
                        ano_referencia: editando.ano_referencia ?? null,
                        status: editando.status,
                        observacoes: editando.observacoes ?? null,
                      });
                      setEditando(null);
                    }}
                  >
                    <select onChange={(event) => setEditando({...editando, curso_id: Number(event.target.value)})} value={editando.curso_id}>
                      {cursos.map((curso) => <option key={curso.id} value={curso.id}>{curso.sigla} - {curso.nome}</option>)}
                    </select>
                    <input onChange={(event) => setEditando({...editando, nome: event.target.value})} value={editando.nome} />
                    <div className="inline-fields">
                      <input
                        min="2000"
                        max="2200"
                        onChange={(event) => setEditando({...editando, ano_referencia: event.target.value ? Number(event.target.value) : null})}
                        placeholder="Ano"
                        type="number"
                        value={editando.ano_referencia ?? ""}
                      />
                      <select onChange={(event) => setEditando({...editando, status: event.target.value as VersaoMatriz["status"]})} value={editando.status}>
                        <option value="rascunho">Rascunho</option>
                        <option value="ativa">Ativa</option>
                        <option value="arquivada">Arquivada</option>
                      </select>
                    </div>
                    <input onChange={(event) => setEditando({...editando, observacoes: event.target.value})} value={editando.observacoes ?? ""} />
                    <div className="row-actions">
                      <button className="mini-button" type="submit">Salvar</button>
                      <button className="mini-button" onClick={() => setEditando(null)} type="button">Cancelar</button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="matrix-version-card-header">
                      <div>
                        <span>{versao.curso_sigla} - {versao.curso_nome}</span>
                        <h2>{versao.nome}</h2>
                      </div>
                      <span className={`matrix-status ${versao.status}`}>{labelStatusMatriz(versao.status)}</span>
                    </div>
                    <div className="matrix-version-metrics">
                      <div><strong>{versao.total_componentes}</strong><span>componentes</span></div>
                      <div><strong>{versao.semestres_preenchidos}/6</strong><span>semestres</span></div>
                      <div><strong>{versao.ano_referencia ?? "-"}</strong><span>referencia</span></div>
                    </div>
                    {versao.observacoes && <p>{versao.observacoes}</p>}
                    <div className="row-actions matrix-version-actions">
                      <button className="mini-button" onClick={() => setEditando({...versao})} type="button">Editar</button>
                      <button className="mini-button danger" onClick={() => onDelete(`matrizes-versoes/${versao.id}`)} type="button">Excluir</button>
                    </div>
                  </>
                )}
              </article>
            );
          })}
        </section>
      )}
    </>
  );
}

function MatrizCurricularView({
  cursos,
  disciplinas,
  matrizCurricular,
  onDelete,
  onSubmit,
  onUpdate,
  periodosLetivos,
}: {
  cursos: Curso[];
  disciplinas: Disciplina[];
  matrizCurricular: MatrizCurricularItem[];
  onDelete: DeleteHandler;
  onSubmit: SubmitHandler;
  onUpdate: UpdateHandler;
  periodosLetivos: string[];
}) {
  const [cursoFiltro, setCursoFiltro] = useState("todos");
  const [anoFiltro, setAnoFiltro] = useState("todos");
  const [periodoFiltro, setPeriodoFiltro] = useState("todos");
  const [versaoFiltro, setVersaoFiltro] = useState("todos");
  const [query, setQuery] = useState("");
  const [cursoOferta, setCursoOferta] = useState("");
  const [periodoOferta, setPeriodoOferta] = useState(periodoLetivoPadrao(periodosLetivos));
  const [disciplinaBusca, setDisciplinaBusca] = useState("");
  const [disciplinaBaseFiltro, setDisciplinaBaseFiltro] = useState("todas");
  const [disciplinasSelecionadas, setDisciplinasSelecionadas] = useState<number[]>([]);
  const [aulasPadrao, setAulasPadrao] = useState("2");
  const [aulasPorDisciplina, setAulasPorDisciplina] = useState<Record<number, string>>({});
  const [ofertaEditando, setOfertaEditando] = useState<MatrizCurricularItem | null>(null);

  const versoes = Array.from(new Set(matrizCurricular.map((item) => item.versao))).sort();
  const disciplinasOrdenadas = [...disciplinas].sort((a, b) => a.nome.localeCompare(b.nome));
  const disciplinasVisiveis = disciplinasOrdenadas.filter((disciplina) => {
    const matchBusca = [disciplina.nome, labelBase(disciplina.base_curricular)]
      .join(" ")
      .toLowerCase()
      .includes(disciplinaBusca.trim().toLowerCase());
    const matchBase =
      disciplinaBaseFiltro === "todas" || disciplina.base_curricular === disciplinaBaseFiltro;
    const matchEscopo = cursoOferta !== "todos" || disciplina.base_curricular === "comum";
    return matchBusca && matchBase && matchEscopo;
  });
  const busca = query.trim().toLowerCase();
  const itensFiltrados = matrizCurricular.filter((item) => {
    const texto = [
      item.curso_nome,
      item.curso_sigla,
      item.disciplina_nome,
      labelBase(item.base_curricular),
      item.versao,
      item.observacoes ?? "",
    ].join(" ").toLowerCase();

    return (
      texto.includes(busca) &&
      (cursoFiltro === "todos" || (cursoFiltro === "global" ? item.curso_id === null : String(item.curso_id) === cursoFiltro)) &&
      (anoFiltro === "todos" || String(item.ano) === anoFiltro) &&
      (periodoFiltro === "todos" || item.periodo_letivo === periodoFiltro) &&
      (versaoFiltro === "todos" || item.versao === versaoFiltro)
    );
  });

  const totalAulas = itensFiltrados.reduce((total, item) => total + item.aulas_semanais, 0);

  function toggleDisciplinaMatriz(disciplinaId: number) {
    setDisciplinasSelecionadas((atuais) =>
      atuais.includes(disciplinaId) ? atuais.filter((id) => id !== disciplinaId) : [...atuais, disciplinaId]
    );
  }

  function aulasDaDisciplina(disciplinaId: number) {
    return aulasPorDisciplina[disciplinaId] ?? aulasPadrao;
  }

  return (
    <>
      <section className="form-grid compact-form-grid">
        <FormPanel title="Nova oferta" icon={<ClipboardList size={18} />}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              if (disciplinasSelecionadas.length === 0) {
                window.alert("Marque pelo menos uma disciplina para cadastrar na oferta.");
                return;
              }
              await onSubmit("matriz-curricular/lote", form, {
                curso_id: data.get("curso_id") === "todos" ? null : Number(data.get("curso_id")),
                ano: Number(data.get("ano")),
                semestre: semestreDoPeriodo(periodoOferta),
                periodo_letivo: periodoOferta,
                versao: data.get("versao") || `Ementa ${periodoOferta.split(".")[0]}`,
                observacoes: data.get("observacoes") || null,
                disciplinas: disciplinasSelecionadas.map((disciplinaId) => ({
                  disciplina_id: disciplinaId,
                  aulas_semanais: Number(aulasDaDisciplina(disciplinaId)),
                })),
              });
              setDisciplinasSelecionadas([]);
              setAulasPorDisciplina({});
            }}
          >
            <div className="inline-fields">
              <select
                name="curso_id"
                onChange={(event) => {
                  setCursoOferta(event.target.value);
                  setDisciplinasSelecionadas([]);
                  if (event.target.value === "todos") setDisciplinaBaseFiltro("comum");
                }}
                required
                value={cursoOferta}
              >
                <option value="" disabled>Curso</option>
                <option value="todos">Todos os cursos - base comum</option>
                {cursos.map((curso) => (
                  <option key={curso.id} value={curso.id}>{curso.sigla} - {curso.nome}</option>
                ))}
              </select>
              <select name="ano" defaultValue="1">
                <option value="1">1o ano</option>
                <option value="2">2o ano</option>
                <option value="3">3o ano</option>
              </select>
            </div>
            <div className="inline-fields">
              <select
                name="periodo_letivo"
                onChange={(event) => setPeriodoOferta(event.target.value)}
                value={periodoOferta}
              >
                {periodosLetivos.map((periodo) => (
                  <option key={periodo} value={periodo}>Periodo {periodo}</option>
                ))}
              </select>
              <input
                min="1"
                onChange={(event) => setAulasPadrao(event.target.value)}
                placeholder="Aulas padrao"
                required
                type="number"
                value={aulasPadrao}
              />
            </div>
            <div className="multi-select-box">
              <div className="search-field matrix-discipline-search">
                <Search size={18} />
                <input
                  aria-label="Buscar disciplina para oferta"
                  onChange={(event) => setDisciplinaBusca(event.target.value)}
                  placeholder="Buscar disciplina"
                  value={disciplinaBusca}
                />
              </div>
              <select
                aria-label="Filtrar base da disciplina"
                onChange={(event) => setDisciplinaBaseFiltro(event.target.value)}
                value={disciplinaBaseFiltro}
              >
                <option value="todas">Todas as bases</option>
                <option value="comum">Base comum</option>
                <option value="tecnica">Base tecnica</option>
              </select>
              <div className="multi-select-actions">
                <span>{disciplinasSelecionadas.length} marcadas · {disciplinasVisiveis.length} visiveis</span>
                <button
                  type="button"
                  onClick={() =>
                    setDisciplinasSelecionadas((atuais) =>
                      Array.from(new Set([...atuais, ...disciplinasVisiveis.map((disciplina) => disciplina.id)]))
                    )
                  }
                >
                  Marcar visiveis
                </button>
                <button type="button" onClick={() => setDisciplinasSelecionadas([])}>
                  Limpar
                </button>
              </div>
              <div className="disciplina-check-grid">
                {disciplinasVisiveis.length === 0 ? (
                  <Empty text="Nenhuma disciplina encontrada." />
                ) : (
                  disciplinasVisiveis.map((disciplina) => (
                    <div className="disciplina-check" key={disciplina.id}>
                      <label className="turma-check-name">
                        <input
                          checked={disciplinasSelecionadas.includes(disciplina.id)}
                          onChange={() => toggleDisciplinaMatriz(disciplina.id)}
                          type="checkbox"
                        />
                        <span>{disciplina.nome} - {labelBase(disciplina.base_curricular)}</span>
                      </label>
                      <input
                        aria-label={`Aulas semanais de ${disciplina.nome}`}
                        disabled={!disciplinasSelecionadas.includes(disciplina.id)}
                        min="1"
                        onChange={(event) =>
                          setAulasPorDisciplina((atuais) => ({ ...atuais, [disciplina.id]: event.target.value }))
                        }
                        required={disciplinasSelecionadas.includes(disciplina.id)}
                        type="number"
                        value={aulasDaDisciplina(disciplina.id)}
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
            <input name="versao" placeholder="Referencia da ementa, ex: Ementa 2027" defaultValue="Ementa vigente" />
            <input name="observacoes" placeholder="Observacoes ou substituicoes da escola" />
            <button className="primary" type="submit"><Plus size={16} /> Salvar oferta</button>
          </form>
        </FormPanel>

        <section className="panel matrix-summary">
          <div className="panel-title">
            <BookOpen size={18} />
            <h2>Resumo filtrado</h2>
          </div>
          <div className="summary-list">
            <span>{itensFiltrados.length} componentes</span>
            <strong>{totalAulas} aulas semanais</strong>
            <span>{versoes.length || 1} referencia(s) de ementa</span>
          </div>
        </section>
      </section>

      <section className="table-filter-panel panel matrix-filter-panel">
        <div className="search-field">
          <Search size={18} />
          <input
            aria-label="Buscar oferta curricular"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar disciplina, curso, base ou observacao"
            value={query}
          />
        </div>
        <select aria-label="Filtrar curso" onChange={(event) => setCursoFiltro(event.target.value)} value={cursoFiltro}>
          <option value="todos">Todos os cursos</option>
          <option value="global">Todos os cursos - base comum</option>
          {cursos.map((curso) => (
            <option key={curso.id} value={curso.id}>{curso.sigla} - {curso.nome}</option>
          ))}
        </select>
        <select aria-label="Filtrar ano" onChange={(event) => setAnoFiltro(event.target.value)} value={anoFiltro}>
          <option value="todos">Todos os anos</option>
          <option value="1">1o ano</option>
          <option value="2">2o ano</option>
          <option value="3">3o ano</option>
        </select>
        <select aria-label="Filtrar periodo" onChange={(event) => setPeriodoFiltro(event.target.value)} value={periodoFiltro}>
          <option value="todos">Todos os periodos</option>
          {periodosLetivos.map((periodo) => (
            <option key={periodo} value={periodo}>{periodo}</option>
          ))}
        </select>
        <select aria-label="Filtrar referencia" onChange={(event) => setVersaoFiltro(event.target.value)} value={versaoFiltro}>
          <option value="todos">Todas as referencias</option>
          {versoes.map((versao) => (
            <option key={versao} value={versao}>{versao}</option>
          ))}
        </select>
        <span className="filter-count">{itensFiltrados.length} de {matrizCurricular.length}</span>
      </section>

      <section className="panel wide-panel">
        <div className="panel-title">
          <ClipboardList size={18} />
          <h2>Ofertas cadastradas</h2>
        </div>
        {matrizCurricular.length === 0 ? (
          <Empty text="Cadastre as disciplinas oferecidas por curso, serie e periodo." />
        ) : itensFiltrados.length === 0 ? (
          <Empty text="Nenhum componente encontrado com esses filtros." />
        ) : (
          <div className="table-scroll">
            <div className="matrix-table">
              <div className="matrix-table-head">
                <span>Curso</span>
                <span>Ano</span>
                <span>Periodo</span>
                <span>Disciplina</span>
                <span>Base</span>
                <span>Aulas</span>
                <span>Referencia</span>
                <span>Acoes</span>
              </div>
              {itensFiltrados.map((item) => {
                const editando = ofertaEditando?.id === item.id;
                const disciplinaEditando = disciplinas.find((disciplina) => disciplina.id === ofertaEditando?.disciplina_id);
                return (
                  <div className={editando ? "matrix-table-row matrix-table-editing" : "matrix-table-row"} key={item.id}>
                    {editando && ofertaEditando ? (
                      <>
                        <select
                          aria-label="Curso da oferta"
                          onChange={(event) => setOfertaEditando({
                            ...ofertaEditando,
                            curso_id: event.target.value === "todos" ? null : Number(event.target.value),
                          })}
                          value={ofertaEditando.curso_id ?? "todos"}
                        >
                          <option value="todos">Todos os cursos</option>
                          {cursos.map((curso) => <option key={curso.id} value={curso.id}>{curso.sigla} - {curso.nome}</option>)}
                        </select>
                        <select
                          aria-label="Serie da oferta"
                          onChange={(event) => setOfertaEditando({...ofertaEditando, ano: Number(event.target.value)})}
                          value={ofertaEditando.ano}
                        >
                          <option value="1">1o</option><option value="2">2o</option><option value="3">3o</option>
                        </select>
                        <select
                          aria-label="Periodo da oferta"
                          onChange={(event) => setOfertaEditando({
                            ...ofertaEditando,
                            periodo_letivo: event.target.value,
                            semestre: Number(semestreDoPeriodo(event.target.value)),
                          })}
                          value={ofertaEditando.periodo_letivo}
                        >
                          {periodosLetivos.map((periodo) => <option key={periodo} value={periodo}>{periodo}</option>)}
                        </select>
                        <select
                          aria-label="Disciplina da oferta"
                          onChange={(event) => setOfertaEditando({...ofertaEditando, disciplina_id: Number(event.target.value)})}
                          value={ofertaEditando.disciplina_id}
                        >
                          {disciplinas.map((disciplina) => <option key={disciplina.id} value={disciplina.id}>{disciplina.nome}</option>)}
                        </select>
                        <span>{labelBase(disciplinaEditando?.base_curricular ?? ofertaEditando.base_curricular)}</span>
                        <input
                          aria-label="Aulas semanais da oferta"
                          min="1"
                          onChange={(event) => setOfertaEditando({...ofertaEditando, aulas_semanais: Number(event.target.value)})}
                          type="number"
                          value={ofertaEditando.aulas_semanais}
                        />
                        <input
                          aria-label="Referencia da oferta"
                          onChange={(event) => setOfertaEditando({...ofertaEditando, versao: event.target.value})}
                          value={ofertaEditando.versao}
                        />
                        <span className="row-actions">
                          <button
                            className="mini-button"
                            onClick={async () => {
                              await onUpdate(`matriz-curricular/${item.id}`, {
                                curso_id: ofertaEditando.curso_id,
                                ano: ofertaEditando.ano,
                                semestre: semestreDoPeriodo(ofertaEditando.periodo_letivo),
                                disciplina_id: ofertaEditando.disciplina_id,
                                aulas_semanais: ofertaEditando.aulas_semanais,
                                periodo_letivo: ofertaEditando.periodo_letivo,
                                versao: ofertaEditando.versao,
                                observacoes: ofertaEditando.observacoes ?? null,
                              });
                              setOfertaEditando(null);
                            }}
                            type="button"
                          >Salvar</button>
                          <button className="mini-button" onClick={() => setOfertaEditando(null)} type="button">Cancelar</button>
                        </span>
                      </>
                    ) : (
                      <>
                        <span>{item.curso_id === null ? item.curso_nome : `${item.curso_sigla} - ${item.curso_nome}`}</span>
                        <span>{item.ano}o</span>
                        <span>{item.periodo_letivo}</span>
                        <span>{item.disciplina_nome}</span>
                        <span>{labelBase(item.base_curricular)}</span>
                        <span>{item.aulas_semanais}</span>
                        <span>{item.versao}</span>
                        <span className="row-actions">
                          <button className="mini-button" onClick={() => setOfertaEditando({...item})} type="button">Editar</button>
                          <button className="mini-button danger" onClick={() => onDelete(`matriz-curricular/${item.id}`)} type="button">Excluir</button>
                        </span>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </>
  );
}

function AtividadesView({
  atividades,
  horarios,
  periodosLetivos,
  professores,
  onDelete,
  onEdit,
  onSubmit,
  onUpdate,
  tiposAtividade,
}: {
  atividades: AtividadeForaSala[];
  horarios: HorarioSalvo[];
  periodosLetivos: string[];
  professores: Professor[];
  onDelete: DeleteHandler;
  onEdit: (editing: EditingState) => void;
  onSubmit: SubmitHandler;
  onUpdate: UpdateHandler;
  tiposAtividade: TipoAtividade[];
}) {
  const [periodoLetivo, setPeriodoLetivo] = useState(periodoLetivoPadrao(periodosLetivos));
  const [tipoEditando, setTipoEditando] = useState<TipoAtividade | null>(null);
  const [tiposAbertos, setTiposAbertos] = useState(false);
  const [professorGradeId, setProfessorGradeId] = useState("");
  const [periodoGrade, setPeriodoGrade] = useState(periodoLetivoPadrao(periodosLetivos));
  const [referenciaGradeId, setReferenciaGradeId] = useState("");
  const [atividadeGradeId, setAtividadeGradeId] = useState("");
  const [gradeCarregada, setGradeCarregada] = useState<{ chave: string; dados: GradeIndividualProfessor } | null>(null);
  const [gradeIndividualLoading, setGradeIndividualLoading] = useState(false);
  const [mensagemGradeIndividual, setMensagemGradeIndividual] = useState("Selecione um professor para montar o horario individual.");
  const horariosDoPeriodoGrade = horarios.filter((horario) => periodoDaEntidade(horario) === periodoGrade);
  const referenciaAtiva = horariosDoPeriodoGrade.find((horario) => String(horario.id) === referenciaGradeId);
  const idReferencia = referenciaAtiva?.id;
  const chaveGrade = `${professorGradeId}/${periodoGrade}/${idReferencia ?? "auto"}`;
  const gradeIndividual = gradeCarregada?.chave === chaveGrade ? gradeCarregada.dados : null;
  const horarioCarregado = horariosDoPeriodoGrade.find((horario) => horario.id === gradeIndividual?.horario_id);
  const semestre = semestreDoPeriodo(periodoLetivo);
  const tiposAtivos = tiposAtividade.filter((tipo) => tipo.ativo);
  const totalPorProfessor = atividades.reduce<Record<number, number>>((mapa, atividade) => {
    mapa[atividade.professor_id] = (mapa[atividade.professor_id] ?? 0) + atividade.aulas_semanais;
    return mapa;
  }, {});
  const atividadesDoProfessor = atividades.filter(
    (atividade) => String(atividade.professor_id) === professorGradeId && periodoDaEntidade(atividade) === periodoGrade
  );
  const aulasPorSlot = new Map(
    (gradeIndividual?.aulas ?? []).map((aula) => [`${aula.dia_semana}-${aula.periodo}`, aula])
  );
  const atividadesPorSlot = new Map(
    (gradeIndividual?.atividades ?? []).map((atividade) => [`${atividade.dia_semana}-${atividade.periodo}`, atividade])
  );
  const usoPorAtividade = (gradeIndividual?.atividades ?? []).reduce<Record<number, number>>((mapa, alocacao) => {
    mapa[alocacao.atividade_id] = (mapa[alocacao.atividade_id] ?? 0) + 1;
    return mapa;
  }, {});

  useEffect(() => {
    if (!professorGradeId && professores.length > 0) {
      const professorInicial = professores.find((professor) => professor.nome.trim().toUpperCase() !== "A DEFINIR") ?? professores[0];
      setProfessorGradeId(String(professorInicial.id));
    }
  }, [professorGradeId, professores]);

  useEffect(() => {
    if (!periodosLetivos.includes(periodoGrade)) {
      setPeriodoGrade(periodoLetivoPadrao(periodosLetivos));
      setReferenciaGradeId("");
    }
  }, [periodoGrade, periodosLetivos]);

  const carregarGradeIndividual = useCallback(async (signal?: AbortSignal) => {
    if (!professorGradeId || !periodoGrade) return false;
    const query = new URLSearchParams({ periodo_letivo: periodoGrade });
    if (idReferencia !== undefined) query.set("horario_id", String(idReferencia));
    setGradeIndividualLoading(true);
    try {
      const response = await fetchComTokenLocal(
        `${API_URL}/professores/${professorGradeId}/grade-individual?${query}`,
        { signal }
      );
      const data = await response.json().catch(() => null);
      if (signal?.aborted) return false;
      if (!response.ok) {
        throw new Error(data?.detail ?? "Nao foi possivel carregar a grade individual.");
      }
      setGradeCarregada({ chave: chaveGrade, dados: data });
      setMensagemGradeIndividual(
        data.horario_nome
          ? "Aulas e atividades do período carregadas."
          : "Nenhum horario geral salvo neste periodo. As atividades podem ser distribuidas, mas conflitos futuros serao sinalizados."
      );
      return true;
    } catch (error) {
      if (signal?.aborted) return false;
      setGradeCarregada(null);
      setMensagemGradeIndividual(error instanceof Error ? error.message : "Erro ao carregar a grade individual.");
      return false;
    } finally {
      if (!signal?.aborted) setGradeIndividualLoading(false);
    }
  }, [chaveGrade, idReferencia, periodoGrade, professorGradeId]);

  useEffect(() => {
    if (!professorGradeId || !periodoGrade) {
      setGradeCarregada(null);
      setGradeIndividualLoading(false);
      return;
    }
    const controller = new AbortController();
    void carregarGradeIndividual(controller.signal);
    return () => controller.abort();
  }, [carregarGradeIndividual, horarios, periodoGrade, professorGradeId]);

  async function alocarAtividade(dia: string, aula: number) {
    if (!gradeIndividual || gradeIndividualLoading) return;
    if (!atividadeGradeId) {
      setMensagemGradeIndividual("Selecione uma atividade antes de clicar na grade.");
      return;
    }
    const atividadeSelecionada = atividadesDoProfessor.find(
      (atividade) => String(atividade.id) === atividadeGradeId
    );
    const aulasJaDistribuidas = atividadeSelecionada ? usoPorAtividade[atividadeSelecionada.id] ?? 0 : 0;
    setGradeIndividualLoading(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/atividades/${atividadeGradeId}/alocacoes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dia_semana: dia,
          periodo: aula,
          horario_id: gradeIndividual.horario_id,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.detail ?? "Nao foi possivel distribuir a atividade.");
      }
      if (!await carregarGradeIndividual()) return;
      if (atividadeSelecionada && aulasJaDistribuidas + 1 >= atividadeSelecionada.aulas_semanais) {
        setAtividadeGradeId("");
      }
      setMensagemGradeIndividual(`${data.tipo_nome} adicionada em ${dia}, ${aula}a aula.`);
    } catch (error) {
      setMensagemGradeIndividual(error instanceof Error ? error.message : "Erro ao distribuir atividade.");
    } finally {
      setGradeIndividualLoading(false);
    }
  }

  async function removerAtividade(alocacao: AlocacaoAtividade) {
    if (!window.confirm(`Remover ${alocacao.tipo_nome} de ${alocacao.dia_semana}, ${alocacao.periodo}a aula?`)) return;
    setGradeIndividualLoading(true);
    try {
      const response = await fetchComTokenLocal(`${API_URL}/atividades/${alocacao.atividade_id}/alocacoes/${alocacao.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.detail ?? "Nao foi possivel remover a atividade da grade.");
      }
      if (!await carregarGradeIndividual()) return;
      setMensagemGradeIndividual("Atividade removida da grade individual.");
    } catch (error) {
      setMensagemGradeIndividual(error instanceof Error ? error.message : "Erro ao remover atividade.");
    } finally {
      setGradeIndividualLoading(false);
    }
  }

  return (
    <>
      <section className={tiposAbertos ? "panel activity-types-panel open" : "panel activity-types-panel"}>
        <div className="activity-types-header">
          <div className="panel-title">
            <ClipboardList size={18} />
            <h2>Tipos de atividade</h2>
          </div>
          <div className="activity-types-header-actions">
            <span>{tiposAtivos.length} ativos</span>
            <button
              aria-expanded={tiposAbertos}
              aria-label={tiposAbertos ? "Recolher tipos de atividade" : "Expandir tipos de atividade"}
              className="secondary icon-button"
              onClick={() => setTiposAbertos((aberto) => !aberto)}
              title={tiposAbertos ? "Recolher" : "Expandir"}
              type="button"
            >
              {tiposAbertos ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
            </button>
          </div>
        </div>
        {tiposAbertos && (
          <div className="activity-types-content">
            <p className="panel-note">Cadastre aqui as atividades que poderao ser atribuidas aos professores.</p>
            <form
              className="activity-type-create"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const data = new FormData(form);
                await onSubmit("tipos-atividade", form, { nome: data.get("nome"), ativo: true });
              }}
            >
              <input name="nome" placeholder="Nome da nova atividade" required />
              <button className="primary" type="submit"><Plus size={16} /> Cadastrar tipo</button>
            </form>
            <div className="activity-type-list">
              {tiposAtividade.map((tipo) => (
                <div className={tipo.ativo ? "activity-type-row" : "activity-type-row inactive"} key={tipo.id}>
                  {tipoEditando?.id === tipo.id ? (
                    <form
                      className="activity-type-edit"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        await onUpdate(`tipos-atividade/${tipo.id}`, {
                          nome: tipoEditando.nome,
                          ativo: tipoEditando.ativo,
                        });
                        setTipoEditando(null);
                      }}
                    >
                      <input
                        aria-label="Nome do tipo de atividade"
                        onChange={(event) => setTipoEditando({...tipoEditando, nome: event.target.value})}
                        required
                        value={tipoEditando.nome}
                      />
                      <span className="row-actions">
                        <button className="mini-button" type="submit">Salvar</button>
                        <button className="mini-button" onClick={() => setTipoEditando(null)} type="button">Cancelar</button>
                      </span>
                    </form>
                  ) : (
                    <>
                      <div>
                        <strong>{tipo.nome}</strong>
                        <span>{tipo.ativo ? "Disponivel para novos cadastros" : "Inativo"}</span>
                      </div>
                      <span className="row-actions">
                        <button className="mini-button" onClick={() => setTipoEditando({...tipo})} type="button">Editar</button>
                        <button
                          className="mini-button"
                          onClick={() => onUpdate(`tipos-atividade/${tipo.id}`, { nome: tipo.nome, ativo: !tipo.ativo })}
                          type="button"
                        >
                          {tipo.ativo ? "Inativar" : "Ativar"}
                        </button>
                        <button className="mini-button danger" onClick={() => onDelete(`tipos-atividade/${tipo.id}`)} type="button">Excluir</button>
                      </span>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="form-grid activity-form-grid">
        <FormPanel title="Atividade fora de sala" icon={<ClipboardList size={18} />}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              onSubmit("atividades", form, {
                professor_id: Number(data.get("professor_id")),
                tipo: data.get("tipo"),
                aulas_semanais: Number(data.get("aulas_semanais")),
                periodo_letivo: periodoLetivo,
                semestre: Number(semestre),
                observacoes: data.get("observacoes") || null,
              });
            }}
          >
            <select name="professor_id" required defaultValue="">
              <option value="" disabled>Professor</option>
              {professores.map((professor) => (
                <option key={professor.id} value={professor.id}>{labelProfessor(professor)}</option>
              ))}
            </select>
            <select name="tipo" required defaultValue={tiposAtivos[0]?.codigo ?? ""}>
              {tiposAtivos.map((tipo) => (
                <option key={tipo.id} value={tipo.codigo}>{tipo.nome}</option>
              ))}
            </select>
            <div className="inline-fields">
              <input name="aulas_semanais" min="1" placeholder="Aulas semanais" required type="number" />
              <select name="periodo_letivo" onChange={(event) => setPeriodoLetivo(event.target.value)} value={periodoLetivo}>
                {periodosLetivos.map((periodo) => (
                  <option key={periodo} value={periodo}>Periodo {periodo}</option>
                ))}
              </select>
            </div>
            <input name="observacoes" placeholder="Observacoes, turma PPDT, dia desejado..." />
            <button className="primary" disabled={tiposAtivos.length === 0} type="submit"><Plus size={16} /> Salvar atividade</button>
          </form>
        </FormPanel>

        <section className="panel">
          <div className="panel-title">
            <UserRound size={18} />
            <h2>Resumo por professor</h2>
          </div>
          {atividades.length === 0 ? (
            <Empty text="Nenhuma atividade fora de sala cadastrada." />
          ) : (
            <div className="list-stack">
              {professores
                .filter((professor) => totalPorProfessor[professor.id])
                .map((professor) => (
                  <div className="list-row" key={professor.id}>
                    <div>
                      <strong>{professor.nome}</strong>
                      <span>{labelTipoProfessor(professor.tipo)}</span>
                    </div>
                    <b>{totalPorProfessor[professor.id]} aulas</b>
                  </div>
                ))}
            </div>
          )}
        </section>
      </section>

      <section className="panel wide-panel">
        <div className="panel-title">
          <ClipboardList size={18} />
          <h2>Atividades cadastradas</h2>
        </div>
        {atividades.length === 0 ? (
          <Empty text="Cadastre planejamento, PCA, PPDT, PPC, folga ou outra atividade." />
        ) : (
          <div className="activity-table">
            <div className="activity-table-head">
              <span>Professor</span>
              <span>Atividade</span>
              <span>Aulas</span>
              <span>Periodo</span>
              <span>Observacoes</span>
              <span>Acoes</span>
            </div>
            {atividades.map((atividade) => (
              <div className="activity-table-row" key={atividade.id}>
                <span>{atividade.professor_nome}</span>
                <span>{labelTipoAtividade(atividade.tipo, tiposAtividade)}</span>
                <span>{atividade.aulas_semanais}</span>
                <span>{periodoDaEntidade(atividade)}</span>
                <span>{atividade.observacoes || "-"}</span>
                <span>
                  <RowActions
                    onDelete={() => onDelete(`atividades/${atividade.id}`)}
                    onEdit={() => onEdit({ type: "atividade", item: atividade })}
                  />
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel individual-schedule-panel">
        <div className="panel-title">
          <CalendarDays size={18} />
          <h2>Horario individual do professor</h2>
        </div>
        <div className="individual-schedule-controls">
          <label className="carga-field">
            <span>Professor</span>
            <select
              disabled={gradeIndividualLoading}
              onChange={(event) => {
                setProfessorGradeId(event.target.value);
                setAtividadeGradeId("");
              }}
              value={professorGradeId}
            >
              <option value="">Selecione o professor</option>
              {professores.map((professor) => (
                <option key={professor.id} value={professor.id}>{labelProfessor(professor)}</option>
              ))}
            </select>
          </label>
          <label className="carga-field">
            <span>Periodo letivo</span>
            <select
              disabled={gradeIndividualLoading}
              onChange={(event) => {
                setPeriodoGrade(event.target.value);
                setAtividadeGradeId("");
                setReferenciaGradeId("");
              }}
              value={periodoGrade}
            >
              {periodosLetivos.map((periodo) => (
                <option key={periodo} value={periodo}>{periodo}</option>
              ))}
            </select>
          </label>
          <label className="carga-field">
            <span>Horário de referência</span>
            <select
              disabled={gradeIndividualLoading || horariosDoPeriodoGrade.length === 0}
              onChange={(event) => setReferenciaGradeId(event.target.value)}
              value={referenciaAtiva ? String(referenciaAtiva.id) : ""}
            >
              <option value="">{horariosDoPeriodoGrade.length ? "Automático" : "Nenhum horário salvo"}</option>
              {horariosDoPeriodoGrade.map((horario) => (
                <option key={horario.id} value={horario.id}>
                  {horario.nome} ({rotuloStatusReferencia(horario.status)})
                </option>
              ))}
            </select>
          </label>
          <label className="carga-field individual-activity-select">
            <span>Atividade para distribuir</span>
            <select
              disabled={atividadesDoProfessor.length === 0}
              onChange={(event) => setAtividadeGradeId(event.target.value)}
              value={atividadeGradeId}
            >
              <option value="">Selecione a atividade</option>
              {atividadesDoProfessor.map((atividade) => {
                const usadas = usoPorAtividade[atividade.id] ?? 0;
                const restantes = Math.max(atividade.aulas_semanais - usadas, 0);
                return (
                  <option disabled={restantes === 0} key={atividade.id} value={atividade.id}>
                    {labelTipoAtividade(atividade.tipo, tiposAtividade)} - {restantes} de {atividade.aulas_semanais} pendentes
                  </option>
                );
              })}
            </select>
          </label>
          <button
            className="secondary icon-button"
            disabled={gradeIndividualLoading || !professorGradeId}
            onClick={() => void carregarGradeIndividual()}
            title="Atualizar grade individual"
            type="button"
          >
            <RefreshCw size={18} />
          </button>
        </div>

        <div className="individual-schedule-message" role="status">
          <span>{gradeIndividualLoading ? "Carregando horário individual..." : mensagemGradeIndividual}</span>
          {gradeIndividual?.horario_nome && (
            <strong>Referência: {gradeIndividual.horario_nome}{horarioCarregado && ` (${rotuloStatusReferencia(horarioCarregado.status)})`}</strong>
          )}
        </div>

        {gradeIndividual?.conflitos.length ? (
          <div className="individual-conflicts">
            {gradeIndividual.conflitos.map((conflito) => <span key={conflito}>{conflito}</span>)}
          </div>
        ) : null}

        <div className="individual-schedule-layout">
          <div className="individual-grid-scroll">
            <div className="individual-grid">
              <div className="individual-grid-head"><span>Aula</span></div>
              {DIAS_SEMANA.map((dia) => <div className="individual-grid-head" key={dia}><span>{dia}</span></div>)}
              {PERIODOS.map((aula) => (
                <div className="individual-grid-row" key={aula}>
                  <div className="individual-period-label">{aula}a</div>
                  {DIAS_SEMANA.map((dia) => {
                    const chave = `${dia}-${aula}`;
                    const aulaRegular = aulasPorSlot.get(chave);
                    const atividade = atividadesPorSlot.get(chave);
                    if (aulaRegular && !atividade) {
                      return (
                        <button className="individual-slot class-filled" disabled key={chave} type="button">
                          <strong>{aulaRegular.disciplina_nome}</strong>
                          <span>{aulaRegular.turma_nome}</span>
                          <small>Aula</small>
                        </button>
                      );
                    }
                    if (atividade) {
                      return (
                        <button
                          className={aulaRegular ? "individual-slot activity-filled individual-slot-conflict" : "individual-slot activity-filled"}
                          disabled={gradeIndividualLoading}
                          key={chave}
                          onClick={() => removerAtividade(atividade)}
                          title="Clique para remover esta atividade"
                          type="button"
                        >
                          <strong>{atividade.tipo_nome}</strong>
                          <span>{aulaRegular ? `Conflito: ${aulaRegular.disciplina_nome} · ${aulaRegular.turma_nome}` : "Atividade fora de sala"}</span>
                          <small>Remover</small>
                        </button>
                      );
                    }
                    return (
                      <button
                        className="individual-slot free"
                        disabled={!gradeIndividual || gradeIndividualLoading || !atividadeGradeId}
                        key={chave}
                        onClick={() => alocarAtividade(dia, aula)}
                        title={atividadeGradeId ? "Adicionar atividade neste horario" : "Selecione uma atividade"}
                        type="button"
                      >
                        <Plus size={16} />
                        <span>Livre</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <aside className="individual-activity-progress">
            <div className="panel-title">
              <ClipboardList size={17} />
              <h3>Carga das atividades</h3>
            </div>
            {atividadesDoProfessor.length === 0 ? (
              <Empty text="Nenhuma atividade cadastrada para este professor e periodo." />
            ) : (
              <div className="individual-progress-list">
                {atividadesDoProfessor.map((atividade) => {
                  const usadas = usoPorAtividade[atividade.id] ?? 0;
                  const completa = usadas >= atividade.aulas_semanais;
                  return (
                    <button
                      className={String(atividade.id) === atividadeGradeId ? "individual-progress-row selected" : "individual-progress-row"}
                      disabled={completa}
                      key={atividade.id}
                      onClick={() => setAtividadeGradeId(String(atividade.id))}
                      type="button"
                    >
                      <span>
                        <strong>{labelTipoAtividade(atividade.tipo, tiposAtividade)}</strong>
                        <small>{completa ? "Carga completa" : `${atividade.aulas_semanais - usadas} pendentes`}</small>
                      </span>
                      <b>{usadas}/{atividade.aulas_semanais}</b>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="individual-legend">
              <span><i className="legend-class" /> Aula da grade geral</span>
              <span><i className="legend-activity" /> Atividade fora de sala</span>
              <span><i className="legend-free" /> Horario livre</span>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}

function rotuloStatusReferencia(status: string) {
  if (status === "oficial") return "Oficial";
  if (status === "revisao") return "Em revisão";
  if (status === "rascunho") return "Rascunho";
  return status;
}

function TurmaGradeView({
  turmas,
  atribuicoes,
  horarios,
  periodosLetivos,
}: {
  turmas: Turma[];
  atribuicoes: Atribuicao[];
  horarios: HorarioSalvo[];
  periodosLetivos: string[];
}) {
  const [turmaId, setTurmaId] = useState("");
  const [periodoLetivo, setPeriodoLetivo] = useState(periodoLetivoPadrao(periodosLetivos));
  const [grade, setGrade] = useState<Record<string, Atribuicao>>({});
  const [horarioAtual, setHorarioAtual] = useState<HorarioSalvo | null>(null);
  const semestre = semestreDoPeriodo(periodoLetivo);
  const turmaSelecionada = turmas.find((turma) => String(turma.id) === turmaId);
  const cargasDaTurma = atribuicoes.filter((item) => String(item.turma_id) === turmaId && periodoDaEntidade(item) === periodoLetivo);
  const totalAulas = cargasDaTurma.reduce((total, item) => total + item.aulas_semanais, 0);
  const aulasAlocadas = Object.keys(grade).length;

  useEffect(() => {
    if (!turmaId && turmas.length > 0) {
      setTurmaId(String(turmas[0].id));
    }
  }, [turmaId, turmas]);

  // Carrega automaticamente o horário quando turma ou semestre mudam
  useEffect(() => {
    if (!turmaId) {
      setGrade({});
      setHorarioAtual(null);
      return;
    }

    // Procura um horário que tenha aulas desta turma neste semestre
    const horario = horarios.find(
      (h) => periodoDaEntidade(h) === periodoLetivo && Object.keys(h.grade).some((key) => key.startsWith(`${turmaId}-`))
    );

    if (!horario) {
      setGrade({});
      setHorarioAtual(null);
      return;
    }

    setHorarioAtual(horario);

    // Extrai apenas as aulas desta turma
    const porId = new Map(atribuicoes.map((atribuicao) => [atribuicao.id, atribuicao]));
    const gradeRecuperada = Object.entries(horario.grade).reduce<Record<string, Atribuicao>>((mapa, [key, atribuicaoId]) => {
      if (key.startsWith(`${turmaId}-`)) {
        const atribuicao = porId.get(atribuicaoId);
        if (atribuicao) {
          mapa[key] = atribuicao;
        }
      }
      return mapa;
    }, {});

    setGrade(gradeRecuperada);
  }, [turmaId, periodoLetivo, horarios, atribuicoes]);

  if (turmas.length === 0) {
    return <EmptyState title="Nenhuma turma cadastrada" text="Cadastre turmas e cargas horarias antes de montar a grade." />;
  }

  return (
    <>
      <section className="grade-toolbar">
        <select aria-label="Selecionar turma" onChange={(event) => setTurmaId(event.target.value)} value={turmaId}>
          {turmas.map((turma) => (
            <option key={turma.id} value={turma.id}>{turma.ano}{turma.curso_sigla} - {turma.nome}</option>
          ))}
        </select>
        <select aria-label="Selecionar periodo letivo" onChange={(event) => setPeriodoLetivo(event.target.value)} value={periodoLetivo}>
          {periodosLetivos.map((periodo) => (
            <option key={periodo} value={periodo}>Periodo {periodo}</option>
          ))}
        </select>
        {horarioAtual && (
          <span style={{ padding: "8px 12px", background: "#e8f5e9", borderRadius: "4px", fontSize: "14px", color: "#2e7d32" }}>
            📋 {horarioAtual.nome} ({horarioAtual.status})
          </span>
        )}
        <button 
          className="secondary" 
          disabled={Object.keys(grade).length === 0} 
          onClick={async () => {
            const gradePayload = Object.fromEntries(Object.entries(grade).map(([key, atribuicao]) => [key, atribuicao.id]));
            const response = await fetchComTokenLocal(`${API_URL}/horarios-pdf/turma`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                nome: horarioAtual?.nome || `HORARIO ${turmaSelecionada?.ano}${turmaSelecionada?.curso_sigla} ${turmaSelecionada?.nome}`,
                periodo_letivo: periodoLetivo,
                semestre: Number(semestre),
                grade: gradePayload,
                fixas: [],
                turma_id: Number(turmaId),
              }),
            });
            
            if (!response.ok) {
              alert("Não foi possível gerar o PDF.");
              return;
            }
            
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `horario-${turmaSelecionada?.ano}${turmaSelecionada?.curso_sigla}-${turmaSelecionada?.nome}-${periodoLetivo}.pdf`;
            link.click();
            URL.revokeObjectURL(url);
          }}
          type="button"
        >
          📥 Baixar PDF
        </button>
      </section>

      <section className="grade-layout">
        <div className="panel grade-panel">
          <div className="panel-title">
            <WandSparkles size={18} />
            <h2>{turmaSelecionada ? `${turmaSelecionada.ano}${turmaSelecionada.curso_sigla} - ${turmaSelecionada.nome}` : "Grade semanal"}</h2>
          </div>
          <div className="school-grid">
            <div className="grid-heading">Aula</div>
            {DIAS_SEMANA.map((dia) => (
              <div className="grid-heading" key={dia}>{dia}</div>
            ))}
            {PERIODOS.map((periodo) => (
              <TurmaRowSlots grade={grade} key={periodo} periodo={periodo} turmaId={Number(turmaId)} />
            ))}
          </div>
        </div>

        <aside className="panel grade-side">
          <div className="panel-title">
            <BookOpen size={18} />
            <h2>Cargas da turma</h2>
          </div>
          <div className="grade-stats">
            <div>
              <span>Aulas previstas</span>
              <strong>{totalAulas}</strong>
            </div>
            <div>
              <span>Alocadas</span>
              <strong>{aulasAlocadas}</strong>
            </div>
            <div>
              <span>Capacidade</span>
              <strong>45</strong>
            </div>
          </div>
          {cargasDaTurma.length === 0 ? (
            <Empty text="Nenhuma carga cadastrada para essa turma e semestre." />
          ) : (
            <div className="assignment-list">
              {cargasDaTurma.map((item) => (
                <div className="assignment-row" key={item.id}>
                  <div>
                    <strong>{item.disciplina_nome}</strong>
                    <span>{labelProfessorAtribuicao(item, item.turma_nome)}</span>
                  </div>
                  <b>{item.aulas_semanais} aulas</b>
                </div>
              ))}
            </div>
          )}
          <div className="warning-list">
            {totalAulas > 45 && <span>Esta turma tem mais aulas cadastradas do que cabem na semana.</span>}
            {cargasDaTurma.some((item) => item.prefere_aula_dupla) && <span>Ha disciplinas marcadas com preferencia de aula dupla.</span>}
            {turmaSelecionada?.semestre_estagio === Number(semestre) && <span>Turma possui estagio cadastrado neste semestre.</span>}
          </div>
        </aside>
      </section>
    </>
  );
}

function GradeView({
  atividades,
  turmas,
  atribuicoes,
  horarios,
  onHorariosChanged,
  periodosLetivos,
}: {
  atividades: AtividadeForaSala[];
  turmas: Turma[];
  atribuicoes: Atribuicao[];
  horarios: HorarioSalvo[];
  onHorariosChanged: () => Promise<void>;
  periodosLetivos: string[];
}) {
  const [periodoLetivo, setPeriodoLetivo] = useState(periodoLetivoPadrao(periodosLetivos));
  const [diaIndex, setDiaIndex] = useState(0);
  const [grade, setGrade] = useState<Record<string, Atribuicao>>({});
  const [fixas, setFixas] = useState<string[]>([]);
  const [celulaSelecionada, setCelulaSelecionada] = useState<{ turmaId: number; dia: string; periodo: number; x: number; y: number } | null>(null);
  const [nomeHorario, setNomeHorario] = useState("");
  const [horarioSelecionadoId, setHorarioSelecionadoId] = useState("");
  const [mensagemGrade, setMensagemGrade] = useState("Clique em uma celula para fixar aulas ou gere o restante.");
  const [statusHorario, setStatusHorario] = useState("rascunho");
  const [observacoesHorario, setObservacoesHorario] = useState("");
  const [turmaPdfId, setTurmaPdfId] = useState("");
  const [professorPdfId, setProfessorPdfId] = useState("");
  const [periodoGerado, setPeriodoGerado] = useState("");
  const [ocupacoes, setOcupacoes] = useState<{
    periodo: string;
    fonte: AtividadeForaSala[];
    itens: OcupacaoAtividade[] | null;
  } | null>(null);
  const ocupacoesDoPeriodo = ocupacoes?.periodo === periodoLetivo && ocupacoes.fonte === atividades ? ocupacoes : null;
  const ocupacoesVerificadas = ocupacoesDoPeriodo?.itens != null;
  const ocupacoesPorHorario = new Map(
    (ocupacoesDoPeriodo?.itens ?? []).map((item) => [chaveOcupacao(item.professor_id, item.dia_semana, item.periodo), item.tipo_nome])
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchComTokenLocal(`${API_URL}/ocupacoes-atividades?periodo_letivo=${encodeURIComponent(periodoLetivo)}`, {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Falha ao consultar os horarios de atividade.");
        const itens: OcupacaoAtividade[] = await response.json();
        if (!controller.signal.aborted) setOcupacoes({ periodo: periodoLetivo, fonte: atividades, itens });
      })
      .catch(() => {
        if (!controller.signal.aborted) setOcupacoes({ periodo: periodoLetivo, fonte: atividades, itens: null });
      });
    return () => controller.abort();
  }, [atividades, periodoLetivo]);
  const semestre = semestreDoPeriodo(periodoLetivo);
  const horariosDoPeriodo = horarios.filter((horario) => periodoDaEntidade(horario) === periodoLetivo);
  const diaAtual = DIAS_SEMANA[diaIndex];
  const turmasOrdenadas = [...turmas].sort((a, b) => {
    if (a.ano !== b.ano) return a.ano - b.ano;
    return a.curso_sigla.localeCompare(b.curso_sigla);
  });
  const turmaNomePorId = new Map(turmas.map((turma) => [turma.id, `${turma.ano}${turma.curso_sigla} - ${turma.nome}`]));
  const turmasPorId = new Map(turmasOrdenadas.map((turma) => [turma.id, turma]));
  const cargasDoPeriodo = atribuicoes.filter((item) =>
    periodoDaEntidade(item) === periodoLetivo && turmasPorId.has(item.turma_id)
  );
  const gradeDoPeriodo = Object.fromEntries(Object.entries(grade).filter(([, item]) => periodoDaEntidade(item) === periodoLetivo));
  const diagnostico = ocupacoesVerificadas && (
    periodoGerado === periodoLetivo || Object.keys(gradeDoPeriodo).length > 0
  ) ? diagnosticarHorario({
    grade: gradeDoPeriodo,
    fixas,
    cargas: cargasDoPeriodo,
    dias: DIAS_SEMANA,
    periodos: PERIODOS,
    atividadeNoHorario,
    professorIndefinido,
    turmaEmEstagio: (turmaId, periodo) => {
      const turma = turmasPorId.get(turmaId);
      return !!turma && turmaEmEstagio(turma, semestre, periodo);
    },
  }) : null;
  
  // Calcula quantas vezes cada atribuição já foi usada na grade
  const usoAtribuicoes = Object.values(grade).reduce<Record<number, number>>((total, atribuicao) => {
    total[atribuicao.id] = (total[atribuicao.id] ?? 0) + 1;
    return total;
  }, {});
  
  // Filtra apenas as cargas que ainda têm "slots" disponíveis
  const cargasDaCelula = celulaSelecionada
    ? atribuicoes
        .filter((item) => item.turma_id === celulaSelecionada.turmaId && periodoDaEntidade(item) === periodoLetivo)
        .filter((item) => (usoAtribuicoes[item.id] ?? 0) < item.aulas_semanais)
    : [];
  
  const conflitos = detectarConflitos(grade);
  const conflitosAtividade = Object.entries(grade).flatMap(([chave, atribuicao]) => {
    const [, dia, periodo] = chave.split("-");
    const atividade = atividadeNoHorario(atribuicao, dia, Number(periodo));
    if (!atividade) return [];
    const aula = fixas.includes(chave) ? "Aula fixa" : "Aula";
    return [`${aula} em conflito: ${atribuicao.turma_nome}, ${dia}, ${periodo}ª aula. ${labelProfessorAtribuicao(atribuicao)}: ${atividade}.`];
  });
  const validacoes = (diagnostico?.excedentes ?? []).map(({ carga, alocadas }) =>
    `Carga excedida: ${carga.disciplina_nome} (${carga.turma_nome}) tem ${alocadas}/${carga.aulas_semanais} aulas.`
  );
  const aulasFixas = fixas.length;
  const aulasAlocadas = Object.keys(grade).length;
  const turmasEmEstagio = turmasOrdenadas.filter((turma) => turma.semestre_estagio === Number(semestre));
  const nomeJaExiste = !!nomeHorario.trim() && horariosDoPeriodo.some((item) =>
    item.nome.trim().toLowerCase() === nomeHorario.trim().toLowerCase() &&
    periodoDaEntidade(item) === periodoLetivo &&
    String(item.id) !== horarioSelecionadoId
  );
  const salvarLabel = horarioSelecionadoId ? "Salvar alteracoes" : nomeJaExiste ? "Atualizar existente" : "Salvar novo";

  useEffect(() => {
    if (!horarioSelecionadoId) return;
    const horarioSelecionado = horarios.find((horario) => String(horario.id) === horarioSelecionadoId);
    if (horarioSelecionado && periodoDaEntidade(horarioSelecionado) !== periodoLetivo) {
      setHorarioSelecionadoId("");
      setNomeHorario("");
      setStatusHorario("rascunho");
      setObservacoesHorario("");
    }
  }, [horarioSelecionadoId, horarios, periodoLetivo]);

  if (turmas.length === 0) {
    return <EmptyState title="Nenhuma turma cadastrada" text="Cadastre turmas antes de visualizar o horario geral." />;
  }

  function navegar(delta: number) {
    setDiaIndex((atual) => (atual + delta + DIAS_SEMANA.length) % DIAS_SEMANA.length);
  }

  function gerarSugestaoGeral() {
    if (!ocupacoesVerificadas) return;
    const { grade: proximaGrade, pendentes, recuperadas } = gerarHorario({
      grade: gradeDoPeriodo,
      fixas,
      cargas: turmasOrdenadas.flatMap((turma) => cargasDoPeriodo.filter((item) => item.turma_id === turma.id)),
      dias: DIAS_SEMANA,
      periodos: PERIODOS,
      professorIndefinido,
      bloqueado: (atribuicao, dia, periodo) => {
        const turma = turmasPorId.get(atribuicao.turma_id);
        return !turma || turmaEmEstagio(turma, semestre, periodo) || !!atividadeNoHorario(atribuicao, dia, periodo);
      },
    });

    setGrade(proximaGrade);
    setFixas((atuais) => atuais.filter((chave) => !!gradeDoPeriodo[chave]));
    setPeriodoGerado(periodoLetivo);
    const rearranjo = recuperadas > 0
      ? ` Rearranjo: ${recuperadas} ${recuperadas === 1 ? "aula a mais encaixada" : "aulas a mais encaixadas"}.`
      : "";
    const resumo = pendentes > 0 ? ` Ficaram ${pendentes} aulas sem encaixe.` : "";
    const aviso = Object.entries(proximaGrade).some(([chave, atribuicao]) => {
      const [, dia, periodo] = chave.split("-");
      return fixas.includes(chave) && atividadeNoHorario(atribuicao, dia, Number(periodo));
    }) ? " Há aulas fixas em conflito com atividades; confira o resumo antes de salvar." : "";
    setMensagemGrade(`Sugestão gerada sem mover as aulas fixas.${rearranjo}${resumo}${aviso}`);
  }

  function atividadeNoHorario(atribuicao: Atribuicao, dia: string, periodo: number) {
    return ocupacoesPorHorario.get(chaveOcupacao(atribuicao.professor_id, dia, periodo));
  }

  function fixarAula(atribuicao: Atribuicao) {
    if (!celulaSelecionada || !ocupacoesVerificadas) return;
    const atividade = atividadeNoHorario(atribuicao, celulaSelecionada.dia, celulaSelecionada.periodo);
    if (atividade) {
      setMensagemGrade(`${labelProfessorAtribuicao(atribuicao)} está ocupado com ${atividade} nesse horário.`);
      return;
    }
    const key = generalSlotKey(celulaSelecionada.turmaId, celulaSelecionada.dia, celulaSelecionada.periodo);
    const ocupacao = professorOcupado(grade, atribuicao, celulaSelecionada.dia, celulaSelecionada.periodo, key);
    if (ocupacao) {
      setMensagemGrade(`Choque bloqueado: ${labelProfessorAtribuicao(atribuicao)} ja esta em ${ocupacao.turmaNome} nesse horario.`);
      setCelulaSelecionada(null);
      return;
    }
    setGrade((atual) => ({ ...atual, [key]: atribuicao }));
    setFixas((atuais) => Array.from(new Set([...atuais, key])));
    setMensagemGrade("Aula fixa adicionada.");
    setCelulaSelecionada(null);
  }

  function limparCelulaSelecionada() {
    if (!celulaSelecionada) return;
    const key = generalSlotKey(celulaSelecionada.turmaId, celulaSelecionada.dia, celulaSelecionada.periodo);
    setGrade((atual) => {
      const proxima = { ...atual };
      delete proxima[key];
      return proxima;
    });
    setFixas((atuais) => atuais.filter((item) => item !== key));
    setMensagemGrade("Celula limpa.");
    setCelulaSelecionada(null);
  }

  function professorOcupado(
    gradeAtual: Record<string, Atribuicao>,
    atribuicaoAlvo: Atribuicao,
    dia: string,
    periodo: number,
    ignorarKey?: string
  ) {
    if (professorIndefinido(atribuicaoAlvo)) return null;
    for (const [key, atribuicao] of Object.entries(gradeAtual)) {
      if (key === ignorarKey || professorIndefinido(atribuicao) || atribuicao.professor_id !== atribuicaoAlvo.professor_id) continue;
      const [turmaId, diaGrade, periodoGrade] = key.split("-");
      if (diaGrade === dia && Number(periodoGrade) === periodo) {
        return {
          disciplinaNome: atribuicao.disciplina_nome,
          turmaNome: turmaNomePorId.get(Number(turmaId)) ?? atribuicao.turma_nome,
        };
      }
    }
    return null;
  }

  async function salvarHorario() {
    if (!ocupacoesVerificadas || conflitosAtividade.length > 0) return;
    // Validação: nome não pode estar vazio
    if (!nomeHorario.trim() && Object.keys(grade).length === 0) {
      setMensagemGrade("Digite um nome para salvar o horario.");
      return;
    }

    const nome = nomeHorario.trim() || `Horario ${new Date().toLocaleString("pt-BR")}`;
    const gradePayload = Object.fromEntries(Object.entries(grade).map(([key, atribuicao]) => [key, atribuicao.id]));
    
    // Prioridade: se já tem um horário aberto (ID), usa aquele
    let horarioAlvo = horarioSelecionadoId ? horarios.find((item) => String(item.id) === horarioSelecionadoId) : null;
    
    // Senão, procura por nome (mas só se não for o mesmo que está aberto)
    if (!horarioAlvo && nomeJaExiste) {
      horarioAlvo = horariosDoPeriodo.find((item) => 
        item.nome.trim().toLowerCase() === nome.toLowerCase() && 
        periodoDaEntidade(item) === periodoLetivo &&
        String(item.id) !== horarioSelecionadoId
      );
    }

    const path = horarioAlvo ? `${API_URL}/horarios/${horarioAlvo.id}` : `${API_URL}/horarios`;
    const method = horarioAlvo ? "PUT" : "POST";

    const response = await fetchComTokenLocal(path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nome,
        periodo_letivo: periodoLetivo,
        semestre: Number(semestre),
        grade: gradePayload,
        fixas,
        status: statusHorario,
        observacoes: observacoesHorario || (conflitos.length > 0 ? `${conflitos.length} conflitos simples detectados ao salvar.` : null),
      }),
    });

    if (!response.ok) {
      const erro = await response.json().catch(() => null);
      setMensagemGrade(typeof erro?.detail === "string" ? erro.detail : "Nao foi possivel salvar o horario.");
      if (response.status === 409) await onHorariosChanged();
      return;
    }

    const horarioSalvo = await response.json();
    setNomeHorario(horarioSalvo.nome);
    setHorarioSelecionadoId(String(horarioSalvo.id));
    
    if (horarioAlvo) {
      setMensagemGrade(`✓ Horario "${horarioSalvo.nome}" atualizado com sucesso.`);
    } else {
      setMensagemGrade(`✓ Novo horario "${horarioSalvo.nome}" salvo com sucesso.`);
    }
    
    await onHorariosChanged();
  }

  async function gerarPdfHorario() {
    const gradePayload = Object.fromEntries(Object.entries(grade).map(([key, atribuicao]) => [key, atribuicao.id]));
    const response = await fetchComTokenLocal(`${API_URL}/horarios-pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nome: nomeHorario || `HORARIO ESCOLAR ${periodoLetivo}`,
        periodo_letivo: periodoLetivo,
        semestre: Number(semestre),
        grade: gradePayload,
        fixas,
      }),
    });

    if (!response.ok) {
      setMensagemGrade("Nao foi possivel gerar o PDF.");
      return;
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `horario-geral-${periodoLetivo}.pdf`;
    link.click();
    URL.revokeObjectURL(url);
    setMensagemGrade("PDF do horario geral gerado.");
  }

  async function gerarPdfTurma() {
    if (!turmaPdfId) {
      setMensagemGrade("Selecione uma turma para gerar o PDF.");
      return;
    }
    await baixarPdfEspecifico("turma", { turma_id: Number(turmaPdfId) }, `horario-turma-${turmaPdfId}-${periodoLetivo}.pdf`);
  }

  async function gerarPdfProfessor() {
    if (!professorPdfId) {
      setMensagemGrade("Selecione um professor para gerar o PDF.");
      return;
    }
    await baixarPdfEspecifico("professor", { professor_id: Number(professorPdfId) }, `horario-professor-${professorPdfId}-${periodoLetivo}.pdf`);
  }

  async function baixarPdfEspecifico(tipo: "turma" | "professor", extra: Record<string, number>, filename: string) {
    const gradePayload = Object.fromEntries(Object.entries(grade).map(([key, atribuicao]) => [key, atribuicao.id]));
    const response = await fetchComTokenLocal(`${API_URL}/horarios-pdf/${tipo}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nome: nomeHorario || `HORARIO ESCOLAR ${periodoLetivo}`,
        periodo_letivo: periodoLetivo,
        semestre: Number(semestre),
        grade: gradePayload,
        fixas,
        ...extra,
      }),
    });
    if (!response.ok) {
      setMensagemGrade("Nao foi possivel gerar o PDF.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
    setMensagemGrade("PDF gerado.");
  }

  function carregarHorario(horarioId: string) {
    if (!horarioId) {
      setHorarioSelecionadoId("");
      setMensagemGrade("Horario decarregado. Pronto para criar um novo.");
      return;
    }

    setHorarioSelecionadoId(horarioId);
    const horario = horarios.find((item) => String(item.id) === horarioId);
    if (!horario) return;

    const porId = new Map(atribuicoes.map((atribuicao) => [atribuicao.id, atribuicao]));
    const gradeRecuperada = Object.entries(horario.grade).reduce<Record<string, Atribuicao>>((mapa, [key, atribuicaoId]) => {
      const atribuicao = porId.get(atribuicaoId);
      if (atribuicao) {
        mapa[key] = atribuicao;
      }
      return mapa;
    }, {});

    setPeriodoLetivo(periodoDaEntidade(horario));
    setPeriodoGerado("");
    setGrade(gradeRecuperada);
    setFixas(horario.fixas);
    setNomeHorario(horario.nome);
    setStatusHorario(horario.status);
    setObservacoesHorario(horario.observacoes ?? "");
    setMensagemGrade(`📂 Horario "${horario.nome}" aberto para edicao. Alteracoes atualizarao este mesmo horario.`);
  }

  async function excluirHorarioSelecionado() {
    if (!horarioSelecionadoId) {
      setMensagemGrade("Selecione um horario salvo para excluir.");
      return;
    }

    const horario = horarios.find((item) => String(item.id) === horarioSelecionadoId);
    const nome = horario?.nome ?? "este horario";
    if (!window.confirm(`Excluir o modelo "${nome}"? Essa acao nao pode ser desfeita.`)) return;

    const response = await fetchComTokenLocal(`${API_URL}/horarios/${horarioSelecionadoId}`, { method: "DELETE" });
    if (!response.ok) {
      setMensagemGrade("Nao foi possivel excluir o horario salvo.");
      return;
    }

    setHorarioSelecionadoId("");
    setNomeHorario("");
    setStatusHorario("rascunho");
    setObservacoesHorario("");
    setGrade({});
    setFixas([]);
    setPeriodoGerado("");
    await onHorariosChanged();
    setMensagemGrade(`Horario "${nome}" excluido.`);
  }

  return (
    <>
      <section className="general-toolbar">
        <button className="secondary icon-button" onClick={() => navegar(-1)} title="Dia anterior" type="button">
          <ChevronLeft size={18} />
        </button>
        <div className="day-label">
          <span>Pagina do dia</span>
          <strong>{diaAtual}</strong>
        </div>
        <button className="secondary icon-button" onClick={() => navegar(1)} title="Proximo dia" type="button">
          <ChevronRight size={18} />
        </button>
        <select aria-label="Selecionar periodo letivo" onChange={(event) => {
          setPeriodoLetivo(event.target.value);
          setPeriodoGerado("");
        }} value={periodoLetivo}>
          {periodosLetivos.map((periodo) => (
            <option key={periodo} value={periodo}>Periodo {periodo}</option>
          ))}
        </select>
        <select aria-label="Abrir horario salvo" onChange={(event) => carregarHorario(event.target.value)} value={horarioSelecionadoId}>
          <option value="">Abrir horario salvo</option>
          {horariosDoPeriodo.map((horario) => (
            <option key={horario.id} value={horario.id}>{horario.nome} ({horario.status})</option>
          ))}
        </select>
        <button className="secondary" disabled={!horarioSelecionadoId} onClick={excluirHorarioSelecionado} type="button">
          <Trash2 size={16} /> Excluir modelo
        </button>
        <input
          aria-label="Nome do horario"
          onChange={(event) => setNomeHorario(event.target.value)}
          placeholder="Nome para salvar"
          value={nomeHorario}
        />
        <select aria-label="Status do horario" onChange={(event) => setStatusHorario(event.target.value)} value={statusHorario}>
          <option value="rascunho">Rascunho</option>
          <option value="revisao">Revisao</option>
          <option value="oficial">Oficial</option>
        </select>
        <button className="primary" disabled={!ocupacoesVerificadas} onClick={gerarSugestaoGeral} type="button">
          <WandSparkles size={16} /> Gerar restante
        </button>
        <button className="secondary" disabled={Object.keys(grade).length === 0 || !ocupacoesVerificadas || conflitosAtividade.length > 0} onClick={salvarHorario} type="button">
          {salvarLabel}
        </button>
        <button className="secondary" onClick={() => {
          setHorarioSelecionadoId("");
          setNomeHorario("");
          setStatusHorario("rascunho");
          setObservacoesHorario("");
          setGrade({});
          setFixas([]);
          setPeriodoGerado("");
          setMensagemGrade("✨ Novo horario iniciado. Digite um nome unico e comece a montar a grade.");
        }} type="button">
          <Plus size={16} /> Novo horario
        </button>
        <button className="secondary" onClick={() => {
          setGrade({});
          setFixas([]);
          setPeriodoGerado("");
          setHorarioSelecionadoId("");
          setObservacoesHorario("");
          setMensagemGrade("Grade limpa.");
        }} type="button">
          <Trash2 size={16} /> Limpar
        </button>
        <button className="secondary" disabled={Object.keys(grade).length === 0} onClick={() => exportarGradeCsv(grade, turmasOrdenadas, periodoLetivo)} type="button">
          Exportar CSV
        </button>
        <button className="secondary" onClick={gerarPdfHorario} type="button">
          Gerar PDF
        </button>
      </section>

      <section className="filter-panel">
        <input
          aria-label="Observacoes do horario"
          onChange={(event) => setObservacoesHorario(event.target.value)}
          placeholder="Observacoes do horario salvo"
          value={observacoesHorario}
        />
        <span className="filter-count">{horariosDoPeriodo.length} modelos salvos em {periodoLetivo}</span>
      </section>

      <section className="filter-panel">
        <select aria-label="Selecionar turma para PDF" onChange={(event) => setTurmaPdfId(event.target.value)} value={turmaPdfId}>
          <option value="">Turma para PDF</option>
          {turmasOrdenadas.map((turma) => (
            <option key={turma.id} value={turma.id}>{turma.ano}{turma.curso_sigla} - {turma.nome}</option>
          ))}
        </select>
        <button className="secondary" onClick={gerarPdfTurma} type="button">PDF da turma</button>
        <select aria-label="Selecionar professor para PDF" onChange={(event) => setProfessorPdfId(event.target.value)} value={professorPdfId}>
          <option value="">Professor para PDF</option>
          {Array.from(new Map(atribuicoes.filter((item) => periodoDaEntidade(item) === periodoLetivo && !professorIndefinido(item)).map((item) => [item.professor_id, item.professor_nome])).entries())
            .sort((a, b) => a[1].localeCompare(b[1]))
            .map(([id, nome]) => (
              <option key={id} value={id}>{nome}</option>
            ))}
        </select>
        <button className="secondary" onClick={gerarPdfProfessor} type="button">PDF do professor</button>
      </section>

      <div className="status-line">{mensagemGrade}</div>
      {!ocupacoesVerificadas && (
        <div className="status-line" role="status">
          {ocupacoesDoPeriodo ? "Não foi possível verificar as atividades do período. Clique em Atualizar." : "Verificando as atividades do período..."}
        </div>
      )}

      {diagnostico && (
        <section className="panel schedule-diagnostics">
          <div className="panel-title">
            <ClipboardList size={18} />
            <h2>Diagnóstico da grade</h2>
          </div>
          {cargasDoPeriodo.length === 0 && <p>Nenhuma carga atribuída neste período.</p>}
          <GrupoDiagnostico
            titulo="Aulas sem encaixe"
            total={diagnostico.faltantes.reduce((total, item) => total + item.faltam, 0)}
            vazio="Nenhuma aula sem encaixe."
          >
            {diagnostico.faltantes.map(({ carga, alocadas, faltam, horariosLivres, bloqueios }) => (
              <li key={carga.id}>
                <strong>{carga.disciplina_nome} · {carga.turma_nome}</strong>
                <span>{labelProfessorAtribuicao(carga)} · {alocadas}/{carga.aulas_semanais} aulas na grade · {faltam} por encaixar</span>
                <span>{horariosLivres > 0
                  ? `${horariosLivres} ${horariosLivres === 1 ? "horário livre" : "horários livres"} na grade atual.`
                  : `Sem horário livre na grade atual${bloqueios.length ? `. Bloqueios encontrados: ${bloqueios.join(", ")}` : ""}.`}</span>
              </li>
            ))}
          </GrupoDiagnostico>
          <GrupoDiagnostico
            titulo="Duplas separadas"
            total={diagnostico.duplasSeparadas.reduce((total, item) => total + item.separadas, 0)}
            vazio="Nenhuma dupla separada entre as aulas já encaixadas."
          >
            {diagnostico.duplasSeparadas.map(({ carga, formadas, separadas, avulsas }) => (
              <li key={carga.id}>
                <strong>{carga.disciplina_nome} · {carga.turma_nome}</strong>
                <span>{labelProfessorAtribuicao(carga)} · {formadas} {formadas === 1 ? "dupla formada" : "duplas formadas"} · {separadas} {separadas === 1 ? "dupla separada" : "duplas separadas"}</span>
                <span>Aulas avulsas: {avulsas.map(({ dia, periodo }) => formatarHorarioGrade(dia, periodo)).join("; ")}</span>
              </li>
            ))}
          </GrupoDiagnostico>
          <GrupoDiagnostico
            titulo="Aulas fixas em conflito"
            total={diagnostico.conflitosFixos.length}
            vazio="Nenhum conflito em aula fixa."
          >
            {diagnostico.conflitosFixos.map(({ chave, carga, dia, periodo, atividade, outrasAulas, estagio }) => (
              <li key={chave}>
                <strong>{carga.disciplina_nome} · {carga.turma_nome}</strong>
                <span>{labelProfessorAtribuicao(carga)} · {formatarHorarioGrade(dia, periodo)}</span>
                {atividade && <span>Atividade fora de sala: {atividade}.</span>}
                {estagio && <span>Estágio da turma neste horário.</span>}
                {outrasAulas.length > 0 && (
                  <span>Professor em outra aula: {outrasAulas.map(({ carga: outra }) => `${outra.disciplina_nome} (${outra.turma_nome})`).join("; ")}.</span>
                )}
              </li>
            ))}
          </GrupoDiagnostico>
        </section>
      )}

      <section className="panel general-panel">
        <div className="general-title">
          <span>Horario Escolar {periodoLetivo}</span>
          <h2>{diaAtual}</h2>
        </div>
        <div className="general-grid" style={{ gridTemplateColumns: `72px repeat(${turmasOrdenadas.length}, minmax(118px, 1fr))` }}>
          <div className="general-heading">Aula</div>
          {turmasOrdenadas.map((turma) => (
            <div className="general-heading" key={turma.id}>
              {turma.ano}{turma.curso_sigla}<br />
              {turma.nome}
            </div>
          ))}
          {PERIODOS.map((periodo) => (
            <GeneralRow
              dia={diaAtual}
              fixas={fixas}
              grade={grade}
              key={periodo}
              onCellClick={(turmaId, dia, periodo, event) => {
                const turma = turmasOrdenadas.find((item) => item.id === turmaId);
                if (turma && turmaEmEstagio(turma, semestre, periodo)) {
                  setMensagemGrade("Horario bloqueado por estagio da turma.");
                  return;
                }
                const rect = event.currentTarget.getBoundingClientRect();
                setCelulaSelecionada({ turmaId, dia, periodo, x: rect.left, y: rect.top });
              }}
              periodo={periodo}
              semestre={semestre}
              turmas={turmasOrdenadas}
            />
          ))}
        </div>
      </section>

      <section className="panel notes-panel">
        <div className="panel-title">
          <BookOpen size={18} />
          <h2>Resumo da montagem</h2>
        </div>
        <div className="note-grid">
          <span>{aulasFixas} aulas fixas travadas manualmente.</span>
          <span>{aulasAlocadas} aulas alocadas na grade atual.</span>
          <span>{conflitos.length} conflitos simples de professor detectados.</span>
          <span>{conflitosAtividade.length} conflitos entre aulas e atividades.</span>
          <span>{validacoes.length} cargas acima do previsto.</span>
          <span>{turmasEmEstagio.length} turmas com estagio bloqueado neste semestre.</span>
        </div>
        {[...conflitos, ...conflitosAtividade, ...validacoes].length > 0 && (
          <div className="conflict-list">
            {[...conflitos, ...conflitosAtividade, ...validacoes].map((validacao) => (
              <span key={validacao}>{validacao}</span>
            ))}
          </div>
        )}
      </section>

      {celulaSelecionada && (
        <>
          <div className="modal-backdrop" onClick={() => setCelulaSelecionada(null)} />
          <div
            style={{
              position: "fixed",
              left: `${Math.max(16, Math.min(celulaSelecionada.x, window.innerWidth - 360))}px`,
              top: `${Math.max(16, Math.min(celulaSelecionada.y + 40, window.innerHeight - 420))}px`,
              background: "white",
              border: "1px solid #ddd",
              borderRadius: "6px",
              boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
              zIndex: 1001,
              width: "340px",
              maxHeight: "400px",
              overflow: "auto",
            }}
            className="context-menu"
          >
            <div style={{ padding: "12px 16px", borderBottom: "1px solid #eee" }}>
              <strong>{celulaSelecionada.dia}, {celulaSelecionada.periodo}ª aula</strong>
            </div>

            {cargasDaCelula.length === 0 ? (
              <div style={{ padding: "16px", textAlign: "center", color: "#666", fontSize: "14px" }}>
                Nenhuma carga disponível
              </div>
            ) : (
              <div style={{ padding: "8px 0" }}>
                {cargasDaCelula.map((item) => {
                  const usado = usoAtribuicoes[item.id] ?? 0;
                  const restante = item.aulas_semanais - usado;
                  const ocupacao = professorOcupado(
                    grade,
                    item,
                    celulaSelecionada.dia,
                    celulaSelecionada.periodo,
                    generalSlotKey(celulaSelecionada.turmaId, celulaSelecionada.dia, celulaSelecionada.periodo)
                  );
                  const atividade = atividadeNoHorario(item, celulaSelecionada.dia, celulaSelecionada.periodo);
                  const bloqueada = !ocupacoesVerificadas || !!ocupacao || !!atividade;
                  return (
                    <button
                      className={bloqueada ? "assignment-menu-item blocked" : "assignment-menu-item"}
                      disabled={bloqueada}
                      key={item.id}
                      onClick={() => {
                        fixarAula(item);
                        setCelulaSelecionada(null);
                      }}
                      type="button"
                    >
                      <div style={{ marginBottom: "4px" }}>
                        <strong style={{ fontSize: "14px" }}>{item.disciplina_nome}</strong>
                      </div>
                      <div style={{ fontSize: "12px", color: "#666" }}>
                        {labelProfessorAtribuicao(item, item.turma_nome)}
                      </div>
                      {ocupacao && (
                        <div className="assignment-conflict">
                          Choque: {labelProfessorAtribuicao(item, item.turma_nome)} ja esta em {ocupacao.turmaNome}
                        </div>
                      )}
                      {atividade && <div className="assignment-conflict">Atividade fora de sala: {atividade}</div>}
                      <div style={{ fontSize: "11px", color: "#999", marginTop: "4px" }}>
                        {usado} de {item.aulas_semanais} ({restante} disponível{restante !== 1 ? 's' : ''})
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <div style={{ padding: "8px 16px", borderTop: "1px solid #eee", display: "flex", gap: "8px" }}>
              <button
                onClick={limparCelulaSelecionada}
                style={{
                  flex: 1,
                  padding: "8px",
                  fontSize: "12px",
                  background: "#f5f5f5",
                  border: "1px solid #ddd",
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                <Trash2 size={14} style={{ marginRight: "4px", display: "inline" }} /> Limpar
              </button>
              <button
                onClick={() => setCelulaSelecionada(null)}
                style={{
                  flex: 1,
                  padding: "8px",
                  fontSize: "12px",
                  background: "#e0e0e0",
                  border: "1px solid #999",
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                Fechar
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}

function formatarHorarioGrade(dia: string, periodo: number) {
  return `${dia === "Terca" ? "Terça" : dia}, ${periodo}ª aula`;
}

function GrupoDiagnostico({ titulo, total, vazio, children }: {
  titulo: string;
  total: number;
  vazio: string;
  children: ReactNode;
}) {
  return (
    <details className="schedule-diagnostic-group" open={total > 0}>
      <summary><span>{titulo}</span><strong>{total}</strong></summary>
      {total > 0 ? <ul tabIndex={0} aria-label={titulo}>{children}</ul> : <p>{vazio}</p>}
    </details>
  );
}

function GeneralRow({
  dia,
  fixas,
  grade,
  onCellClick,
  periodo,
  semestre,
  turmas,
}: {
  dia: string;
  fixas: string[];
  grade: Record<string, Atribuicao>;
  onCellClick: (turmaId: number, dia: string, periodo: number, event: React.MouseEvent<HTMLButtonElement>) => void;
  periodo: number;
  semestre: string;
  turmas: Turma[];
}) {
  return (
    <>
      <div className="general-period">{periodo}a</div>
      {turmas.map((turma) => {
        const key = generalSlotKey(turma.id, dia, periodo);
        const atribuicao = grade[key];
        const fixa = fixas.includes(key);
        const estagio = turmaEmEstagio(turma, semestre, periodo);
        return (
          <button
            className={estagio ? "general-cell internship" : atribuicao ? "general-cell filled" : "general-cell"}
            disabled={estagio}
            key={turma.id}
            onClick={(e) => onCellClick(turma.id, dia, periodo, e)}
            type="button"
          >
            {estagio ? (
              <>
                <strong>Estagio</strong>
                <span>{labelTurno(turma.turno_estagio)}</span>
              </>
            ) : atribuicao ? (
              <>
                <strong>{atribuicao.disciplina_nome}</strong>
                <span>{labelProfessorAtribuicao(atribuicao, `${turma.ano}${turma.curso_sigla} - ${turma.nome}`)}</span>
                {fixa && <em>Fixa</em>}
              </>
            ) : (
              <span>-</span>
            )}
          </button>
        );
      })}
    </>
  );
}

function RowSlots({ grade, periodo }: { grade: Record<string, Atribuicao>; periodo: number }) {
  return (
    <>
      <div className="period-cell">{periodo}</div>
      {DIAS_SEMANA.map((dia) => {
        const atribuicao = grade[slotKey(dia, periodo)];
        return (
          <button className={atribuicao ? "class-slot filled" : "class-slot"} key={dia} type="button">
            {atribuicao ? (
              <>
                <strong>{atribuicao.disciplina_nome}</strong>
                <span>{labelProfessorAtribuicao(atribuicao)}</span>
              </>
            ) : (
              <span>Vazio</span>
            )}
          </button>
        );
      })}
    </>
  );
}

function TurmaRowSlots({ grade, periodo, turmaId }: { grade: Record<string, Atribuicao>; periodo: number; turmaId: number }) {
  return (
    <>
      <div className="period-cell">{periodo}</div>
      {DIAS_SEMANA.map((dia) => {
        const atribuicao = grade[generalSlotKey(turmaId, dia, periodo)];
        return (
          <button className={atribuicao ? "class-slot filled" : "class-slot"} key={dia} type="button" disabled>
            {atribuicao ? (
              <>
                <strong>{atribuicao.disciplina_nome}</strong>
                <span>{labelProfessorAtribuicao(atribuicao)}</span>
              </>
            ) : (
              <span>Vazio</span>
            )}
          </button>
        );
      })}
    </>
  );
}

function AssignmentList({ itens, empty }: { itens: Atribuicao[]; empty: string }) {
  if (itens.length === 0) {
    return <Empty text={empty} />;
  }

  return (
    <div className="assignment-list">
      {itens.map((item) => (
        <div className="assignment-row" key={item.id}>
          <div>
            <strong>{item.disciplina_nome}</strong>
            <span>{labelProfessorAtribuicao(item, item.turma_nome)} - {item.turma_nome}</span>
          </div>
          <b>{item.aulas_semanais} aulas</b>
        </div>
      ))}
    </div>
  );
}

function AtribuicoesTable({
  atribuicoes,
  onDelete,
  onEdit,
  periodosLetivos,
}: {
  atribuicoes: Atribuicao[];
  onDelete: DeleteHandler;
  onEdit: (editing: EditingState) => void;
  periodosLetivos: string[];
}) {
  const [query, setQuery] = useState("");
  const [periodoLetivo, setPeriodoLetivo] = useState("todos");
  const [aulas, setAulas] = useState("todas");
  const [professoresAbertos, setProfessoresAbertos] = useState<string[]>([]);

  const busca = query.trim().toLowerCase();
  const atribuicoesFiltradas = atribuicoes.filter((atribuicao) => {
    const texto = [
      labelProfessorAtribuicao(atribuicao),
      atribuicao.disciplina_nome,
      atribuicao.turma_nome,
      atribuicao.aulas_semanais,
      periodoDaEntidade(atribuicao),
    ].join(" ").toLowerCase();
    const matchBusca = texto.includes(busca);
    const matchPeriodo = periodoLetivo === "todos" || periodoDaEntidade(atribuicao) === periodoLetivo;
    const matchAulas =
      aulas === "todas" ||
      (aulas === "1" && atribuicao.aulas_semanais === 1) ||
      (aulas === "2" && atribuicao.aulas_semanais === 2) ||
      (aulas === "3_ou_mais" && atribuicao.aulas_semanais >= 3);

    return matchBusca && matchPeriodo && matchAulas;
  });
  const gruposPorProfessor = atribuicoesFiltradas.reduce<Record<string, Atribuicao[]>>((grupos, atribuicao) => {
    const professor = labelProfessorAtribuicao(atribuicao);
    grupos[professor] = [...(grupos[professor] ?? []), atribuicao];
    return grupos;
  }, {});
  const professoresAgrupados = Object.entries(gruposPorProfessor).sort(([a], [b]) => a.localeCompare(b));

  function toggleProfessor(nome: string) {
    setProfessoresAbertos((atuais) =>
      atuais.includes(nome) ? atuais.filter((item) => item !== nome) : [...atuais, nome]
    );
  }

  return (
    <section className="panel wide-panel">
      <div className="panel-title">
        <BookOpen size={18} />
        <h2>Cargas horarias atribuidas</h2>
      </div>
      {atribuicoes.length === 0 ? (
        <Empty text="Cadastre uma atribuicao para ver a carga horaria aqui." />
      ) : (
        <>
          <div className="table-filter-panel">
            <div className="search-field">
              <Search size={18} />
              <input
                aria-label="Filtrar cargas horarias"
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar por professor, disciplina ou turma"
                value={query}
              />
            </div>
            <select aria-label="Filtrar periodo letivo" onChange={(event) => setPeriodoLetivo(event.target.value)} value={periodoLetivo}>
              <option value="todos">Todos os periodos</option>
              {periodosLetivos.map((periodo) => (
                <option key={periodo} value={periodo}>Periodo {periodo}</option>
              ))}
            </select>
            <select aria-label="Filtrar aulas" onChange={(event) => setAulas(event.target.value)} value={aulas}>
              <option value="todas">Todas as cargas</option>
              <option value="1">1 aula</option>
              <option value="2">2 aulas</option>
              <option value="3_ou_mais">3 ou mais aulas</option>
            </select>
            <span className="filter-count">{atribuicoesFiltradas.length} de {atribuicoes.length}</span>
          </div>

          {atribuicoesFiltradas.length === 0 ? (
            <Empty text="Nenhuma carga encontrada com esses filtros." />
          ) : (
            <div className="assignment-group-list">
              {professoresAgrupados.map(([professor, itens]) => {
                const aberto = professoresAbertos.includes(professor);
                const totalAulas = itens.reduce((total, item) => total + item.aulas_semanais, 0);
                const turmasAtendidas = new Set(itens.map((item) => item.turma_id)).size;
                return (
                  <article className="assignment-group" key={professor}>
                    <button className="assignment-group-header" onClick={() => toggleProfessor(professor)} type="button">
                      <div>
                        <strong>{professor}</strong>
                        <span>{itens.length} cargas · {turmasAtendidas} turmas</span>
                      </div>
                      <b>{totalAulas} aulas</b>
                    </button>
                    {aberto && (
                      <div className="assignment-group-body">
                        {itens.map((atribuicao) => (
                          <div className="assignment-group-row" key={atribuicao.id}>
                            <div>
                              <strong>{atribuicao.disciplina_nome}</strong>
                              <span>{atribuicao.turma_nome} · {atribuicao.aulas_semanais} aula{atribuicao.aulas_semanais !== 1 ? "s" : ""} · {periodoDaEntidade(atribuicao)}</span>
                            </div>
                            <RowActions
                              onDelete={() => onDelete(`atribuicoes/${atribuicao.id}`)}
                              onEdit={() => onEdit({ type: "atribuicao", item: atribuicao })}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Summary({
  professores,
  turmas,
  disciplinas,
  aulas,
  atividades,
}: {
  professores: number;
  turmas: number;
  disciplinas: number;
  aulas: number;
  atividades: number;
}) {
  return (
    <section className="summary-grid">
      <article>
        <span>Professores</span>
        <strong>{professores}</strong>
      </article>
      <article>
        <span>Turmas</span>
        <strong>{turmas}</strong>
      </article>
      <article>
        <span>Disciplinas</span>
        <strong>{disciplinas}</strong>
      </article>
      <article>
        <span>Aulas + atividades</span>
        <strong>{aulas + atividades}</strong>
      </article>
    </section>
  );
}

function ProfessorForm({ onSubmit }: { onSubmit: SubmitHandler }) {
  const [tipoSelecionado, setTipoSelecionado] = useState("base_tecnica");

  return (
    <FormPanel title="Professor" icon={<UserRound size={18} />}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          onSubmit("professores", form, {
            nome: data.get("nome"),
            tipo: tipoSelecionado,
            observacoes: data.get("observacoes") || null,
          });
        }}
      >
        <input name="nome" placeholder="Nome do professor" required />
        <select name="tipo" onChange={(event) => setTipoSelecionado(event.target.value)} value={tipoSelecionado}>
          <option value="base_tecnica">Base tecnica / horista</option>
          <option value="base_comum">Base comum</option>
        </select>
        <input name="observacoes" placeholder="Observacoes" />
        <button className="primary" type="submit"><Plus size={16} /> Salvar professor</button>
      </form>
    </FormPanel>
  );
}

function DisciplinaForm({ onSubmit }: { onSubmit: SubmitHandler }) {
  const [baseSelecionada, setBaseSelecionada] = useState("tecnica");

  return (
    <FormPanel title="Disciplina" icon={<GraduationCap size={18} />}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          onSubmit("disciplinas", form, {
            nome: data.get("nome"),
            base_curricular: baseSelecionada,
          });
        }}
      >
        <input name="nome" placeholder="Nome da disciplina" required />
        <select
          name="base_curricular"
          onChange={(event) => setBaseSelecionada(event.target.value)}
          value={baseSelecionada}
        >
          <option value="tecnica">Base tecnica</option>
          <option value="comum">Base comum</option>
        </select>
        <button className="primary" type="submit"><Plus size={16} /> Salvar disciplina</button>
      </form>
    </FormPanel>
  );
}

function TurmaForm({ cursos, onSubmit }: { cursos: Curso[]; onSubmit: SubmitHandler }) {
  return (
    <FormPanel title="Turma" icon={<UsersRound size={18} />}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const semestre = data.get("semestre_estagio");
          onSubmit("turmas", form, {
            ano: Number(data.get("ano")),
            nome: data.get("nome"),
            curso_id: Number(data.get("curso_id")),
            semestre_estagio: semestre ? Number(semestre) : null,
            turno_estagio: data.get("turno_estagio") || null,
          });
        }}
      >
        <div className="inline-fields">
          <select name="ano" defaultValue="1">
            <option value="1">1o ano</option>
            <option value="2">2o ano</option>
            <option value="3">3o ano</option>
          </select>
          <select name="curso_id" required defaultValue="">
            <option value="" disabled>Curso</option>
            {cursos.map((curso) => (
              <option key={curso.id} value={curso.id}>{curso.sigla} - {curso.nome}</option>
            ))}
          </select>
        </div>
        <input name="nome" placeholder="Nome da turma, ex: 1B Informatica" required />
        <div className="inline-fields">
          <select name="semestre_estagio" defaultValue="">
            <option value="">Sem estagio</option>
            <option value="1">Estagio no 1o semestre</option>
            <option value="2">Estagio no 2o semestre</option>
          </select>
          <select name="turno_estagio" defaultValue="">
            <option value="">Turno</option>
            <option value="manha">Manha</option>
            <option value="tarde">Tarde</option>
            <option value="noite">Noite</option>
          </select>
        </div>
        <button className="primary" type="submit"><Plus size={16} /> Salvar turma</button>
      </form>
    </FormPanel>
  );
}

function DisciplinaOfertadaPicker({
  disciplinas,
  selecionada,
  onSelect,
}: {
  disciplinas: Disciplina[];
  selecionada: Disciplina | undefined;
  onSelect: (id: string) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [base, setBase] = useState("todas");
  const id = useId();
  const botao = useRef<HTMLButtonElement>(null);
  const primeiraOpcao = useRef<HTMLButtonElement>(null);
  const normalizar = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const termo = normalizar(busca.trim());
  const resultados = disciplinas.filter((disciplina) =>
    (base === "todas" || disciplina.base_curricular === base) && normalizar(disciplina.nome).includes(termo)
  );

  function fechar() {
    setAberto(false);
    botao.current?.focus();
  }

  function selecionar(disciplina: Disciplina) {
    onSelect(String(disciplina.id));
    fechar();
  }

  return (
    <div
      className="carga-field carga-discipline-picker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setAberto(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && aberto) {
          event.preventDefault();
          fechar();
        }
      }}
    >
      <span id={id + "-label"}>Disciplina ofertada</span>
      <button
        aria-controls={aberto ? id + "-options" : undefined}
        aria-expanded={aberto && disciplinas.length > 0}
        aria-labelledby={id + "-label " + id + "-value"}
        className="carga-discipline-trigger"
        disabled={disciplinas.length === 0}
        onClick={() => {
          if (aberto) fechar();
          else {
            setBusca("");
            setAberto(true);
          }
        }}
        ref={botao}
        type="button"
      >
        <span id={id + "-value"}>
          {selecionada ? `${selecionada.nome} - ${labelBase(selecionada.base_curricular)}`
            : disciplinas.length ? "Selecione a disciplina" : "Selecione turma(s) com oferta"}
        </span>
        <ChevronDown aria-hidden="true" size={16} />
      </button>
      {aberto && disciplinas.length > 0 && (
        <div className="carga-discipline-popover" id={id + "-options"}>
          <div className="search-field">
            <Search aria-hidden="true" size={16} />
            <input
              aria-label="Buscar disciplina pelo nome"
              autoFocus
              onChange={(event) => setBusca(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  if (resultados.length === 1) selecionar(resultados[0]);
                  else primeiraOpcao.current?.focus();
                } else if (event.key === "ArrowDown") {
                  event.preventDefault();
                  primeiraOpcao.current?.focus();
                }
              }}
              placeholder="Buscar disciplina"
              type="search"
              value={busca}
            />
          </div>
          <div aria-label="Base curricular" className="carga-discipline-bases" role="group">
            {[["todas", "Todas"], ["comum", "Comum"], ["tecnica", "Técnica"]].map(([valor, rotulo]) => (
              <button aria-pressed={base === valor} key={valor} onClick={() => setBase(valor)} type="button">
                {rotulo}
              </button>
            ))}
          </div>
          {resultados.length ? (
            <div className="carga-discipline-options">
              {resultados.map((disciplina, index) => (
                <button
                  aria-current={selecionada?.id === disciplina.id ? "true" : undefined}
                  key={disciplina.id}
                  onClick={() => selecionar(disciplina)}
                  ref={index === 0 ? primeiraOpcao : undefined}
                  type="button"
                >
                  <span>{disciplina.nome}</span>
                  <small>{labelBase(disciplina.base_curricular)}</small>
                </button>
              ))}
            </div>
          ) : <p role="status">Nenhuma disciplina encontrada.</p>}
        </div>
      )}
    </div>
  );
}

function AtribuicaoForm({
  professores,
  disciplinas,
  matrizCurricular,
  periodosLetivos,
  turmas,
  onSubmit,
}: {
  professores: Professor[];
  disciplinas: Disciplina[];
  matrizCurricular: MatrizCurricularItem[];
  periodosLetivos: string[];
  turmas: Turma[];
  onSubmit: SubmitHandler;
}) {
  const [cadastroEmLote, setCadastroEmLote] = useState(false);
  const [professorSelecionado, setProfessorSelecionado] = useState("");
  const [disciplinaSelecionada, setDisciplinaSelecionada] = useState("");
  const [turmaSelecionada, setTurmaSelecionada] = useState("");
  const [aulasSemana, setAulasSemana] = useState("");
  const [periodoLetivoSelecionado, setPeriodoLetivoSelecionado] = useState(periodoLetivoPadrao(periodosLetivos));
  const [turmasSelecionadas, setTurmasSelecionadas] = useState<number[]>([]);
  const semestreSelecionado = semestreDoPeriodo(periodoLetivoSelecionado);

  const turmasOrdenadas = [...turmas].sort((a, b) => {
    if (a.ano !== b.ano) return a.ano - b.ano;
    return a.curso_sigla.localeCompare(b.curso_sigla);
  });

  function ofertasDaTurma(turmaId: number | string) {
    const turma = turmas.find((item) => item.id === Number(turmaId));
    if (!turma) return [];
    const ofertas = matrizCurricular.filter(
      (item) =>
        (item.curso_id === turma.curso_id || item.curso_id === null) &&
        item.ano === turma.ano &&
        item.semestre === Number(semestreSelecionado) &&
        item.periodo_letivo === periodoLetivoSelecionado
    );
    const porDisciplina = new Map<number, MatrizCurricularItem>();
    ofertas.forEach((oferta) => {
      const atual = porDisciplina.get(oferta.disciplina_id);
      if (!atual || oferta.curso_id === turma.curso_id) porDisciplina.set(oferta.disciplina_id, oferta);
    });
    return Array.from(porDisciplina.values());
  }

  function ofertaDaTurma(turmaId: number | string, disciplinaId = disciplinaSelecionada) {
    return ofertasDaTurma(turmaId).find((oferta) => oferta.disciplina_id === Number(disciplinaId)) ?? null;
  }

  function toggleTurma(turmaId: number) {
    setTurmasSelecionadas((atuais) =>
      atuais.includes(turmaId) ? atuais.filter((id) => id !== turmaId) : [...atuais, turmaId]
    );
  }

  const turmasComOferta = turmasOrdenadas.filter((turma) => ofertasDaTurma(turma.id).length > 0);
  const ofertasDisponiveis = cadastroEmLote
    ? turmasSelecionadas.length === 0
      ? []
      : ofertasDaTurma(turmasSelecionadas[0]).filter((oferta) =>
          turmasSelecionadas.every((turmaId) => ofertaDaTurma(turmaId, String(oferta.disciplina_id)) !== null)
        )
    : turmaSelecionada
      ? ofertasDaTurma(turmaSelecionada)
      : [];
  const disciplinasDisponiveis = ofertasDisponiveis
    .map((oferta) => disciplinas.find((disciplina) => disciplina.id === oferta.disciplina_id))
    .filter((disciplina): disciplina is Disciplina => Boolean(disciplina))
    .sort((a, b) => a.nome.localeCompare(b.nome));
  const disciplinaAtual = disciplinasDisponiveis.find((disciplina) => disciplina.id === Number(disciplinaSelecionada));
  const cargaMatrizSelecionada = turmaSelecionada ? ofertaDaTurma(turmaSelecionada) : null;

  function aulasDaTurma(turmaId: number) {
    return String(ofertaDaTurma(turmaId)?.aulas_semanais ?? "");
  }

  useEffect(() => {
    const disciplinaAindaDisponivel = disciplinasDisponiveis.some(
      (disciplina) => disciplina.id === Number(disciplinaSelecionada)
    );
    if (!disciplinaAindaDisponivel) setDisciplinaSelecionada("");
  }, [cadastroEmLote, periodoLetivoSelecionado, turmaSelecionada, turmasSelecionadas, matrizCurricular]);

  useEffect(() => {
    const oferta = cadastroEmLote
      ? turmasSelecionadas.length > 0 ? ofertaDaTurma(turmasSelecionadas[0]) : null
      : turmaSelecionada ? ofertaDaTurma(turmaSelecionada) : null;
    setAulasSemana(oferta ? String(oferta.aulas_semanais) : "");
  }, [cadastroEmLote, disciplinaSelecionada, periodoLetivoSelecionado, turmaSelecionada, turmasSelecionadas, matrizCurricular]);

  return (
    <FormPanel title="Carga horaria" icon={<CalendarDays size={18} />}>
      <form
        className="carga-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (!disciplinaAtual) return;
          const form = event.currentTarget;
          const data = new FormData(form);
          const payloadBase = {
            professor_id: Number(professorSelecionado),
            disciplina_id: disciplinaAtual.id,
            aulas_semanais: Number(aulasSemana),
            periodo_letivo: periodoLetivoSelecionado,
            semestre: Number(semestreSelecionado),
            prefere_aula_dupla: data.get("prefere_aula_dupla") === "on",
            observacoes: data.get("observacoes") || null,
          };

          if (cadastroEmLote) {
            if (turmasSelecionadas.length === 0) {
              window.alert("Marque pelo menos uma turma para cadastrar em lote.");
              return;
            }
            await onSubmit("atribuicoes/lote", form, {
              ...payloadBase,
              turma_ids: turmasSelecionadas,
              turmas: turmasSelecionadas.map((turmaId) => ({
                turma_id: turmaId,
                aulas_semanais: Number(aulasDaTurma(turmaId)),
              })),
            });
            setTurmasSelecionadas([]);
            setDisciplinaSelecionada("");
            return;
          }

          await onSubmit("atribuicoes", form, {
            ...payloadBase,
            turma_id: Number(data.get("turma_id")),
          });
        }}
      >
        <section className="carga-section carga-contexto">
          <div className="carga-section-heading">
            <span>1</span>
            <strong>Periodo e turmas</strong>
          </div>
          <div className="carga-context-grid">
            <label className="carga-field">
              <span>Periodo letivo</span>
              <select
                name="periodo_letivo"
                onChange={(event) => {
                  setPeriodoLetivoSelecionado(event.target.value);
                  setTurmaSelecionada("");
                  setTurmasSelecionadas([]);
                  setDisciplinaSelecionada("");
                }}
                value={periodoLetivoSelecionado}
              >
                {periodosLetivos.map((periodo) => (
                  <option key={periodo} value={periodo}>Periodo {periodo}</option>
                ))}
              </select>
            </label>
            <label className="carga-toggle">
              <input
                checked={cadastroEmLote}
                onChange={(event) => {
                  setCadastroEmLote(event.target.checked);
                  setTurmaSelecionada("");
                  setTurmasSelecionadas([]);
                  setDisciplinaSelecionada("");
                }}
                type="checkbox"
              />
              <span>
                <strong>Varias turmas</strong>
                <small>Aplicar a mesma disciplina e professor em mais de uma turma</small>
              </span>
            </label>
          </div>
          {cadastroEmLote ? (
            <div className="multi-select-box carga-turmas-lote">
              <div className="multi-select-actions">
                <span>{turmasSelecionadas.length} turmas marcadas</span>
                <button type="button" onClick={() => setTurmasSelecionadas(turmasComOferta.map((turma) => turma.id))}>Todas</button>
                <button type="button" onClick={() => setTurmasSelecionadas([])}>Limpar</button>
              </div>
              <div className="turma-check-grid">
                {turmasComOferta.length === 0 ? (
                  <Empty text="Nenhuma turma possui oferta curricular nesse periodo." />
                ) : turmasComOferta.map((turma) => (
                  <div className="turma-check" key={turma.id}>
                    <label className="turma-check-name">
                      <input
                        checked={turmasSelecionadas.includes(turma.id)}
                        onChange={() => toggleTurma(turma.id)}
                        type="checkbox"
                      />
                      <span>{turma.ano}{turma.curso_sigla} - {turma.nome}</span>
                    </label>
                    <input
                      aria-label={`Aulas semanais de ${turma.ano}${turma.curso_sigla} - ${turma.nome}`}
                      readOnly
                      type="number"
                      value={aulasDaTurma(turma.id)}
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <label className="carga-field carga-turma-unica">
              <span>Turma</span>
              <select
                name="turma_id"
                onChange={(event) => {
                  setTurmaSelecionada(event.target.value);
                  setDisciplinaSelecionada("");
                }}
                required
                value={turmaSelecionada}
              >
                <option value="" disabled>Selecione a turma</option>
                {turmasComOferta.map((turma) => (
                  <option key={turma.id} value={turma.id}>{turma.ano}{turma.curso_sigla} - {turma.nome}</option>
                ))}
              </select>
            </label>
          )}
        </section>

        <section className="carga-section">
          <div className="carga-section-heading">
            <span>2</span>
            <strong>Disciplina e professor</strong>
          </div>
          <div className="carga-fields-grid">
            <DisciplinaOfertadaPicker
              disciplinas={disciplinasDisponiveis}
              onSelect={setDisciplinaSelecionada}
              selecionada={disciplinaAtual}
            />
            <label className="carga-field">
              <span>Professor</span>
              <select
                name="professor_id"
                onChange={(event) => setProfessorSelecionado(event.target.value)}
                required
                value={professorSelecionado}
              >
                <option value="" disabled>Selecione o professor</option>
                {professores.map((professor) => (
                  <option key={professor.id} value={professor.id}>{labelProfessor(professor)}</option>
                ))}
              </select>
            </label>
            <label className="carga-field carga-aulas">
              <span>Aulas semanais</span>
              <input
                name="aulas_semanais"
                placeholder="Definidas pela oferta"
                readOnly
                required
                type="number"
                value={aulasSemana}
              />
            </label>
            {cargaMatrizSelecionada && (
              <p className="helper-line carga-oferta-info">
                Oferta curricular: {cargaMatrizSelecionada.aulas_semanais} aulas - {cargaMatrizSelecionada.versao}
              </p>
            )}
          </div>
        </section>

        <section className="carga-section">
          <div className="carga-section-heading">
            <span>3</span>
            <strong>Preferencias</strong>
          </div>
          <div className="carga-preferencias-grid">
            <label className="carga-toggle carga-dupla">
              <input name="prefere_aula_dupla" type="checkbox" />
              <span>
                <strong>Preferir aula dupla</strong>
                <small>Priorizar duas aulas seguidas na geracao da grade</small>
              </span>
            </label>
            <label className="carga-field">
              <span>Observacoes</span>
              <input name="observacoes" placeholder="Informacao opcional" />
            </label>
          </div>
        </section>

        <button className="primary carga-submit" disabled={!disciplinaAtual} type="submit"><Plus size={16} /> Salvar carga</button>
      </form>
    </FormPanel>
  );
}

type SubmitHandler = (path: string, form: HTMLFormElement, payload: Record<string, unknown>) => Promise<void>;
type UpdateHandler = (path: string, payload: Record<string, unknown>) => Promise<void>;
type DeleteHandler = (path: string) => void;

function RowActions({ onDelete, onEdit }: { onDelete: () => void; onEdit: () => void }) {
  return (
    <div className="row-actions">
      <button className="mini-button" onClick={onEdit} type="button">Editar</button>
      <button className="mini-button danger" onClick={onDelete} type="button">Excluir</button>
    </div>
  );
}

function SidebarMenuGroup({
  active,
  children,
  icon,
  label,
  onToggle,
  open,
}: {
  active: boolean;
  children: ReactNode;
  icon: ReactNode;
  label: string;
  onToggle: () => void;
  open: boolean;
}) {
  return (
    <div className={active ? "sidebar-menu-group active" : "sidebar-menu-group"}>
      <button
        aria-expanded={open}
        className="sidebar-group-button"
        onClick={onToggle}
        title={label}
        type="button"
      >
        {icon}
        <span>{label}</span>
        <ChevronDown className={open ? "sidebar-group-chevron open" : "sidebar-group-chevron"} size={16} />
      </button>
      {open && <div className="sidebar-submenu">{children}</div>}
    </div>
  );
}

function NavButton({ active, icon, label, onClick }: { active: boolean; icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button className={active ? "active" : ""} onClick={onClick} title={label} type="button">
      {icon} <span>{label}</span>
    </button>
  );
}

function FormPanel({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-title">
        {icon}
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function ListPanel({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-title">
        {icon}
        <h2>{title}</h2>
      </div>
      <div className="list-stack">{children}</div>
    </section>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <section className="panel empty-state">
      <h2>{title}</h2>
      <p>{text}</p>
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="empty">{text}</p>;
}

function EditModal({
  cursos,
  disciplinas,
  editing,
  onClose,
  onSave,
  professores,
  periodosLetivos,
  tiposAtividade,
  turmas,
}: {
  cursos: Curso[];
  disciplinas: Disciplina[];
  editing: Exclude<EditingState, null>;
  onClose: () => void;
  onSave: (path: string, payload: Record<string, unknown>) => void;
  professores: Professor[];
  periodosLetivos: string[];
  tiposAtividade: TipoAtividade[];
  turmas: Turma[];
}) {
  const title = {
    professor: "Editar professor",
    disciplina: "Editar disciplina",
    turma: "Editar turma",
    atribuicao: "Editar carga horaria",
    atividade: "Editar atividade",
  }[editing.type];

  return (
    <div className="modal-backdrop">
      <section className="modal">
        <div className="modal-header">
          <div>
            <h2>{title}</h2>
            <p>Atualize os dados e salve para aplicar no sistema.</p>
          </div>
          <button className="secondary icon-button" onClick={onClose} type="button">X</button>
        </div>

        {editing.type === "professor" && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              onSave(`professores/${editing.item.id}`, {
                nome: data.get("nome"),
                tipo: data.get("tipo"),
                observacoes: data.get("observacoes") || null,
              });
            }}
          >
            <input defaultValue={editing.item.nome} name="nome" required />
            <select defaultValue={editing.item.tipo} name="tipo">
              <option value="base_tecnica">Base tecnica / horista</option>
              <option value="base_comum">Base comum</option>
            </select>
            <input defaultValue={editing.item.observacoes ?? ""} name="observacoes" placeholder="Observacoes" />
            <ModalActions onClose={onClose} />
          </form>
        )}

        {editing.type === "disciplina" && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              onSave(`disciplinas/${editing.item.id}`, {
                nome: data.get("nome"),
                base_curricular: data.get("base_curricular"),
              });
            }}
          >
            <input defaultValue={editing.item.nome} name="nome" required />
            <select defaultValue={editing.item.base_curricular} name="base_curricular">
              <option value="tecnica">Base tecnica</option>
              <option value="comum">Base comum</option>
            </select>
            <ModalActions onClose={onClose} />
          </form>
        )}

        {editing.type === "turma" && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const semestre = data.get("semestre_estagio");
              onSave(`turmas/${editing.item.id}`, {
                ano: Number(data.get("ano")),
                nome: data.get("nome"),
                curso_id: Number(data.get("curso_id")),
                semestre_estagio: semestre ? Number(semestre) : null,
                turno_estagio: data.get("turno_estagio") || null,
              });
            }}
          >
            <div className="inline-fields">
              <select defaultValue={editing.item.ano} name="ano">
                <option value="1">1o ano</option>
                <option value="2">2o ano</option>
                <option value="3">3o ano</option>
              </select>
              <select defaultValue={editing.item.curso_id} name="curso_id">
                {cursos.map((curso) => (
                  <option key={curso.id} value={curso.id}>{curso.sigla} - {curso.nome}</option>
                ))}
              </select>
            </div>
            <input defaultValue={editing.item.nome} name="nome" required />
            <div className="inline-fields">
              <select defaultValue={editing.item.semestre_estagio ?? ""} name="semestre_estagio">
                <option value="">Sem estagio</option>
                <option value="1">Estagio no 1o semestre</option>
                <option value="2">Estagio no 2o semestre</option>
              </select>
              <select defaultValue={editing.item.turno_estagio ?? ""} name="turno_estagio">
                <option value="">Turno</option>
                <option value="manha">Manha</option>
                <option value="tarde">Tarde</option>
                <option value="noite">Noite</option>
              </select>
            </div>
            <ModalActions onClose={onClose} />
          </form>
        )}

        {editing.type === "atribuicao" && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const periodoLetivo = String(data.get("periodo_letivo"));
              onSave(`atribuicoes/${editing.item.id}`, {
                professor_id: Number(data.get("professor_id")),
                disciplina_id: Number(data.get("disciplina_id")),
                turma_id: Number(data.get("turma_id")),
                aulas_semanais: Number(data.get("aulas_semanais")),
                periodo_letivo: periodoLetivo,
                semestre: Number(semestreDoPeriodo(periodoLetivo)),
                prefere_aula_dupla: data.get("prefere_aula_dupla") === "on",
                observacoes: data.get("observacoes") || null,
              });
            }}
          >
            <select defaultValue={editing.item.professor_id} name="professor_id">
              {professores.map((professor) => (
                <option key={professor.id} value={professor.id}>{labelProfessor(professor)}</option>
              ))}
            </select>
            <select defaultValue={editing.item.disciplina_id} name="disciplina_id">
              {disciplinas.map((disciplina) => (
                <option key={disciplina.id} value={disciplina.id}>{disciplina.nome}</option>
              ))}
            </select>
            <select defaultValue={editing.item.turma_id} name="turma_id">
              {turmas.map((turma) => (
                <option key={turma.id} value={turma.id}>{turma.ano}{turma.curso_sigla} - {turma.nome}</option>
              ))}
            </select>
            <div className="inline-fields">
              <input defaultValue={editing.item.aulas_semanais} min="1" name="aulas_semanais" required type="number" />
              <select defaultValue={periodoDaEntidade(editing.item)} name="periodo_letivo">
                {periodosLetivos.map((periodo) => (
                  <option key={periodo} value={periodo}>Periodo {periodo}</option>
                ))}
              </select>
            </div>
            <label className="checkbox-line">
              <input defaultChecked={editing.item.prefere_aula_dupla} name="prefere_aula_dupla" type="checkbox" />
              Preferir aula dupla
            </label>
            <input defaultValue={editing.item.observacoes ?? ""} name="observacoes" placeholder="Observacoes" />
            <ModalActions onClose={onClose} />
          </form>
        )}

        {editing.type === "atividade" && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              const periodoLetivo = String(data.get("periodo_letivo"));
              onSave(`atividades/${editing.item.id}`, {
                professor_id: Number(data.get("professor_id")),
                tipo: data.get("tipo"),
                aulas_semanais: Number(data.get("aulas_semanais")),
                periodo_letivo: periodoLetivo,
                semestre: Number(semestreDoPeriodo(periodoLetivo)),
                observacoes: data.get("observacoes") || null,
              });
            }}
          >
            <select defaultValue={editing.item.professor_id} name="professor_id">
              {professores.map((professor) => (
                <option key={professor.id} value={professor.id}>{professor.nome}</option>
              ))}
            </select>
            <select defaultValue={editing.item.tipo} name="tipo">
              {tiposAtividade
                .filter((tipo) => tipo.ativo || tipo.codigo === editing.item.tipo)
                .map((tipo) => (
                <option key={tipo.id} value={tipo.codigo}>{tipo.nome}{tipo.ativo ? "" : " (inativo)"}</option>
              ))}
            </select>
            <div className="inline-fields">
              <input defaultValue={editing.item.aulas_semanais} min="1" name="aulas_semanais" required type="number" />
              <select defaultValue={periodoDaEntidade(editing.item)} name="periodo_letivo">
                {periodosLetivos.map((periodo) => (
                  <option key={periodo} value={periodo}>Periodo {periodo}</option>
                ))}
              </select>
            </div>
            <input defaultValue={editing.item.observacoes ?? ""} name="observacoes" placeholder="Observacoes" />
            <ModalActions onClose={onClose} />
          </form>
        )}
      </section>
    </div>
  );
}

function ModalActions({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-actions">
      <button className="secondary" onClick={onClose} type="button">Cancelar</button>
      <button className="primary" type="submit">Salvar alteracoes</button>
    </div>
  );
}

function TurmaRow({ turma }: { turma: Turma }) {
  return (
    <div className="list-row">
      <div>
        <strong>{turma.ano}{turma.curso_sigla} - {turma.nome}</strong>
        <span>{turma.curso_nome}</span>
      </div>
      <b>{turma.semestre_estagio ? `Estagio S${turma.semestre_estagio}` : "Regular"}</b>
    </div>
  );
}

function labelTipoProfessor(tipo: string) {
  return tipo === "base_tecnica" ? "Base tecnica / horista" : "Base comum";
}

function labelProfessor(professor: Professor) {
  return professor.nome.trim().toUpperCase() === "A DEFINIR" ? "Base tecnica" : professor.nome;
}

function labelBase(base: string) {
  return base === "tecnica" ? "Base tecnica" : "Base comum";
}

function labelTipoAtividade(tipo: string, tiposAtividade: TipoAtividade[] = []) {
  return tiposAtividade.find((item) => item.codigo === tipo)?.nome
    ?? tiposAtividadeLegado.find((item) => item.value === tipo)?.label
    ?? tipo;
}

function codigosPeriodosLetivos(periodos: PeriodoLetivo[]) {
  const codigos = periodos
    .slice()
    .sort((a, b) => {
      if (a.ativo !== b.ativo) return a.ativo ? -1 : 1;
      return b.codigo.localeCompare(a.codigo);
    })
    .map((periodo) => periodo.codigo);
  return codigos.length > 0 ? codigos : PERIODOS_LETIVOS_FALLBACK;
}

function periodoLetivoPadrao(periodosLetivos: string[] = []) {
  const hoje = new Date();
  const ano = hoje.getFullYear();
  const semestre = hoje.getMonth() < 6 ? "1" : "2";
  const periodoAtual = `${ano}.${semestre}`;
  if (periodosLetivos.length > 0) return periodosLetivos[0];
  return PERIODOS_LETIVOS_FALLBACK.includes(periodoAtual) ? periodoAtual : PERIODOS_LETIVOS_FALLBACK[0];
}

function semestreDoPeriodo(periodoLetivo: string) {
  return periodoLetivo.endsWith(".2") ? "2" : "1";
}

function periodoDaEntidade(item: { periodo_letivo?: string | null; semestre: number }) {
  return item.periodo_letivo || `2026.${item.semestre}`;
}

function professorIndefinido(atribuicao: Atribuicao) {
  return atribuicao.professor_nome.trim().toUpperCase() === "A DEFINIR";
}

function labelProfessorAtribuicao(atribuicao: Atribuicao, turmaNome?: string) {
  if (!professorIndefinido(atribuicao)) return atribuicao.professor_nome;
  const curso = cursoDaTurma(turmaNome ?? atribuicao.turma_nome);
  return curso ? `Base tecnica - ${curso}` : "Base tecnica";
}

function cursoDaTurma(turmaNome?: string | null) {
  const texto = (turmaNome ?? "").toLowerCase();
  if (texto.includes("enfermagem")) return "Enfermagem";
  if (texto.includes("informatica") || texto.includes("informática")) return "Informatica";
  if (texto.includes("redes")) return "Redes";
  if (texto.includes("regencia") || texto.includes("regência")) return "Regencia";
  return "";
}

function labelTurno(turno?: string | null) {
  if (turno === "manha") return "Manha";
  if (turno === "tarde") return "Tarde";
  if (turno === "noite") return "Noite";
  return "Turno";
}

function labelStatusMatriz(status: VersaoMatriz["status"]) {
  if (status === "ativa") return "Ativa";
  if (status === "arquivada") return "Arquivada";
  return "Rascunho";
}

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(value));
}

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

function turmaEmEstagio(turma: Turma, semestre: string, periodo: number) {
  if (!turma.semestre_estagio || String(turma.semestre_estagio) !== semestre || !turma.turno_estagio) {
    return false;
  }
  return (PERIODOS_POR_TURNO[turma.turno_estagio] ?? []).includes(periodo);
}

function viewTitle(view: View) {
  const titles: Record<View, string> = {
    cadastros: "Cadastros",
    cursos: "Cursos",
    matriz: "Matrizes curriculares",
    cargas: "Cargas horarias",
    periodos: "Periodos letivos",
    professores: "Visao por professor",
    disciplinas: "Visao por disciplina",
    turmas: "Visao por turma",
    atividades: "Atividades fora de sala",
    grade: "Montagem geral",
    por_turma: "Visualizacao por turma",
    backups: "Backups",
    usuarios: "Usuarios",
  };
  return titles[view];
}

function viewDescription(view: View) {
  const descriptions: Record<View, string> = {
    cadastros: "Registre professores, turmas e disciplinas usadas na organizacao escolar.",
    cursos: "Cadastre os cursos usados pelas turmas e pelas versoes de matriz curricular.",
    matriz: "Organize versoes completas por curso antes de definir as turmas de cada periodo.",
    cargas: "Vincule professores as disciplinas ofertadas em cada turma e periodo letivo.",
    periodos: "Cadastre e ative os recortes como 2026.1, 2026.2 e proximos semestres.",
    professores: "Acompanhe carga total, turmas atendidas e componentes de cada professor.",
    disciplinas: "Veja onde cada disciplina aparece e quantas aulas semanais ja foram atribuidas.",
    turmas: "Conferencie a carga semanal de cada turma antes da montagem da grade.",
    atividades: "Cadastre planejamento, PCA, PPDT, PPC, folgas e outras cargas fora de sala.",
    grade: "Monte o horario geral da escola, fixe aulas e gere o restante.",
    por_turma: "Visualize uma turma especifica para conferencia, impressao ou envio aos lideres.",
    backups: "Gere e baixe copias do banco antes de mudancas importantes.",
    usuarios: "Crie usuarios, defina administradores e bloqueie acessos quando necessario.",
  };
  return descriptions[view];
}

function slotKey(dia: string, periodo: number) {
  return `${dia}-${periodo}`;
}

function chaveOcupacao(professorId: number, dia: string, periodo: number) {
  return `${professorId}-${dia}-${periodo}`;
}

function generalSlotKey(turmaId: number, dia: string, periodo: number) {
  return `${turmaId}-${dia}-${periodo}`;
}

function detectarConflitos(grade: Record<string, Atribuicao>) {
  const porProfessorHorario = Object.entries(grade).reduce<Record<string, string[]>>((mapa, [key, atribuicao]) => {
    if (professorIndefinido(atribuicao)) return mapa;
    const [, dia, periodo] = key.split("-");
    const chave = `${atribuicao.professor_id}-${dia}-${periodo}`;
    mapa[chave] = [...(mapa[chave] ?? []), `${atribuicao.professor_nome} em ${dia} ${periodo}a aula`];
    return mapa;
  }, {});

  return Object.values(porProfessorHorario)
    .filter((itens) => itens.length > 1)
    .map((itens) => `Choque: ${itens[0]} aparece em ${itens.length} turmas.`);
}

function exportarGradeCsv(grade: Record<string, Atribuicao>, turmas: Turma[], periodoLetivo: string) {
  const linhas = [["Periodo letivo", "Dia", "Aula", "Turma", "Disciplina", "Professor", "Fixa/Gerada"]];
  for (const dia of DIAS_SEMANA) {
    for (const periodo of PERIODOS) {
      for (const turma of turmas) {
        const atribuicao = grade[generalSlotKey(turma.id, dia, periodo)];
        if (atribuicao) {
          linhas.push([
            periodoLetivo,
            dia,
            String(periodo),
            `${turma.ano}${turma.curso_sigla} - ${turma.nome}`,
            atribuicao.disciplina_nome,
            labelProfessorAtribuicao(atribuicao),
            "alocada",
          ]);
        }
      }
    }
  }
  const csv = linhas.map((linha) => linha.map((valor) => `"${valor.replace(/"/g, '""')}"`).join(";")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `horario-${periodoLetivo}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function gerarSemanaDaTurma(turmaId: number, periodoLetivo: string, atribuicoes: Atribuicao[]) {
  const cargas = atribuicoes.filter((item) => item.turma_id === turmaId && periodoDaEntidade(item) === periodoLetivo);
  const fila = cargas.flatMap((atribuicao) => Array.from({ length: atribuicao.aulas_semanais }, () => atribuicao));
  const grade: Record<string, Atribuicao> = {};
  let index = 0;

  for (const periodo of PERIODOS) {
    for (const dia of DIAS_SEMANA) {
      const atribuicao = fila[index];
      if (!atribuicao) return grade;
      grade[slotKey(dia, periodo)] = atribuicao;
      index += 1;
    }
  }

  return grade;
}

export default App;

