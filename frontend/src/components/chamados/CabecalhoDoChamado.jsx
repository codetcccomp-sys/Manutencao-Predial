import { useState } from 'react';
import { Link } from 'react-router';
import api from '../../api/client';
import { BadgeAtraso, BadgeEstado, BadgePrioridade } from '../ui/Badge';
import Aviso from '../ui/Aviso';
import { formatarDia } from '../../dominio/preventiva';
import { minutosSemAtendimento, tempoEmPalavras } from '../../dominio/atendimento';

/**
 * O topo do chamado: protocolo, título, situação, onde e o prazo; e a correção do texto (RN03).
 */
function CabecalhoDoChamado({ chamado, usuario, podeGerenciar, podeEditar, iniciarAcao, setAviso, setErro, carregar }) {
  const id = chamado.id;
  const [editando, setEditando] = useState(false);
  const [edicao, setEdicao] = useState(null);
  const [categorias, setCategorias] = useState([]);
  const [locais, setLocais] = useState([]);

  // Categoria e local só interessam a quem vai de fato editar: carregar as
  // duas listas em toda visita custaria duas consultas por chamado aberto.
  function abrirEdicao() {
    iniciarAcao();
    setEdicao({
      titulo: chamado.titulo,
      descricao: chamado.descricao,
      categoria_id: String(chamado.categoria_id ?? ''),
      local_id: String(chamado.local_id ?? ''),
    });
    setEditando(true);

    if (categorias.length === 0 || locais.length === 0) {
      Promise.all([api.get('/categorias'), api.get('/locais')])
        .then(([c, l]) => {
          setCategorias(c.data.categorias);
          setLocais(l.data.locais);
        })
        .catch(() => setErro('Não foi possível carregar categorias e locais.'));
    }
  }

  async function salvarEdicao(e) {
    e.preventDefault();
    iniciarAcao();
    try {
      await api.patch(`/chamados/${id}`, {
        titulo: edicao.titulo.trim(),
        descricao: edicao.descricao.trim(),
        categoria_id: Number(edicao.categoria_id),
        local_id: Number(edicao.local_id),
      });
      setEditando(false);
      setAviso('Correção salva.');
      carregar();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível salvar a correção.');
    }
  }

  return (
    <div className="bg-superficie rounded-lg border border-borda shadow-sm p-6">
      <p className="text-xs text-tinta-2">{chamado.protocolo}</p>

      {editando && edicao ? (
        <form onSubmit={salvarEdicao} className="grid gap-3 mt-2 mb-4">
          <label className="grid gap-1 text-sm">
            <span className="text-tinta-2">Título</span>
            <input
              type="text"
              required
              minLength={5}
              value={edicao.titulo}
              onChange={(e) => setEdicao({ ...edicao, titulo: e.target.value })}
              className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
            />
          </label>

          <label className="grid gap-1 text-sm">
            <span className="text-tinta-2">Descrição</span>
            <textarea
              required
              minLength={10}
              rows={4}
              value={edicao.descricao}
              onChange={(e) => setEdicao({ ...edicao, descricao: e.target.value })}
              className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="text-tinta-2">Categoria</span>
              <select
                required
                value={edicao.categoria_id}
                onChange={(e) => setEdicao({ ...edicao, categoria_id: e.target.value })}
                className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
              >
                {categorias.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-sm">
              <span className="text-tinta-2">Local</span>
              <select
                required
                value={edicao.local_id}
                onChange={(e) => setEdicao({ ...edicao, local_id: e.target.value })}
                className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
              >
                {locais.map((l) => (
                  <option key={l.id} value={l.id}>
                    {[l.unidade, l.bloco, l.pavimento, l.setor, l.ambiente]
                      .filter(Boolean)
                      .join(' / ')}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex gap-3 items-center">
            <button className="alvo-toque inline-flex items-center justify-center rounded-sm bg-navy px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-navy-2">
              Salvar correção
            </button>
            <button
              type="button"
              onClick={() => setEditando(false)}
              className="text-sm text-tinta-2 hover:underline"
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3 mb-2">
            <h1 className="text-lg font-bold text-navy">{chamado.titulo}</h1>
            {podeEditar && (
              <button
                onClick={abrirEdicao}
                className="text-sm text-navy hover:underline shrink-0"
              >
                Corrigir
              </button>
            )}
          </div>
          <p className="text-sm text-tinta mb-4 whitespace-pre-line">{chamado.descricao}</p>
        </>
      )}

      {/* Estado, prioridade e atraso eram texto em negrito aqui e badge no
          painel: o mesmo campo, dois desenhos, conforme a tela. Agora saem
          dos mesmos componentes — e a prioridade, que era invisível como
          informação, ganha a mesma leitura rápida do estado. */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <BadgeEstado estado={chamado.estado} />
        <BadgePrioridade prioridade={chamado.prioridade} />
        {chamado.em_atraso && <BadgeAtraso />}
        {chamado.origem === 'preventiva' && (
          <span className="inline-flex items-center rounded-sm bg-sucesso-tenue px-2 py-0.5 text-xs font-medium text-sucesso">
            Preventiva
          </span>
        )}
      </div>

      {/* Para quem pode agir: a triagem ou a atribuição tira o chamado de
          "aberto" e o aviso some. O texto diz o que fazer, e não só o que houve. */}
      {podeGerenciar && chamado.sem_atendimento_critico && (
        <Aviso tipo="erro" className="mb-3">
          <strong>
            Chamado crítico sem atendimento há{' '}
            {tempoEmPalavras(minutosSemAtendimento(chamado.data_abertura))}.
          </strong>{' '}
          Faça a triagem ou atribua um técnico.
        </Aviso>
      )}

      <div className="text-sm grid grid-cols-2 gap-2 text-tinta-2">
        {/* Onde e de que tipo: é a primeira coisa que o técnico designado
            precisa saber, e era o que faltava — o local só aparecia no
            relatório e na planilha, não na tela por onde se trabalha. */}
        {chamado.local_rotulo && (
          <span className="col-span-2 min-w-0">
            Local: <strong className="text-navy">{chamado.local_rotulo}</strong>
          </span>
        )}
        {chamado.categoria_nome && (
          <span className="col-span-2">
            Categoria: <strong>{chamado.categoria_nome}</strong>
          </span>
        )}
        {chamado.equipamento_codigo && (
          <span className="col-span-2 min-w-0">
            Equipamento:{' '}
            {/* A ficha (com o histórico dele) é da gestão e do técnico; o
                solicitante vê o nome, que é o que ele precisa reconhecer. */}
            {usuario.perfil === 'solicitante' ? (
              <strong>
                {chamado.equipamento_codigo} — {chamado.equipamento_nome}
              </strong>
            ) : (
              <Link to={`/equipamentos/${chamado.equipamento_id}`} className="font-semibold text-navy hover:underline">
                {chamado.equipamento_codigo} — {chamado.equipamento_nome}
              </Link>
            )}
          </span>
        )}
        {chamado.origem === 'preventiva' && (
          <span className="col-span-2">
            Manutenção preventiva prevista para <strong>{formatarDia(chamado.data_prevista)}</strong>
            {chamado.plano_titulo && <> pelo plano “{chamado.plano_titulo}”</>}.
          </span>
        )}
        {chamado.total_reaberturas > 0 && (
          <span className="col-span-2 text-erro">
            Reaberto {chamado.total_reaberturas}{' '}
            {chamado.total_reaberturas === 1 ? 'vez' : 'vezes'} — está no ciclo{' '}
            {chamado.total_reaberturas + 1} de atendimento.
          </span>
        )}
        {chamado.prazo_estimado && (
          <span className="col-span-2">
            Prazo:{' '}
            {/* O badge de atraso já está no topo; aqui basta a data marcada,
                senão a mesma informação aparece duas vezes na mesma tela. */}
            <strong className={chamado.em_atraso ? 'text-erro' : ''}>
              {new Date(chamado.prazo_estimado).toLocaleString('pt-BR')}
            </strong>
          </span>
        )}
      </div>
    </div>
  );
}

export default CabecalhoDoChamado;
