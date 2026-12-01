// Modo Personalizado: interpreta, por regras locais, a descrição do usuário de como quer o Markdown.
// Não usa IA. O que não for compreendido é devolvido em `ignored` para ser mostrado ANTES da conversão.

export type FieldKey =
  | 'identificacao' | 'tribunal' | 'partes' | 'advogados' | 'datas' | 'pedidos' | 'fundamentos' | 'leis' | 'jurisprudencia'
  | 'valores' | 'obrigacoes' | 'prazos' | 'resultado' | 'resumo' | 'cronologia' | 'integral';
export type SectionFormat = 'lista' | 'tabela';
export type BoldTarget = 'valores' | 'datas' | 'leis' | 'processo' | 'prazos' | 'partes';

export interface CustomSection {
  label: string;
  field?: FieldKey;
  format?: SectionFormat;
}

export interface CustomSpec {
  sections: CustomSection[];
  excluded: string[];
  /** true = só as seções pedidas, sem o conteúdo integral ao final. */
  only: boolean;
  title?: string;
  numbered: boolean;
  toc: boolean;
  yaml: boolean;
  hideSource: boolean;
  pageRefs?: boolean;
  bold: BoldTarget[];
  globalFormat?: SectionFormat;
  ignored: { text: string; reason: string }[];
}

/** Minúsculas sem acento, preservando o comprimento (índices equivalem aos do texto original). */
export const fold = (s: string) => [...s.normalize('NFC')].map((c) => (c.length === 1 ? c.normalize('NFD')[0].toLowerCase() : c)).join('');

const FIELDS: { key: FieldKey; label: string; aliases: string[] }[] = [
  { key: 'integral', label: 'Conteúdo original extraído', aliases: ['conteudo original', 'conteudo integral', 'conteudo completo', 'texto integral', 'texto original', 'texto completo', 'documento completo', 'integra'] },
  { key: 'resumo', label: 'Resumo', aliases: ['resumo', 'sintese', 'sumario executivo'] },
  { key: 'cronologia', label: 'Cronologia', aliases: ['cronologia', 'linha do tempo', 'ordem cronologica', 'resumo cronologico'] },
  { key: 'identificacao', label: 'Identificação', aliases: ['identificacao', 'identificacao do processo', 'dados do processo', 'numero do processo', 'processo'] },
  { key: 'tribunal', label: 'Tribunal e órgão julgador', aliases: ['tribunal', 'orgao julgador', 'vara', 'comarca', 'juizo'] },
  { key: 'partes', label: 'Partes', aliases: ['partes', 'autor e reu', 'partes envolvidas', 'qualificacao das partes', 'nomes das partes', 'autor', 'reu'] },
  { key: 'advogados', label: 'Advogados', aliases: ['advogados', 'advogado', 'procuradores', 'oab'] },
  { key: 'pedidos', label: 'Pedidos', aliases: ['pedidos', 'requerimentos'] },
  { key: 'leis', label: 'Dispositivos legais citados', aliases: ['dispositivos legais', 'legislacao', 'base legal', 'leis', 'leis citadas', 'artigos', 'artigos citados', 'artigos de lei'] },
  { key: 'jurisprudencia', label: 'Jurisprudência citada', aliases: ['jurisprudencia', 'jurisprudencias', 'precedentes', 'sumulas'] },
  { key: 'fundamentos', label: 'Fundamentos', aliases: ['fundamentos', 'fundamentos juridicos', 'fundamentacao'] },
  { key: 'valores', label: 'Valores', aliases: ['valores', 'valor', 'valores monetarios', 'valor da causa'] },
  { key: 'obrigacoes', label: 'Obrigações', aliases: ['obrigacoes', 'obrigacao'] },
  { key: 'prazos', label: 'Prazos', aliases: ['prazos', 'prazo'] },
  { key: 'resultado', label: 'Resultado da decisão', aliases: ['resultado', 'decisao', 'dispositivo', 'resultado da decisao'] },
  { key: 'datas', label: 'Datas', aliases: ['datas', 'data', 'datas importantes'] },
];
export const fieldLabel = (k: FieldKey) => FIELDS.find((f) => f.key === k)!.label;

const ALIASES = FIELDS.flatMap((f) => f.aliases.map((a) => ({ a, key: f.key }))).sort((x, y) => y.a.length - x.a.length);
const exactField = (n: string) => ALIASES.find((x) => x.a === n)?.key;
const containedField = (n: string) => ALIASES.find((x) => new RegExp(`(^|\\s)${x.a}(\\s|$)`).test(n))?.key;

const LEAD = /^(?:quero(?: que)?|gostaria(?: de| que)?|desejo|preciso(?: de| que)?|por favor|inclu\w+|coloc\w+|coloqu\w+|adicion\w+|mostr\w+|apresent\w+|organiz\w+|estrutur\w*|separ\w+|divid\w+|comec\w+|inici\w+|termin\w+|finaliz\w+|primeiro|segundo|depois|em seguida|por fim|por ultimo|entao|tambem|no inicio|no final|ao final|no fim|apenas|somente|so|ordem|sequencia|secao|secoes|o md|o markdown|o documento|o arquivo|lista de|lista com|uma lista|tabela de|tabela com|uma tabela|que|tenha|contenha|seja|com|em|por|de|das|dos|da|do|as|os|a|o|uma|um|e)(?=\s|$)[\s:]*/;
const TAIL = /[\s,]*(?:(?:em|como|no formato de|na forma de|formato)\s+)?(?:forma de\s+)?(?:uma?\s+)?(?:tabelas?|listas?|topicos|bullets?)$|[\s]+(?:no inicio|no final|ao final|no fim|primeiro|depois)$|[\s.:;,]+$/;
const NEEDS_AI = /\b(traduz\w*|reescrev\w*|parafrase\w*|opin\w+|analis[ae]r?\b|avali\w+|explique|explicar|linguagem (?:simples|clara|acessivel)|com (?:suas|outras) palavras|compar[ea]r?|suger\w+|conclua|argument\w+)/;
const BOLD = /\b(negrito|destac\w+|destaqu\w+|realc\w+)\b/;
const EXCLUDE = /^(?:sem|nao (?:quero|inclu\w+|coloc\w+|coloqu\w+|mostr\w+|list\w+)|remov\w+|exclu\w+|retir\w+|omit\w+|elimin\w+|tire|tirar)\s+/;
const BOLD_TARGETS: [BoldTarget, RegExp][] = [
  ['valores', /\bvalor(es)?\b/], ['datas', /\bdatas?\b/], ['leis', /\b(artigos?|leis?|legislacao|dispositivos legais)\b/],
  ['processo', /\b(numeros? d[oe]s? processos?|processos?)\b/], ['prazos', /\bprazos?\b/], ['partes', /\b(partes|nomes|autor|reu)\b/],
];
const formatOf = (n: string): SectionFormat | undefined => (/\btabelas?\b/.test(n) ? 'tabela' : /\b(listas?|topicos|bullets?)\b/.test(n) ? 'lista' : undefined);

function strip(raw: string): { raw: string; n: string } {
  let r = raw.trim();
  for (let i = 0; i < 20; i++) {
    const n = fold(r);
    const lead = LEAD.exec(n)?.[0].length ?? 0;
    const tail = TAIL.exec(n.slice(lead))?.[0].length ?? 0;
    // Não consome o próprio nome da seção (ex.: alias exato que também é palavra de ligação).
    if (exactField(n) || (!lead && !tail)) break;
    r = r.slice(lead, r.length - tail).trim();
  }
  return { raw: r, n: fold(r) };
}

export function parseInstructions(text: string): CustomSpec {
  const spec: CustomSpec = { sections: [], excluded: [], only: false, numbered: false, toc: false, yaml: false, hideSource: false, bold: [], ignored: [] };
  const addSection = (label: string, field?: FieldKey, format?: SectionFormat) => {
    const l = label.charAt(0).toUpperCase() + label.slice(1);
    const same = spec.sections.find((s) => fold(s.label) === fold(l));
    if (same) { same.format = format ?? same.format; return; }
    spec.sections.push({ label: l, field, format });
  };
  const addBold = (n: string) => {
    const t = BOLD_TARGETS.filter(([, re]) => re.test(n)).map(([k]) => k);
    t.forEach((k) => { if (!spec.bold.includes(k)) spec.bold.push(k); });
    return t.length > 0;
  };
  const ignore = (t: string, reason: string) => { if (t.trim()) spec.ignored.push({ text: t.trim(), reason }); };

  /** Opções gerais. Retorna true quando o trecho foi inteiramente consumido. */
  const option = (n: string): boolean => {
    if (/\bpaginas?\b/.test(n)) { spec.pageRefs = !/\b(sem|nao|remov\w+|retir\w+|tir\w+)\b/.test(n); return true; }
    if (/\bsem\b.*\b(metadados|fonte)\b/.test(n)) { spec.hideSource = true; return true; }
    if (/\b(yaml|front ?matter|metadados)\b/.test(n)) { spec.yaml = true; return true; }
    if (!/sumario executivo/.test(n) && /\b(sumario|indice)\b/.test(n)) { spec.toc = !/\b(sem|nao)\b/.test(n); return true; }
    if (/\bnumer(ar|e|ad[oa]s?|acao)\b/.test(n) && /\b(titulos?|secoes|secao|topicos|partes)\b/.test(n)) { spec.numbered = !/\b(sem|nao)\b/.test(n); return true; }
    return false;
  };

  for (const line of text.split('\n')) {
    const bullet = /^\s*(?:[-*•–]|\d{1,2}[.)º]|[a-zA-Z][.)])\s+/.exec(line);
    const content = (bullet ? line.slice(bullet[0].length) : line).trim();
    if (!content) continue;
    const title = /^t[íi]tulo\s*[:=]\s*(.+)$/i.exec(content);
    if (title) { spec.title = title[1].trim().replace(/[."]+$/, '').replace(/^"/, ''); continue; }

    // ";" e "." encerram a frase; os estados "destacar…" e "sem…" valem dentro dela.
    for (const sentence of content.split(/;|\.(?:\s+|$)/)) {
      if (!sentence.trim()) continue;
      let body = sentence;
      let explicit = !!bullet;
      const colon = /^([^:]{2,80}):\s*(.*)$/.exec(sentence.trim());
      if (colon) {
        const head = fold(colon[1]);
        const hs = strip(colon[1]);
        const isListIntro = !bullet && (!hs.n || /\b(estrutura|ordem|secoes|organiza\w*|sequencia|topicos|formato|md|markdown)\b/.test(head));
        if (/\b(apenas|somente|so)\b/.test(head)) spec.only = true;
        if (isListIntro) { explicit = true; body = colon[2]; }
        else if (hs.n && (bullet || exactField(hs.n))) {
          addSection(hs.raw, exactField(hs.n) ?? containedField(hs.n), formatOf(fold(colon[2])));
          const rest = colon[2].trim();
          if (rest && !strip(rest).n) continue;
          if (rest && addsOnlyFormat(rest)) continue;
          if (rest) ignore(rest, NEEDS_AI.test(fold(rest)) ? 'exige IA para redigir ou interpretar' : 'instrução de conteúdo não reconhecida; a seção trará o texto literal do documento');
          continue;
        }
      }
      if (!body.trim()) continue;
      if (NEEDS_AI.test(fold(body))) { ignore(body, 'exige IA para redigir ou interpretar; o ARANDU só reorganiza o texto do documento'); continue; }

      let mode: 'none' | 'bold' | 'exclude' = 'none';
      const merged = body.replace(/autor(?:a)?\s+e\s+r[ée]u?/gi, 'partes');
      for (const frag of merged.split(/,|>|→|\s+e\s+/i)) {
        const n0 = fold(frag.trim());
        if (!n0) continue;
        if (/\b(apenas|somente|so)\b/.test(n0)) spec.only = true;
        if (option(n0)) { mode = 'none'; continue; }

        if (BOLD.test(n0)) {
          if (!addBold(n0)) ignore(frag, 'destaque disponível para: valores, datas, prazos, artigos, partes e número do processo');
          mode = 'bold';
          continue;
        }
        const ex = EXCLUDE.exec(n0);
        if (ex) {
          const t = strip(frag.trim().slice(ex[0].length));
          if (t.n) { spec.excluded.push(t.raw); mode = 'exclude'; }
          continue;
        }
        const s = strip(frag);
        const fmt = formatOf(n0);
        if (mode === 'bold' && !fmt && addBold(s.n) ) continue;
        if (mode === 'exclude' && s.n) { spec.excluded.push(s.raw); continue; }
        mode = 'none';
        if (!s.n) { if (fmt) spec.globalFormat = fmt; continue; }
        const exact = exactField(s.n);
        if (exact) { addSection(s.raw, exact, fmt); continue; }
        if (explicit) { addSection(s.raw, containedField(s.n), fmt); continue; }
        const inside = containedField(s.n);
        if (inside && s.n.split(/\s+/).length <= 5) { addSection(fieldLabel(inside), inside, fmt); continue; }
        ignore(frag, 'não reconhecida');
      }
    }
  }
  const ex = spec.excluded.map(fold);
  spec.sections = spec.sections.filter((s) => !ex.includes(fold(s.label)) && !(s.field && ex.some((e) => exactField(e) === s.field)));
  return spec;
}

/** "em tabela", "como lista": resto que só define formato. */
function addsOnlyFormat(rest: string) {
  return /^(?:em|como|no formato de|na forma de)?\s*(?:uma?\s+)?(?:tabelas?|listas?|topicos|bullets?)\W*$/.test(fold(rest).trim());
}

/** Frases curtas com o que foi entendido, para a prévia. */
export function describeSpec(s: CustomSpec): string[] {
  const out: string[] = [];
  if (s.title) out.push(`Título: ${s.title}`);
  s.sections.forEach((x, i) => out.push(`${i + 1}ª seção: ${x.label}${x.format ? ` (${x.format})` : ''}`));
  if (s.globalFormat) out.push(s.globalFormat === 'tabela' ? 'Seções em tabela' : 'Seções em lista');
  if (s.excluded.length) out.push(`Retirar: ${s.excluded.join(', ')}`);
  if (s.bold.length) out.push(`Negrito: ${s.bold.map((b) => (b === 'leis' ? 'artigos de lei' : b === 'processo' ? 'número do processo' : b)).join(', ')}`);
  if (s.numbered) out.push('Seções numeradas');
  if (s.toc) out.push('Sumário no início');
  if (s.yaml) out.push('Metadados em YAML');
  if (s.hideSource) out.push('Sem linha de fonte');
  if (s.pageRefs === false) out.push('Sem referência de página');
  if (s.pageRefs === true) out.push('Com referência de página');
  if (out.length) out.push(s.only && s.sections.length ? 'Somente as seções pedidas (sem o conteúdo integral)' : s.sections.some((x) => x.field === 'integral') || !s.sections.length ? 'Conteúdo integral mantido' : 'Conteúdo integral ao final');
  return out;
}

export const hasInstructions = (s: CustomSpec) => describeSpec(s).length > 0;
