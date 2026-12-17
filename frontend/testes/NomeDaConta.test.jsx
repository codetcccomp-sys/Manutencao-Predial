import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

vi.mock('../src/api/client', async () => {
  const real = await vi.importActual('../src/api/client');
  return { ...real, default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } };
});

import api from '../src/api/client';
import { AuthProvider } from '../src/context/AuthContext';
import MinhaConta from '../src/pages/MinhaConta';

/**
 * A pessoa troca o próprio nome em Minha conta. A tela não tinha como: a troca de nome
 * precisou ser feita direto no banco no dia da apresentação (09/12/2026).
 */
const USUARIO = { id: 9, nome: 'Mudinho', email: 'conta@exemplo.com', perfil: 'administrador' };

function abrir(usuario = USUARIO) {
  localStorage.setItem('smp_usuario', JSON.stringify(usuario));
  api.get.mockResolvedValue({ data: { ativo: false } });
  return render(
    <AuthProvider>
      <MemoryRouter>
        <MinhaConta />
      </MemoryRouter>
    </AuthProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

describe('Seu nome, em Minha conta', () => {
  it('salva o nome novo, e a conta guardada no aparelho acompanha', async () => {
    const usuario = userEvent.setup();
    api.patch.mockResolvedValueOnce({ data: { usuario: { ...USUARIO, nome: 'Issamuel' } } });
    abrir();

    const campo = await screen.findByLabelText(/^Nome/);
    expect(campo).toHaveValue('Mudinho');
    await usuario.clear(campo);
    await usuario.type(campo, 'Issamuel');
    await usuario.click(screen.getByRole('button', { name: 'Salvar nome' }));

    expect(api.patch).toHaveBeenCalledWith('/usuarios/me', { nome: 'Issamuel' });
    expect(await screen.findByText('Nome atualizado.')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('smp_usuario')).nome).toBe('Issamuel');
    expect(screen.getByText(/^Issamuel · conta@exemplo.com/)).toBeInTheDocument();
  });

  it('sem mudança, o botão fica desligado', async () => {
    abrir();
    expect(await screen.findByRole('button', { name: 'Salvar nome' })).toBeDisabled();
  });

  it('com a verificação em duas etapas pendente, o nome espera', async () => {
    abrir({ ...USUARIO, dois_fatores_pendente: true });
    expect(await screen.findByText('Falta ligar a verificação em duas etapas')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Salvar nome' })).not.toBeInTheDocument();
  });

  it('mostra a recusa do servidor', async () => {
    const usuario = userEvent.setup();
    api.patch.mockRejectedValueOnce({ response: { data: { erro: { mensagem: 'Nome muito curto.' } } } });
    abrir();
    const campo = await screen.findByLabelText(/^Nome/);
    await usuario.clear(campo);
    await usuario.type(campo, 'Novo Nome');
    await usuario.click(screen.getByRole('button', { name: 'Salvar nome' }));
    expect(await screen.findByText('Nome muito curto.')).toBeInTheDocument();
  });
});
