import { useEffect, useState } from 'react';
import api from '../../api/client';
import { ORDEM_PRIORIDADES, rotuloPrioridade } from '../../dominio/rotulos';

// Escalas e perguntas orientadoras conforme o §2.5 do Termo de Abertura. As
// perguntas ficam visíveis de propósito: são elas que tornam a nota menos
// subjetiva e comparável entre gestores diferentes.
const FATORES = [
  {
    campo: 'urgencia',
    rotulo: 'Urgência',
    pergunta: 'Quanto tempo a demanda pode aguardar sem agravar o problema?',
    escala: ['1 — baixa', '2 — moderada', '3 — alta', '4 — imediata'],
  },
  {
    campo: 'impacto',
    rotulo: 'Impacto',
    pergunta: 'Quantos ambientes, usuários ou atividades são afetados?',
    escala: ['1 — localizado', '2 — setorial', '3 — amplo no bloco', '4 — amplo'],
  },
  {
    campo: 'risco',
    rotulo: 'Risco',
    pergunta: 'Há risco relevante à segurança, operação ou patrimônio?',
    escala: ['1 — mínimo', '2 — moderado', '3 — alto', '4 — grave'],
  },
];

// Os rótulos vinham repetidos aqui, no painel e no relatório — três cópias,
// com ordens diferentes. Agora saem de dominio/rotulos.js.
const PRIORIDADES = ORDEM_PRIORIDADES;

/**
 * Priorização pela gestão (RF04): três fatores, a sugestão da regra vigente e a exceção justificada.
 */
function PriorizacaoDoChamado({ chamado, podeGerenciar, iniciarAcao, setAviso, setErro, carregar }) {
  const id = chamado.id;
  const [fatores, setFatores] = useState({ urgencia: '', impacto: '', risco: '' });
  const [sugestao, setSugestao] = useState(null);
  const [prioridadeEscolhida, setPrioridadeEscolhida] = useState('');
  const [justificativa, setJustificativa] = useState('');

  // A cada recarga do chamado, o painel volta ao que está registrado:
  // repriorizar é revisar a avaliação anterior, não começar do zero.
  useEffect(() => {
    if (chamado.urgencia) {
      setFatores({
        urgencia: String(chamado.urgencia),
        impacto: String(chamado.impacto),
        risco: String(chamado.risco),
      });
    }
  }, [chamado]);

  // A sugestão é calculada no servidor, com a regra vigente: reproduzir a
  // fórmula aqui criaria duas verdades que divergem na primeira recalibração.
  useEffect(() => {
    const completos = FATORES.every((f) => fatores[f.campo] !== '');
    if (!podeGerenciar || !completos) {
      setSugestao(null);
      return;
    }

    let cancelado = false;
    api
      .post('/regras-priorizacao/simular', {
        urgencia: Number(fatores.urgencia),
        impacto: Number(fatores.impacto),
        risco: Number(fatores.risco),
      })
      .then(({ data }) => {
        if (cancelado) return;
        setSugestao(data);
        setPrioridadeEscolhida(data.prioridade);
      })
      .catch(() => {
        if (!cancelado) setSugestao(null);
      });

    return () => {
      cancelado = true;
    };
  }, [fatores, podeGerenciar]);

  async function priorizar(e) {
    e.preventDefault();
    iniciarAcao();
    try {
      await api.patch(`/chamados/${id}/priorizacao`, {
        urgencia: Number(fatores.urgencia),
        impacto: Number(fatores.impacto),
        risco: Number(fatores.risco),
        prioridade: prioridadeEscolhida,
        ...(justificativa.trim() ? { justificativa: justificativa.trim() } : {}),
      });
      setJustificativa('');
      setAviso('Priorização registrada.');
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível registrar a priorização.');
    }
  }

  return (
    <form onSubmit={priorizar} className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-4">
      <div>
        <h2 className="font-medium text-navy">Priorização</h2>
        <p className="text-xs text-tinta-2">
          Registre os três fatores; o sistema sugere a prioridade pela regra vigente. Você pode
          decidir diferente, mas aí a exceção precisa ser justificada.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {FATORES.map((f) => (
          <label key={f.campo} className="grid gap-1 text-sm">
            <span className="text-tinta font-medium">{f.rotulo}</span>
            <span className="text-xs text-tinta-2 min-h-10">{f.pergunta}</span>
            <select
              required
              value={fatores[f.campo]}
              onChange={(e) => setFatores({ ...fatores, [f.campo]: e.target.value })}
              className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
            >
              <option value="">Selecione</option>
              {f.escala.map((rotulo, i) => (
                <option key={rotulo} value={i + 1}>
                  {rotulo}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      {sugestao && (
        <div className="bg-fundo rounded-sm p-3 text-sm grid gap-1">
          <span>
            Sugestão:{' '}
            <strong>{rotuloPrioridade(sugestao.prioridade)}</strong>{' '}
            <span className="text-tinta-2">(pontuação {sugestao.pontuacao})</span>
          </span>
          <span className="text-xs text-tinta-2">{sugestao.motivo}</span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="text-tinta font-medium">Prioridade registrada</span>
          <select
            value={prioridadeEscolhida}
            onChange={(e) => setPrioridadeEscolhida(e.target.value)}
            disabled={!sugestao}
            className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm disabled:bg-fundo"
          >
            {PRIORIDADES.map((p) => (
              <option key={p} value={p}>
                {rotuloPrioridade(p)}
              </option>
            ))}
          </select>
        </label>

        {sugestao && prioridadeEscolhida !== sugestao.prioridade && (
          <label className="grid gap-1 text-sm">
            <span className="text-tinta font-medium">Justificativa da exceção</span>
            <textarea
              required
              minLength={10}
              rows={2}
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
              placeholder="Por que a prioridade difere da sugerida?"
              className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
            />
          </label>
        )}
      </div>

      <button
        disabled={!sugestao}
        className="bg-navy text-white rounded-sm py-2 font-medium hover:bg-navy-2 disabled:opacity-50 justify-self-start px-6"
      >
        Registrar priorização
      </button>

      {chamado.priorizado_em && (
        <p className="text-xs text-tinta-2">
          Última priorização em {new Date(chamado.priorizado_em).toLocaleString('pt-BR')}
          {chamado.prioridade_sugerida &&
            chamado.prioridade !== chamado.prioridade_sugerida &&
            ` — sugerida "${rotuloPrioridade(chamado.prioridade_sugerida)}", registrada "${rotuloPrioridade(chamado.prioridade)}"`}
          .
        </p>
      )}
    </form>
  );
}

export default PriorizacaoDoChamado;
