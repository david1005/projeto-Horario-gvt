import assert from "node:assert/strict";
import { test } from "node:test";
import { gerarHorario } from "../src/gerarHorario.ts";

const dia = "Segunda";
const carga = (id, turma, professor, aulas = 1, dupla = false) => ({
  id, turma_id: turma, professor_id: professor, aulas_semanais: aulas, prefere_aula_dupla: dupla,
});

function gerar(cargas, extras = {}) {
  return gerarHorario({
    grade: {}, fixas: [], cargas, dias: [dia], periodos: [1, 2, 3, 4],
    bloqueado: () => false, professorIndefinido: (item) => item.professor_id === 0,
    ...extras,
  });
}

test("prioriza uma turma posterior quando ela tem menos horarios para o mesmo professor", () => {
  const flexivel = carga(1, 1, 1);
  const restrita = carga(2, 2, 1);
  const resultado = gerar([flexivel, restrita], {
    bloqueado: (item, _, periodo) => item === restrita && periodo !== 1,
  });
  assert.equal(resultado.pendentes, 0);
  assert.equal(resultado.grade["2-Segunda-1"], restrita);
  assert.equal(resultado.grade["1-Segunda-2"], flexivel);
});

test("protege ocupacoes e completa a dupla ao lado de uma aula fixa", () => {
  const dupla = carga(1, 1, 1, 2, true);
  const outro = carga(2, 2, 1);
  const resultado = gerar([dupla, outro], {
    grade: { "1-Segunda-2": dupla, "1-Segunda-4": dupla },
    fixas: ["1-Segunda-2"],
    bloqueado: (_, __, periodo) => periodo === 1,
  });
  assert.deepEqual(resultado.grade, {
    "1-Segunda-2": dupla, "1-Segunda-3": dupla, "2-Segunda-4": outro,
  });
  assert.equal(resultado.pendentes, 0);
});

test("prefere aulas separadas a deixar uma carga de fora", () => {
  const dupla = carga(1, 1, 1, 2, true);
  const outra = carga(2, 1, 2);
  const terceira = carga(3, 1, 3);
  const resultado = gerar([dupla, outra, terceira], {
    bloqueado: (item, _, periodo) => item === dupla ? periodo === 3 : periodo === 4,
  });
  assert.equal(resultado.pendentes, 0);
  assert.equal(resultado.grade["1-Segunda-4"], dupla);
  assert.equal(Object.values(resultado.grade).filter((item) => item === dupla).length, 2);
});

test("preserva a aula fixa em conflito e informa a carga realmente sem encaixe", () => {
  const fixa = carga(1, 1, 1);
  const pendente = carga(2, 2, 1, 2);
  const resultado = gerar([fixa, pendente], {
    grade: { "1-Segunda-1": fixa }, fixas: ["1-Segunda-1"],
    bloqueado: (_, __, periodo) => periodo !== 2,
  });
  assert.equal(resultado.grade["1-Segunda-1"], fixa);
  assert.equal(resultado.grade["2-Segunda-2"], pendente);
  assert.equal(resultado.pendentes, 1);
});

test("A DEFINIR continua podendo ocupar o mesmo horario em turmas diferentes", () => {
  const primeira = carga(1, 1, 0);
  const segunda = carga(2, 2, 0);
  const resultado = gerar([primeira, segunda], { periodos: [1] });
  assert.deepEqual(resultado.grade, { "1-Segunda-1": primeira, "2-Segunda-1": segunda });
});

function gerarComRestricoes(dados, extras = {}) {
  const cargas = dados.map(([turma, professor], indice) => carga(indice + 1, turma, professor));
  const bloqueioExtra = extras.bloqueado ?? (() => false);
  return gerar(cargas, {
    ...extras,
    bloqueado: (item, dia, periodo) => !dados[item.id - 1][2].includes(periodo) || bloqueioExtra(item, dia, periodo),
  });
}

const rearranjoSimples = [
  [1, 1, [1, 4]], [2, 1, [1, 2, 3, 4]], [1, 1, [2, 3]],
  [2, 3, [3, 4]], [2, 1, [1, 2, 3, 4]], [2, 3, [2, 3, 4]],
];

test("move uma aula gerada para recuperar a ultima aula pendente", () => {
  const resultado = gerarComRestricoes(rearranjoSimples);
  assert.equal(resultado.recuperadas, 1);
  assert.equal(resultado.pendentes, 0);
  assert.equal(resultado.grade["1-Segunda-4"].id, 1);
  assert.equal(resultado.grade["2-Segunda-1"].id, 5);
});

test("recupera uma aula com duas mudancas sem perder nenhuma das aulas deslocadas", () => {
  const resultado = gerarComRestricoes([
    [1, 1, [2, 3]], [2, 3, [1, 4]], [2, 1, [1, 3, 4]],
    [1, 1, [1, 3]], [2, 1, [1, 2, 4]], [2, 1, [1, 3]],
  ]);
  assert.equal(resultado.recuperadas, 1);
  assert.equal(resultado.pendentes, 1);
  assert.equal(resultado.grade["1-Segunda-1"].id, 4);
  assert.equal(resultado.grade["2-Segunda-1"].id, 2);
  assert.equal(resultado.grade["2-Segunda-4"].id, 5);
  assert.deepEqual(Object.values(resultado.grade).map(({ id }) => id).sort(), [1, 2, 3, 4, 5]);
});

test("nao usa uma aula fixa nem um horario de atividade para concluir o rearranjo", () => {
  const fixa = carga(1, 1, 1);
  const comFixa = gerarComRestricoes(rearranjoSimples, {
    grade: { "1-Segunda-1": fixa }, fixas: ["1-Segunda-1"],
  });
  assert.equal(comFixa.grade["1-Segunda-1"], fixa);
  assert.equal(comFixa.pendentes, 1);
  assert.equal(comFixa.recuperadas, 0);

  const comAtividade = gerarComRestricoes(rearranjoSimples, {
    bloqueado: (item, _, periodo) => item.professor_id === 1 && periodo === 4,
  });
  assert.equal(comAtividade.pendentes, 1);
  assert.equal(comAtividade.recuperadas, 0);
  assert.equal(Object.values(comAtividade.grade).length, 5);
  assert.ok(Object.entries(comAtividade.grade).every(([chave, item]) => !chave.endsWith("-4") || item.professor_id !== 1));
});
