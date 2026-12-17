import { useState } from 'react';
import api from '../../api/client';
import { registrarAcao } from '../../monitoramento';

/**
 * Reabrir um chamado concluído (RN09; fora da janela de 48 horas, só a gestão, RN05).
 */
function ReaberturaDoChamado({ chamado, foraDaJanelaDeReabertura, iniciarAcao, setAviso, setErro, carregar }) {
  const id = chamado.id;
  const [justificativaReabertura, setJustificativaReabertura] = useState('');

  async function reabrir(e) {
    e.preventDefault();
    iniciarAcao();
    try {
      await api.post(`/chamados/${id}/reabertura`, { justificativa: justificativaReabertura.trim() });
      setJustificativaReabertura('');
      setAviso('Chamado reaberto.');
      registrarAcao('chamado_reaberto');
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível reabrir o chamado.');
    }
  }

  return (
    <form onSubmit={reabrir} className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-3">
      <div>
        <h2 className="font-medium text-navy">Reabrir chamado</h2>
        <p className="text-xs text-tinta-2">
          {foraDaJanelaDeReabertura
            ? 'A janela de 48 horas do solicitante já passou; a gestão ainda pode reabrir, com justificativa (RN05). '
            : 'Disponível por 48 horas após a conclusão (RN09). '}
          A reabertura preserva todo o histórico e inicia um novo ciclo de atendimento, com prazo
          próprio.
        </p>
      </div>
      <textarea
        required
        minLength={10}
        rows={2}
        value={justificativaReabertura}
        onChange={(e) => setJustificativaReabertura(e.target.value)}
        placeholder="Por que o atendimento não resolveu?"
        className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
      />
      <button className="alvo-toque inline-flex items-center justify-center justify-self-start rounded-sm bg-amber px-6 py-2.5 text-sm font-medium text-white transition-colors hover:opacity-90">
        Reabrir
      </button>
    </form>
  );
}

export default ReaberturaDoChamado;
