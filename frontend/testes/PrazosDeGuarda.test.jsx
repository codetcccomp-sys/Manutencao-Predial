import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../src/api/client', () => ({ default: { get: vi.fn(), patch: vi.fn() } }));

import api from '../src/api/client';
import PrazosDeGuarda from '../src/components/PrazosDeGuarda';

const resposta = (extra = {}) => ({
  data: { ligada: false, anos_chamado: 5, anos_conta: 2, vencidos: { chamados: 3, contas: 1 }, ...extra },
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Prazos de guarda (LGPD), na tela de Usuários', () => {
  it('diz quanto venceria hoje antes de ligar', async () => {
    api.get.mockResolvedValue(resposta());
    render(<PrazosDeGuarda />);
    expect(await screen.findByText('Hoje: 3 chamados venceram e 1 conta venceu.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });

  it('ligar pede confirmação, e só grava depois dela', async () => {
    api.get.mockResolvedValue(resposta());
    api.patch.mockResolvedValue({ data: { configuracoes: { retencao_automatica: true } } });
    render(<PrazosDeGuarda />);

    await userEvent.click(await screen.findByRole('checkbox'));
    expect(api.patch).not.toHaveBeenCalled();
    const dialogo = screen.getByRole('dialog');
    expect(within(dialogo).getByText(/Não há como desfazer/)).toBeInTheDocument();

    await userEvent.click(within(dialogo).getByRole('button', { name: 'Ligar' }));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/configuracoes', { retencao_automatica: true }));
    expect(await screen.findByText(/Prazos de guarda ligados/)).toBeInTheDocument();
  });

  it('desistir na confirmação não grava nada', async () => {
    api.get.mockResolvedValue(resposta());
    render(<PrazosDeGuarda />);
    await userEvent.click(await screen.findByRole('checkbox'));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Cancelar|Voltar/ }));
    expect(api.patch).not.toHaveBeenCalled();
  });

  it('desligar é imediato', async () => {
    api.get.mockResolvedValue(resposta({ ligada: true }));
    api.patch.mockResolvedValue({ data: { configuracoes: { retencao_automatica: false } } });
    render(<PrazosDeGuarda />);
    await userEvent.click(await screen.findByRole('checkbox'));
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/configuracoes', { retencao_automatica: false }));
  });

  it('antes da migração das contas, diz que elas ainda não contam', async () => {
    api.get.mockResolvedValue(resposta({ vencidos: { chamados: 0, contas: null } }));
    render(<PrazosDeGuarda />);
    expect(await screen.findByText(/As contas só passam a contar depois da migração 034/)).toBeInTheDocument();
  });
});
