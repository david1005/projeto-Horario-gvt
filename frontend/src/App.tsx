import { ReactNode, useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  BookOpen,
  CalendarDays,
  DatabaseBackup,
  Download,
  GraduationCap,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserRound,
  UserCog,
  UsersRound,
  WandSparkles,
  LogOut,
  ClipboardList,
} from "lucide-react";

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
const tiposAtividade = [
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

type View = "cadastros" | "matriz" | "periodos" | "professores" | "disciplinas" | "turmas" | "atividades" | "grade" | "por_turma" | "backups" | "usuarios";

type Curso = {
  id: number;
  nome: string;
  sigla: string;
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
  curso_id: number;
  curso_nome: string;
  curso_sigla: string;
  ano: number;
  semestre: number;
  disciplina_id: number;
  disciplina_nome: string;
  base_curricular: string;
  aulas_semanais: number;
  versao: string;
  observacoes?: string | null;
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

function fetchComTokenLocal(url: string, options?: RequestInit) {
  const token = localStorage.getItem("token");
  const headers: Record<string, string> = {
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return fetch(url, { ...options, headers });
}

function App() {
  const [autenticado, setAutenticado] = useState(!!localStorage.getItem("token"));
  const [usuarioAtual, setUsuarioAtual] = useState<{ nome: string; perfil: string } | null>(null);
  const [view, setView] = useState<View>("cadastros");
  const [sidebarRecolhida, setSidebarRecolhida] = useState(localStorage.getItem("sidebar_recolhida") === "true");
  const [cursos, setCursos] = useState<Curso[]>([]);
  const [periodosLetivos, setPeriodosLetivos] = useState<PeriodoLetivo[]>([]);
  const [professores, setProfessores] = useState<Professor[]>([]);
  const [disciplinas, setDisciplinas] = useState<Disciplina[]>([]);
  const [matrizCurricular, setMatrizCurricular] = useState<MatrizCurricularItem[]>([]);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [atribuicoes, setAtribuicoes] = useState<Atribuicao[]>([]);
  const [atividades, setAtividades] = useState<AtividadeForaSala[]>([]);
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

  function fazerLogout() {
    localStorage.removeItem("token");
    localStorage.removeItem("usuario_nome");
    localStorage.removeItem("usuario_perfil");
    setAutenticado(false);
    setUsuarioAtual(null);
  }

  function alternarSidebar() {
    setSidebarRecolhida((atual) => {
      localStorage.setItem("sidebar_recolhida", String(!atual));
      return !atual;
    });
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

  function fetchComToken(url: string, options?: RequestInit) {
    const token = localStorage.getItem("token");
    const headers: Record<string, string> = {
      ...(options?.headers as Record<string, string> | undefined),
    };
    
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    
    return fetch(url, { ...options, headers });
  }

  async function loadData() {
    setLoading(true);
    try {
      const [cursosRes, periodosRes, professoresRes, disciplinasRes, matrizRes, turmasRes, atribuicoesRes, atividadesRes, horariosRes] = await Promise.all([
        fetch(`${API_URL}/cursos`),
        fetch(`${API_URL}/periodos-letivos`),
        fetch(`${API_URL}/professores`),
        fetch(`${API_URL}/disciplinas`),
        fetch(`${API_URL}/matriz-curricular`),
        fetch(`${API_URL}/turmas`),
        fetch(`${API_URL}/atribuicoes`),
        fetch(`${API_URL}/atividades`),
        fetch(`${API_URL}/horarios`),
      ]);

      if (![cursosRes, periodosRes, professoresRes, disciplinasRes, matrizRes, turmasRes, atribuicoesRes, atividadesRes, horariosRes].every((res) => res.ok)) {
        throw new Error("Nao foi possivel carregar todos os cadastros.");
      }

      setCursos(await cursosRes.json());
      setPeriodosLetivos(await periodosRes.json());
      setProfessores(await professoresRes.json());
      setDisciplinas(await disciplinasRes.json());
      setMatrizCurricular(await matrizRes.json());
      setTurmas(await turmasRes.json());
      setAtribuicoes(await atribuicoesRes.json());
      setAtividades(await atividadesRes.json());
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
      const response = await fetch(`${API_URL}/${path}`, {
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
      const response = await fetch(`${API_URL}/${path}`, {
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
      const response = await fetch(`${API_URL}/${path}`, { method: "DELETE" });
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
          <NavButton active={view === "cadastros"} icon={<CalendarDays size={18} />} label="Cadastros" onClick={() => setView("cadastros")} />
          <NavButton active={view === "periodos"} icon={<CalendarDays size={18} />} label="Periodos" onClick={() => setView("periodos")} />
          <NavButton active={view === "grade"} icon={<WandSparkles size={18} />} label="Grade" onClick={() => setView("grade")} />
          <NavButton active={view === "professores"} icon={<UserRound size={18} />} label="Professores" onClick={() => setView("professores")} />
          <NavButton active={view === "disciplinas"} icon={<GraduationCap size={18} />} label="Disciplinas" onClick={() => setView("disciplinas")} />
          <NavButton active={view === "turmas"} icon={<UsersRound size={18} />} label="Turmas" onClick={() => setView("turmas")} />
          <NavButton active={view === "atividades"} icon={<ClipboardList size={18} />} label="Atividades" onClick={() => setView("atividades")} />
          <NavButton active={view === "por_turma"} icon={<CalendarDays size={18} />} label="Por turma" onClick={() => setView("por_turma")} />
          <NavButton active={view === "backups"} icon={<DatabaseBackup size={18} />} label="Backups" onClick={() => setView("backups")} />
          {usuarioAtual?.perfil === "admin" && (
            <NavButton active={view === "usuarios"} icon={<UserCog size={18} />} label="Usuarios" onClick={() => setView("usuarios")} />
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
            matrizCurricular={matrizCurricular}
            periodosLetivos={periodosDisponiveis}
            turmas={turmas}
            atribuicoes={atribuicoes}
            cargaPorProfessor={cargaPorProfessor}
            onDelete={deleteJson}
            onEdit={setEditing}
            onSubmit={submitJson}
            onUpdate={updateJson}
          />
        )}

        {view === "professores" && (
          <ProfessoresView professores={professores} atribuicoes={atribuicoes} cargaPorProfessor={cargaPorProfessor} />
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
          <DisciplinasView disciplinas={disciplinas} atribuicoes={atribuicoes} />
        )}

        {view === "turmas" && (
          <TurmasView turmas={turmas} atribuicoes={atribuicoes} />
        )}

        {view === "atividades" && (
          <AtividadesView
            atividades={atividades}
            periodosLetivos={periodosDisponiveis}
            professores={professores}
            onDelete={deleteJson}
            onEdit={setEditing}
            onSubmit={submitJson}
          />
        )}

        {view === "grade" && (
          <GradeView turmas={turmas} atribuicoes={atribuicoes} horarios={horarios} onHorariosChanged={loadData} periodosLetivos={periodosDisponiveis} />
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
  periodosLetivos,
  professores,
  disciplinas,
  matrizCurricular,
  turmas,
  atribuicoes,
  cargaPorProfessor,
  onDelete,
  onEdit,
  onSubmit,
  onUpdate,
}: {
  cursos: Curso[];
  periodosLetivos: string[];
  professores: Professor[];
  disciplinas: Disciplina[];
  matrizCurricular: MatrizCurricularItem[];
  turmas: Turma[];
  atribuicoes: Atribuicao[];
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
        <AtribuicaoForm
          professores={professores}
          disciplinas={disciplinas}
          matrizCurricular={matrizCurricular}
          periodosLetivos={periodosLetivos}
          turmas={turmas}
          onSubmit={onSubmit}
        />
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

      <AtribuicoesTable atribuicoes={atribuicoes} onDelete={onDelete} onEdit={onEdit} periodosLetivos={periodosLetivos} />
    </>
  );
}

function ProfessoresView({
  professores,
  atribuicoes,
  cargaPorProfessor,
}: {
  professores: Professor[];
  atribuicoes: Atribuicao[];
  cargaPorProfessor: Record<number, number>;
}) {
  const [query, setQuery] = useState("");
  const [tipo, setTipo] = useState("todos");
  const [carga, setCarga] = useState("todos");

  if (professores.length === 0) {
    return <EmptyState title="Nenhum professor cadastrado" text="Cadastre professores primeiro para analisar cargas e turmas vinculadas." />;
  }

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
      <section className="filter-panel">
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
    </>
  );
}

function DisciplinasView({ disciplinas, atribuicoes }: { disciplinas: Disciplina[]; atribuicoes: Atribuicao[] }) {
  if (disciplinas.length === 0) {
    return <EmptyState title="Nenhuma disciplina cadastrada" text="Cadastre disciplinas para enxergar onde cada componente aparece." />;
  }

  return (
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
  const [loading, setLoading] = useState(false);

  async function carregarBackups() {
    setLoading(true);
    try {
      const response = await fetch(BACKUP_API_URL);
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
      const response = await fetch(BACKUP_API_URL, { method: "POST" });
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

  return (
    <>
      <section className="panel backup-panel">
        <div className="panel-title">
          <DatabaseBackup size={18} />
          <h2>Backup dos dados</h2>
        </div>
        <p className="panel-note">
          Gere uma copia completa do banco antes de mudar regras, importar matrizes ou fazer grandes alteracoes.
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
                    <a className="mini-button download-link" href={`${BACKUP_API_URL}/${encodeURIComponent(backup.nome)}`}>
                      Baixar
                    </a>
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
    const response = await fetch(`${API_URL}/periodos-letivos/${periodo.id}/ativar`, { method: "POST" });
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
      const response = await fetch(`${API_URL}/periodos-letivos/aproveitar`, {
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

function MatrizCurricularView({
  cursos,
  disciplinas,
  matrizCurricular,
  onDelete,
  onSubmit,
}: {
  cursos: Curso[];
  disciplinas: Disciplina[];
  matrizCurricular: MatrizCurricularItem[];
  onDelete: DeleteHandler;
  onSubmit: SubmitHandler;
}) {
  const [cursoFiltro, setCursoFiltro] = useState("todos");
  const [anoFiltro, setAnoFiltro] = useState("todos");
  const [semestreFiltro, setSemestreFiltro] = useState("todos");
  const [versaoFiltro, setVersaoFiltro] = useState("todos");
  const [query, setQuery] = useState("");
  const [disciplinaBusca, setDisciplinaBusca] = useState("");
  const [disciplinaBaseFiltro, setDisciplinaBaseFiltro] = useState("todas");
  const [disciplinasSelecionadas, setDisciplinasSelecionadas] = useState<number[]>([]);
  const [aulasPadrao, setAulasPadrao] = useState("2");
  const [aulasPorDisciplina, setAulasPorDisciplina] = useState<Record<number, string>>({});

  const versoes = Array.from(new Set(matrizCurricular.map((item) => item.versao))).sort();
  const disciplinasOrdenadas = [...disciplinas].sort((a, b) => a.nome.localeCompare(b.nome));
  const disciplinasVisiveis = disciplinasOrdenadas.filter((disciplina) => {
    const matchBusca = [disciplina.nome, labelBase(disciplina.base_curricular)]
      .join(" ")
      .toLowerCase()
      .includes(disciplinaBusca.trim().toLowerCase());
    const matchBase =
      disciplinaBaseFiltro === "todas" || disciplina.base_curricular === disciplinaBaseFiltro;
    return matchBusca && matchBase;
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
      (cursoFiltro === "todos" || String(item.curso_id) === cursoFiltro) &&
      (anoFiltro === "todos" || String(item.ano) === anoFiltro) &&
      (semestreFiltro === "todos" || String(item.semestre) === semestreFiltro) &&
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
        <FormPanel title="Item da matriz" icon={<ClipboardList size={18} />}>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const data = new FormData(form);
              if (disciplinasSelecionadas.length === 0) {
                window.alert("Marque pelo menos uma disciplina para cadastrar na matriz.");
                return;
              }
              await onSubmit("matriz-curricular/lote", form, {
                curso_id: Number(data.get("curso_id")),
                ano: Number(data.get("ano")),
                semestre: Number(data.get("semestre")),
                versao: data.get("versao") || "Nova",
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
              <select name="curso_id" required defaultValue="">
                <option value="" disabled>Curso</option>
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
              <select name="semestre" defaultValue="1">
                <option value="1">1o semestre</option>
                <option value="2">2o semestre</option>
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
                  aria-label="Buscar disciplina para matriz"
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
            <input name="versao" placeholder="Versao da matriz, ex: Nova 2026 ou Antiga" defaultValue="Nova 2026" />
            <input name="observacoes" placeholder="Observacoes ou substituicoes da escola" />
            <button className="primary" type="submit"><Plus size={16} /> Salvar na matriz</button>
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
            <span>{versoes.length || 1} versao(oes) de matriz</span>
          </div>
        </section>
      </section>

      <section className="table-filter-panel panel matrix-filter-panel">
        <div className="search-field">
          <Search size={18} />
          <input
            aria-label="Buscar matriz curricular"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar disciplina, curso, base ou observacao"
            value={query}
          />
        </div>
        <select aria-label="Filtrar curso" onChange={(event) => setCursoFiltro(event.target.value)} value={cursoFiltro}>
          <option value="todos">Todos os cursos</option>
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
        <select aria-label="Filtrar semestre" onChange={(event) => setSemestreFiltro(event.target.value)} value={semestreFiltro}>
          <option value="todos">Todos os semestres</option>
          <option value="1">1o semestre</option>
          <option value="2">2o semestre</option>
        </select>
        <select aria-label="Filtrar versao" onChange={(event) => setVersaoFiltro(event.target.value)} value={versaoFiltro}>
          <option value="todos">Todas as versoes</option>
          {versoes.map((versao) => (
            <option key={versao} value={versao}>{versao}</option>
          ))}
        </select>
        <span className="filter-count">{itensFiltrados.length} de {matrizCurricular.length}</span>
      </section>

      <section className="panel wide-panel">
        <div className="panel-title">
          <ClipboardList size={18} />
          <h2>Componentes da matriz</h2>
        </div>
        {matrizCurricular.length === 0 ? (
          <Empty text="Cadastre os componentes da matriz curricular para usar como base das cargas." />
        ) : itensFiltrados.length === 0 ? (
          <Empty text="Nenhum componente encontrado com esses filtros." />
        ) : (
          <div className="table-scroll">
            <div className="matrix-table">
              <div className="matrix-table-head">
                <span>Curso</span>
                <span>Ano</span>
                <span>Semestre</span>
                <span>Disciplina</span>
                <span>Base</span>
                <span>Aulas</span>
                <span>Versao</span>
                <span>Acoes</span>
              </div>
              {itensFiltrados.map((item) => (
                <div className="matrix-table-row" key={item.id}>
                  <span>{item.curso_sigla} - {item.curso_nome}</span>
                  <span>{item.ano}o</span>
                  <span>{item.semestre}o</span>
                  <span>{item.disciplina_nome}</span>
                  <span>{labelBase(item.base_curricular)}</span>
                  <span>{item.aulas_semanais}</span>
                  <span>{item.versao}</span>
                  <span>
                    <button className="mini-button danger" onClick={() => onDelete(`matriz-curricular/${item.id}`)} type="button">
                      Excluir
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

function AtividadesView({
  atividades,
  periodosLetivos,
  professores,
  onDelete,
  onEdit,
  onSubmit,
}: {
  atividades: AtividadeForaSala[];
  periodosLetivos: string[];
  professores: Professor[];
  onDelete: DeleteHandler;
  onEdit: (editing: EditingState) => void;
  onSubmit: SubmitHandler;
}) {
  const [periodoLetivo, setPeriodoLetivo] = useState(periodoLetivoPadrao(periodosLetivos));
  const semestre = semestreDoPeriodo(periodoLetivo);
  const totalPorProfessor = atividades.reduce<Record<number, number>>((mapa, atividade) => {
    mapa[atividade.professor_id] = (mapa[atividade.professor_id] ?? 0) + atividade.aulas_semanais;
    return mapa;
  }, {});

  return (
    <>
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
            <select name="tipo" required defaultValue="planejamento_individual">
              {tiposAtividade.map((tipo) => (
                <option key={tipo.value} value={tipo.value}>{tipo.label}</option>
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
            <button className="primary" type="submit"><Plus size={16} /> Salvar atividade</button>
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
                <span>{labelTipoAtividade(atividade.tipo)}</span>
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
    </>
  );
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
            const response = await fetch(`${API_URL}/horarios-pdf/turma`, {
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
  turmas,
  atribuicoes,
  horarios,
  onHorariosChanged,
  periodosLetivos,
}: {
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
  const semestre = semestreDoPeriodo(periodoLetivo);
  const horariosDoPeriodo = horarios.filter((horario) => periodoDaEntidade(horario) === periodoLetivo);
  const diaAtual = DIAS_SEMANA[diaIndex];
  const turmasOrdenadas = [...turmas].sort((a, b) => {
    if (a.ano !== b.ano) return a.ano - b.ano;
    return a.curso_sigla.localeCompare(b.curso_sigla);
  });
  const turmaNomePorId = new Map(turmas.map((turma) => [turma.id, `${turma.ano}${turma.curso_sigla} - ${turma.nome}`]));
  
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
  const validacoes = validarGrade(grade, atribuicoes, periodoLetivo);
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
    const proximaGrade: Record<string, Atribuicao> = Object.fromEntries(Object.entries(grade).filter(([key]) => fixas.includes(key)));
    let pendentes = 0;

    for (const turma of turmasOrdenadas) {
      const fixasDaTurma = Object.entries(proximaGrade).filter(([key]) => key.startsWith(`${turma.id}-`));
      const fixasPorAtribuicao = fixasDaTurma.reduce<Record<number, number>>((total, [, atribuicao]) => {
        total[atribuicao.id] = (total[atribuicao.id] ?? 0) + 1;
        return total;
      }, {});
      const pendencias = atribuicoes
        .filter((item) => item.turma_id === turma.id && periodoDaEntidade(item) === periodoLetivo)
        .map((atribuicao) => ({
          atribuicao,
          restantes: Math.max(atribuicao.aulas_semanais - (fixasPorAtribuicao[atribuicao.id] ?? 0), 0),
        }))
        .filter((item) => item.restantes > 0);

      const podeAlocar = (atribuicao: Atribuicao, dia: string, periodo: number) => {
        const key = generalSlotKey(turma.id, dia, periodo);
        return (
          !proximaGrade[key] &&
          !turmaEmEstagio(turma, semestre, periodo) &&
          !professorOcupado(proximaGrade, atribuicao, dia, periodo, key)
        );
      };

      const alocarSimples = (atribuicao: Atribuicao) => {
        for (const periodo of PERIODOS) {
          for (const dia of DIAS_SEMANA) {
            if (!podeAlocar(atribuicao, dia, periodo)) continue;
            proximaGrade[generalSlotKey(turma.id, dia, periodo)] = atribuicao;
            return true;
          }
        }
        return false;
      };

      const alocarDupla = (atribuicao: Atribuicao) => {
        for (const dia of DIAS_SEMANA) {
          for (const periodo of PERIODOS) {
            const proximoPeriodo = periodo + 1;
            if (!PERIODOS.includes(proximoPeriodo)) continue;
            if (!podeAlocar(atribuicao, dia, periodo) || !podeAlocar(atribuicao, dia, proximoPeriodo)) continue;
            proximaGrade[generalSlotKey(turma.id, dia, periodo)] = atribuicao;
            proximaGrade[generalSlotKey(turma.id, dia, proximoPeriodo)] = atribuicao;
            return true;
          }
        }
        return false;
      };

      for (const item of pendencias.filter((pendencia) => pendencia.atribuicao.prefere_aula_dupla)) {
        while (item.restantes >= 2 && alocarDupla(item.atribuicao)) {
          item.restantes -= 2;
        }
      }

      for (const item of pendencias) {
        while (item.restantes > 0 && alocarSimples(item.atribuicao)) {
          item.restantes -= 1;
        }
      }

      pendentes += pendencias.reduce((total, item) => total + item.restantes, 0);
    }

    setGrade(proximaGrade);
    setMensagemGrade(pendentes > 0
      ? `Sugestao gerada sem choque simples de professor. Ficaram ${pendentes} aulas sem encaixe.`
      : "Sugestao gerada sem choque simples de professor e preservando as aulas fixas.");
  }

  function fixarAula(atribuicao: Atribuicao) {
    if (!celulaSelecionada) return;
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

    const response = await fetch(path, {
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
      setMensagemGrade("Nao foi possivel salvar o horario.");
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
    const response = await fetch(`${API_URL}/horarios-pdf`, {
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
    const response = await fetch(`${API_URL}/horarios-pdf/${tipo}`, {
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

    const response = await fetch(`${API_URL}/horarios/${horarioSelecionadoId}`, { method: "DELETE" });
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
        <select aria-label="Selecionar periodo letivo" onChange={(event) => setPeriodoLetivo(event.target.value)} value={periodoLetivo}>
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
        <button className="primary" onClick={gerarSugestaoGeral} type="button">
          <WandSparkles size={16} /> Gerar restante
        </button>
        <button className="secondary" disabled={Object.keys(grade).length === 0} onClick={salvarHorario} type="button">
          {salvarLabel}
        </button>
        <button className="secondary" onClick={() => {
          setHorarioSelecionadoId("");
          setNomeHorario("");
          setStatusHorario("rascunho");
          setObservacoesHorario("");
          setGrade({});
          setFixas([]);
          setMensagemGrade("✨ Novo horario iniciado. Digite um nome unico e comece a montar a grade.");
        }} type="button">
          <Plus size={16} /> Novo horario
        </button>
        <button className="secondary" onClick={() => {
          setGrade({});
          setFixas([]);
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
          <span>{validacoes.length} validacoes de carga pendentes.</span>
          <span>{turmasEmEstagio.length} turmas com estagio bloqueado neste semestre.</span>
        </div>
        {[...conflitos, ...validacoes].length > 0 && (
          <div className="conflict-list">
            {[...conflitos, ...validacoes].map((validacao) => (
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
                  return (
                    <button
                      className={ocupacao ? "assignment-menu-item blocked" : "assignment-menu-item"}
                      disabled={!!ocupacao}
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
  const [aulasSemana, setAulasSemana] = useState("2");
  const [periodoLetivoSelecionado, setPeriodoLetivoSelecionado] = useState(periodoLetivoPadrao(periodosLetivos));
  const [turmasSelecionadas, setTurmasSelecionadas] = useState<number[]>([]);
  const [aulasPorTurma, setAulasPorTurma] = useState<Record<number, string>>({});
  const semestreSelecionado = semestreDoPeriodo(periodoLetivoSelecionado);

  const turmasOrdenadas = [...turmas].sort((a, b) => {
    if (a.ano !== b.ano) return a.ano - b.ano;
    return a.curso_sigla.localeCompare(b.curso_sigla);
  });

  function toggleTurma(turmaId: number) {
    setTurmasSelecionadas((atuais) =>
      atuais.includes(turmaId) ? atuais.filter((id) => id !== turmaId) : [...atuais, turmaId]
    );
  }

  function aulasDaTurma(turmaId: number) {
    return aulasPorTurma[turmaId] ?? String(cargaDaMatriz(turmaId)?.aulas_semanais ?? aulasSemana);
  }

  function cargaDaMatriz(turmaId: number | string) {
    const turma = turmas.find((item) => item.id === Number(turmaId));
    if (!turma || !disciplinaSelecionada) return null;
    return matrizCurricular.find(
      (item) =>
        item.curso_id === turma.curso_id &&
        item.ano === turma.ano &&
        item.semestre === Number(semestreSelecionado) &&
        item.disciplina_id === Number(disciplinaSelecionada)
    );
  }

  const cargaMatrizSelecionada = turmaSelecionada ? cargaDaMatriz(turmaSelecionada) : null;

  useEffect(() => {
    if (cadastroEmLote || !turmaSelecionada) return;
    const carga = cargaDaMatriz(turmaSelecionada);
    if (carga) {
      setAulasSemana(String(carga.aulas_semanais));
    }
  }, [cadastroEmLote, disciplinaSelecionada, semestreSelecionado, turmaSelecionada, matrizCurricular]);

  return (
    <FormPanel title="Carga horaria" icon={<CalendarDays size={18} />}>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const data = new FormData(form);
          const payloadBase = {
            professor_id: Number(professorSelecionado),
            disciplina_id: Number(disciplinaSelecionada),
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
            setAulasPorTurma({});
            return;
          }

          await onSubmit("atribuicoes", form, {
            ...payloadBase,
            turma_id: Number(data.get("turma_id")),
          });
        }}
      >
        <select
          name="professor_id"
          onChange={(event) => setProfessorSelecionado(event.target.value)}
          required
          value={professorSelecionado}
        >
          <option value="" disabled>Professor</option>
          {professores.map((professor) => (
            <option key={professor.id} value={professor.id}>{labelProfessor(professor)}</option>
          ))}
        </select>
        <select
          name="disciplina_id"
          onChange={(event) => setDisciplinaSelecionada(event.target.value)}
          required
          value={disciplinaSelecionada}
        >
          <option value="" disabled>Disciplina</option>
          {disciplinas.map((disciplina) => (
            <option key={disciplina.id} value={disciplina.id}>{disciplina.nome}</option>
          ))}
        </select>
        <label className="checkbox-line">
          <input
            checked={cadastroEmLote}
            onChange={(event) => {
              setCadastroEmLote(event.target.checked);
              setTurmaSelecionada("");
              setTurmasSelecionadas([]);
            }}
            type="checkbox"
          />
          Cadastrar em varias turmas
        </label>
        {cadastroEmLote ? (
          <div className="multi-select-box">
            <div className="multi-select-actions">
              <span>{turmasSelecionadas.length} turmas marcadas</span>
              <button type="button" onClick={() => setTurmasSelecionadas(turmasOrdenadas.map((turma) => turma.id))}>
                Todas
              </button>
              <button type="button" onClick={() => setTurmasSelecionadas([])}>
                Limpar
              </button>
            </div>
            <div className="turma-check-grid">
              {turmasOrdenadas.map((turma) => (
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
                    disabled={!turmasSelecionadas.includes(turma.id)}
                    min="1"
                    onChange={(event) =>
                      setAulasPorTurma((atuais) => ({ ...atuais, [turma.id]: event.target.value }))
                    }
                    required={turmasSelecionadas.includes(turma.id)}
                    type="number"
                    value={aulasDaTurma(turma.id)}
                  />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <select
            name="turma_id"
            onChange={(event) => setTurmaSelecionada(event.target.value)}
            required
            value={turmaSelecionada}
          >
            <option value="" disabled>Turma</option>
            {turmasOrdenadas.map((turma) => (
              <option key={turma.id} value={turma.id}>{turma.ano}{turma.curso_sigla} - {turma.nome}</option>
            ))}
          </select>
        )}
        <div className="inline-fields">
          <input
            name="aulas_semanais"
            min="1"
            onChange={(event) => setAulasSemana(event.target.value)}
            placeholder="Aulas semanais"
            required
            type="number"
            value={aulasSemana}
          />
          <select
            name="periodo_letivo"
            onChange={(event) => setPeriodoLetivoSelecionado(event.target.value)}
            value={periodoLetivoSelecionado}
          >
            {periodosLetivos.map((periodo) => (
              <option key={periodo} value={periodo}>Periodo {periodo}</option>
            ))}
          </select>
        </div>
        {cargaMatrizSelecionada && (
          <p className="helper-line">
            Carga sugerida pela matriz: {cargaMatrizSelecionada.aulas_semanais} aulas - {cargaMatrizSelecionada.versao}
          </p>
        )}
        <label className="checkbox-line">
          <input name="prefere_aula_dupla" type="checkbox" />
          Preferir aula dupla
        </label>
        <input name="observacoes" placeholder="Observacoes" />
        <button className="primary" type="submit"><Plus size={16} /> Salvar carga</button>
      </form>
    </FormPanel>
  );
}

type SubmitHandler = (path: string, form: HTMLFormElement, payload: Record<string, unknown>) => Promise<void>;
type UpdateHandler = (path: string, payload: Record<string, unknown>) => void;
type DeleteHandler = (path: string) => void;

function RowActions({ onDelete, onEdit }: { onDelete: () => void; onEdit: () => void }) {
  return (
    <div className="row-actions">
      <button className="mini-button" onClick={onEdit} type="button">Editar</button>
      <button className="mini-button danger" onClick={onDelete} type="button">Excluir</button>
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
  turmas,
}: {
  cursos: Curso[];
  disciplinas: Disciplina[];
  editing: Exclude<EditingState, null>;
  onClose: () => void;
  onSave: (path: string, payload: Record<string, unknown>) => void;
  professores: Professor[];
  periodosLetivos: string[];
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
              {tiposAtividade.map((tipo) => (
                <option key={tipo.value} value={tipo.value}>{tipo.label}</option>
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

function labelTipoAtividade(tipo: string) {
  return tiposAtividade.find((item) => item.value === tipo)?.label ?? tipo;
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
    cadastros: "Cadastros e carga horaria",
    matriz: "Matriz curricular",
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
    cadastros: "Registre professores, turmas, disciplinas e as aulas semanais de cada atribuicao.",
    matriz: "Cadastre a ementa por curso, ano, semestre, versao e carga semanal antes de distribuir professores.",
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

function validarGrade(grade: Record<string, Atribuicao>, atribuicoes: Atribuicao[], periodoLetivo: string) {
  const alocadasPorAtribuicao = Object.values(grade).reduce<Record<number, number>>((total, atribuicao) => {
    total[atribuicao.id] = (total[atribuicao.id] ?? 0) + 1;
    return total;
  }, {});

  return atribuicoes
    .filter((atribuicao) => periodoDaEntidade(atribuicao) === periodoLetivo)
    .flatMap((atribuicao) => {
      const alocadas = alocadasPorAtribuicao[atribuicao.id] ?? 0;
      if (alocadas === 0) return [];
      if (alocadas < atribuicao.aulas_semanais) {
        return [`Carga incompleta: ${atribuicao.disciplina_nome} (${atribuicao.turma_nome}) tem ${alocadas}/${atribuicao.aulas_semanais} aulas.`];
      }
      if (alocadas > atribuicao.aulas_semanais) {
        return [`Carga excedida: ${atribuicao.disciplina_nome} (${atribuicao.turma_nome}) tem ${alocadas}/${atribuicao.aulas_semanais} aulas.`];
      }
      return [];
    });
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

