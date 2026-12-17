import { useEffect, useState } from 'react';
import api from '../../api/client';
import { registrarAcao } from '../../monitoramento';

/**
 * Atribuir ou reatribuir o técnico (RF05; reatribuir exige justificativa).
 */
function AtribuicaoDoChamado({ chamado, podeGerenciar, ehReatribuicao, iniciarAcao, setAviso, setErro, carregar }) {
  const id = chamado.id;
  const [tecnicoId, setTecnicoId] = useState('');
  const [tecnicos, setTecnicos] = useState([]);
  const [justificativaAtribuicao, setJustificativaAtribuicao] = useState('');

  // Só administrador e gestor atribuem chamados — e só eles têm permissão de
  // listar usuários, então a busca fica condicionada ao perfil.
  useEffect(() => {
    if (!podeGerenciar) return;
    api
      .get('/usuarios', { params: { perfil: 'tecnico' } })
      .then(({ data }) => setTecnicos(data.usuarios))
      .catch(() => setErro('Não foi possível carregar a lista de técnicos.'));
  }, [podeGerenciar]);

  async function atribuir(e) {
    e.preventDefault();
    iniciarAcao();
    try {
      await api.patch(`/chamados/${id}/atribuir`, {
        tecnico_id: Number(tecnicoId),
        ...(ehReatribuicao ? { justificativa: justificativaAtribuicao.trim() } : {}),
      });
      setJustificativaAtribuicao('');
      setAviso(ehReatribuicao ? 'Chamado reatribuído.' : 'Chamado atribuído.');
      registrarAcao('chamado_atribuido');
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível atribuir o chamado.');
    }
  }

  // Quem já está no chamado não é opção de reatribuição; o servidor recusa a
  // troca para o mesmo técnico, e oferecer a opção seria convidar ao erro.
  const tecnicosDisponiveis = tecnicos.filter((t) => t.id !== chamado.tecnico_id);

  return (
    <form onSubmit={atribuir} className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-3 min-w-0">
      <h2 className="font-medium text-navy">
        {ehReatribuicao ? 'Reatribuir técnico' : 'Atribuir técnico'}
      </h2>
      {ehReatribuicao && (
        <p className="text-xs text-tinta-2">
          O chamado já tem responsável. Trocar exige justificativa, e o estado do atendimento é
          preservado.
        </p>
      )}
      {tecnicosDisponiveis.length === 0 ? (
        <p className="text-sm text-tinta-2">
          {tecnicos.length === 0
            ? 'Nenhum técnico cadastrado. Cadastre um usuário com perfil técnico para poder atribuir.'
            : 'Não há outro técnico ativo para assumir este chamado. Cadastre ou reative um técnico antes de reatribuir.'}
        </p>
      ) : (
        <>
          <select
            required
            // Sem rótulo, o leitor de tela dizia só "caixa de combinação": o
            // texto "Selecione o técnico" é uma opção, não o nome do campo.
            aria-label="Técnico responsável"
            value={tecnicoId}
            onChange={(e) => setTecnicoId(e.target.value)}
            /* w-full e min-w-0: a largura natural de um select é a da
               opção mais larga, e as opções trazem nome e e-mail. Como
               item de grid ele não encolhia abaixo disso, e um e-mail
               comprido esticava a página inteira no celular. */
            className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
          >
            <option value="">Selecione o técnico</option>
            {tecnicosDisponiveis.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome} — {t.email}
              </option>
            ))}
          </select>

          {ehReatribuicao && (
            <textarea
              required
              minLength={10}
              rows={2}
              value={justificativaAtribuicao}
              onChange={(e) => setJustificativaAtribuicao(e.target.value)}
              placeholder="Por que o responsável está mudando?"
              className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
            />
          )}

          <button className="alvo-toque inline-flex items-center justify-center rounded-sm bg-navy px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-2">
            {ehReatribuicao ? 'Reatribuir' : 'Atribuir'}
          </button>
        </>
      )}
    </form>
  );
}

export default AtribuicaoDoChamado;
