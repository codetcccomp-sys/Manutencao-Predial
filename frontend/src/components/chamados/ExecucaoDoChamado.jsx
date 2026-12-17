import { useEffect, useState } from 'react';
import api from '../../api/client';

/**
 * Diagnóstico e tempo empregado (RF07), preenchidos ao longo do atendimento.
 */
function ExecucaoDoChamado({ chamado, iniciarAcao, setAviso, setErro, carregar }) {
  const id = chamado.id;
  const [diagnostico, setDiagnostico] = useState(chamado.diagnostico ?? '');
  const [tempoEmpregado, setTempoEmpregado] = useState(
    chamado.tempo_empregado_minutos ? String(chamado.tempo_empregado_minutos) : ''
  );

  // A cada recarga, o formulário mostra o que está registrado.
  useEffect(() => {
    setDiagnostico(chamado.diagnostico ?? '');
    setTempoEmpregado(chamado.tempo_empregado_minutos ? String(chamado.tempo_empregado_minutos) : '');
  }, [chamado]);

  async function salvarExecucao(e) {
    e.preventDefault();
    iniciarAcao();
    try {
      await api.patch(`/chamados/${id}/execucao`, {
        diagnostico: diagnostico.trim(),
        ...(tempoEmpregado ? { tempo_empregado_minutos: Number(tempoEmpregado) } : {}),
      });
      setAviso('Execução registrada.');
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível registrar a execução.');
    }
  }

  return (
    <form onSubmit={salvarExecucao} className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-3">
      <h2 className="font-medium text-navy">Execução</h2>

      <label className="grid gap-1 text-sm">
        <span className="text-tinta-2">Diagnóstico</span>
        <textarea
          rows={3}
          value={diagnostico}
          onChange={(e) => setDiagnostico(e.target.value)}
          placeholder="O que foi constatado no local"
          className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
        />
      </label>

      <label className="grid gap-1 text-sm max-w-xs">
        <span className="text-tinta-2">Tempo empregado (minutos)</span>
        <input
          type="number"
          min={1}
          value={tempoEmpregado}
          onChange={(e) => setTempoEmpregado(e.target.value)}
          className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
        />
      </label>

      <button className="alvo-toque inline-flex items-center justify-center justify-self-start rounded-sm bg-navy px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-2">
        Salvar execução
      </button>
    </form>
  );
}

export default ExecucaoDoChamado;
