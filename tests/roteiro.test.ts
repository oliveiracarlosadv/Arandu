import { describe, expect, it } from 'vitest';
import { parseInstructions } from '../src/modules/custom/instructions';
import { extractRequestItems, pieceKindOf, segmentPieces } from '../src/modules/custom/pieces';
import { paragraphsFromBlocks } from '../src/modules/custom/confronto';
import type { Block } from '../src/types';

describe('Roteiro longo de análise', () => {
  const s = parseInstructions(`Identificação do processo
- Número do processo
- Tribunal
- Reclamante
Petição inicial
- Pedidos formulados
Pontos fortes da ação
Riscos processuais
Quais providências estratégicas são recomendadas
- Não inventar fatos, documentos ou decisões
- Diferenciar alegações de fatos comprovados
- Indicando ID da peça
- Utilizar linguagem jurídica técnica, clara e objetiva
- Quando não houver informação suficiente, declarar expressamente`);
  it('regras não viram seções', () => {
    const labels = s.sections.map((x) => x.label.toLowerCase());
    for (const bad of ['documentos ou decisões', 'clara', 'objetiva', 'não inventar fatos', 'indicando id da peça']) expect(labels).not.toContain(bad);
    expect(s.rules.length).toBe(5);
  });
  it('análises viram observação, não seção vazia', () => {
    expect(s.sections.map((x) => x.label)).not.toEqual(expect.arrayContaining(['Pontos fortes da ação', 'Riscos processuais']));
    expect(s.ignored.length).toBe(3);
  });
  it('seções reais continuam', () => {
    expect(s.sections.map((x) => x.label)).toEqual(expect.arrayContaining(['Identificação', 'Número do processo', 'Tribunal', 'Reclamante', 'Pedidos formulados']));
  });
});

// Estrutura de um PDF integral do PJe (texto fictício)
const footer = (id: string) => `Documento assinado eletronicamente por FULANO DE TAL, em 06/07/2026, às 15:03:45 - ${id}`;
const p = (text: string, page: number): Block => ({ kind: 'paragraph', text, page });
const PJE: Block[] = [
  { kind: 'pagebreak', page: 1 }, p('AO DOUTO JUÍZO DA VARA DO TRABALHO DE BELÉM', 1),
  p('JOÃO DA SILVA, brasileiro, inscrito no CPF, vem respeitosamente, através de seu advogado, apresentar RECLAMAÇÃO TRABALHISTA em face de EMPRESA X.', 1),
  { kind: 'heading', level: 2, text: '5 – DOS PEDIDOS', page: 1 }, p('Por todo o exposto, no mérito, requer:', 1),
  { kind: 'list', ordered: true, items: ['a) o reconhecimento da relação de emprego'], page: 1 }, p('entre as partes, na função de soldador;', 1), p(footer('aaa1111'), 1),
  { kind: 'pagebreak', page: 2 }, { kind: 'list', ordered: true, items: ['b) o pagamento de horas extras.'], page: 2 }, p('Por todo o exposto, requer:', 2),
  { kind: 'list', ordered: true, items: ['a) a gratuidade de justiça.'], page: 2 }, p('Nestes termos, pede deferimento.', 2), p(footer('aaa1111'), 2),
  { kind: 'pagebreak', page: 3 }, p('CITAÇÃO. Pelo presente expediente, a reclamada deverá apresentar defesa em audiência.', 3), p(footer('bbb2222'), 3),
  { kind: 'pagebreak', page: 4 }, p('EMPRESA X, reclamada nos autos, vem, por sua procuradora, apresentar CONTESTAÇÃO, pelos fatos que seguem:', 4),
  p('O reclamante era autônomo e não há relação de emprego, pois recebia por diária e definia seus horários.', 4), p(footer('ccc3333'), 4),
  { kind: 'pagebreak', page: 5 }, p('RÉPLICA À CONTESTAÇÃO', 5), p('JOÃO DA SILVA, já devidamente qualificado nos autos em epígrafe, vem apresentar RÉPLICA À CONTESTAÇÃO.', 5),
  p('A relação de emprego está provada pelas mensagens: havia subordinação e salário mensal de soldador.', 5), p(footer('ddd4444'), 5),
];

describe('PDF integral do PJe', () => {
  it('separa as peças pelo identificador do rodapé; citação não é contestação', () => {
    expect(segmentPieces(PJE).map((x) => [x.kind, x.firstPage])).toEqual([['peticao', 1], ['outro', 3], ['contestacao', 4], ['replica', 5]]);
    expect(pieceKindOf('Pelo presente expediente, a reclamada deverá apresentar defesa')).toBe('outro');
  });
  it('pedidos: todas as listas, linhas unidas, sem carimbo nem fecho', () => {
    expect(extractRequestItems(segmentPieces(PJE)[0].blocks).map((x) => x.value)).toEqual([
      'a) o reconhecimento da relação de emprego entre as partes, na função de soldador;',
      'b) o pagamento de horas extras.',
      'a) a gratuidade de justiça.',
    ]);
  });
  it('qualificação das partes e carimbos não servem de argumento', () => {
    const paras = paragraphsFromBlocks(segmentPieces(PJE)[3].blocks).map((x) => x.text);
    expect(paras).toEqual(['A relação de emprego está provada pelas mensagens: havia subordinação e salário mensal de soldador.']);
  });
});
