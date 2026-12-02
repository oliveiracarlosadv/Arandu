// Separa um PDF integral de processo nas suas peças (petição, contestação, réplica…).
// 1º critério: o identificador do documento que o PJe imprime no rodapé de cada página
//   ("Documento assinado eletronicamente por …, em dd/mm/aaaa, às hh:mm:ss - 1a2b3c4").
// 2º critério (sem rodapé do PJe): a abertura típica de cada peça ("vem apresentar CONTESTAÇÃO").

import type { Block } from '../../types';

export type PieceKind = 'peticao' | 'contestacao' | 'replica' | 'outro';
export interface Piece { kind: PieceKind; blocks: Block[]; firstPage?: number; lastPage?: number; id?: string }

/** Carimbos e rodapés do PJe que não são conteúdo da peça. */
export const STAMP = /documento assinado eletronicamente|assinado eletronicamente por|^\s*fls\.?:?\s*\d+\s*$|\bnum\.\s*\d{5,}\s*-\s*p[áa]g|https?:\/\/pje\.|n[úu]mero do documento:|c[óo]digo (de|da) autentica|juntado em:|\bid\.?\s+[0-9a-f]{6,10}\s*-?\s*p[áa]g/i;

const PJE_ID = /assinado eletronicamente por .{3,160}?\bem \d{2}\/\d{2}\/\d{4}[^-\n]{0,30}-\s*([0-9a-f]{6,10})\b|\bnum\.\s*(\d{6,})\s*-\s*p[áa]g/i;

const textOf = (b: Block) => (b.kind === 'list' ? b.items.join(' ') : b.kind === 'table' ? b.rows.flat().join(' ') : 'text' in b ? b.text : '');

/** Tipo da peça pelo começo do texto (réplica antes de contestação: a réplica cita a contestação). */
export function pieceKindOf(head: string): PieceKind {
  const t = head.slice(0, 4000);
  // "vem … apresentar CONTESTAÇÃO": quem fala é a própria parte (exclui citações, que só mandam "apresentar defesa").
  const vem = (what: string) => new RegExp(`\\bv[eê]m\\b[^]{0,400}?\\b(?:apresentar|oferecer|ofertar|propor|ajuizar|interpor|ingressar com|manifestar-se|opor)\\b[^.]{0,60}?\\b(?:${what})`, 'i').test(t);
  if (/^\s*r[ée]plica\b/im.test(t) || vem('r[ée]plica|impugna[çc][ãa]o\\s+(?:[àa]|da)\\s+(?:contesta|defesa)|manifesta[çc][ãa]o\\s+sobre\\s+a\\s+(?:contesta|defesa)')) return 'replica';
  if (/^\s*contesta[çc][ãa]o\s*[.:]?\s*$/im.test(t) || vem('contesta[çc][ãa]o|defesa')) return 'contestacao';
  if (vem('reclama[çc][ãa]o|a[çc][ãa]o|demanda')) return 'peticao';
  return 'outro';
}

export function segmentPieces(blocks: Block[]): Piece[] {
  // Identificador do documento por página
  const pageOf: (number | undefined)[] = [];
  const idByPage = new Map<number, string>();
  let page: number | undefined;
  for (const b of blocks) {
    if (b.kind === 'pagebreak') page = b.page;
    const p = ('page' in b && b.page) || page;
    pageOf.push(p);
    const m = PJE_ID.exec(textOf(b));
    if (m && p !== undefined && !idByPage.has(p)) idByPage.set(p, (m[1] ?? m[2]).toLowerCase());
  }

  if (new Set(idByPage.values()).size >= 2) {
    const pieces: Piece[] = [];
    let current: Piece | undefined;
    let lastId: string | undefined;
    blocks.forEach((b, i) => {
      const p = pageOf[i];
      const id = (p !== undefined ? idByPage.get(p) : undefined) ?? lastId;
      if (!current || id !== current.id) {
        current = { kind: 'outro', blocks: [], id, firstPage: p, lastPage: p };
        pieces.push(current);
      }
      lastId = id;
      current.blocks.push(b);
      current.lastPage = p;
    });
    for (const pc of pieces) pc.kind = pieceKindOf(pc.blocks.filter((b) => !STAMP.test(textOf(b))).map(textOf).join('\n'));
    return pieces;
  }

  // Sem rodapé do PJe: corta onde começa uma peça típica.
  const starts: { at: number; kind: PieceKind }[] = [];
  blocks.forEach((b, i) => {
    const t = textOf(b);
    if (!t || t.length > 1500) return;
    const k = pieceKindOf(t);
    const isOpening = (k === 'peticao' && /excelent[íi]ssim|\bvem\b/i.test(t)) || (k !== 'peticao' && k !== 'outro' && (/^\s*(r[ée]plica|contesta[çc][ãa]o|impugna)/i.test(t) || /\bvem\b|\bapresentar\b/i.test(t)));
    if (isOpening && (!starts.length || starts[starts.length - 1].kind !== k)) starts.push({ at: i, kind: k });
  });
  if (!starts.length) return [{ kind: 'outro', blocks }];
  const pieces: Piece[] = [];
  if (starts[0].at > 0) pieces.push({ kind: 'outro', blocks: blocks.slice(0, starts[0].at) });
  starts.forEach((s, i) => pieces.push({ kind: s.kind, blocks: blocks.slice(s.at, starts[i + 1]?.at ?? blocks.length) }));
  return pieces;
}

/** Blocos da 1ª peça do tipo pedido (a peça principal; anexos têm outro identificador). */
export function pieceBlocksOf(blocks: Block[], kind: PieceKind): Block[] {
  return segmentPieces(blocks).find((p) => p.kind === kind)?.blocks ?? [];
}

/**
 * Pedidos da petição: itens a), b), 1., I – … depois de "DOS PEDIDOS" ou de "…requer:".
 * Junta as linhas quebradas de cada item e ignora carimbos e rodapés.
 */
export function extractRequestItems(blocks: Block[]): { value: string; page?: number }[] {
  const lines: { t: string; page?: number; heading: boolean }[] = [];
  let page: number | undefined;
  for (const b of blocks) {
    if (b.kind === 'pagebreak') { page = b.page; continue; }
    const p = ('page' in b && b.page) || page;
    const parts = b.kind === 'list' ? b.items : b.kind === 'table' ? [] : 'text' in b ? [b.text] : [];
    for (const t of parts) if (t.trim() && !STAMP.test(t)) lines.push({ t: t.trim(), page: p, heading: b.kind === 'heading' });
  }
  const MARK = /^\(?(?:[a-z]{1,2}|\d{1,2}|[ivxlc]{1,5})[).–-]\s+/i;
  const isAnchor = (t: string) => /^(?:[\divx]+\s*[–.)-]+\s*)?d[oa]s?\s+(pedidos?|requerimentos?)\b/i.test(t) || /\brequer(?:-se)?\b[^:]{0,60}:\s*$/i.test(t);
  // Âncoras seguidas (em poucas linhas) por itens a), b), 1.… — uma petição pode ter várias listas
  // (pedidos de mérito e requerimentos processuais): todas entram, na ordem do texto.
  const anchors = lines.map((l, i) => (isAnchor(l.t) && lines.slice(i + 1, i + 7).some((x) => MARK.test(x.t)) ? i : -1)).filter((i) => i >= 0);
  const END = /^(d[áa]-se [àa] causa|termos em que|nestes termos|nesses termos|pede (e espera )?deferimento|protesta(?:-se)? (?:provar|por todos)|valor da causa|requer,? (?:ainda|por fim))|^[A-ZÀ-Ú][\wÀ-ú.' -]{2,40}(?:\/[A-Z]{2})?,\s*\d{1,2}º? de [a-zç]+ de \d{4}/i;
  const items: { value: string; page?: number }[] = [];
  let until = -1;
  for (const anchor of anchors) {
    if (anchor < until) continue; // a âncora que encerrou a lista anterior abre a próxima
    let started = false;
    let i = anchor + 1;
    for (; i < lines.length; i++) {
      const l = lines[i];
      if (END.test(l.t)) break;
      if (/\brequer(?:-se)?\b[^:]{0,60}:\s*$/i.test(l.t)) { if (started) break; continue; }
      if (MARK.test(l.t)) { items.push({ value: l.t, page: l.page }); started = true; continue; }
      if (l.heading && started) break; // nova seção da peça
      // frase de fecho colada ao último item ("… Nesses termos, pede deferimento.")
      if (started) {
        const cut = l.t.search(/\b(nestes|nesses) termos\b|\bpede (e espera )?deferimento\b/i);
        items[items.length - 1].value += ' ' + (cut >= 0 ? l.t.slice(0, cut) : l.t);
        if (cut >= 0) break;
      }
      if (items.length >= 80) break;
    }
    until = i;
  }
  for (const it of items) {
    const cut = it.value.search(/\b(nestes|nesses) termos\b|\bpede (e espera )?deferimento\b/i);
    if (cut > 0) it.value = it.value.slice(0, cut);
  }
  return items.map((it) => ({ ...it, value: it.value.replace(/\s+/g, ' ').trim() }));
}
