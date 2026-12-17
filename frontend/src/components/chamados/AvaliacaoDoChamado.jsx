import { useState } from 'react';
import api from '../../api/client';
import { registrarAcao } from '../../monitoramento';

// Nota com palavra (RF09): "3 estrela(s)" não dizia se três é bom ou ruim.
const NOTAS = { 5: '5 – Ótimo', 4: '4 – Bom', 3: '3 – Regular', 2: '2 – Ruim', 1: '1 – Péssimo' };

/**
 * RF09: avaliar é confirmar a solução. Quem discorda da conclusão reabre, e a tela diz isso antes
 * do botão, para a nota não virar o lugar da reclamação.
 */
export function FormularioDeAvaliacao({ chamado, iniciarAcao, setAviso, setErro, carregar }) {
  const id = chamado.id;
  // Quem já avaliou reencontra a própria nota e o comentário, e não um formulário zerado que
  // parece dizer que nada foi enviado. Já no primeiro desenho: preencher por efeito mostrava
  // "5" por um instante (e, com o React 19, ainda no momento em que o teste olhava).
  const [nota, setNota] = useState(chamado.avaliacao?.nota ?? 5);
  const [comentarioAvaliacao, setComentarioAvaliacao] = useState(chamado.avaliacao?.comentario ?? '');

  async function avaliar(e) {
    e.preventDefault();
    iniciarAcao();
    try {
      const texto = comentarioAvaliacao.trim();
      await api.post(`/chamados/${id}/avaliacao`, { nota: Number(nota), ...(texto ? { comentario: texto } : {}) });
      setAviso(chamado.avaliacao ? 'Avaliação atualizada.' : 'Solução confirmada e avaliação enviada. Obrigado!');
      registrarAcao('avaliacao_enviada');
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível registrar a avaliação.');
    }
  }

  return (
    <form onSubmit={avaliar} className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-3">
      <div>
        <h2 className="font-medium text-navy">
          {chamado.avaliacao ? 'Sua avaliação' : 'Confirmar a solução e avaliar'}
        </h2>
        <p className="text-xs text-tinta-2">
          {chamado.avaliacao
            ? `Solução confirmada em ${new Date(chamado.avaliacao.data).toLocaleString('pt-BR')}. Você pode ajustar a nota ou o comentário.`
            : 'Ao enviar, você confirma que o serviço foi feito. Se o problema continua, não avalie: reabra o chamado.'}
        </p>
      </div>
      <label className="grid gap-1 text-sm text-tinta">
        Nota do atendimento
        <select value={nota} onChange={(e) => setNota(e.target.value)} className="alvo-toque w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm">
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>{NOTAS[n]}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm text-tinta">
        Comentário (opcional)
        <textarea
          rows={2}
          maxLength={1000}
          value={comentarioAvaliacao}
          onChange={(e) => setComentarioAvaliacao(e.target.value)}
          className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
        />
      </label>
      <button className="alvo-toque inline-flex items-center justify-center justify-self-start rounded-sm bg-navy px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-2">
        {chamado.avaliacao ? 'Atualizar avaliação' : 'Confirmar e enviar avaliação'}
      </button>
    </form>
  );
}

/** Para quem atendeu e para a gestão: o que o solicitante achou do serviço. */
export function AvaliacaoDoSolicitante({ avaliacao }) {
  return (
    <div className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-2">
      <h2 className="font-medium text-navy">Avaliação do solicitante</h2>
      <p className="text-sm text-tinta">
        Solução confirmada em{' '}
        <strong>{new Date(avaliacao.data).toLocaleString('pt-BR')}</strong>, com nota{' '}
        <strong>{avaliacao.nota} de 5</strong> ({NOTAS[avaliacao.nota]?.split(' – ')[1]}).
      </p>
      {avaliacao.comentario && (
        <p className="text-sm text-tinta-2 whitespace-pre-wrap wrap-break-word">“{avaliacao.comentario}”</p>
      )}
    </div>
  );
}
