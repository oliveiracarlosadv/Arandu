// Junta vários resultados em um único Markdown. Cada documento mantém a identificação de origem;
// os conteúdos não são misturados.

import JSZip from 'jszip';
import type { ProcessResult } from '../../types';
import { downloadBlob, safeFileName } from '../../utils/format';
import { batchIndexMarkdown, uniqueNames } from './exporters';
import { buildConfronto, paragraphsFromText } from '../custom/confronto';
import { fold } from '../custom/instructions';

export interface MergeOptions {
  title: string;
  toc: boolean;
  /** Inclui o confronto pedido a pedido (petição × contestação × réplica). */
  confronto?: boolean;
  confrontoFormat?: 'tabela' | 'lista';
}

const kind = (r: ProcessResult) => fold(r.legal?.documentType ?? r.documentType);

/** Petição com pedidos e ao menos uma resposta (contestação ou réplica) entre os documentos. */
export function confrontoPieces(results: ProcessResult[]) {
  const peticao = results.find((r) => kind(r).startsWith('peticao') && r.legal?.requests.length)
    ?? results.find((r) => !kind(r).startsWith('contestacao') && !kind(r).startsWith('replica') && (r.legal?.requests.length ?? 0) > 0);
  const contestacao = results.find((r) => kind(r).startsWith('contestacao'));
  const replica = results.find((r) => kind(r).startsWith('replica'));
  return peticao && (contestacao || replica) ? { peticao, contestacao, replica } : undefined;
}

/** Prepara um documento para entrar no arquivo único: rebaixa títulos e isola YAML e notas de rodapé. */
function embed(md: string, n: number): string {
  let text = md.replace(/\r\n/g, '\n');
  const yaml = /^---\n([\s\S]*?)\n---\n+/.exec(text);
  let meta = '';
  if (yaml) {
    meta = yaml[1].split('\n').map((l) => `- ${l}`).join('\n');
    text = text.slice(yaml[0].length);
  }
  let fence = false;
  let titleDropped = false;
  const lines = text.split('\n').flatMap((l) => {
    if (/^\s*(```|~~~)/.test(l)) fence = !fence;
    if (fence) return [l];
    // O H1 do documento é substituído pelo título "Documento N".
    if (!titleDropped && /^# /.test(l)) { titleDropped = true; return []; }
    const h = /^(#{1,6})( .*)$/.exec(l);
    const shifted = h ? '#'.repeat(Math.min(6, h[1].length + 1)) + h[2] : l;
    return [shifted.replace(/\[\^([^\]]+)\]/g, `[^d${n}-$1]`)];
  });
  return [meta, lines.join('\n').trim()].filter(Boolean).join('\n\n');
}

export function mergedMarkdown(results: ProcessResult[], opts: MergeOptions): string {
  const inline = (s: string) => s.replace(/\s+/g, ' ').trim();
  const parts = [`# ${inline(opts.title) || 'Documentos reunidos'}`, `> ${results.length} documento(s) reunido(s). Cada um está identificado pelo arquivo de origem.`];
  const pieces = opts.confronto ? confrontoPieces(results) : undefined;
  if (opts.toc) parts.push(`## Sumário\n\n${[...(pieces ? ['Confronto por pedido'] : []), ...results.map((r, i) => `${i + 1}. ${inline(r.fileName)} (${r.documentType})`)].join('\n')}`);
  if (pieces) {
    parts.push(buildConfronto({
      requests: pieces.peticao.legal!.requests,
      defesa: pieces.contestacao ? paragraphsFromText(pieces.contestacao.rawText, pieces.contestacao.markdown) : [],
      replica: pieces.replica ? paragraphsFromText(pieces.replica.rawText, pieces.replica.markdown) : [],
      labels: {
        pedido: `Petição inicial — ${inline(pieces.peticao.fileName)}`,
        ...(pieces.contestacao ? { defesa: 'Contestação' } : {}),
        ...(pieces.replica ? { replica: 'Réplica' } : {}),
      },
      format: opts.confrontoFormat,
    }));
  }
  results.forEach((r, i) => parts.push('---', `## Documento ${i + 1}: ${inline(r.fileName)}`, embed(r.markdown, i + 1)));
  return parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export function downloadMerged(results: ProcessResult[], opts: MergeOptions) {
  downloadBlob(new Blob([mergedMarkdown(results, opts)], { type: 'text/markdown;charset=utf-8' }), `${safeFileName(opts.title)}.md`);
}

/** ZIP com o MD único e, se pedido, também os MDs separados e o índice. */
export async function buildMergedZip(results: ProcessResult[], opts: MergeOptions, includeSeparate: boolean): Promise<Blob> {
  const zip = new JSZip();
  zip.file(`${safeFileName(opts.title)}.md`, mergedMarkdown(results, opts));
  if (includeSeparate) {
    const names = uniqueNames(results, 'md').map((n) => `documentos/${n}`);
    results.forEach((r, i) => zip.file(names[i], r.markdown));
    zip.file('INDICE.md', batchIndexMarkdown(results, names));
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export async function downloadMergedZip(results: ProcessResult[], opts: MergeOptions, includeSeparate: boolean) {
  downloadBlob(await buildMergedZip(results, opts, includeSeparate), `${safeFileName(opts.title)}.zip`);
}
