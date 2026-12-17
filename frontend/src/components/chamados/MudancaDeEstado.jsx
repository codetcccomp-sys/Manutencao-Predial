import { useState } from 'react';
import api from '../../api/client';
import { rotuloEstado } from '../../dominio/rotulos';
import { registrarAcao } from '../../monitoramento';

/**
 * Os próximos passos do atendimento. Concluir pede a descrição do serviço (RN07) e a confirmação
 * de EPI; esperar material pede o motivo (RN08); cancelar pede confirmação.
 */
function MudancaDeEstado({ chamado, proximosEstados, setConfirmacao, iniciarAcao, setAviso, setErro, carregar }) {
  const id = chamado.id;
  const [concluindo, setConcluindo] = useState(false);
  // RN08: pedir material suspende o prazo, e a suspensão pede o motivo.
  const [esperandoMaterial, setEsperandoMaterial] = useState(false);
  const [motivoEspera, setMotivoEspera] = useState('');
  const [servicoRealizado, setServicoRealizado] = useState('');
  const [epiConfirmado, setEpiConfirmado] = useState(false);

  async function mudarEstado(estado, extras = {}) {
    iniciarAcao();
    try {
      await api.patch(`/chamados/${id}/estado`, { estado, ...extras });
      setConcluindo(false);
      setServicoRealizado('');
      setEsperandoMaterial(false);
      setMotivoEspera('');
      registrarAcao(estado === 'concluido' ? 'chamado_concluido' : 'estado_alterado');
      setAviso(
        estado === 'concluido'
          ? 'Chamado concluído.'
          : estado === 'cancelado'
            ? 'Chamado cancelado.'
            : `Estado atualizado para “${rotuloEstado(estado)}”.`
      );
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível atualizar o estado.');
    }
  }

  // Concluir não é um botão só: a RN07 exige a descrição do serviço, então a
  // ação abre o campo em vez de tentar fechar o chamado e falhar no servidor.
  function acionarEstado(estado) {
    if (estado === 'concluido') {
      // A caixa nasce desmarcada toda vez que o formulário abre, qualquer que
      // tenha sido o fim da vez anterior (desistência, conclusão, reabertura):
      // a declaração é de cada conclusão, não herdada.
      setEpiConfirmado(false);
      setEsperandoMaterial(false);
      setConcluindo(true);
      return;
    }
    // RN08: a espera por material suspende o prazo; o servidor exige o motivo,
    // então a ação abre o campo em vez de tentar e falhar.
    if (estado === 'aguardando_material') {
      setConcluindo(false);
      setEsperandoMaterial(true);
      return;
    }
    // §2.4: "cancelado" não tem estado seguinte. Diferente de "concluído", que
    // aceita reabertura em 48h (RN09), cancelar encerra o chamado para sempre
    // — e o botão fica encostado nos outros, numa tela de celular.
    if (estado === 'cancelado') {
      setConfirmacao({
        titulo: 'Cancelar este chamado?',
        descricao:
          'O chamado sai do fluxo e não pode ser reaberto. Se o serviço ainda for necessário, será preciso abrir um chamado novo.',
        rotulo: 'Cancelar o chamado',
        executar: () => mudarEstado('cancelado'),
      });
      return;
    }
    mudarEstado(estado);
  }

  return (
    <div className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-3">
      <h2 className="font-medium text-navy">Mudar estado</h2>
      <div className="flex flex-wrap gap-2">
        {proximosEstados.map((estado) => (
          <button
            key={estado}
            onClick={() => acionarEstado(estado)}
            className="alvo-toque inline-flex items-center justify-center rounded-sm bg-amber px-3 py-2 text-sm font-medium text-white transition-colors hover:opacity-90"
          >
            {rotuloEstado(estado)}
          </button>
        ))}
      </div>

      {esperandoMaterial && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            mudarEstado('aguardando_material', { observacao: motivoEspera.trim() });
          }}
          className="grid gap-2 border-t pt-3"
        >
          <label className="grid gap-1 text-sm">
            <span className="text-tinta font-medium">Motivo da espera por material</span>
            <span className="text-xs text-tinta-2">
              Obrigatório (RN08): a espera suspende o prazo. Diga o que falta e, se souber,
              quando deve chegar.
            </span>
            <textarea
              required
              minLength={10}
              rows={2}
              autoFocus
              value={motivoEspera}
              onChange={(e) => setMotivoEspera(e.target.value)}
              className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
            />
          </label>
          <div className="flex gap-2">
            <button className="alvo-toque inline-flex items-center justify-center rounded-sm bg-navy px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-2">
              Registrar a espera
            </button>
            <button
              type="button"
              onClick={() => setEsperandoMaterial(false)}
              className="text-sm text-tinta-2 hover:underline"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {concluindo && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            mudarEstado('concluido', {
              servico_realizado: servicoRealizado.trim(),
              epi_confirmado: epiConfirmado,
            });
          }}
          className="grid gap-2 border-t pt-3"
        >
          <label className="grid gap-1 text-sm">
            <span className="text-tinta font-medium">Descrição do serviço executado</span>
            <span className="text-xs text-tinta-2">
              Obrigatória para concluir (RN07). Registre o que foi feito, não apenas que foi
              resolvido.
            </span>
            <textarea
              required
              minLength={10}
              rows={3}
              autoFocus
              value={servicoRealizado}
              onChange={(e) => setServicoRealizado(e.target.value)}
              className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
            />
          </label>
          {/* A confirmação do uso de EPI é de quem conclui: o servidor a
              exige e guarda quem marcou e quando. A caixa começa
              desmarcada de propósito — marcada de antemão, deixaria de
              ser uma declaração. */}
          <div className="grid gap-1 rounded-sm border border-borda bg-fundo p-3 text-sm">
            <label className="alvo-toque flex items-start gap-3 py-1 font-medium text-tinta">
              <input
                type="checkbox"
                required
                checked={epiConfirmado}
                onChange={(e) => setEpiConfirmado(e.target.checked)}
                aria-describedby="epi-ajuda"
                className="mt-0.5 h-5 w-5 shrink-0"
              />
              Confirmo que os EPIs exigidos para este serviço foram utilizados.
            </label>
            <p id="epi-ajuda" className="pl-8 text-xs text-tinta-2">
              Obrigatório para concluir. Fica registrado com o seu nome e a hora.
            </p>
          </div>
          <div className="flex gap-2">
            <button className="alvo-toque inline-flex items-center justify-center rounded-sm bg-navy px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-2">
              Concluir chamado
            </button>
            <button
              type="button"
              onClick={() => setConcluindo(false)}
              className="text-sm text-tinta-2 hover:underline"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export default MudancaDeEstado;
