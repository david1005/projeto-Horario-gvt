type Carga = {
  id: number;
  turma_id: number;
  professor_id: number;
  aulas_semanais: number;
  prefere_aula_dupla: boolean;
};

type Horario = { dia: string; periodo: number; indice: number };
const LIMITE_BUSCA = 6000;
const LIMITE_POR_AULA = 360;

type Entrada<T extends Carga> = {
  grade: Record<string, T>;
  fixas: readonly string[];
  cargas: readonly T[];
  dias: readonly string[];
  periodos: readonly number[];
  bloqueado: (carga: T, dia: string, periodo: number) => boolean;
  professorIndefinido: (carga: T) => boolean;
};

export function gerarHorario<T extends Carga>(entrada: Entrada<T>) {
  const { grade, fixas, cargas, dias, periodos, bloqueado, professorIndefinido } = entrada;
  const chavesFixas = new Set(fixas);
  const gradeFixa = Object.fromEntries(Object.entries(grade).filter(([chave]) => chavesFixas.has(chave)));
  const horarios: Horario[] = periodos.flatMap((periodo, linha) =>
    dias.map((dia, coluna) => ({ dia, periodo, indice: linha * dias.length + coluna }))
  );
  const porDiaEAula = new Map(horarios.map((horario) => [`${horario.dia}-${horario.periodo}`, horario]));
  const horarioDaChave = (chave: string) => porDiaEAula.get(chave.slice(chave.indexOf("-") + 1));
  const chaveTurma = (carga: T, horario: Horario) => `${carga.turma_id}-${horario.dia}-${horario.periodo}`;
  const chaveProfessor = (id: number, horario: Horario) => `${id}-${horario.dia}-${horario.periodo}`;
  const vizinho = (horario: Horario, delta: number) => porDiaEAula.get(`${horario.dia}-${horario.periodo + delta}`);
  const usosFixos = new Map<number, number>();
  for (const carga of Object.values(gradeFixa)) {
    usosFixos.set(carga.id, (usosFixos.get(carga.id) ?? 0) + 1);
  }
  const pendencias = cargas.map((carga) => ({
    carga,
    restantes: carga.aulas_semanais - (usosFixos.get(carga.id) ?? 0),
    professor: professorIndefinido(carga) ? null : carga.professor_id,
    permitidos: horarios.filter(({ dia, periodo }) => !bloqueado(carga, dia, periodo)),
  })).filter(({ restantes }) => restantes > 0);
  const opcoesPorCarga = new Map(pendencias.map(({ carga, permitidos }) => [carga.id, permitidos]));

  function montar(preferirDuplas: boolean) {
    const alocadas = { ...gradeFixa };
    const ocupacaoProfessores = new Set<string>();
    const pareadas = new Set<string>();
    const faltas = pendencias.map((item) => ({ ...item }));
    for (const [chave, carga] of Object.entries(gradeFixa)) {
      const horario = horarioDaChave(chave);
      if (horario && !professorIndefinido(carga)) ocupacaoProfessores.add(chaveProfessor(carga.professor_id, horario));
      const seguinte = horario && vizinho(horario, 1);
      if (!seguinte || pareadas.has(chave)) continue;
      const chaveSeguinte = chaveTurma(carga, seguinte);
      if (gradeFixa[chaveSeguinte]?.id === carga.id) {
        pareadas.add(chave);
        pareadas.add(chaveSeguinte);
      }
    }

    while (faltas.length) {
      const disponiveis = faltas.filter((item) => item.restantes > 0).map((item) => {
        const livres = item.permitidos.filter((horario) =>
          !alocadas[chaveTurma(item.carga, horario)] &&
          (item.professor === null || !ocupacaoProfessores.has(chaveProfessor(item.professor, horario)))
        );
        return { item, livres, folga: livres.length - item.restantes };
      }).filter(({ livres }) => livres.length > 0);
      if (!disponiveis.length) break;

      // Recalcula a folga porque cada encaixe pode reduzir as alternativas das demais turmas.
      disponiveis.sort((a, b) => a.folga - b.folga || a.livres.length - b.livres.length);
      const { item, livres } = disponiveis[0];
      const { carga, professor } = item;
      const concorrentes = disponiveis.slice(1).filter(({ item: outro }) =>
        outro.carga.turma_id === carga.turma_id || (professor !== null && professor === outro.professor)
      );
      function impacto(celulas: Horario[]) {
        return concorrentes.reduce((custo, outro) => {
          const perdidos = celulas.filter((horario) => outro.livres.includes(horario)).length;
          const folga = Math.max(outro.folga, 0);
          return custo + perdidos / (folga + 1) + 2 * Math.max(perdidos - folga, 0);
        }, 0);
      }

      const simples = livres.map((horario) => {
        const par = [-1, 1].map((delta) => vizinho(horario, delta)).find((adjacente) => {
          if (!adjacente || !carga.prefere_aula_dupla) return false;
          const chave = chaveTurma(carga, adjacente);
          return alocadas[chave]?.id === carga.id && !pareadas.has(chave) && !bloqueado(carga, adjacente.dia, adjacente.periodo);
        });
        return { celulas: [horario], par, custo: impacto([horario]) };
      });
      const pares = preferirDuplas && carga.prefere_aula_dupla
        ? simples.filter(({ par }) => par !== undefined)
        : [];
      if (preferirDuplas && carga.prefere_aula_dupla && item.restantes >= 2) {
        const livresSet = new Set(livres);
        for (const horario of livres) {
          const seguinte = vizinho(horario, 1);
          if (seguinte && livresSet.has(seguinte)) {
            const celulas = [horario, seguinte];
            pares.push({ celulas, par: undefined, custo: impacto(celulas) });
          }
        }
      }
      const opcoes = pares.length ? pares : simples;
      opcoes.sort((a, b) => a.custo - b.custo || Number(!a.par) - Number(!b.par) || a.celulas[0].indice - b.celulas[0].indice);
      const { celulas, par } = opcoes[0];
      for (const horario of celulas) {
        const chave = chaveTurma(carga, horario);
        alocadas[chave] = carga;
        if (professor !== null) ocupacaoProfessores.add(chaveProfessor(professor, horario));
        if (celulas.length > 1 || par) pareadas.add(chave);
      }
      if (par) pareadas.add(chaveTurma(carga, par));
      item.restantes -= celulas.length;
    }

    return { grade: alocadas, faltas, pendentes: faltas.reduce((total, item) => total + item.restantes, 0) };
  }

  function rearranjar(montagem: ReturnType<typeof montar>) {
    const resultado = { grade: montagem.grade, pendentes: montagem.pendentes, recuperadas: 0 };
    if (!resultado.pendentes) return resultado;

    const alocadas = { ...montagem.grade };
    const ocupacaoProfessores = new Map<string, Set<string>>();
    for (const [chave, carga] of Object.entries(alocadas)) {
      const horario = horarioDaChave(chave);
      if (horario) indexar(chave, carga, horario);
    }
    const reservadas = new Set<string>();
    let limiteGlobal = LIMITE_BUSCA;
    let limiteLocal = 0;

    function indexar(chave: string, carga: T, horario: Horario) {
      if (professorIndefinido(carga)) return;
      const id = chaveProfessor(carga.professor_id, horario);
      const ocupacao = ocupacaoProfessores.get(id) ?? new Set<string>();
      ocupacao.add(chave);
      ocupacaoProfessores.set(id, ocupacao);
    }

    function inserir(chave: string, carga: T, horario: Horario) {
      alocadas[chave] = carga;
      indexar(chave, carga, horario);
    }

    function retirar(chave: string, carga: T, horario: Horario) {
      delete alocadas[chave];
      if (!professorIndefinido(carga)) {
        const id = chaveProfessor(carga.professor_id, horario);
        const ocupacao = ocupacaoProfessores.get(id);
        ocupacao?.delete(chave);
        if (ocupacao?.size === 0) ocupacaoProfessores.delete(id);
      }
    }

    function temPar(carga: T, horario: Horario) {
      return carga.prefere_aula_dupla && [-1, 1].some((delta) => {
        const adjacente = vizinho(horario, delta);
        return adjacente && alocadas[chaveTurma(carga, adjacente)]?.id === carga.id;
      });
    }

    function tentar(pedidos: T[], movimentos: number): boolean {
      if (pedidos.length === 0) return true;
      if (limiteGlobal <= 0 || limiteLocal <= 0) return false;
      const [carga, ...outros] = pedidos;
      const opcoes = [];
      for (const horario of opcoesPorCarga.get(carga.id) ?? []) {
        if (limiteGlobal <= 0 || limiteLocal <= 0) break;
        limiteGlobal--;
        limiteLocal--;
        const destino = chaveTurma(carga, horario);
        const chaves = new Set(professorIndefinido(carga)
          ? [] : ocupacaoProfessores.get(chaveProfessor(carga.professor_id, horario)));
        if (alocadas[destino]) chaves.add(destino);
        if (chaves.size > movimentos || Array.from(chaves).some((chave) => chavesFixas.has(chave) || reservadas.has(chave))) continue;
        const deslocadas = Array.from(chaves, (chave) => ({ chave, carga: alocadas[chave] }));
        const duplasAfetadas = deslocadas.filter((item) => temPar(item.carga, horario)).length;
        opcoes.push({ destino, horario, deslocadas, duplasAfetadas, formaDupla: temPar(carga, horario) });
      }
      opcoes.sort((a, b) => a.deslocadas.length - b.deslocadas.length || a.duplasAfetadas - b.duplasAfetadas ||
        Number(b.formaDupla) - Number(a.formaDupla) || a.horario.indice - b.horario.indice);

      for (const { destino, horario, deslocadas } of opcoes) {
        deslocadas.forEach((item) => retirar(item.chave, item.carga, horario));
        inserir(destino, carga, horario);
        reservadas.add(destino);
        // Uma troca so vale quando todas as aulas deslocadas voltam a ter um horario.
        const encaixou = tentar([...deslocadas.map((item) => item.carga), ...outros], movimentos - deslocadas.length);
        reservadas.delete(destino);
        if (encaixou) return true;
        retirar(destino, carga, horario);
        deslocadas.forEach((item) => inserir(item.chave, item.carga, horario));
      }
      return false;
    }

    const faltas = montagem.faltas.filter(({ restantes }) => restantes > 0).map((item) => ({ ...item }))
      .sort((a, b) => (a.permitidos.length - a.restantes) - (b.permitidos.length - b.restantes));
    for (const falta of faltas) {
      while (falta.restantes > 0 && limiteGlobal > 0) {
        limiteLocal = LIMITE_POR_AULA / 2;
        if (!tentar([falta.carga], 1)) {
          limiteLocal = LIMITE_POR_AULA / 2;
          if (!tentar([falta.carga], 2)) break;
        }
        falta.restantes--;
        resultado.recuperadas++;
        resultado.pendentes--;
      }
    }
    return { ...resultado, grade: alocadas };
  }

  const comDuplas = montar(true);
  const comRearranjo = rearranjar(comDuplas);
  if (!comRearranjo.pendentes || !pendencias.some(({ carga }) => carga.prefere_aula_dupla)) return comRearranjo;
  const semObrigarDuplas = rearranjar(montar(false));
  return semObrigarDuplas.pendentes < comRearranjo.pendentes ? semObrigarDuplas : comRearranjo;
}
