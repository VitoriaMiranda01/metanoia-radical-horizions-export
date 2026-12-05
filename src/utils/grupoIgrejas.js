/**
 * Pastor responsavel por mais de uma igreja (05/12/2026): qualquer login do
 * grupo ve o grupo inteiro; as fichas da igreja do login vem primeiro e as
 * das outras abaixo, cada uma com o seu titulo.
 *
 * `grupo`: [{ codigo, nome }], a igreja do login na primeira posicao.
 */

const codigoDa = (ficha) => String(ficha?.igreja || '').split(' - ')[0];

const temGrupo = (grupo) => Array.isArray(grupo) && grupo.length > 1;

/** Junta as fichas por igreja na ordem do grupo, sem mexer na ordem interna. */
export const agruparPorIgreja = (lista, grupo) => {
  if (!temGrupo(grupo)) return lista;
  const posicao = new Map(grupo.map((i, n) => [String(i.codigo), n]));
  const de = (f) => posicao.get(codigoDa(f)) ?? grupo.length;
  return [...lista].sort((a, b) => de(a) - de(b));
};

/** Titulo a mostrar antes da linha `indice` da pagina (ou null). */
export const tituloDoGrupo = (pagina, indice, grupo) => {
  if (!temGrupo(grupo)) return null;
  const codigo = codigoDa(pagina[indice]);
  if (indice > 0 && codigoDa(pagina[indice - 1]) === codigo) return null;
  const n = grupo.findIndex((i) => String(i.codigo) === codigo);
  if (n < 0) return null;
  const igreja = `${grupo[n].codigo} - ${grupo[n].nome}`;
  return n === 0 ? `Igreja do seu acesso: ${igreja}` : `Você também é responsável por: ${igreja}`;
};
