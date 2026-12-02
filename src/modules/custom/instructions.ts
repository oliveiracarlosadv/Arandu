// Modo Personalizado: interpreta, por regras locais, a descrição do usuário de como quer o Markdown.
// Não usa IA. O que não for compreendido é devolvido em `ignored` para ser mostrado ANTES da conversão.

export type FieldKey =
  | 'identificacao' | 'tribunal' | 'partes' | 'advogados' | 'datas' | 'pedidos' | 'fundamentos' | 'leis' | 'jurisprudencia'
  | 'valores' | 'obrigacoes' | 'prazos' | 'resultado' | 'resumo' | 'cronologia' | 'integral' | 'contestacao' | 'replica';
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
  /** Confronto pedido a pedido entre petição, contestação e réplica. */
  compare: boolean;
  /** Nada específico foi reconhecido: usa a estrutura padrão. */
  fallback: boolean;
  /** Regras de conduta do roteiro ("não inventar fatos", "linguagem técnica"…): já atendidas pelo modo literal. */
  rules: string[];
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
  { key: 'contestacao', label: 'Contestação', aliases: ['contestacao', 'defesa'] },
  { key: 'replica', label: 'Réplica', aliases: ['replica', 'impugnacao a contestacao'] },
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
const NEEDS_AI = /\b(tom (formal|informal|divertido|leve|serio)|escrev\w+ como|traduz\w*|reescrev\w*|parafrase\w*|opin\w+|linguagem (?:simples|clara|acessivel)|com (?:suas|outras) palavras|de forma (criativa|persuasiva)|suger\w+ (uma|um|teses?|estrategia)|parecer)/;
const RULE_ALWAYS = /^(nao (inventar|invente|presumir|presuma|omitir|omita|criar|crie|deduzir)|diferenci\w+ (alegac|fatos)|utiliz\w+ (somente|apenas) )/;
const DIRECTIVE = /^(nao |sem |use\b|usar\b|seja\b|ser\b|manter\b|cite\b|citar\b|sempre\b|nunca\b|siga\b|atencao\b|quando (nao )?houver|linguagem\b|(evit|utiliz|diferenci|identific|indic|declar|apont|analis|mantenh|prioriz|respeit|consider|lembr|preserv|transcrev|separ)(ar|e|em|ue|uem|ando|a)\b|(clar[ao]s?|objetiv[ao]s?|tecnic[ao]s?|precis[ao]s?|concis[ao]s?|completa?s?)$)/;
const ANALYSIS = /\b(pontos? (fortes?|fracos?)|fragilidad\w*|riscos?\b|contradic\w*|oportunidad\w*|estrateg\w*|providencias?|recomend\w*|controvertid\w*|situacao atual|esta sendo discutido|cada parte sustenta|provas que ainda|chances?|probabilidad\w*|teses? (juridicas?|de defesa)|parecer|prognostic\w*|viabilidad\w*)/;
const BOLD = /\b(negrito|destac\w+|destaqu\w+|realc\w+)\b/;
const EXCLUDE = /^(?:sem|nao (?:quero|inclu\w+|coloc\w+|coloqu\w+|mostr\w+|list\w+)|remov\w+|exclu\w+|retir\w+|omit\w+|elimin\w+|tire|tirar)\s+/;
const BOLD_TARGETS: [BoldTarget, RegExp][] = [
  ['valores', /\bvalor(es)?\b/], ['datas', /\bdatas?\b/], ['leis', /\b(artigos?|leis?|legislacao|dispositivos legais)\b/],
  ['processo', /\b(numeros? d[oe]s? processos?|processos?)\b/], ['prazos', /\bprazos?\b/], ['partes', /\b(partes|nomes|autor|reu)\b/],
];
const BOLD_OF_FIELD: Partial<Record<FieldKey, BoldTarget[]>> = {
  valores: ['valores'], datas: ['datas'], cronologia: ['datas'], prazos: ['prazos'], partes: ['partes'], leis: ['leis'], identificacao: ['processo'],
};
const formatOf = (n: string): SectionFormat | undefined => (/\b(tabelas?|tabelinhas?|quadros?|planilhas?)\b/.test(n) ? 'tabela' : /\b(listas?|topicos|bullets?|itens|marcadores)\b/.test(n) && !/marcadores de pagina/.test(n) ? 'lista' : undefined);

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
  const spec: CustomSpec = { sections: [], excluded: [], only: false, numbered: false, toc: false, yaml: false, hideSource: false, bold: [], ignored: [], compare: false, fallback: false, rules: [] };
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
    if (/\bnumer(ar|e|ad[oa]s?|acao|ando)\b/.test(n)) { spec.numbered = !/\b(sem|nao)\b/.test(n); return true; }
    return false;
  };

  /**
   * Texto livre: procura assuntos (partes, pedidos, valores, decisão…) em qualquer lugar da frase,
   * na ordem em que aparecem, com formato (tabela/lista), destaque e exclusões do mesmo trecho.
   */
  const prose = (sentence: string) => {
    const n = fold(sentence);
    let understood = false;
    if (NEEDS_AI.test(n)) {
      const used = conceptsIn(n).length > 0;
      ignore(sentence, `pede redação ou interpretação por IA; o ARANDU só reorganiza o texto do documento${used ? ' (os assuntos citados nesta frase foram aproveitados)' : ''}`);
    }
    const quoted = /\b(?:titulo|chame|intitule|nomeie)\w*\s*(?:de|como|:)?\s*["“']([^"”']{2,80})["”']/.exec(n);
    if (quoted) { spec.title = sentence.substr(quoted.index + quoted[0].indexOf(quoted[1]), quoted[1].length).trim(); understood = true; }
    if (/\b(so|apenas|somente) (o )?(essencial|principal|necessario|importante)\b|\b(curto|enxuto|direto ao ponto|objetivo|sem enrolacao)\b/.test(n)) { spec.only = true; understood = true; }

    let state: 'none' | 'bold' | 'exclude' = 'none';
    const sentenceConcepts: CustomSection[] = [];
    for (const { text: clause } of clauses(sentence)) {
      const c = fold(clause);
      if (!c.trim()) continue;
      if (option(c)) { understood = true; state = 'none'; continue; }
      const fmt = formatOf(c);
      const found = conceptsIn(c);
      if (BOLD.test(c) || (state === 'bold' && !fmt && found.length && c.trim().split(/\s+/).length <= 4)) {
        state = 'bold';
        // "…até quando tem prazo, em negrito": destaque solto vale para os assuntos já citados na frase.
        const fromConcepts = !found.length && sentenceConcepts.length
          ? sentenceConcepts.flatMap((x) => (x.field ? BOLD_OF_FIELD[x.field] ?? [] : [])) : [];
        fromConcepts.forEach((k) => { if (!spec.bold.includes(k)) spec.bold.push(k); });
        if (addBold(c) || fromConcepts.length) understood = true;
        else ignore(clause, 'destaque disponível para: valores, datas, prazos, artigos, partes e número do processo');
        continue;
      }
      // "sem advogados e jurisprudência": a negação vale para os assuntos seguintes da enumeração.
      const continuesExclusion = state === 'exclude' && !fmt && found.length > 0 && c.trim().split(/\s+/).length <= 4;
      state = 'none';
      const added: CustomSection[] = [];
      for (const f of found) {
        if (f.negated || continuesExclusion) {
          state = 'exclude';
          understood = true;
          if (f.field === 'integral') spec.only = true;
          else spec.excluded.push(f.label.toLowerCase());
          continue;
        }
        addSection(f.label, f.field, fmt);
        added.push(spec.sections.find((x) => fold(x.label) === fold(f.label))!);
      }
      if (added.length) { understood = true; sentenceConcepts.push(...added); }
      else if (fmt && !found.length) {
        // Formato solto ("…, em tabela") vale para os assuntos da frase; sem assunto, para todas as seções.
        if (sentenceConcepts.length && !/\b(tudo|todas?|todos)\b/.test(c)) sentenceConcepts.forEach((x) => { x.format = fmt; });
        else spec.globalFormat = fmt;
        understood = true;
      }
    }
    void understood; // frases sem assunto (ex.: "estruturado dessa forma") são apenas contexto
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
      const nb = fold(body).trim();
      // Regras de conduta ("Não inventar fatos, documentos ou decisões", "Utilizar linguagem técnica"):
      // não são seções. O ARANDU já trabalha só com o texto literal.
      if (RULE_ALWAYS.test(nb) || (explicit && DIRECTIVE.test(nb))) { spec.rules.push(body.trim()); continue; }
      // Pedidos de análise/opinião ("pontos fortes", "riscos", "estratégia"): exigem IA.
      if (ANALYSIS.test(nb)) { ignore(body, 'pede análise ou opinião jurídica, que exige IA; o ARANDU organiza o texto das peças, mas não avalia o caso'); continue; }
      if (!explicit) { prose(body); continue; }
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
  const nt = fold(text);
  const has = (f: FieldKey) => spec.sections.some((x) => x.field === f);
  spec.compare = has('pedidos') && (has('contestacao') || has('replica')) || (has('pedidos') && /\b(pedido a pedido|para cada pedido|cada pedido|confront\w*|lado a lado|compar\w+)\b/.test(nt));
  if (!spec.sections.length && text.trim() && !describeFlags(spec)) {
    spec.fallback = true;
    for (const f of ['identificacao', 'partes', 'pedidos', 'resultado'] as FieldKey[]) spec.sections.push({ label: fieldLabel(f), field: f });
  }
  const ex = [...new Set(spec.excluded)].map(fold);
  spec.excluded = [...new Set(spec.excluded)];
  spec.sections = spec.sections.filter((s) => !ex.includes(fold(s.label)) && !(s.field && ex.some((e) => exactField(e) === s.field)));
  return spec;
}

/** Assuntos em linguagem do dia a dia (texto sem acento, minúsculo). */
const CONCEPTS: { field?: FieldKey; label: string; re: RegExp }[] = [
  { field: 'integral', label: 'Conteúdo original extraído', re: /\b(texto|documento|conteudo|arquivo) (todo|inteiro|completo|integral|original)\b|\b(integra|na integra)\b|\btodo o (texto|documento|conteudo)\b/ },
  { field: 'cronologia', label: 'Cronologia', re: /\blinha do tempo\b|\bcronolog\w+|\bordem (dos|de) (fatos|acontecimentos|datas?)\b|\bdatas? (importantes )?em ordem\b|\bsequencia (dos|de) (fatos|acontecimentos)\b|\bem ordem de data\b/ },
  { field: 'resumo', label: 'Resumo', re: /\bresum\w*|\bsintese\b|\bvisao geral\b|\bpanorama\b|\bem poucas palavras\b/ },
  { field: 'identificacao', label: 'Identificação', re: /\bnumero do processo\b|\bdados do processo\b|\bidentifica\w*|\btipo de (documento|peca)\b|\bqual (e o )?(documento|processo)\b/ },
  { field: 'tribunal', label: 'Tribunal e órgão julgador', re: /\btribuna\w*|\bvara\b|\bcomarca\b|\borgao julgador\b|\bonde (tramita|corre|esta) o processo\b|\bqual (justica|juizo)\b/ },
  { field: 'advogados', label: 'Advogados', re: /\badvogad\w*|\boab\b|\bprocurador\w*/ },
  { field: 'replica', label: 'Réplica', re: /\breplica\b|\bimpugnac\w+ (a|da|de) (contestacao|defesa)\b|\bmanifestac\w+ sobre a (contestacao|defesa)\b|\bo que o (reclamante|autor|requerente|cliente|trabalhador) (falou|disse|respondeu|rebateu|alegou|argumentou|contestou)\b(?: (?:sobre|da|de|do|a respeito d\w+|quanto a)\b[^,.;]*)?|\bresposta (a|da) (contestacao|defesa)\b/ },
  { field: 'contestacao', label: 'Contestação', re: /\bcontesta(cao|coes|do|da|ram|ou)\b|\bdefesa\b|\bo que (a empresa|o reu|a re|a reclamada|o reclamado|a requerida|o requerido|a parte contraria|o banco|o empregador) (alegou|alega|disse|respondeu|contestou|argumentou|sustentou|rebateu|negou)\b|\balegac\w+ (da|de|do) (empresa|reclamada|reu|re|requerida|banco|empregador)\b|\b(empresa|reclamada|requerida) (alegou|alega|negou|contestou)\b/ },
  { field: 'pedidos', label: 'Pedidos', re: /\bpedid\w*|\brequer\w*|\breivindica\w*|\bo que (ele|ela|o autor|a autora|o reclamante|a reclamante|a parte|o cliente|se) (pede|pediu|quer|requer|requereu|solicita|solicitou)\b|\bo que (esta sendo|foi) (pedido|solicitado)\b/ },
  { field: 'resultado', label: 'Resultado da decisão', re: /\bo que (o|a) (juiz|juiza|juizo|tribunal|magistrad[oa]|desembargador\w*|relator\w*|turma|camara) (decidiu|resolveu|determinou|julgou|mandou|concedeu)\b|\bresultado\b|\bdecis(ao|oes)\b|\bdispositivo\b|\bquem ganhou\b|\b(ganhou|venceu) ou perdeu\b|\bdesfecho\b|\bcomo (terminou|acabou)\b|\bfoi julgad\w+\b/ },
  { field: 'fundamentos', label: 'Fundamentos', re: /\bfundament\w*|\bmotiv(o|os|acao)\b|\brazoes\b|\bjustificativa\b|\bpor que (o juiz |a juiza |o tribunal )?(decidiu|julgou|negou|concedeu)\b|\bargumentos?\b/ },
  { field: 'jurisprudencia', label: 'Jurisprudência citada', re: /\bjurisprudenc\w*|\bsumulas?\b|\bprecedentes?\b|\b(decisoes|julgados) (anteriores|citad\w+|semelhantes)\b/ },
  { field: 'leis', label: 'Dispositivos legais citados', re: /\bleis?\b|\bartigos?( de lei)?\b|\blegisla\w+|\bbase legal\b|\bnormas?( legais)?\b|\bdispositivos legais\b/ },
  { field: 'valores', label: 'Valores', re: /\bvalor(es)?\b|\bquanto (esta em jogo|vale|custa|cobra|cobram|deve|devem|pede|pedem|pediu|foi|ganha|ganhou|recebe|paga|pagar)\b|\bquanto (vai|vao|sera|deve|devera) (ser )?(pago|paga|recebido|cobrado)\b|\bpagamentos?\b|\bdinheiro\b|\bquantia\b|\bmontante\b|\bindeniza\w*|\bcondenac\w* em dinheiro\b|r\$/ },
  { field: 'prazos', label: 'Prazos', re: /\bprazos?\b|\bate quando\b|\bquando vence\b|\bquanto tempo (tem|tenho|temos|para)\b|\bvencimentos?\b/ },
  { field: 'obrigacoes', label: 'Obrigações', re: /\bobriga(cao|coes|do|da|dos|das)\b|\bo que (cada (um|uma|parte)|a empresa|o reu|a re|o autor|o contratante|a contratada) (tem que|tem de|deve|precisa) (fazer|pagar|cumprir)\b|\bresponsabilidades\b|\bdeveres\b/ },
  { field: 'datas', label: 'Datas', re: /\bdatas?\b|\bquando (aconteceu|ocorreu|foi)\b|\bem que data\b/ },
  { label: 'Fatos', re: /\bfatos\b|\bo que aconteceu\b|\bhistoria (do caso|do processo)?\b|\bcomo tudo comecou\b|\bo caso\b(?! d)/ },
  { field: 'partes', label: 'Partes', re: /\bpartes\b|\bquem (processou|processa|esta processando|move|moveu|ajuizou|entrou)\b[^,;]*?\bquem\b|\bquem (sao|e) (o |a |os |as )?(autor\w*|reu|re|partes|envolvidos)\b|\bautor(a|es|as)?\b(?! (pede|pediu|quer|requer|alega|disse|falou|respondeu))|\breu\b|\breclamad[oa]s?\b(?! (alega|alegou|disse|negou))|\breclamantes?\b(?! (pede|pediu|quer|requer|falou|disse|respondeu|rebateu|alegou))|\brequerentes?\b|\brequerid[oa]s?\b|\benvolvidos\b|\bcontratantes?\b|\bcontratad[oa]s?\b/ },
];
const NEGATION = /(?:\bsem|\bnao (?:precisa|precisamos|quero|queremos|inclua|incluir|coloque|colocar|mostre|mostrar|traga|trazer|ponha|por)(?: de| do| da| dos| das| o| a| os| as)?|\bdispens\w*|\bexceto|\bmenos|\btirando|\btire|\bretire|\bremova|\bexclua|\bomita|\bdeixe de fora)\s+(?:\S+\s+){0,3}$/;

interface Concept { field?: FieldKey; label: string; negated: boolean; at: number }

/** Assuntos citados no trecho, na ordem do texto, descartando os que estão dentro de outro maior. */
function conceptsIn(c: string): Concept[] {
  const hits: (Concept & { end: number })[] = [];
  for (const k of CONCEPTS) {
    for (const m of c.matchAll(new RegExp(k.re.source, 'g'))) {
      const at = m.index ?? 0;
      hits.push({ field: k.field, label: k.label, at, end: at + m[0].length, negated: NEGATION.test(c.slice(Math.max(0, at - 40), at)) });
    }
  }
  const kept = hits.filter((h) => !hits.some((o) => o !== h && o.at <= h.at && o.end >= h.end && o.end - o.at > h.end - h.at));
  kept.sort((a, b) => a.at - b.at);
  return kept.filter((h, i) => kept.findIndex((o) => o.label === h.label) === i);
}

/** Divide a frase em trechos por vírgula, dois-pontos e "e"/"depois"/"em seguida". */
function clauses(sentence: string): { text: string }[] {
  return sentence.split(/[,:]|\s+(?:e|depois|em seguida|por fim|por ultimo|alem disso|tambem)\s+/i).map((text) => ({ text }));
}

/** "em tabela", "como lista": resto que só define formato. */
function addsOnlyFormat(rest: string) {
  return /^(?:em|como|no formato de|na forma de)?\s*(?:uma?\s+)?(?:tabelas?|listas?|topicos|bullets?)\W*$/.test(fold(rest).trim());
}

/** Frases curtas com o que foi entendido, para a prévia. */
function describeFlags(s: CustomSpec): boolean {
  return !!(s.title || s.numbered || s.toc || s.yaml || s.hideSource || s.pageRefs !== undefined || s.bold.length || s.excluded.length || s.globalFormat);
}

export function describeSpec(s: CustomSpec): string[] {
  const out: string[] = [];
  if (s.fallback) out.push('Não identifiquei assuntos específicos; será usada a estrutura padrão abaixo');
  if (s.rules.length) out.push(`Regras de fidelidade (${s.rules.length}) já atendidas: o ARANDU usa só o texto literal das peças, sem inventar`);
  if (s.compare) out.push('Confronto pedido a pedido: o que foi pedido × o que a outra parte alegou × o que foi respondido na réplica');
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
