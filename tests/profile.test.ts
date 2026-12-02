import { describe, expect, it } from 'vitest';
import { addressLine, isValidCpf, isValidEmail, maskCep, maskCpf, maskPhone } from '../src/services/profile';

describe('Meu perfil', () => {
  it('valida CPF pelos dígitos verificadores', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCpf('123')).toBe(false);
  });
  it('máscaras', () => {
    expect(maskCpf('52998224725')).toBe('529.982.247-25');
    expect(maskPhone('91986061300')).toBe('(91) 9 8606-1300');
    expect(maskPhone('9132221111')).toBe('(91) 3222-1111');
    expect(maskCep('66000000')).toBe('66000-000');
    expect(isValidEmail('a@b.com')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
  });
  it('endereço em uma linha, só com o que foi preenchido', () => {
    expect(addressLine({ cep: '66000-000', logradouro: 'Av. Nazaré', numero: '100', complemento: '', bairro: 'Nazaré', cidade: 'Belém', uf: 'PA' }))
      .toBe('Av. Nazaré, 100 · Nazaré — Belém/PA · CEP 66000-000');
  });
});
