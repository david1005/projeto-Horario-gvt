type Carga = {
  id: number;
  professor_id: number;
  turma_id: number;
  aulas_semanais: number;
  prefere_aula_dupla: boolean;
};

type Horario = { dia: string; periodo: number };
type Aula<T> = Horario & { chave: string; carga: T };

type Entrada<T extends Carga> = {
  grade: Record<string, T>;
  fixas: readonly string[];
  cargas: readonly T[];
  dias: readonly string[];
  periodos: readonly number[];
  atividadeNoHorario: (carga: T, dia: string, periodo: number) => string | undefined;
  turmaEmEstagio: (turma: number, periodo: number) => boolean;
  professorIndefinido: (carga: T) => boolean;
};

export function diagnosticarHorario<T extends Carga>(entrada: Entrada<T>) {
  const { grade, fixas, cargas, dias, periodos, atividadeNoHorario, turmaEmEstagio, professorIndefinido } = entrada;
  const chavesFixas = new Set(fixas);
  const porCarga = new Map<number, Aula<T>[]>();
  const porProfessor = new Map<string, Aula<T>[]>();
  const aulas: Aula<T>[] = [];
  const chaveProfessor = (carga: T, dia: string, periodo: number) => `${carga.professor_id}-${dia}-${periodo}`;
  const ordemDias = new Map(dias.map((dia, indice) => [dia, indice]));

  for (const [chave, carga] of Object.entries(grade)) {
    const [, dia, textoPeriodo] = chave.split("-");
    const periodo = Number(textoPeriodo);
    if (!ordemDias.has(dia) || !periodos.includes(periodo)) continue;
    const aula = { chave, carga, dia, periodo };
    aulas.push(aula);
    const grupo = porCarga.get(carga.id) ?? [];
    grupo.push(aula);
    porCarga.set(carga.id, grupo);
    if (!professorIndefinido(carga)) {
      const chaveOcupacao = chaveProfessor(carga, dia, periodo);
      const mesmoHorario = porProfessor.get(chaveOcupacao) ?? [];
      mesmoHorario.push(aula);
      porProfessor.set(chaveOcupacao, mesmoHorario);
    }
  }

  function compararHorarios(a: Horario, b: Horario) {
    return (ordemDias.get(a.dia) ?? 0) - (ordemDias.get(b.dia) ?? 0) || a.periodo - b.periodo;
  }

  const faltantes = [];
  const duplasSeparadas = [];
  const excedentes = [];
  for (const carga of cargas) {
    const alocadas = porCarga.get(carga.id) ?? [];
    const faltam = carga.aulas_semanais - alocadas.length;
    if (faltam < 0) excedentes.push({ carga, alocadas: alocadas.length });
    if (faltam > 0) {
      const bloqueios = new Set<string>();
      let horariosLivres = 0;
      for (const dia of dias) {
        for (const periodo of periodos) {
          if (grade[`${carga.turma_id}-${dia}-${periodo}`]) {
            bloqueios.add("turma ocupada");
            continue;
          }
          if (turmaEmEstagio(carga.turma_id, periodo)) {
            bloqueios.add("estágio da turma");
            continue;
          }
          const atividade = atividadeNoHorario(carga, dia, periodo);
          const outraAula = !professorIndefinido(carga) && porProfessor.has(chaveProfessor(carga, dia, periodo));
          if (atividade) bloqueios.add("atividade fora de sala");
          if (outraAula) bloqueios.add("professor em outra aula");
          if (!atividade && !outraAula) horariosLivres++;
        }
      }
      faltantes.push({ carga, alocadas: alocadas.length, faltam, horariosLivres, bloqueios: Array.from(bloqueios) });
    }

    if (!carga.prefere_aula_dupla) continue;
    const ordenadas = [...alocadas].sort(compararHorarios);
    const avulsas: Horario[] = [];
    let formadas = 0;
    for (let indice = 0; indice < ordenadas.length; indice++) {
      const atual = ordenadas[indice];
      const proxima = ordenadas[indice + 1];
      if (proxima?.dia === atual.dia && proxima.periodo === atual.periodo + 1) {
        formadas++;
        indice++;
      } else {
        avulsas.push({ dia: atual.dia, periodo: atual.periodo });
      }
    }
    // Cargas impares ou aulas ainda nao alocadas nao contam como duplas separadas.
    const separadas = Math.min(Math.floor(carga.aulas_semanais / 2), Math.floor(alocadas.length / 2)) - formadas;
    if (separadas > 0) duplasSeparadas.push({ carga, formadas, separadas, avulsas });
  }

  const conflitosFixos = aulas.filter(({ chave }) => chavesFixas.has(chave)).sort(compararHorarios).flatMap((aula) => {
    const { chave, carga, dia, periodo } = aula;
    const atividade = atividadeNoHorario(carga, dia, periodo);
    const outrasAulas = professorIndefinido(carga) ? [] : (porProfessor.get(chaveProfessor(carga, dia, periodo)) ?? [])
      .filter((outra) => outra.chave !== chave);
    const estagio = turmaEmEstagio(carga.turma_id, periodo);
    return atividade || outrasAulas.length || estagio ? [{ ...aula, atividade, outrasAulas, estagio }] : [];
  });

  return { faltantes, duplasSeparadas, conflitosFixos, excedentes };
}
