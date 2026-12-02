// Monta o Markdown conforme a especificação do usuário. Só reorganiza texto literal do documento:
// seção pedida que não existe aparece como "Não identificado no documento."

import type { Block, Evidence, LegalAnalysis } from '../../types';
import { extractiveSummary } from '../ai/extractiveSummary';
import { parseDate } from '../legal/extractor';
import { NOT_FOUND } from '../legal/legalMarkdown';
import { PATTERNS } from '../legal/patterns';
import { renderMarkdown } from '../markdown/renderer';
import { escapeTableCell } from '../../utils/text';
import { buildConfronto, paragraphsFromBlocks } from './confronto';
import { extractRequestItems, segmentPieces, STAMP } from './pieces';
import { fold, type BoldTarget, type CustomSection, type CustomSpec, type SectionFormat } from './instructions';

export interface CustomInput {
  blocks: Block[];
  legal: LegalAnalysis;
  title: string;
  fileName: string;
  pageCount: number;
  documentType: string;
  includePageMarkers: boolean;
}

const core = (s: string) => fold(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\b(d[oae]s?|[ivx]+|\d+)\b/g, ' ').replace(/\s+/g, ' ').trim();

/** Títulos equivalentes usados em peças e decisões brasileiras. */
const HEADING_SYNONYMS: Record<string, string[]> = {
  fatos: ['fatos', 'relatorio', 'historico', 'sintese fatica', 'breve relato'],
  fundamentos: ['fundamentos', 'fundamentacao', 'direito', 'merito', 'razoes de decidir'],
  'resultado decisao': ['dispositivo', 'conclusao', 'decisao', 'acordao'],
  pedidos: ['pedidos', 'pedido', 'requerimentos', 'requerimento'],
  contestacao: ['contestacao', 'defesa', 'resposta reu'],
  replica: ['replica', 'impugnacao contestacao', 'manifestacao sobre contestacao', 'manifestacao sobre defesa'],
};

/** Índices [início, fim) das seções do documento cujo título corresponde ao nome pedido (ou a um sinônimo). */
function headingRanges(blocks: Block[], name: string): [number, number][] {
  const base = core(name);
  for (const want of HEADING_SYNONYMS[base] ?? [base]) {
    const r = headingRangesExact(blocks, want);
    if (r.length) return r;
  }
  return [];
}

function headingRangesExact(blocks: Block[], want: string): [number, number][] {
  if (want.length < 3) return [];
  const out: [number, number][] = [];
  blocks.forEach((b, i) => {
    if (b.kind !== 'heading') return;
    const h = core(b.text);
    if (h !== want && !new RegExp(`(^| )${want}( |$)`).test(h)) return;
    if (out.length && i < out[out.length - 1][1]) return;
    let end = i + 1;
    while (end < blocks.length) {
      const c = blocks[end];
      if (c.kind === 'heading' && c.level <= b.level) break;
      end++;
    }
    out.push([i, end]);
  });
  return out;
}

function chronology(blocks: Block[]): Evidence[] {
  const re = new RegExp(`${PATTERNS.dateNumeric.source}|${PATTERNS.dateLong.source}`, 'gi');
  const ev: { ts: number; value: string; page?: number }[] = [];
  let page: number | undefined;
  for (const b of blocks) {
    if (b.kind === 'pagebreak') { page = b.page; continue; }
    const texts = b.kind === 'list' ? b.items : b.kind === 'table' ? b.rows.map((r) => r.join(' | ')) : 'text' in b ? [b.text] : [];
    for (const t of texts) for (const m of STAMP.test(t) ? [] : t.matchAll(re)) {
      const ts = parseDate(m[0]);
      if (ts === null) continue;
      const i = m.index ?? 0;
      const start = Math.max(0, t.lastIndexOf('. ', i) + 1);
      const rel = t.slice(i + m[0].length).search(/\.(\s|$)/);
      ev.push({ ts, value: `${m[0]} — ${t.slice(start, rel < 0 ? t.length : i + m[0].length + rel + 1).trim()}`, page: b.page ?? page });
    }
  }
  // Limite: processos longos têm centenas de datas; mantém as 200 primeiras em ordem cronológica.
  return ev.sort((a, b) => a.ts - b.ts).filter((e, i, l) => l.findIndex((x) => x.value === e.value) === i).slice(0, 200);
}

function fieldItems(a: LegalAnalysis, blocks: Block[], s: CustomSection): { items: Evidence[]; pairs?: boolean } {
  switch (s.field) {
    case 'identificacao':
      return { pairs: true, items: [
        ...(a.isLegal && a.documentType !== NOT_FOUND ? [{ value: `Tipo: ${a.documentType}` }] : []),
        ...a.processNumbers.map((e) => ({ ...e, value: `Processo: ${e.value}` })),
        ...a.tribunal.slice(0, 2).map((e) => ({ ...e, value: `Tribunal: ${e.value}` })),
        ...(a.documentDate ? [{ ...a.documentDate, value: `Data do documento: ${a.documentDate.value}` }] : []),
      ] };
    case 'tribunal': return { items: [...a.tribunal, ...a.orgao, ...a.comarca, ...(a.tribunal.length || !a.tribunalFromCnj ? [] : [{ value: `Pelo número CNJ: ${a.tribunalFromCnj}` }])] };
    case 'partes': return { pairs: true, items: a.parties.map((p) => ({ value: `${p.role}: ${p.name}`, page: p.page })) };
    case 'advogados': return { pairs: true, items: a.lawyers.map((l) => ({ value: `${l.name ?? 'Nome não identificado'}: ${l.oab}`, page: l.page })) };
    case 'datas': return { items: a.dates };
    case 'pedidos': return { items: a.requests };
    case 'leis': return { items: a.statutes };
    case 'jurisprudencia': return { items: a.caseLaw };
    case 'fundamentos': return { items: a.legalGrounds };
    case 'valores': return { items: a.monetaryValues };
    case 'obrigacoes': return { items: a.obligations };
    case 'prazos': return { items: a.deadlines };
    case 'resultado': return { items: a.decisionResult };
    case 'cronologia': return { items: chronology(blocks) };
    default: return { items: [] };
  }
}

function formatItems(items: Evidence[], format: SectionFormat | undefined, pairs: boolean, pages: boolean): string {
  const showPage = pages && items.some((e) => e.page);
  if (format === 'tabela') {
    const row = (c: string[]) => `| ${c.map(escapeTableCell).join(' | ')} |`;
    const cols = [...(pairs ? ['Campo', 'Informação'] : ['Item']), ...(showPage ? ['Página'] : [])];
    const rows = items.map((e) => {
      const i = pairs ? e.value.indexOf(': ') : -1;
      return [...(pairs ? (i > 0 ? [e.value.slice(0, i), e.value.slice(i + 2)] : ['', e.value]) : [e.value]), ...(showPage ? [e.page ? String(e.page) : ''] : [])];
    });
    return [row(cols), `|${cols.map(() => '-').join('|')}|`, ...rows.map(row)].join('\n');
  }
  return items.map((e) => `- ${e.value}${pages && e.page ? ` _(p. ${e.page})_` : ''}`).join('\n');
}

function reformat(blocks: Block[], format?: SectionFormat): Block[] {
  if (!format) return blocks;
  const out: Block[] = [];
  for (const b of blocks) {
    if (b.kind !== 'paragraph' && b.kind !== 'list') { out.push(b); continue; }
    const items = b.kind === 'list' ? b.items : [b.text];
    const last = out[out.length - 1];
    if (format === 'lista') {
      if (last?.kind === 'list' && b.kind === 'paragraph' && !last.ordered) last.items = [...last.items, ...items];
      else out.push(b.kind === 'list' ? { ...b } : { kind: 'list', ordered: false, items, page: b.page });
    } else if (last?.kind === 'table' && last.rows[0][0] === 'Conteúdo' && last.rows[0].length === 2) {
      last.rows.push(...items.map((t) => [t.trim(), b.page ? String(b.page) : '']));
    } else out.push({ kind: 'table', rows: [['Conteúdo', 'Página'], ...items.map((t) => [t.trim(), b.page ? String(b.page) : ''])], page: b.page });
  }
  return out;
}

const DEADLINE = /\bprazo (?:de|m[áa]ximo de|legal de)\s+\d{1,3}\s*(?:\([a-zç ]+\)\s*)?(?:dias?|horas?|meses|anos)(?:\s+[úu]teis)?/gi;
function applyBold(md: string, targets: BoldTarget[], a: LegalAnalysis): string {
  const res: RegExp[] = [];
  if (targets.includes('prazos')) res.push(DEADLINE);
  if (targets.includes('processo')) res.push(PATTERNS.cnj);
  if (targets.includes('valores')) res.push(PATTERNS.money);
  if (targets.includes('datas')) res.push(PATTERNS.dateNumeric, PATTERNS.dateLong);
  if (targets.includes('leis')) res.push(PATTERNS.article);
  if (targets.includes('partes')) for (const p of a.parties) res.push(new RegExp(p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'));
  return md.split('\n').map((line) => {
    if (/^#|^<!--|^> Fonte/.test(line)) return line;
    return res.reduce((l, re) => l.split(/(\*\*[^*]+\*\*)/).map((seg, i) => (i % 2 ? seg : seg.replace(new RegExp(re.source, re.flags), (m) => (m.trim() ? `**${m.trim()}**${/\s$/.test(m) ? ' ' : ''}` : m)))).join(''), line);
  }).join('\n');
}

export function buildCustomMarkdown(spec: CustomSpec, input: CustomInput): { markdown: string; warnings: string[]; partial: boolean } {
  const warnings: string[] = [];
  const pages = spec.pageRefs ?? true;
  const markers = spec.pageRefs ?? input.includePageMarkers;
  const removed: string[] = [];
  let blocks = input.blocks.map((b) => ({ ...b }) as Block);
  for (const name of spec.excluded) {
    const ranges = headingRanges(blocks, name);
    if (!ranges.length) continue;
    removed.push(name);
    blocks = blocks.filter((_, i) => !ranges.some(([a, z]) => i >= a && i < z));
  }
  const kept = spec.excluded.filter((n) => !removed.includes(n));
  if (removed.length) warnings.push(`Trechos retirados a seu pedido: ${removed.join(', ')}.`);
  if (kept.length) warnings.push(`Sem seção própria no documento para retirar: ${kept.join(', ')}. O texto que os menciona foi mantido.`);

  const render = (b: Block[], by: number, withMarkers: boolean) =>
    renderMarkdown(b.map((x) => (x.kind === 'heading' ? { ...x, level: Math.min(6, x.level + by) as 1 } : x)), { mode: 'fidelity', includePageMarkers: withMarkers }).trim();
  const full = () => render(reformat(blocks, spec.sections.length ? undefined : spec.globalFormat), spec.sections.length ? 1 : 0, markers) || NOT_FOUND;

  // Peças: o documento inteiro é a peça pedida (arquivo da contestação) ou um trecho dele (PDF do processo).
  const docType = fold(input.documentType);
  const pieces = segmentPieces(blocks);
  const hasPieces = pieces.some((p) => p.kind !== 'outro') && pieces.length > 1;
  const pieceBlocks = (field: 'contestacao' | 'replica'): Block[] => {
    if (docType.startsWith(field)) return blocks;
    if (hasPieces) return pieces.find((p) => p.kind === field)?.blocks ?? [];
    return headingRanges(blocks, field === 'contestacao' ? 'Contestação' : 'Réplica').flatMap(([a, z]) => blocks.slice(a + 1, z));
  };
  const peticaoBlocks = hasPieces ? pieces.find((p) => p.kind === 'peticao')?.blocks ?? [] : blocks;
  const requests = (() => {
    const r = extractRequestItems(peticaoBlocks);
    return r.length ? r : input.legal.requests;
  })();
  const isPeticao = docType.startsWith('peticao') || requests.length > 0;
  let confronto: string | undefined;
  if (spec.compare && isPeticao) {
    const defesa = paragraphsFromBlocks(pieceBlocks('contestacao'));
    const replica = paragraphsFromBlocks(pieceBlocks('replica'));
    // No mesmo arquivo há petição e ao menos uma das respostas (ex.: PDF integral do processo).
    if (!docType.startsWith('contestacao') && !docType.startsWith('replica') && (defesa.length || replica.length)) {
      confronto = buildConfronto({ requests, defesa, replica, pages });
    }
  }

  const missing: string[] = [];
  const sections: { label: string; body: string }[] = spec.sections.flatMap((s): { label: string; body: string }[] => {
    const format = s.format ?? spec.globalFormat;
    if (s.field === 'contestacao' || s.field === 'replica') {
      const own = pieceBlocks(s.field);
      if (own.some((b) => b.kind !== 'pagebreak')) return [{ label: s.label, body: render(reformat(own, format), docType.startsWith(s.field) ? 2 : 1, false) }];
      if (spec.compare) return []; // no confronto entre arquivos, cada peça aparece no seu próprio arquivo
      missing.push(s.label);
      return [{ label: s.label, body: NOT_FOUND }];
    }
    // Arquivo da contestação/réplica: não repete "Pedidos" (vêm da petição, em outro arquivo).
    if (spec.compare && s.field === 'pedidos' && !isPeticao) return [];
    return [sectionOf(s, format)];
  });
  if (confronto) sections.unshift({ label: '', body: confronto });

  function sectionOf(s: CustomSection, format: SectionFormat | undefined): { label: string; body: string } {
    if (s.field === 'integral') return { label: s.label, body: full() };
    if (s.field === 'resumo') return { label: s.label, body: `> Frases literais selecionadas do documento (sem IA).\n\n${extractiveSummary(blocks).replace(/ _\(p\. \d+\)_/g, (m) => (pages ? m : ''))}` };
    const ranges = headingRanges(blocks, s.label);
    const own = ranges.flatMap(([a, z]) => blocks.slice(a + 1, z));
    if (own.some((b) => b.kind !== 'pagebreak')) return { label: s.label, body: render(reformat(own, format), 1, false) };
    const f = fieldItems(input.legal, blocks, s);
    if (f.items.length) return { label: s.label, body: formatItems(f.items, format, !!f.pairs, pages) };
    missing.push(s.label);
    return { label: s.label, body: NOT_FOUND };
  }
  if (missing.length) warnings.push(`Seções pedidas e não identificadas no documento: ${missing.join(', ')}.`);
  const partial = (spec.only && sections.length > 0 && !spec.sections.some((s) => s.field === 'integral')) || removed.length > 0;
  if (spec.only && sections.length && partial) warnings.push('Resultado parcial: contém só as seções pedidas, sem o conteúdo integral do documento.');
  if (sections.length && !spec.only && !spec.sections.some((s) => s.field === 'integral')) sections.push({ label: 'Conteúdo original extraído', body: full() });

  const heading = (l: string, i: number) => (spec.numbered ? `${i + 1}. ${l}` : l);
  const labeled = sections.filter((s) => s.label);
  const parts: string[] = [];
  if (spec.yaml) {
    const a = input.legal;
    const meta: [string, string | number | undefined][] = [['arquivo', input.fileName], ['tipo', input.documentType], ['paginas', input.pageCount], ['processo', a.processNumbers[0]?.value], ['tribunal', a.tribunal[0]?.value], ['data', a.documentDate?.value]];
    parts.push(['---', ...meta.filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${JSON.stringify(v)}`), '---'].join('\n'));
  }
  parts.push(`# ${spec.title ?? input.title}`);
  if (!spec.hideSource && !spec.yaml) parts.push(`> Fonte: ${input.fileName} · ${input.pageCount} p. · ${input.documentType}`);
  if (spec.toc) {
    const entries = sections.length ? [...(confronto ? ['Confronto por pedido'] : []), ...labeled.map((s, i) => heading(s.label, i))] : blocks.flatMap((b) => (b.kind === 'heading' ? [b.text] : []));
    if (entries.length) parts.push(`## Sumário\n\n${entries.map((e) => `- ${e}`).join('\n')}`);
  }
  const body = sections.length ? sections.map((s) => (s.label ? `## ${heading(s.label, labeled.indexOf(s))}\n\n${s.body}` : s.body)).join('\n\n') : full();
  parts.push(applyBold(body, spec.bold, input.legal));
  if (spec.numbered && !sections.length) warnings.push('Numeração de seções não aplicada: a descrição não lista seções.');
  if (spec.ignored.length) warnings.push(`Instruções não aplicadas: ${spec.ignored.map((x) => `“${x.text}” (${x.reason})`).join('; ')}.`);
  return { markdown: parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() + '\n', warnings, partial };
}
