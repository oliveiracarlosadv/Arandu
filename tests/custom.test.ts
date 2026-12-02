import { describe, expect, it } from 'vitest';
import { parseInstructions, hasInstructions } from '../src/modules/custom/instructions';
import { buildCustomMarkdown } from '../src/modules/custom/customMarkdown';
import { analyzeLegal } from '../src/modules/legal/extractor';
import { textToBlocks } from '../src/modules/txt/txtExtractor';
import { SENTENCA_TXT } from './fixtures/sentenca';

const blocks = textToBlocks(SENTENCA_TXT);
const build = (t: string) => buildCustomMarkdown(parseInstructions(t), { blocks, legal: analyzeLegal(blocks, SENTENCA_TXT), title: 'sentenca', fileName: 'sentenca.txt', pageCount: 1, documentType: 'Sentença', includePageMarkers: false });
const heads = (md: string) => [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
const labels = (t: string) => parseInstructions(t).sections.map((s) => s.label);

describe('Interpretação da descrição', () => {
  it('lista numerada com formatos', () => {
    const s = parseInstructions('1. Identificação\n2. Partes em tabela\n3. Fatos\n4. Pedidos: em lista');
    expect(s.sections).toEqual([
      { label: 'Identificação', field: 'identificacao', format: undefined },
      { label: 'Partes', field: 'partes', format: 'tabela' },
      { label: 'Fatos', field: undefined, format: undefined },
      { label: 'Pedidos', field: 'pedidos', format: 'lista' },
    ]);
    expect(s.ignored).toEqual([]);
  });
  it('frase corrida, em ordem', () => {
    expect(labels('Quero que comece com as partes, depois os pedidos, em seguida os valores e por fim o resultado.')).toEqual(['Partes', 'Pedidos', 'Valores', 'Resultado da decisão']);
    expect(labels('Estrutura: Relatório, Fundamentação, Dispositivo')).toEqual(['Relatório', 'Fundamentação', 'Dispositivo']);
  });
  it('opções gerais', () => {
    const s = parseInstructions('Título: Ficha\nNumere as seções\nSumário no início\nMetadados em YAML\nSem número de página\nDestaque valores, datas e prazos em negrito\nSem advogados e jurisprudência');
    expect(s).toMatchObject({ title: 'Ficha', numbered: true, toc: true, yaml: true, pageRefs: false, bold: ['valores', 'datas', 'prazos'], excluded: ['advogados', 'jurisprudência citada'], sections: [], ignored: [] });
  });
  it('declara o que não consegue atender', () => {
    const s = parseInstructions('Traduza para o inglês. Use um tom divertido');
    expect(s.ignored.map((x) => x.text)).toEqual(['Traduza para o inglês', 'Use um tom divertido']);
    expect(s.fallback).toBe(true); // não bloqueia: usa a estrutura padrão
    expect(hasInstructions(s)).toBe(true);
  });
});

describe('Montagem do Markdown personalizado', () => {
  it('respeita a ordem e mantém o conteúdo integral ao final', () => {
    const { markdown, partial } = build('Estrutura: Dispositivo, Partes em tabela, Relatório');
    expect(heads(markdown)).toEqual(['Dispositivo', 'Partes', 'Relatório', 'Conteúdo original extraído']);
    expect(markdown).toContain('| Reclamante | MARIA DAS GRAÇAS SOUZA |');
    expect(partial).toBe(false);
  });
  it('"apenas" gera resultado parcial e avisa', () => {
    const r = build('Apenas: Partes, Valores');
    expect(heads(r.markdown)).toEqual(['Partes', 'Valores']);
    expect(r.partial).toBe(true);
    expect(r.warnings.join()).toContain('Resultado parcial');
  });
  it('seção inexistente não é inventada', () => {
    const r = build('1. Laudo médico\n2. Partes');
    expect(r.markdown).toContain('## Laudo médico\n\nNão identificado no documento.');
    expect(r.warnings.join()).toContain('Laudo médico');
  });
  it('negrito, numeração, sumário e YAML', () => {
    const { markdown } = build('Estrutura: Partes, Valores\nDestaque valores e datas\nNumere as seções\nSumário\nYAML');
    expect(markdown.startsWith('---\narquivo: "sentenca.txt"')).toBe(true);
    expect(markdown).toContain('## 1. Partes');
    expect(markdown).toContain('**R$ 12.345,67**');
    expect(markdown).toContain('**25 de novembro de 2026**');
    expect(markdown).toContain('- 2. Valores');
    expect(markdown).not.toContain('****');
  });
  it('todo texto das seções é literal', () => {
    const flat = SENTENCA_TXT.replace(/\s+/g, ' ');
    const { markdown } = build('Apenas: Dispositivo, Relatório');
    for (const l of markdown.split('\n').filter((x) => x && !/^[#>]/.test(x))) expect(flat).toContain(l);
  });
});
