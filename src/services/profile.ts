// Meu perfil: dados do usuário/escritório, guardados só neste navegador (localStorage).
// Usados, se o usuário quiser, no cabeçalho e rodapé dos PDFs exportados.

import { useSyncExternalStore } from 'react';

export interface Profile {
  nome: string;
  empresa: string;
  cpf: string;
  telefone: string;
  email: string;
  redes: { instagram: string; linkedin: string; site: string; outras: string };
  endereco: { cep: string; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; uf: string };
  /** Logomarca redimensionada (data URL PNG/JPEG). */
  logo: string;
  usarNoPdf: boolean;
}

export const EMPTY_PROFILE: Profile = {
  nome: '', empresa: '', cpf: '', telefone: '', email: '',
  redes: { instagram: '', linkedin: '', site: '', outras: '' },
  endereco: { cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '' },
  logo: '', usarNoPdf: true,
};

export const PROFILE_KEY = 'arandu.profile';
const subs = new Set<() => void>();
let current: Profile = load();

function load(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
    return { ...EMPTY_PROFILE, ...p, redes: { ...EMPTY_PROFILE.redes, ...p.redes }, endereco: { ...EMPTY_PROFILE.endereco, ...p.endereco } };
  } catch {
    return { ...EMPTY_PROFILE };
  }
}

export const getProfile = () => current;

export function saveProfile(p: Profile) {
  current = p;
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  subs.forEach((s) => s());
}

export function clearProfile() {
  localStorage.removeItem(PROFILE_KEY);
  current = { ...EMPTY_PROFILE };
  subs.forEach((s) => s());
}

export const useProfile = () => useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => current);

// ---------- Validação e máscaras ----------

export const onlyDigits = (s: string) => s.replace(/\D/g, '');

/** CPF válido (dígitos verificadores), rejeitando sequências repetidas. */
export function isValidCpf(v: string): boolean {
  const d = onlyDigits(v);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function maskCpf(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
}

export function maskPhone(v: string) {
  const d = onlyDigits(v).slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 3)} ${d.slice(3, 7)}-${d.slice(7)}`;
}

export const maskCep = (v: string) => onlyDigits(v).slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');

export const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

/** Endereço em uma linha (só os campos preenchidos). */
export function addressLine(e: Profile['endereco']): string {
  const rua = [e.logradouro, e.numero].filter(Boolean).join(', ');
  const local = [e.bairro, [e.cidade, e.uf].filter(Boolean).join('/')].filter(Boolean).join(' — ');
  return [rua, e.complemento, local, e.cep && `CEP ${e.cep}`].filter(Boolean).join(' · ');
}

/** Redimensiona a logomarca (máx. 600 px) e devolve como data URL; recusa formatos ativos (SVG). */
export async function loadLogo(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use uma imagem PNG, JPG ou WEBP.');
  if (file.size > 5 * 1024 * 1024) throw new Error('A imagem deve ter até 5 MB.');
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.9);
}
