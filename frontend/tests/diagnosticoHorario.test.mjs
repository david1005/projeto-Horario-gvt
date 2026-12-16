import assert from "node:assert/strict";
import { test } from "node:test";
import { diagnosticarHorario } from "../src/diagnosticoHorario.ts";

const carga = (id, turma, professor, aulas = 1, dupla = false) => ({
  id, turma_id: turma, professor_id: professor, aulas_semanais: aulas, prefere_aula_dupla: dupla,
});

function diagnosticar(cargas, grade, extras = {}) {
  return diagnosticarHorario({
    cargas, grade, fixas: [], dias: ["Segunda", "Terca"], periodos: [1, 2, 3, 4],
    atividadeNoHorario: () => undefined, turmaEmEstagio: () => false,
    professorIndefinido: (item) => item.professor_id === 0,
    ...extras,
  });
}

test("lista cargas sem nenhuma aula e cargas parciais com os bloqueios encontrados", () => {
  const parcial = carga(1, 1, 1, 3);
  const nenhuma = carga(2, 2, 1);
  const resultado = diagnosticar([parcial, nenhuma], { "1-Segunda-1": parcial }, {
    dias: ["Segunda"], periodos: [1, 2, 3],
    atividadeNoHorario: (_, __, periodo) => periodo === 2 ? "Planejamento" : undefined,
    turmaEmEstagio: (turma, periodo) => turma === 2 && periodo === 3,
  });
  assert.deepEqual(resultado.faltantes, [
    { carga: parcial, alocadas: 1, faltam: 2, horariosLivres: 1, bloqueios: ["turma ocupada", "atividade fora de sala"] },
    {
      carga: nenhuma, alocadas: 0, faltam: 1, horariosLivres: 0,
      bloqueios: ["professor em outra aula", "atividade fora de sala", "estágio da turma"],
    },
  ]);
});

test("conta duplas sem reaproveitar a mesma aula e sem contar uma sobra impar", () => {
  const separadas = carga(1, 1, 1, 4, true);
  const impar = carga(2, 2, 2, 3, true);
  const soUma = carga(3, 3, 3, 2, true);
  const resultado = diagnosticar([separadas, impar, soUma], {
    "1-Segunda-1": separadas, "1-Segunda-2": separadas, "1-Segunda-3": separadas, "1-Terca-1": separadas,
    "2-Segunda-1": impar, "2-Segunda-2": impar, "2-Terca-1": impar, "3-Segunda-1": soUma,
  });
  assert.deepEqual(resultado.duplasSeparadas, [{
    carga: separadas, formadas: 1, separadas: 1,
    avulsas: [{ dia: "Segunda", periodo: 3 }, { dia: "Terca", periodo: 1 }],
  }]);
  assert.equal(resultado.faltantes[0].carga, soUma);
});

test("lista apenas aulas fixas com choque de professor, atividade ou estagio", () => {
  const fixa = carga(1, 1, 1);
  const aulaNormal = carga(2, 2, 1);
  const indefinida = carga(3, 3, 0);
  const outraIndefinida = carga(4, 4, 0);
  const resultado = diagnosticar([fixa, aulaNormal, indefinida, outraIndefinida], {
    "1-Segunda-1": fixa, "2-Segunda-1": aulaNormal, "3-Segunda-1": indefinida, "4-Segunda-1": outraIndefinida,
  }, {
    fixas: ["1-Segunda-1", "3-Segunda-1", "4-Segunda-1"],
    atividadeNoHorario: (item) => item.professor_id === 1 ? "PPC" : undefined,
    turmaEmEstagio: (turma) => turma === 1,
  });
  const [conflito] = resultado.conflitosFixos;
  assert.equal(resultado.conflitosFixos.length, 1);
  assert.equal(conflito.chave, "1-Segunda-1");
  assert.equal(conflito.atividade, "PPC");
  assert.equal(conflito.estagio, true);
  assert.deepEqual(conflito.outrasAulas.map(({ carga }) => carga), [aulaNormal]);
});
