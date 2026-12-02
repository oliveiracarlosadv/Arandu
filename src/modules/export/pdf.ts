// Exportação em PDF: A4, margem estreita (1,27 cm), Arial 12 pt, texto justificado.
// Gera o documento formatado e abre a impressão do navegador, onde se escolhe "Salvar como PDF".
// Tudo acontece no dispositivo: nada é enviado.

import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { addressLine, getProfile } from '../../services/profile';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/**
 * Tabelas largas ou com textos longos não cabem numa folha A4 (quebram palavras e páginas):
 * viram blocos "Coluna: valor", um por linha da tabela. Tabelas curtas continuam tabelas.
 */
export function tablesToBlocks(html: string): string {
  if (typeof DOMParser === 'undefined') return html;
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  for (const table of Array.from(doc.querySelectorAll('table'))) {
    const head = Array.from(table.querySelectorAll('thead th, tr:first-child th')).map((th) => th.textContent?.trim() ?? '');
    const rows = Array.from(table.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.children).map((td) => td.innerHTML));
    const longest = Math.max(0, ...rows.flat().map((c) => (c.replace(/<[^>]+>/g, '')).length));
    if (head.length <= 3 && longest <= 90) continue;
    const box = doc.createElement('div');
    box.className = 'tabela-blocos';
    for (const r of rows) {
      const item = doc.createElement('div');
      item.className = 'registro';
      item.innerHTML = r.map((c, i) => `<p><strong>${head[i] || `Coluna ${i + 1}`}:</strong> ${c}</p>`).join('');
      box.appendChild(item);
    }
    table.replaceWith(box);
  }
  return doc.body.innerHTML;
}

export function pdfHtml(markdown: string, title: string, withProfile = getProfile().usarNoPdf): string {
  const body = tablesToBlocks(DOMPurify.sanitize(marked.parse(markdown.replace(/^---\n[\s\S]*?\n---\n/, ''), { async: false, gfm: true }) as string, { FORBID_TAGS: ['style', 'iframe', 'form', 'input', 'img'] }));
  const p = getProfile();
  const contact = [p.telefone, p.email, ...Object.values(p.redes)].filter(Boolean).map(esc).join(' · ');
  const address = esc(addressLine(p.endereco));
  const hasProfile = withProfile && (p.empresa || p.nome || p.logo);
  const header = hasProfile
    ? `<header class="perfil">${p.logo ? `<img src="${p.logo}" alt="">` : ''}<div><strong>${esc(p.empresa || p.nome)}</strong>${p.empresa && p.nome ? `<span>${esc(p.nome)}</span>` : ''}${contact ? `<span>${contact}</span>` : ''}${address ? `<span>${address}</span>` : ''}</div></header>`
    : '';
  const footer = hasProfile ? `<footer>${esc([p.empresa || p.nome, p.telefone, p.email].filter(Boolean).join(' · '))}</footer>` : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page { size: A4; margin: 12.7mm; }
html, body { margin: 0; }
body { font-family: Arial, "Helvetica Neue", Helvetica, "Liberation Sans", sans-serif; font-size: 12pt; line-height: 1.5; color: #000; text-align: justify; hyphens: manual; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
h1, h2, h3, h4, h5, h6 { text-align: left; font-family: inherit; line-height: 1.25; page-break-after: avoid; break-after: avoid; }
h1 { font-size: 16pt; margin: 0 0 10pt; } h2 { font-size: 14pt; margin: 16pt 0 6pt; } h3 { font-size: 12.5pt; margin: 12pt 0 4pt; } h4, h5, h6 { font-size: 12pt; margin: 10pt 0 4pt; }
p { margin: 0 0 8pt; orphans: 3; widows: 3; }
ul, ol { margin: 0 0 8pt; padding-left: 18pt; } li { margin: 2pt 0; }
blockquote { margin: 6pt 0 10pt; padding: 4pt 10pt; border-left: 2pt solid #999; color: #333; }
table { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; page-break-inside: auto; }
tr { page-break-inside: avoid; } th, td { border: 0.6pt solid #888; padding: 3pt 5pt; text-align: left; vertical-align: top; }
th { background: #eee; }
code { font-family: "Courier New", monospace; font-size: 11pt; }
hr { border: 0; border-top: 0.6pt solid #999; margin: 12pt 0; }
a { color: #000; text-decoration: none; }
.perfil { display: flex; align-items: center; gap: 12pt; border-bottom: 0.8pt solid #000; padding-bottom: 8pt; margin-bottom: 14pt; text-align: left; }
.perfil img { max-height: 48pt; max-width: 140pt; object-fit: contain; }
.perfil div { display: flex; flex-direction: column; font-size: 9.5pt; line-height: 1.35; }
.perfil strong { font-size: 12pt; }
.tabela-blocos .registro { border-left: 2pt solid #999; padding: 2pt 0 2pt 8pt; margin: 0 0 8pt; page-break-inside: avoid; }
.tabela-blocos p { margin: 0 0 3pt; }
footer { position: fixed; bottom: 0; left: 0; right: 0; font-size: 8.5pt; color: #555; text-align: center; }
@media print { body { padding-bottom: ${footer ? '14pt' : '0'}; } }
</style></head><body>${header}${body}${footer}</body></html>`;
}

/** Abre a impressão do documento formatado (o usuário escolhe "Salvar como PDF"). */
export function exportPdf(markdown: string, title: string) {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument!;
  doc.open();
  doc.write(pdfHtml(markdown, title));
  doc.close();
  const go = () => {
    const prev = document.title;
    document.title = title; // nome sugerido do arquivo em vários navegadores
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    setTimeout(() => { document.title = prev; frame.remove(); }, 1500);
  };
  const imgs = [...doc.images];
  Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; })))).then(() => setTimeout(go, 50));
}
