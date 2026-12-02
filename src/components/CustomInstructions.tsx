// Campo do modo Personalizado: descrição livre, prévia do que foi entendido e modelos salvos.

import { useMemo, useState } from 'react';
import { describeSpec, parseInstructions } from '../modules/custom/instructions';
import { updateSettings, useSettings } from '../services/settings';
import { Button } from './ui';

const EXAMPLES: { name: string; text: string }[] = [
  { name: 'Entender o processo', text: 'Quero entender rápido o processo: quem processou quem, o que foi pedido, quanto está em jogo e o que o juiz decidiu. Coloque as partes numa tabela e destaque os valores. Não precisa do texto completo.' },
  { name: 'Contrato', text: 'Quero saber o que cada parte tem que fazer, quanto vai ser pago e quando vence. Tudo bem curto, em tabela.' },
  { name: 'Pedido × defesa × réplica', text: 'Quero os pedidos da petição inicial, o que foi contestado e o que foi alegado na réplica. Por exemplo: o que o reclamante pediu, o que a empresa alegou e o que o reclamante falou da alegação da empresa.' },
  { name: 'Linha do tempo', text: 'Me mostre as datas importantes em ordem, com o número da página, e depois o texto completo.' },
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
        <span className="block text-[12px] text-ink-500 dark:text-ink-400">Escreva do seu jeito, como pediria a um colega. O ARANDU monta a estrutura a partir do texto.</span>
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={5}
          maxLength={4000}
          placeholder={'Ex.: Quero saber quem são as partes, o que foi pedido e o que o juiz decidiu. Os pedidos em tópicos e os valores em negrito. Depois o texto completo.'}
          className={`mt-1 w-full resize-y leading-relaxed ${field}`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ink-500 dark:text-ink-400">
        Exemplos:
        {EXAMPLES.map((e) => <Button key={e.name} size="sm" onClick={() => onChange(e.text)}>{e.name}</Button>)}
      </div>
      {value.trim() && (
        <div className="rounded-xl border border-ink-200 px-3 py-2.5 text-[12.5px] dark:border-white/10" aria-live="polite">
          <div className="font-medium text-ink-900 dark:text-ink-100">Estrutura que o ARANDU entendeu</div>
          {understood.length ? <ul className="mt-1 list-disc pl-4 text-ink-700 dark:text-ink-300">{understood.map((u) => <li key={u}>{u}</li>)}</ul> : <p className="mt-1 text-ink-500">Ainda não entendi o que você quer. Cite os assuntos (partes, pedidos, valores, decisão, prazos, datas, fatos…).</p>}
          {spec.ignored.length > 0 && (
            <>
              <div className="mt-2 font-medium text-ink-700 dark:text-ink-300">Observação</div>
              <ul className="mt-1 list-disc pl-4 text-ink-500 dark:text-ink-400">{spec.ignored.map((x, i) => <li key={i}>“{x.text}”: {x.reason}</li>)}</ul>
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
      <p className="text-[12px] text-ink-500 dark:text-ink-400">Também aceita listas (uma seção por linha). A interpretação é feita no seu dispositivo, sem IA: o ARANDU reorganiza o texto literal do documento e não redige conteúdo novo. O que não existir aparece como “Não identificado no documento.” Os modelos ficam só neste navegador.</p>
    </div>
  );
}
