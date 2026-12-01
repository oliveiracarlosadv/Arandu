// Campo do modo Personalizado: descrição livre, prévia do que foi entendido e modelos salvos.

import { useMemo, useState } from 'react';
import { describeSpec, parseInstructions } from '../modules/custom/instructions';
import { updateSettings, useSettings } from '../services/settings';
import { Button } from './ui';

const EXAMPLES: { name: string; text: string }[] = [
  { name: 'Ficha do processo', text: 'Título: Ficha do processo\nEstrutura: Identificação, Partes em tabela, Pedidos, Valores, Prazos, Resultado\nDestaque valores e prazos em negrito\nNumere as seções' },
  { name: 'Linha do tempo', text: 'Apenas: Identificação, Partes, Cronologia em tabela\nCom número da página' },
  { name: 'Texto com sumário', text: 'Sumário no início\nMetadados em YAML\nDestaque datas e artigos' },
];
const field = 'rounded-lg border border-ink-200 bg-white px-3 py-2 text-[13px] dark:border-white/10 dark:bg-ink-850';

export function CustomInstructions({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const s = useSettings();
  const [name, setName] = useState('');
  const spec = useMemo(() => parseInstructions(value), [value]);
  const understood = describeSpec(spec);
  const save = () => {
    const n = name.trim();
    updateSettings({ customTemplates: [...s.customTemplates.filter((t) => t.name !== n), { name: n, text: value }] });
    setName('');
  };
  return (
    <div className="mt-3 space-y-2.5">
      <label className="block">
        <span className="block text-sm font-medium text-ink-900 dark:text-ink-100">Como você quer o MD?</span>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={5}
          maxLength={4000}
          placeholder={'Descreva a estrutura e a organização. Ex.:\n1. Identificação\n2. Partes em tabela\n3. Fatos\n4. Pedidos em lista\nDestaque valores e datas em negrito'}
          className={`mt-1 w-full resize-y leading-relaxed ${field}`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-500 dark:text-ink-400">
        Exemplos:
        {EXAMPLES.map((e) => <Button key={e.name} size="sm" onClick={() => onChange(e.text)}>{e.name}</Button>)}
      </div>
      {value.trim() && (
        <div className="rounded-xl border border-ink-200 px-3 py-2.5 text-[12.5px] dark:border-white/10" aria-live="polite">
          <div className="font-medium text-ink-900 dark:text-ink-100">O que será aplicado</div>
          {understood.length ? <ul className="mt-1 list-disc pl-4 text-ink-700 dark:text-ink-300">{understood.map((u) => <li key={u}>{u}</li>)}</ul> : <p className="mt-1 text-ink-500">Nada reconhecido ainda. Liste as seções, uma por linha.</p>}
          {spec.ignored.length > 0 && (
            <>
              <div className="mt-2 font-medium text-amber-800 dark:text-amber-300">Não será aplicado</div>
              <ul className="mt-1 list-disc pl-4 text-amber-800 dark:text-amber-300">{spec.ignored.map((x, i) => <li key={i}>“{x.text}”: {x.reason}</li>)}</ul>
            </>
          )}
        </div>
      )}
      {s.customTemplates.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-500 dark:text-ink-400">
          Meus modelos:
          {s.customTemplates.map((t) => (
            <span key={t.name} className="inline-flex">
              <Button size="sm" onClick={() => onChange(t.text)}>{t.name}</Button>
              <Button size="sm" variant="ghost" aria-label={`Excluir modelo ${t.name}`} onClick={() => updateSettings({ customTemplates: s.customTemplates.filter((x) => x.name !== t.name) })}>×</Button>
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Nome do modelo" aria-label="Nome do modelo" className={`min-w-0 flex-1 ${field}`} />
        <Button disabled={!name.trim() || !understood.length} onClick={save}>Salvar modelo</Button>
      </div>
      <p className="text-[12px] text-ink-500 dark:text-ink-400">Sem IA: o ARANDU reorganiza o texto literal do documento e não redige conteúdo novo. O que não existir aparece como “Não identificado no documento.” Os modelos ficam só neste navegador.</p>
    </div>
  );
}
