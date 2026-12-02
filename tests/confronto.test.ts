import { describe, expect, it } from 'vitest';
import { processFile } from '../src/modules/batch/pipeline';
import { mergedMarkdown, confrontoPieces } from '../src/modules/batch/merge';
import { parseInstructions } from '../src/modules/custom/instructions';
import type { ProcessOptions } from '../src/types';

const PEDIDO = 'quero que seja analisado e elaborado os pedidos na petição inicial, o que foi contestado, o que foi alegado na replica. Estrturado dessa forma. POr exemplo, o que o reclamante pediu, o que a empresa alegou, o que o reclamante falou da alegacao da empresa.';

const PETICAO = `EXCELENTÍSSIMO SENHOR JUIZ DA VARA DO TRABALHO DE BELÉM

MARIA SOUZA, brasileira, vem, por seu advogado, propor RECLAMAÇÃO TRABALHISTA em face de EMPRESA EXEMPLO LTDA, pelos fatos a seguir.

DOS FATOS

A reclamante trabalhou de 01/02/2022 a 30/06/2025, das 8h às 19h, sem intervalo intrajornada, e sofreu assédio do gerente.

DOS PEDIDOS

a) pagamento de horas extras excedentes da 8ª diária, com reflexos;
b) pagamento do intervalo intrajornada suprimido;
c) indenização por danos morais pelo assédio do gerente, no valor de R$ 20.000,00.`;

const CONTESTACAO = `CONTESTAÇÃO

EMPRESA EXEMPLO LTDA vem apresentar CONTESTAÇÃO à reclamação trabalhista proposta por MARIA SOUZA.

DAS HORAS EXTRAS

A jornada da reclamante era das 8h às 17h, conforme os controles de ponto juntados, não havendo horas extras excedentes.

DO INTERVALO INTRAJORNADA

A reclamante sempre usufruiu de uma hora de intervalo intrajornada, como provam os registros de ponto.

DOS DANOS MORAIS

Inexistiu assédio. O gerente sempre tratou a reclamante com respeito, não havendo dano moral indenizável.`;

const REPLICA = `RÉPLICA

MARIA SOUZA vem apresentar réplica à contestação da EMPRESA EXEMPLO LTDA.

A reclamante impugna os controles de ponto, que são britânicos e não refletem a jornada real; as horas extras são devidas.

Quanto ao intervalo intrajornada, a testemunha confirmará que a reclamante almoçava em apenas 15 minutos.

O assédio do gerente está comprovado pelas mensagens juntadas, sendo evidente o dano moral.`;

const opts: ProcessOptions = { mode: 'custom', ocrQuality: 'fast', legalAnalysis: true, includePageMarkers: false, useAi: false, maxFileSizeMb: 10, instructions: PEDIDO };
const hooks = { onStep: () => undefined, ensureOcr: async () => false };
const run = (name: string, text: string) => processFile(new File([text], name, { type: 'text/plain' }), opts, hooks);

describe('Pedido do usuário: petição × contestação × réplica', () => {
  it('o texto livre do usuário vira o confronto, sem avisos', () => {
    const s = parseInstructions(PEDIDO);
    expect(s.sections.map((x) => x.label)).toEqual(['Pedidos', 'Contestação', 'Réplica']);
    expect(s.compare).toBe(true);
    expect(s.ignored).toEqual([]);
  });

  it('três arquivos separados viram um MD único com o confronto pedido a pedido', async () => {
    const results = [await run('peticao.txt', PETICAO), await run('contestacao.txt', CONTESTACAO), await run('replica.txt', REPLICA)];
    expect(results.map((r) => r.documentType)).toEqual(['Petição inicial', 'Contestação', 'Réplica']);
    expect(confrontoPieces(results)).toBeTruthy();
    const md = mergedMarkdown(results, { title: 'Confronto', toc: true, confronto: true });
    const bloco = (n: number) => md.split(/^### /m)[n];
    expect(bloco(1)).toMatch(/^1\. a\) pagamento de horas extras/);
    expect(bloco(1)).toContain('das 8h às 17h, conforme os controles de ponto');
    expect(bloco(1)).toContain('impugna os controles de ponto');
    expect(bloco(2)).toContain('sempre usufruiu de uma hora de intervalo intrajornada');
    expect(bloco(2)).toContain('almoçava em apenas 15 minutos');
    expect(bloco(3)).toContain('Inexistiu assédio');
    expect(bloco(3)).toContain('assédio do gerente está comprovado');
    // trechos são literais
    const literal = [PETICAO, CONTESTACAO, REPLICA].join(' ').replace(/\s+/g, ' ');
    for (const q of md.matchAll(/“([^”]+)”/g)) expect(literal).toContain(q[1].replace(/ \[…\]$/, ''));
  });

  it('um único PDF com as três peças também gera o confronto', async () => {
    const r = await run('processo.txt', [PETICAO, CONTESTACAO, REPLICA].join('\n\n'));
    expect(r.markdown).toContain('## Confronto por pedido');
    expect(r.markdown).toContain('Inexistiu assédio');
    expect(r.markdown).toContain('assédio do gerente está comprovado');
  });

  it('nada reconhecido: usa estrutura padrão, sem bloquear', () => {
    const s = parseInstructions('Faça ficar bonito e organizado.');
    expect(s.fallback).toBe(true);
    expect(s.sections.length).toBeGreaterThan(0);
    expect(s.ignored).toEqual([]);
  });
});
