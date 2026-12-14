/**
 * Mudanças que não movem o chamado no fluxo: priorização (RF04) e correção dos dados (RN03).
 */

const { transacao } = require('../../config/transacao');
const { AppError } = require('../../middlewares/errorHandler');
const priorizacaoService = require('../priorizacao.service');
const equipamentosService = require('../equipamentos.service');
const { FUSO } = require('../../config/fuso');
const { CALCULADOS, bloquearChamado, registrarHistorico } = require('./comum');

/**
 * Registra os fatores de priorização e define a prioridade do chamado (RF04).
 *
 * A sugestão vem da regra vigente; o gestor pode discordar, mas aí precisa
 * dizer por quê (§2.5). A justificativa é o que transforma uma exceção em
 * decisão auditável em vez de preferência pessoal.
 */
async function priorizar(id, { urgencia, impacto, risco, prioridade, justificativa }, usuario) {
  priorizacaoService.validarFatores({ urgencia, impacto, risco });

  const resultado = await transacao(async (client) => {
    const chamado = await bloquearChamado(client, id);

    if (['concluido', 'cancelado'].includes(chamado.estado)) {
      throw new AppError(
        'Não é possível repriorizar um chamado concluído ou cancelado.',
        409,
        'ESTADO_INVALIDO'
      );
    }

    const regra = await priorizacaoService.regraVigente(client);
    const sugestao = priorizacaoService.calcular({ urgencia, impacto, risco }, regra);
    const escolhida = prioridade || sugestao.prioridade;
    const divergiu = escolhida !== sugestao.prioridade;

    if (divergiu && (!justificativa || justificativa.trim().length < 10)) {
      throw new AppError(
        `A prioridade sugerida é "${sugestao.prioridade}". Para registrar "${escolhida}" é necessária uma justificativa de ao menos 10 caracteres.`,
        422,
        'JUSTIFICATIVA_OBRIGATORIA'
      );
    }

    // O prazo acompanha a prioridade: mudar a classificação sem mudar o prazo
    // deixaria um chamado crítico com o relógio de um chamado baixo. A conta
    // parte da abertura e devolve o tempo já suspenso, para não consumir
    // prazo com espera por insumo.

    const { rows } = await client.query(
      `UPDATE chamado SET
         urgencia = $1, impacto = $2, risco = $3,
         prioridade_sugerida = $4::prioridade_chamado,
         prioridade = $5::prioridade_chamado,
         prioridade_justificativa = $6,
         regra_priorizacao_id = $7,
         priorizado_em = now(),
         priorizado_por = $8,
         -- A preventiva tem data marcada pelo plano, não prazo de SLA: mudar
         -- a prioridade dela muda a ordem na fila, não o dia combinado.
         prazo_estimado = CASE
           WHEN origem = 'preventiva' THEN prazo_estimado
           ELSE COALESCE(
             prazo_sla($5::prioridade_chamado, data_abertura, tempo_suspenso_total, tempo_suspenso_util, $9),
             prazo_estimado
           )
         END
       WHERE id = $10
       RETURNING *, ${CALCULADOS}`,
      [
        urgencia,
        impacto,
        risco,
        sugestao.prioridade,
        escolhida,
        divergiu ? justificativa.trim() : null,
        regra.id,
        usuario.id,
        FUSO,
        id,
      ]
    );

    const observacao = divergiu
      ? `Priorização: ${sugestao.motivo} Gestor registrou "${escolhida}". Justificativa: ${justificativa.trim()}`
      : `Priorização: ${sugestao.motivo}`;

    // Sem estado_novo próprio: priorizar não move o chamado no fluxo, mas é
    // uma alteração relevante e a RN05 exige que fique registrada.
    await registrarHistorico(client, id, usuario.id, chamado.estado, chamado.estado, observacao);

    return { chamado: rows[0], sugestao, prioridade_anterior: chamado.prioridade };
  });

  return resultado;
}

// Estados em que o chamado ainda não tem responsável designado. É a janela
// em que a RN03 deixa o solicitante corrigir o que escreveu.
const ESTADOS_SEM_RESPONSAVEL = ['aberto', 'em_triagem'];

const CAMPOS_EDITAVEIS = ['titulo', 'descricao', 'categoria_id', 'local_id', 'equipamento_id'];

/**
 * Corrige os dados do chamado (RN03).
 *
 * A regra diz "enquanto ele estiver aberto e ainda não tiver sido atribuído".
 * As duas condições só não são redundantes se "aberto" quiser dizer "não
 * encerrado" — por isso a janela do solicitante vai até a triagem, e não só
 * até a primeira mudança de estado. A gestão edita enquanto o chamado viver,
 * como "ação autorizada" prevista na mesma regra.
 */
async function editar(id, dados, usuario) {
  return transacao(async (client) => {
    const chamado = await bloquearChamado(client, id);

    if (['concluido', 'cancelado'].includes(chamado.estado)) {
      throw new AppError('Chamado encerrado não pode ser editado.', 409, 'ESTADO_INVALIDO');
    }

    const ehGestao = ['administrador', 'gestor'].includes(usuario.perfil);

    if (!ehGestao) {
      if (chamado.solicitante_id !== usuario.id) {
        throw new AppError('Apenas o solicitante ou a gestão podem editar este chamado.', 403, 'ACESSO_NEGADO');
      }
      if (!ESTADOS_SEM_RESPONSAVEL.includes(chamado.estado)) {
        // A RN03 não fecha a porta, muda a porta: depois da atribuição as
        // alterações acontecem "por comentário ou ação autorizada". Dizer só
        // que não pode mais editar deixaria a pessoa sem saber por onde
        // acrescentar o que faltou.
        throw new AppError(
          'O chamado já foi atribuído. Para acrescentar informação, use os comentários; ' +
            'alterações no texto, a partir daqui, só pela gestão.',
          409,
          'JANELA_ENCERRADA'
        );
      }
    }

    const campos = [];
    const params = [];
    const alteracoes = [];
    dados = { ...dados };

    // Equipamento e local andam juntos. Escolher um equipamento leva o local
    // dele; mudar só o local de um chamado que apontava para um equipamento de
    // lá solta o equipamento — ele ficou no lugar antigo, e mantê-lo diria ao
    // técnico para consertar algo que não está onde ele vai.
    if (dados.equipamento_id) {
      const localEfetivo = dados.local_id ?? (dados.equipamento_id === chamado.equipamento_id ? chamado.local_id : undefined);
      const equipamento = await equipamentosService.conferirNoLocal(client, dados.equipamento_id, localEfetivo);
      dados.local_id = equipamento.local_id;
    } else if (
      dados.local_id !== undefined &&
      dados.local_id !== chamado.local_id &&
      chamado.equipamento_id &&
      dados.equipamento_id === undefined
    ) {
      dados.equipamento_id = null;
    }

    for (const campo of CAMPOS_EDITAVEIS) {
      if (dados[campo] === undefined) continue;
      if (dados[campo] === chamado[campo]) continue;

      params.push(dados[campo]);
      campos.push(`${campo} = $${params.length}`);
      alteracoes.push(campo);
    }

    if (campos.length === 0) {
      throw new AppError('Nenhuma alteração informada.', 422, 'NADA_A_ATUALIZAR');
    }

    params.push(id);
    const { rows } = await client.query(
      `UPDATE chamado SET ${campos.join(', ')} WHERE id = $${params.length}
       RETURNING *, ${CALCULADOS}`,
      params
    );

    // Editar não move o chamado no fluxo, mas altera o que a equipe vai
    // atender: sem registro, o técnico veria uma descrição diferente da que
    // motivou a triagem, sem saber que mudou.
    await registrarHistorico(
      client,
      id,
      usuario.id,
      chamado.estado,
      chamado.estado,
      `Chamado editado (${alteracoes.join(', ')}).`
    );

    return rows[0];
  });
}

module.exports = { priorizar, editar };
