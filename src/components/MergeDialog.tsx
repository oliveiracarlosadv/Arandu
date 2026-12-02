// "Juntar documentos": escolhe quais, em que ordem, e baixa um MD único (.md ou ZIP).

import { useEffect, useState } from 'react';
import type { ProcessResult } from '../types';
import { confrontoPieces, downloadMerged, downloadMergedZip, mergedMarkdown } from '../modules/batch/merge';
import { exportPdf } from '../modules/export/pdf';
import { getJobs, useJobs } from '../modules/batch/queue';
import { fmtInt } from '../utils/format';
import { Button, Modal, Toggle } from './ui';

type Item = { result: ProcessResult; on: boolean };
let openFn: ((results: ProcessResult[], failed: number) => void) | null = null;
export const openMerge = (results: ProcessResult[]) => openFn?.(results, 0);

/** Lotes marcados para juntar: o diálogo abre quando todos os arquivos terminam. */
const groups: Set<string>[] = [];
export function mergeWhenDone(ids: string[]) {
  if (ids.length > 1) groups.push(new Set(ids));
}

/** Ordem natural das peças no processo. */
const ORDER = ['peticao', 'contestacao', 'replica', 'ata', 'sentenca', 'recurso', 'acordao'];
const rank = (r: ProcessResult) => {
  const k = (r.legal?.documentType ?? r.documentType).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const i = ORDER.findIndex((o) => k.startsWith(o));
  return i < 0 ? ORDER.length : i;
};

export function MergeDialogHost() {
  const jobs = useJobs();
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(0);
  const [title, setTitle] = useState('');
  const [toc, setToc] = useState(true);
  const [separate, setSeparate] = useState(true);
  const [confronto, setConfronto] = useState(false);

  useEffect(() => {
    openFn = (results, f) => {
      const sorted = [...results].sort((a, b) => rank(a) - rank(b));
      setItems(sorted.map((result) => ({ result, on: true })));
      setConfronto(!!confrontoPieces(sorted));
      setFailed(f);
      setTitle('Documentos reunidos');
    };
    return () => { openFn = null; };
  }, []);

  useEffect(() => {
    if (items) return; // um diálogo por vez
    const i = groups.findIndex((g) => getJobs().filter((j) => g.has(j.id)).every((j) => j.status !== 'queued' && j.status !== 'running'));
    if (i < 0) return;
    const [g] = groups.splice(i, 1);
    const done = getJobs().filter((j) => g.has(j.id) && j.result).map((j) => j.result!);
    if (done.length) openFn?.(done, g.size - done.length);
  }, [jobs, items]);

  if (!items) return null;
  const close = () => setItems(null);
  const chosen = items.filter((x) => x.on).map((x) => x.result);
  const canConfront = !!confrontoPieces(chosen);
  const opts = { title: title.trim() || 'Documentos reunidos', toc, confronto: canConfront && confronto };
  const move = (i: number, d: number) => setItems((l) => {
    const n = [...l!];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    return n;
  });

  return (
    <Modal
      open
      onClose={close}
      title="Juntar em um único MD"
      footer={
        <>
          <Button variant="ghost" onClick={close}>Fechar</Button>
          <Button disabled={!chosen.length} onClick={() => exportPdf(mergedMarkdown(chosen, opts), opts.title)}>PDF</Button>
          <Button disabled={!chosen.length} onClick={() => downloadMerged(chosen, opts)}>Baixar MD único</Button>
          <Button variant="primary" disabled={!chosen.length} onClick={() => downloadMergedZip(chosen, opts, separate)}>Baixar ZIP</Button>
        </>
      }
    >
      {failed > 0 && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800 dark:bg-amber-500/10 dark:text-amber-200">{failed} arquivo(s) do lote não foram convertidos e não entram na junção.</p>}
      <label className="block text-[13px] font-medium text-ink-900 dark:text-ink-100">
        Nome do arquivo
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className="mt-1 w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm font-normal dark:border-white/10 dark:bg-ink-850" />
      </label>
      <ol className="scroll-thin mt-3 max-h-64 divide-y divide-ink-100 overflow-auto rounded-xl border border-ink-200 dark:divide-white/[0.05] dark:border-white/10">
        {items.map((x, i) => (
          <li key={x.result.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
            <label className="flex min-w-0 flex-1 items-center gap-2">
              <input type="checkbox" checked={x.on} onChange={(e) => setItems((l) => l!.map((y, k) => (k === i ? { ...y, on: e.target.checked } : y)))} />
              <span className="truncate text-ink-900 dark:text-ink-100">{i + 1}. {x.result.fileName}</span>
            </label>
            <Button size="sm" variant="ghost" disabled={i === 0} aria-label={`Subir ${x.result.fileName}`} onClick={() => move(i, -1)}>↑</Button>
            <Button size="sm" variant="ghost" disabled={i === items.length - 1} aria-label={`Descer ${x.result.fileName}`} onClick={() => move(i, 1)}>↓</Button>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[12px]">{chosen.length} documento(s) · cerca de {fmtInt(chosen.reduce((a, r) => a + r.stats.finalTokens, 0))} tokens</p>
      <Toggle
        checked={canConfront && confronto}
        disabled={!canConfront}
        onChange={setConfronto}
        label="Confronto pedido a pedido"
        description={canConfront ? 'Para cada pedido da petição: o que a outra parte alegou e o que foi respondido na réplica (trechos literais).' : 'Disponível quando houver uma petição com pedidos e uma contestação ou réplica.'}
      />
      <Toggle checked={toc} onChange={setToc} label="Sumário no início" />
      <Toggle checked={separate} onChange={setSeparate} label="Incluir também os MDs separados no ZIP" />
    </Modal>
  );
}
