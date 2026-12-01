import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildMergedZip, mergedMarkdown } from '../src/modules/batch/merge';
import type { ProcessResult } from '../src/types';

const r = (fileName: string, markdown: string) => ({ id: fileName + markdown.length, fileName, markdown, documentType: 'Contrato', pageCount: 1, durationMs: 1, stats: { originalTokens: 1, finalTokens: 1, reductionCounted: false, reductionPct: 0 } }) as unknown as ProcessResult;
const docs = [r('a.pdf', '---\ntipo: "Contrato"\n---\n\n# A\n\n## Objeto\n\nTexto A[^1]\n\n[^1]: nota A\n'), r('a.pdf', '# B\n\nTexto B[^1]\n\n[^1]: nota B\n\n```\n# código\n```\n')];

describe('Juntar documentos', () => {
  it('identifica a origem e não mistura títulos, notas e YAML', () => {
    const md = mergedMarkdown(docs, { title: 'Reunião', toc: true });
    expect(md.match(/^# /gm)?.length).toBe(2); // título + linha dentro do bloco de código
    expect(md).toContain('## Documento 1: a.pdf');
    expect(md).toContain('## Documento 2: a.pdf');
    expect(md).toContain('### Objeto');
    expect(md).toContain('[^d1-1]: nota A');
    expect(md).toContain('[^d2-1]: nota B');
    expect(md).toContain('- tipo: "Contrato"');
    expect(md.indexOf('Texto A')).toBeLessThan(md.indexOf('Documento 2:'));
  });
  it('ZIP único, com nomes repetidos preservados', async () => {
    const zip = await JSZip.loadAsync(await (await buildMergedZip(docs, { title: '0000123-45.2026.5.08.0002', toc: false }, true)).arrayBuffer());
    expect(Object.keys(zip.files).filter((f) => !zip.files[f].dir).sort()).toEqual(['0000123-45.2026.5.08.0002.md', 'INDICE.md', 'documentos/a (2).md', 'documentos/a.md']);
    const only = await JSZip.loadAsync(await (await buildMergedZip(docs, { title: 'X', toc: false }, false)).arrayBuffer());
    expect(Object.keys(only.files)).toEqual(['X.md']);
  });
});
