import { useEffect, useRef, useState } from 'react';
import { Button, Icon, PageHeader, Toggle } from '../components/ui';
import {
  clearProfile, isValidCpf, isValidEmail, loadLogo, maskCep, maskCpf, maskPhone, onlyDigits, saveProfile, useProfile, type Profile,
} from '../services/profile';
import { exportPdf } from '../modules/export/pdf';

const input = 'mt-1 w-full rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-ink-850';
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SE SP TO'.split(' ');

function Field({ label, error, children, className }: { label: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className ?? ''}`}>
      <span className="label">{label}</span>
      {children}
      {error && <span className="mt-1 block text-[12px] text-amber-700 dark:text-amber-300">{error}</span>}
    </label>
  );
}

export default function ProfilePage() {
  const saved = useProfile();
  const [p, setP] = useState<Profile>(saved);
  const [msg, setMsg] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => setP(saved), [saved]);

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => { setP((x) => ({ ...x, [k]: v })); setMsg(null); };
  const setRede = (k: keyof Profile['redes'], v: string) => set('redes', { ...p.redes, [k]: v });
  const setEnd = (k: keyof Profile['endereco'], v: string) => set('endereco', { ...p.endereco, [k]: v });

  const cpfError = p.cpf && onlyDigits(p.cpf).length === 11 && !isValidCpf(p.cpf) ? 'CPF inválido (dígitos verificadores não conferem).' : p.cpf && onlyDigits(p.cpf).length < 11 ? 'CPF incompleto.' : undefined;
  const emailError = p.email && !isValidEmail(p.email) ? 'E-mail inválido.' : undefined;
  const dirty = JSON.stringify(p) !== JSON.stringify(saved);

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Meu perfil"
        subtitle="Seus dados e os do seu escritório. Ficam salvos apenas neste navegador e podem aparecer no cabeçalho dos PDFs exportados."
        actions={<Button variant="primary" disabled={!dirty} onClick={() => { saveProfile(p); setMsg('Perfil salvo neste dispositivo.'); }}><Icon name="check" size={14} /> Salvar</Button>}
      />
      {msg && <p className="mb-4 rounded-lg bg-brand-50 px-3 py-2 text-[13px] text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">{msg}</p>}

      <section className="card p-5">
        <h2 className="mb-3 text-sm font-semibold">Identificação</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome do usuário"><input className={input} value={p.nome} onChange={(e) => set('nome', e.target.value)} autoComplete="name" maxLength={120} /></Field>
          <Field label="Nome da empresa / escritório"><input className={input} value={p.empresa} onChange={(e) => set('empresa', e.target.value)} autoComplete="organization" maxLength={120} /></Field>
          <Field label="CPF" error={cpfError}><input className={input} value={p.cpf} onChange={(e) => set('cpf', maskCpf(e.target.value))} inputMode="numeric" placeholder="000.000.000-00" /></Field>
        </div>
      </section>

      <section className="card mt-4 p-5">
        <h2 className="mb-3 text-sm font-semibold">Logomarca</h2>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex h-24 w-40 items-center justify-center rounded-xl border border-dashed border-ink-300 bg-ink-50 dark:border-white/15 dark:bg-white/[0.03]">
            {p.logo ? <img src={p.logo} alt="Logomarca" className="max-h-20 max-w-36 object-contain" /> : <span className="text-[12px] text-ink-400">Sem logomarca</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => file.current?.click()}><Icon name="upload" size={14} /> {p.logo ? 'Trocar' : 'Incluir'} logomarca</Button>
            {p.logo && <Button variant="ghost" onClick={() => set('logo', '')}>Remover</Button>}
          </div>
          <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try { set('logo', await loadLogo(f)); setLogoError(null); } catch (err) { setLogoError(err instanceof Error ? err.message : String(err)); }
          }} />
        </div>
        <p className="mt-2 text-[12px] text-ink-500">PNG, JPG ou WEBP, até 5 MB. A imagem é reduzida para no máximo 600 px.</p>
        {logoError && <p className="mt-1 text-[12px] text-amber-700 dark:text-amber-300">{logoError}</p>}
      </section>

      <section className="card mt-4 p-5">
        <h2 className="mb-3 text-sm font-semibold">Contato e redes sociais</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Telefone"><input className={input} value={p.telefone} onChange={(e) => set('telefone', maskPhone(e.target.value))} inputMode="tel" autoComplete="tel" placeholder="(00) 0 0000-0000" /></Field>
          <Field label="E-mail" error={emailError}><input className={input} type="email" value={p.email} onChange={(e) => set('email', e.target.value.trim())} autoComplete="email" /></Field>
          <Field label="Instagram"><input className={input} value={p.redes.instagram} onChange={(e) => setRede('instagram', e.target.value)} placeholder="@usuario" /></Field>
          <Field label="LinkedIn"><input className={input} value={p.redes.linkedin} onChange={(e) => setRede('linkedin', e.target.value)} placeholder="linkedin.com/in/…" /></Field>
          <Field label="Site"><input className={input} value={p.redes.site} onChange={(e) => setRede('site', e.target.value)} placeholder="www.…" /></Field>
          <Field label="Outras redes"><input className={input} value={p.redes.outras} onChange={(e) => setRede('outras', e.target.value)} placeholder="YouTube, TikTok, Facebook…" /></Field>
        </div>
      </section>

      <section className="card mt-4 p-5">
        <h2 className="mb-3 text-sm font-semibold">Endereço</h2>
        <div className="grid gap-3 sm:grid-cols-6">
          <Field label="CEP" className="sm:col-span-2"><input className={input} value={p.endereco.cep} onChange={(e) => setEnd('cep', maskCep(e.target.value))} inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" /></Field>
          <Field label="Logradouro" className="sm:col-span-4"><input className={input} value={p.endereco.logradouro} onChange={(e) => setEnd('logradouro', e.target.value)} autoComplete="address-line1" /></Field>
          <Field label="Número" className="sm:col-span-2"><input className={input} value={p.endereco.numero} onChange={(e) => setEnd('numero', e.target.value)} /></Field>
          <Field label="Complemento" className="sm:col-span-4"><input className={input} value={p.endereco.complemento} onChange={(e) => setEnd('complemento', e.target.value)} autoComplete="address-line2" /></Field>
          <Field label="Bairro" className="sm:col-span-2"><input className={input} value={p.endereco.bairro} onChange={(e) => setEnd('bairro', e.target.value)} /></Field>
          <Field label="Cidade" className="sm:col-span-3"><input className={input} value={p.endereco.cidade} onChange={(e) => setEnd('cidade', e.target.value)} autoComplete="address-level2" /></Field>
          <Field label="UF" className="sm:col-span-1">
            <select className={input} value={p.endereco.uf} onChange={(e) => setEnd('uf', e.target.value)}><option value="">—</option>{UFS.map((u) => <option key={u}>{u}</option>)}</select>
          </Field>
        </div>
      </section>

      <section className="card mt-4 p-5">
        <Toggle checked={p.usarNoPdf} onChange={(v) => set('usarNoPdf', v)} label="Usar no cabeçalho dos PDFs" description="Logomarca, empresa, nome, contatos e endereço no topo; empresa, telefone e e-mail no rodapé. O CPF nunca é impresso." />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => { saveProfile(p); exportPdf('# Exemplo de documento\n\nEste é um exemplo de como o seu PDF exportado ficará, com folha A4, margem estreita, fonte Arial 12 e texto justificado. O cabeçalho usa os dados deste perfil.\n\n## Seção\n\nTexto de exemplo para conferir o alinhamento justificado em parágrafos mais longos, com várias linhas, como acontece em petições, sentenças e contratos convertidos pelo ARANDU.', 'Exemplo ARANDU'); }}>
            <Icon name="eye" size={14} /> Ver exemplo em PDF
          </Button>
          <Button variant="danger" onClick={() => { if (confirm('Apagar todos os dados do perfil deste dispositivo?')) { clearProfile(); setMsg('Perfil apagado.'); } }}><Icon name="trash" size={14} /> Apagar perfil</Button>
        </div>
      </section>
      <p className="mt-4 text-[12px] text-ink-500">Privacidade: estes dados não são enviados a lugar nenhum. Ficam no armazenamento local deste navegador e são apagados em “Apagar todos os dados locais”, nas Configurações.</p>
    </div>
  );
}
