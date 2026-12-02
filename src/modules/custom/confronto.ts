// Confronto pedido a pedido: para cada pedido da petição, localiza (por palavras-chave) os trechos
// literais da contestação e da réplica que tratam do mesmo assunto. Nada é redigido: só transcrição
// com página; o que não for localizado é dito expressamente.

import type { Block, Evidence } from '../../types';
import { fold } from './instructions';
import { STAMP } from './pieces';

export interface Para { text: string; page?: number }

/** Parágrafos, itens de lista e citações de um trecho do documento, com página. */
export function paragraphsFromBlocks(blocks: Block[]): Para[] {
  const out: Para[] = [];
  let page: number | undefined;
  for (const b of blocks) {
    if (b.kind === 'pagebreak') { page = b.page; continue; }
    const p = b.page ?? page;
    if (b.kind === 'paragraph' || b.kind === 'quote') out.push({ text: b.text, page: p });
    else if (b.kind === 'list') b.items.forEach((t) => out.push({ text: t.trim(), page: p }));
  }
  return out.filter(usable);
}

const QUALIFICATION = /\bqualificad[oa]s?\b|\bpor (?:seu|sua|seus|suas|interm[ée]dio de (?:seu|sua)s?) (?:advogad|procurador|patron)|\bvem,?\s+(?:mui\s+)?respeitosamente|\b(?:em|na) ep[íi]grafe\b|\binscrit[oa] no (?:cpf|cnpj)/i;
/** Parágrafo que pode servir de argumento: não é carimbo, título nem qualificação das partes. */
function usable(p: Para): boolean {
  const t = p.text.trim();
  if (t.length < 40 || STAMP.test(t) || QUALIFICATION.test(t)) return false;
  const letters = t.replace(/[^A-Za-zÀ-ÿ]/g, '');
  return !(letters.length && letters.replace(/[^A-ZÀ-Þ]/g, '').length / letters.length > 0.8); // título em caixa alta
}

/** Parágrafos do texto extraído; a página vem dos marcadores do Markdown, quando houver. */
export function paragraphsFromText(rawText: string, markdown: string): Para[] {
  return rawText.split(/\n\s*\n/).map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => t.length >= 30).map((text) => {
    const idx = markdown.indexOf(text.slice(0, 40));
    const m = idx < 0 ? undefined : [...markdown.slice(0, idx).matchAll(/<!-- página (\d+) -->/g)].pop();
    return { text, page: m ? Number(m[1]) : undefined };
  }).filter(usable);
}

const STOP = new Set(('que para pela pelo pelas pelos com como mais sobre entre ante desde esta este esse essa isso isto seus suas seu sua dele dela deles delas cada todo toda todos todas demais quanto quando onde qual quais forma modo caso fato fatos ainda apenas sendo seja sejam ser sido foram tendo tem ter havia houve deve devem deverá dever deveria pois porque porém contudo assim então também conforme nos termos art artigo artigos inciso lei leis bem como dos das nas nos uma umas uns ' +
  'reclamante reclamantes reclamada reclamado reclamadas autor autora autores réu ré rés requerente requerida requerido parte partes empresa empregado empregador processo ação autos juízo juiz excelência vossa ' +
  'pedido pedidos pede pedem requer requerem requerimento postula pleiteia pugna condenação condenar condenada condenado pagamento pagar pago paga valor valores devido devida devidos devidas direito direitos ' +
  'improcedência improcedente procedência procedente total totalmente parcial parcialmente alegação alegações alega alegou sustenta impugna impugnação contesta contestação réplica defesa razão razões ' +
  'sentido presente vista acima abaixo referido referida mesmo mesma outro outra outros outras qualquer nenhum nenhuma tanto tais tal sempre nunca não sim muito pouco ' +
  // termos de remissão legal: aparecem em quase todo parágrafo jurídico e não indicam o assunto
  'constituição federal código civil processo trabalho consolidação clt cpc artigo artigos parágrafo inciso alínea seguintes súmula tst stf stj tribunal superior regional juízo vara exordial inicial autos').split(/\s+/).map((w) => fold(w)));

const stems = (t: string) => [...new Set((fold(t).match(/[a-z0-9]{4,}/g) ?? []).filter((w) => !STOP.has(w) && !/^\d+$/.test(w)).map((w) => w.slice(0, 6)))];

interface Match { para: Para; score: number; shared: string[] }

function bestMatches(request: string, paras: Para[], idf: Map<string, number>): Match[] {
  const req = stems(request);
  if (!req.length) return [];
  const scored = paras.map((para) => {
    const ps = new Set(stems(para.text));
    const shared = req.filter((s) => ps.has(s));
    return { para, shared, score: shared.reduce((a, s) => a + (idf.get(s) ?? 0), 0) };
  }).filter((m) => m.shared.length >= Math.min(2, req.length) && m.score >= 2.2).sort((a, b) => b.score - a.score);
  if (!scored.length) return [];
  return scored.filter((m, i) => i === 0 || (i === 1 && m.score >= scored[0].score * 0.85));
}

/** Frases do parágrafo que contêm as palavras em comum (texto literal), limitadas em tamanho. */
function excerpt(m: Match, max = 420): string {
  if (m.para.text.length <= max) return m.para.text; // parágrafo inteiro quando couber (mais contexto)
  const sentences = m.para.text.split(/(?<=[.;!?])\s+/);
  const hits = sentences.filter((s) => m.shared.some((st) => stems(s).includes(st)));
  let t = (hits.length ? hits : sentences).slice(0, 3).join(' ');
  if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, '') + ' […]';
  return t;
}

export interface ConfrontoInput {
  requests: Evidence[];
  defesa: Para[];
  replica: Para[];
  labels?: { pedido?: string; defesa?: string; replica?: string };
  /** Ignorado: o confronto é sempre em blocos por pedido (tabelas com textos longos ficam ilegíveis). */
  format?: 'tabela' | 'lista';
  pages?: boolean;
  headingLevel?: number;
}

export function buildConfronto(c: ConfrontoInput): string {
  const L = { pedido: 'Petição inicial', defesa: 'Contestação', replica: 'Réplica', ...c.labels };
  const h = '#'.repeat(c.headingLevel ?? 2);
  const all = [...c.defesa, ...c.replica];
  const df = new Map<string, number>();
  all.forEach((p) => stems(p.text).forEach((s) => df.set(s, (df.get(s) ?? 0) + 1)));
  const idf = new Map([...df].map(([s, n]) => [s, Math.log(1 + all.length / n)]));
  const pg = (p?: number) => (c.pages !== false && p ? ` (p. ${p})` : '');
  const rows = c.requests.map((r) => {
    const d = bestMatches(r.value, c.defesa, idf);
    const rp = bestMatches(r.value, c.replica, idf);
    const cell = (ms: Match[], who: string) => (ms.length ? ms.map((m) => `“${excerpt(m)}”${pg(m.para.page)}`).join(' / ') : `Não localizado na ${who.toLowerCase()}.`);
    return { pedido: r.value.replace(/;$/, ''), page: r.page, defesa: c.defesa.length ? cell(d, L.defesa) : `${L.defesa} não fornecida.`, replica: c.replica.length ? cell(rp, L.replica) : `${L.replica} não fornecida.` };
  });
  const head = [`${h} Confronto por pedido`, `> Para cada pedido, os trechos de ${L.defesa.toLowerCase()} e ${L.replica.toLowerCase()} localizados automaticamente por palavras-chave. Os trechos são literais; confira a íntegra das peças.`];
  if (!rows.length) return [...head, 'Não foram identificados pedidos na petição inicial.'].join('\n\n');
  return [...head, ...rows.map((r, i) => [
    `${h}# ${i + 1}. ${r.pedido.length > 90 ? r.pedido.slice(0, 90).replace(/\s+\S*$/, '') + '…' : r.pedido}\n`,
    `- **O que foi pedido (${L.pedido}${pg(r.page).replace(/^ \(|\)$/g, '') ? ', ' + pg(r.page).slice(2, -1) : ''}):** ${r.pedido}`,
    `- **O que foi alegado na ${L.defesa.toLowerCase()}:** ${r.defesa}`,
    `- **O que foi respondido na ${L.replica.toLowerCase()}:** ${r.replica}`,
  ].join('\n'))].join('\n\n');
}
