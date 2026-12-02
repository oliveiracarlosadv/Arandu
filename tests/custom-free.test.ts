import { describe, expect, it } from 'vitest';
import { parseInstructions } from '../src/modules/custom/instructions';

const view = (t: string) => {
  const s = parseInstructions(t);
  return { sec: s.sections.map((x) => x.label + (x.format ? ` [${x.format}]` : '')), only: s.only, bold: s.bold, excluded: s.excluded, ignored: s.ignored.map((x) => x.text) };
};

describe('Descrição em texto livre', () => {
  it('resumo para cliente', () => {
    expect(view('Quero entender rápido o processo: quem processou quem, o que foi pedido, quanto está em jogo e o que o juiz decidiu. Coloque as partes numa tabela e destaque os valores. Não precisa do texto completo.')).toEqual({
      sec: ['Partes [tabela]', 'Pedidos', 'Valores', 'Resultado da decisão'], only: true, bold: ['valores'], excluded: [], ignored: [],
    });
  });
  it('ordem e formatos ditos de forma natural', () => {
    expect(view('Primeiro os fatos, depois os fundamentos do juiz e por fim a decisão. Os pedidos em tópicos.').sec).toEqual(['Fatos', 'Fundamentos', 'Resultado da decisão', 'Pedidos [lista]']);
  });
  it('linha do tempo, prazos e exclusões', () => {
    expect(view('Me mostre as datas importantes em ordem e até quando tenho prazo. Sem advogados.')).toMatchObject({ sec: ['Cronologia', 'Prazos'], excluded: ['advogados'] });
  });
  it('contrato', () => {
    expect(view('Quero saber o que cada parte tem que fazer, quanto vai ser pago e quando vence, tudo bem curto, em tabela.')).toMatchObject({
      sec: ['Obrigações [tabela]', 'Valores [tabela]', 'Prazos [tabela]'], only: true,
    });
  });
  it('pedido que depende de IA é avisado e o resto é aproveitado', () => {
    const v = view('Resuma com suas palavras o que o juiz decidiu.');
    expect(v.sec).toEqual(['Resumo', 'Resultado da decisão']);
    expect(v.ignored.length).toBe(1);
  });
  it('frase vaga não gera aviso: usa a estrutura padrão', () => {
    const s = parseInstructions('Faça ficar bonito.');
    expect(s.ignored).toEqual([]);
    expect(s.fallback).toBe(true);
  });
  it('título entre aspas e numeração', () => {
    const s = parseInstructions('Chame de "Ficha do caso Silva" e numere tudo. Inclua as partes.');
    expect(s).toMatchObject({ title: 'Ficha do caso Silva', numbered: true });
    expect(s.sections.map((x) => x.label)).toEqual(['Partes']);
  });
});

import { analyzeLegal } from '../src/modules/legal/extractor';
import { textToBlocks } from '../src/modules/txt/txtExtractor';
describe('Pedidos em texto corrido', () => {
  it('"pede indenização" é reconhecido como pedido', () => {
    const t = 'SENTENÇA\n\nRELATÓRIO\n\nO autor alega cobrança indevida e pede indenização de R$ 20.000,00.\n\nDISPOSITIVO\n\nJulgo procedente o pedido.';
    expect(analyzeLegal(textToBlocks(t), t).requests[0]?.value).toBe('O autor alega cobrança indevida e pede indenização de R$ 20.000,00.');
  });
});

import { buildCustomMarkdown } from '../src/modules/custom/customMarkdown';
describe('Sinônimos de títulos e destaque solto', () => {
  const t = 'Processo nº 0801234-56.2025.8.14.0301\nAUTOR: JOSÉ DA SILVA\nRÉU: BANCO EXEMPLO S.A.\n\nSENTENÇA\n\nRELATÓRIO\n\nO autor alega cobrança indevida.\n\nDISPOSITIVO\n\nJulgo procedente o pedido para condenar o réu a pagar R$ 5.000,00, no prazo de 15 (quinze) dias.';
  const blocks = textToBlocks(t);
  const spec = parseInstructions('Primeiro o que aconteceu, depois o que o juiz decidiu. Quero também até quando tem prazo, em negrito. Escreva num tom formal.');
  const { markdown } = buildCustomMarkdown(spec, { blocks, legal: analyzeLegal(blocks, t), title: 't', fileName: 't.txt', pageCount: 1, documentType: 'Sentença', includePageMarkers: false });
  it('"o que aconteceu" usa o Relatório e "decidiu" usa o Dispositivo', () => {
    expect(markdown).toContain('## Fatos\n\nO autor alega cobrança indevida.');
    expect(markdown).toContain('## Resultado da decisão\n\nJulgo procedente');
  });
  it('"em negrito" solto destaca o assunto da frase', () => {
    expect(spec.bold).toEqual(['prazos']);
    expect(markdown).toContain('**prazo de 15 (quinze) dias**');
    expect(spec.ignored.map((x) => x.reason).join()).not.toContain('aproveitados');
  });
});
