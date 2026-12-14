/**
 * O atendimento: atribuição (RF05), mudança de estado (RN05, RN06, RN07, RN08, EPI), execução
 * (RF07), reabertura (RN09) e avaliação (RF09).
 */

const pool = require('../../config/db');
const { transacao } = require('../../config/transacao');
const { AppError } = require('../../middlewares/errorHandler');
const notificacoesService = require('../notificacoes.service');
const { FUSO } = require('../../config/fuso');
const { CALCULADOS, ESTADOS_COM_RESPONSAVEL, bloquearChamado, buscarChamadoBruto, registrarHistorico, validarTransicao } = require('./comum');
const { daEquipeDoTecnico, garantirExecucao } = require('./acesso');

/**
 * O destino de uma atribuição precisa existir e fazer sentido.
 *
 * `atribuir` gravava `tecnico_id` e `equipe_id` sem conferir nada: aceitava um
 * solicitante como "técnico", um técnico inativo e até ninguém (estado
 * `atribuido` com `tecnico_id` nulo). Como "atendido" é sair de `aberto`, um
 * crítico atribuído assim deixava de alertar a gestão sem que ninguém tivesse
 * assumido o chamado. A tela só oferece técnicos ativos, mas a regra não pode
 * depender de quem chama a API.
 */
async function validarDestino(client, { tecnico_id: tecnicoId, equipe_id: equipeId }) {
  if (!tecnicoId && !equipeId) {
    throw new AppError('Informe o técnico, a equipe, ou os dois.', 422, 'DESTINO_OBRIGATORIO');
  }

  if (tecnicoId) {
    const { rows } = await client.query('SELECT perfil, ativo FROM usuario WHERE id = $1', [tecnicoId]);
    if (!rows[0]) {
      throw new AppError('Técnico não encontrado.', 422, 'TECNICO_INVALIDO');
    }
    if (rows[0].perfil !== 'tecnico') {
      throw new AppError('Este usuário não é técnico.', 422, 'TECNICO_INVALIDO');
    }
    if (!rows[0].ativo) {
      throw new AppError('Este técnico está inativo.', 422, 'TECNICO_INVALIDO');
    }
  }

  if (equipeId) {
    const { rows } = await client.query('SELECT ativo FROM equipe WHERE id = $1', [equipeId]);
    if (!rows[0]) {
      throw new AppError('Equipe não encontrada.', 422, 'EQUIPE_INVALIDA');
    }
    if (!rows[0].ativo) {
      throw new AppError('Esta equipe está desativada.', 422, 'EQUIPE_INVALIDA');
    }
  }

  if (tecnicoId && equipeId) {
    const { rowCount } = await client.query(
      'SELECT 1 FROM equipe_tecnico WHERE equipe_id = $1 AND usuario_id = $2',
      [equipeId, tecnicoId]
    );
    if (rowCount === 0) {
      throw new AppError('Este técnico não faz parte da equipe escolhida.', 422, 'TECNICO_FORA_DA_EQUIPE');
    }
  }
}

async function atribuir(id, { tecnico_id, equipe_id, justificativa }, usuario) {
  if (!['administrador', 'gestor'].includes(usuario.perfil)) {
    throw new AppError('Apenas gestores ou administradores podem atribuir chamados.', 403, 'ACESSO_NEGADO');
  }

  const { chamado, notificacaoIds } = await transacao(async (client) => {
    const atual = await bloquearChamado(client, id);

    // RF05: reatribuir mantém o estado e exige justificativa. Antes, como só
    // existia a transição "em triagem → atribuído", trocar o técnico de um
    // chamado já distribuído era simplesmente impossível — e a alternativa
    // na prática era cancelar e reabrir outro, perdendo o histórico.
    const ehReatribuicao = ESTADOS_COM_RESPONSAVEL.includes(atual.estado);

    if (ehReatribuicao) {
      if (!justificativa || justificativa.trim().length < 10) {
        throw new AppError(
          'Reatribuir um chamado já distribuído exige justificativa de ao menos 10 caracteres.',
          422,
          'JUSTIFICATIVA_OBRIGATORIA'
        );
      }
      if (tecnico_id && tecnico_id === atual.tecnico_id) {
        throw new AppError('O chamado já está atribuído a este técnico.', 409, 'SEM_MUDANCA');
      }
    } else {
      validarTransicao(atual.estado, 'atribuido');
    }

    await validarDestino(client, { tecnico_id, equipe_id });

    const novoEstado = ehReatribuicao ? atual.estado : 'atribuido';

    const { rows } = await client.query(
      `UPDATE chamado SET tecnico_id = $1, equipe_id = $2, estado = $3::estado_chamado
       WHERE id = $4 RETURNING *, ${CALCULADOS}`,
      [tecnico_id || null, equipe_id || null, novoEstado, id]
    );

    await registrarHistorico(
      client,
      id,
      usuario.id,
      atual.estado,
      novoEstado,
      ehReatribuicao
        ? `Chamado reatribuído. Justificativa: ${justificativa.trim()}`
        : 'Chamado atribuído a técnico/equipe.'
    );

    const notificacaoIds = [];
    if (tecnico_id) {
      const aviso = await client.query(
        `INSERT INTO notificacao (usuario_id, chamado_id, tipo, mensagem)
         VALUES ($1, $2, 'atribuicao', $3) RETURNING id`,
        [tecnico_id, id, `Você foi designado para o chamado ${atual.protocolo}.`]
      );
      notificacaoIds.push(aviso.rows[0].id);
    } else if (equipe_id) {
      // RN06: só a equipe foi designada. Sem aviso, ninguém saberia que o
      // chamado está esperando alguém assumi-lo.
      const avisos = await client.query(
        `INSERT INTO notificacao (usuario_id, chamado_id, tipo, mensagem)
         SELECT u.id, $1, 'atribuicao', $2
           FROM equipe_tecnico et JOIN usuario u ON u.id = et.usuario_id
          WHERE et.equipe_id = $3 AND u.ativo
         RETURNING id`,
        [id, `O chamado ${atual.protocolo} foi atribuído à sua equipe. Quem iniciar o atendimento o assume.`, equipe_id]
      );
      notificacaoIds.push(...avisos.rows.map((r) => r.id));
    }

    return { chamado: rows[0], notificacaoIds };
  });

  // Fora da transação: enquanto ela está aberta a notificação ainda pode
  // sumir num rollback, e avisar sobre algo que não aconteceu é pior que
  // não avisar.
  await notificacoesService.despacharVarios(notificacaoIds);

  return chamado;
}

async function mudarEstado(id, { estado: novoEstado, observacao, servico_realizado, epi_confirmado }, usuario) {
  const { atualizado, notificacaoId } = await transacao(async (client) => {
    const chamado = await bloquearChamado(client, id);

    const daEquipe = await daEquipeDoTecnico(client, chamado, usuario);
    const podeAlterar =
      usuario.perfil === 'administrador' ||
      usuario.perfil === 'gestor' ||
      chamado.tecnico_id === usuario.id ||
      daEquipe;

    if (!podeAlterar) {
      throw new AppError('Você não tem permissão para alterar o estado deste chamado.', 403, 'ACESSO_NEGADO');
    }

    // RN06: o chamado só da equipe não tem dono. Quem é da equipe pode apenas
    // começá-lo, e começar é assumir: o resto do atendimento (esperar material,
    // concluir) é de quem ficou com ele.
    if (daEquipe && novoEstado !== 'em_andamento') {
      throw new AppError(
        'Este chamado foi atribuído à sua equipe e ainda não tem técnico. Inicie o atendimento para assumi-lo.',
        403,
        'ACESSO_NEGADO'
      );
    }

    // RN05: cancelar é decisão da gestão. O técnico designado muda o estado
    // do próprio trabalho — iniciar, esperar material, concluir —, mas não
    // decide que o serviço deixa de existir: isso tiraria o chamado da fila
    // sem que quem distribui o trabalho soubesse.
    if (novoEstado === 'cancelado' && !['administrador', 'gestor'].includes(usuario.perfil)) {
      throw new AppError('Somente a gestão pode cancelar um chamado (RN05).', 403, 'ACESSO_NEGADO');
    }

    validarTransicao(chamado.estado, novoEstado);

    // O §2.4 autoriza cancelar a partir de aberto, em triagem e atribuído.
    // Cancelar um serviço já em execução é exceção administrativa, que o
    // mesmo parágrafo permite desde que registrada e justificada — daí
    // manter a transição e cobrar o motivo, em vez de proibir e empurrar a
    // gestão para uma gambiarra fora do sistema.
    if (novoEstado === 'cancelado' && ESTADOS_COM_RESPONSAVEL.slice(1).includes(chamado.estado)) {
      if (!observacao || observacao.trim().length < 10) {
        throw new AppError(
          'Cancelar um chamado já em execução é exceção administrativa e exige justificativa de ao menos 10 caracteres.',
          422,
          'JUSTIFICATIVA_OBRIGATORIA'
        );
      }
    }

    // RN08: a espera por material suspende o prazo, e suspender o prazo é uma
    // decisão que precisa de motivo no registro (início, fim e justificativa).
    if (novoEstado === 'aguardando_material' && (!observacao || observacao.trim().length < 10)) {
      throw new AppError(
        'A espera por material suspende o prazo e exige o motivo (ao menos 10 caracteres) (RN08).',
        422,
        'JUSTIFICATIVA_OBRIGATORIA'
      );
    }

    const campos = ['estado = $1'];
    const params = [novoEstado];

    if (daEquipe) {
      params.push(usuario.id);
      campos.push(`tecnico_id = $${params.length}`);
    }

    if (novoEstado === 'aguardando_material') {
      campos.push('aguardando_material_desde = now()');
    }

    // Início efetivo da execução (§2.6). COALESCE porque voltar de
    // "aguardando material" é retomar, não recomeçar: sobrescrever aqui
    // encolheria o "tempo até atendimento" a cada espera por insumo.
    if (novoEstado === 'em_andamento') {
      campos.push('inicio_execucao = COALESCE(inicio_execucao, now())');
    }

    if (novoEstado === 'concluido') {
      // RN07: sem descrição do serviço não há conclusão. A validação fica
      // aqui, e não só na rota, porque é regra de negócio — vale para
      // qualquer caminho que chegue a este serviço.
      if (!servico_realizado || servico_realizado.trim().length < 10) {
        throw new AppError(
          'A conclusão exige a descrição do serviço executado (ao menos 10 caracteres).',
          422,
          'SERVICO_OBRIGATORIO'
        );
      }
      params.push(servico_realizado.trim());
      campos.push(`servico_realizado = $${params.length}`);
      campos.push('data_conclusao = now()');

      // Uso de EPI: quem conclui declara, e o sistema guarda quem e quando.
      // Estritamente `true`: "true" (texto), 1 ou a ausência do campo não
      // valem como declaração — um cliente antigo, ou um script que esqueceu
      // o campo, não pode concluir por omissão.
      if (epi_confirmado !== true) {
        throw new AppError(
          'A conclusão exige a confirmação do uso dos EPIs exigidos para o serviço.',
          422,
          'EPI_OBRIGATORIO'
        );
      }
      campos.push('epi_confirmado_em = now()');
      params.push(usuario.id);
      campos.push(`epi_confirmado_por = $${params.length}`);
    }

    if (chamado.estado === 'aguardando_material' && novoEstado !== 'aguardando_material') {
      params.push(FUSO);
      const fuso = `$${params.length}`;
      campos.push(
        "tempo_suspenso_total = tempo_suspenso_total + COALESCE(now() - aguardando_material_desde, '0 seconds')"
      );
      campos.push(
        `tempo_suspenso_util = tempo_suspenso_util + horas_uteis_entre(aguardando_material_desde, now(), ${fuso})`
      );
      campos.push('aguardando_material_desde = NULL');
      // O prazo anda junto com a suspensão. Espera por insumo é falha de
      // suprimento, não da equipe de campo: descontar o tempo da métrica de
      // atendimento (como os relatórios já fazem) e ainda assim deixar o
      // relógio do prazo correndo seria cobrar duas coisas incoerentes. Na
      // régua de horas úteis, devolve-se o expediente que a espera consumiu
      // — dois dias de espera num fim de semana não valem dois dias de prazo.
      campos.push(
        `prazo_estimado = CASE
           WHEN origem = 'corretiva'
                AND (SELECT contagem FROM sla WHERE sla.prioridade = chamado.prioridade) = 'uteis'
             THEN somar_horas_uteis(prazo_estimado, horas_uteis_entre(aguardando_material_desde, now(), ${fuso}), ${fuso})
           ELSE prazo_estimado + COALESCE(now() - aguardando_material_desde, '0 seconds')
         END`
      );
    }

    params.push(id);
    const { rows } = await client.query(
      `UPDATE chamado SET ${campos.join(', ')} WHERE id = $${params.length} RETURNING *, ${CALCULADOS}`,
      params
    );

    // A confirmação também vai para a linha do tempo. As colunas do chamado
    // voltam a nulo na reabertura (o novo ciclo precisa da sua própria), e sem
    // este registro a do ciclo anterior sumiria junto.
    const observacaoDoHistorico =
      novoEstado === 'concluido'
        ? [observacao?.trim(), 'Uso de EPI confirmado.'].filter(Boolean).join(' ')
        : daEquipe
          ? [observacao?.trim(), 'Atendimento assumido por técnico da equipe.'].filter(Boolean).join(' ')
          : observacao;
    await registrarHistorico(client, id, usuario.id, chamado.estado, novoEstado, observacaoDoHistorico);

    const notificacao = await client.query(
      `INSERT INTO notificacao (usuario_id, chamado_id, tipo, mensagem)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [
        chamado.solicitante_id,
        id,
        novoEstado === 'concluido' ? 'conclusao' : 'mudanca_estado',
        `O chamado ${chamado.protocolo} mudou de estado: ${chamado.estado} → ${novoEstado}.`,
      ]
    );

    return { atualizado: rows[0], notificacaoId: notificacao.rows[0].id };
  });

  await notificacoesService.despacharVarios([notificacaoId]);

  return atualizado;
}

/**
 * Registra o que foi apurado e executado no chamado (RF07).
 *
 * Separado da mudança de estado porque diagnóstico e tempo empregado são
 * preenchidos ao longo do atendimento, não num instante de transição: o
 * técnico anota o diagnóstico ao chegar e ajusta o tempo conforme trabalha.
 */
async function registrarExecucao(id, { diagnostico, tempo_empregado_minutos }, usuario) {
  const chamado = await garantirExecucao(id, usuario);

  if (['concluido', 'cancelado'].includes(chamado.estado)) {
    throw new AppError(
      'Não é possível registrar execução em chamado concluído ou cancelado.',
      409,
      'ESTADO_INVALIDO'
    );
  }

  const campos = [];
  const params = [];

  if (diagnostico !== undefined) {
    params.push(diagnostico);
    campos.push(`diagnostico = $${params.length}`);
  }
  if (tempo_empregado_minutos !== undefined) {
    params.push(tempo_empregado_minutos);
    campos.push(`tempo_empregado_minutos = $${params.length}`);
  }

  if (campos.length === 0) {
    throw new AppError('Informe diagnóstico ou tempo empregado.', 422, 'NADA_A_ATUALIZAR');
  }

  params.push(id);
  const { rows } = await pool.query(
    `UPDATE chamado SET ${campos.join(', ')} WHERE id = $${params.length}
     RETURNING *, ${CALCULADOS}`,
    params
  );

  return rows[0];
}

// RN09: janela de reabertura contada a partir da conclusão. Vale para o solicitante;
// a gestão reabre também depois dela (RN05), com justificativa.
const HORAS_PARA_REABRIR = 48;

/**
 * Reabre um chamado concluído, iniciando novo ciclo de atendimento (RN09).
 *
 * Endpoint próprio, e não mais uma transição em mudarEstado, porque as regras
 * são outras: quem pode é o solicitante ou a gestão (não o técnico), há
 * janela de tempo, a justificativa é obrigatória e há estado a reiniciar.
 */
async function reabrir(id, { justificativa }, usuario) {
  if (!justificativa || justificativa.trim().length < 10) {
    throw new AppError(
      'A reabertura exige justificativa de ao menos 10 caracteres.',
      422,
      'JUSTIFICATIVA_OBRIGATORIA'
    );
  }

  const { chamado, notificacaoId } = await transacao(async (client) => {
    const atual = await bloquearChamado(client, id);

    if (atual.estado !== 'concluido') {
      throw new AppError('Apenas chamados concluídos podem ser reabertos.', 409, 'ESTADO_INVALIDO');
    }

    const ehGestao = ['administrador', 'gestor'].includes(usuario.perfil);
    if (!ehGestao && atual.solicitante_id !== usuario.id) {
      throw new AppError(
        'Apenas o solicitante do chamado ou a gestão podem reabri-lo.',
        403,
        'ACESSO_NEGADO'
      );
    }

    const horasDesdeConclusao =
      (Date.now() - new Date(atual.data_conclusao).getTime()) / 3_600_000;
    // RN05: fora da janela do solicitante, reabrir é decisão da gestão. A
    // justificativa já é obrigatória e o histórico diz que foi fora da janela.
    const foraDaJanela = horasDesdeConclusao > HORAS_PARA_REABRIR;
    if (foraDaJanela && !ehGestao) {
      throw new AppError(
        `A janela de ${HORAS_PARA_REABRIR} horas para reabertura expirou. Peça à gestão para reabrir, ou abra um novo chamado referenciando o protocolo ${atual.protocolo}.`,
        409,
        'JANELA_EXPIRADA'
      );
    }

    // O prazo do ciclo anterior já foi gasto; o novo ciclo recebe prazo
    // próprio contado a partir de agora. O que sinaliza a falha do primeiro
    // atendimento é a contagem de reaberturas, não um prazo vencido herdado.
    const { rows } = await client.query(
      `UPDATE chamado SET
         estado = 'em_triagem',
         data_conclusao = NULL,
         -- A descrição do serviço vai para o histórico e sai do chamado: o
         -- novo ciclo precisa da sua própria, e mantê-la aqui deixaria a
         -- conclusão seguinte passar pela RN07 com texto do ciclo anterior.
         servico_realizado = NULL,
         -- Idem a confirmação de EPI: é do ciclo, e a anterior fica na linha
         -- do tempo.
         epi_confirmado_em = NULL,
         epi_confirmado_por = NULL,
         total_reaberturas = total_reaberturas + 1,
         reaberto_em = now(),
         inicio_execucao = NULL,
         tempo_suspenso_util = '0 seconds',
         prazo_estimado = prazo_sla(prioridade, now(), '0 seconds', '0 seconds', $1)
       WHERE id = $2
       RETURNING *, ${CALCULADOS}`,
      [FUSO, id]
    );

    await registrarHistorico(
      client,
      id,
      usuario.id,
      'concluido',
      'em_triagem',
      `Chamado reaberto (ciclo ${rows[0].total_reaberturas + 1})` +
        (foraDaJanela ? ` fora da janela de ${HORAS_PARA_REABRIR} horas, por decisão da gestão (RN05)` : '') +
        `. Justificativa: ${justificativa.trim()}` +
        (atual.servico_realizado ? ` | Serviço registrado no ciclo anterior: ${atual.servico_realizado}` : '')
    );

    // Avisa quem atendeu, que é quem precisa saber que o serviço voltou.
    let notificacao;
    if (atual.tecnico_id) {
      notificacao = await client.query(
        `INSERT INTO notificacao (usuario_id, chamado_id, tipo, mensagem)
         VALUES ($1, $2, 'reabertura', $3) RETURNING id`,
        [
          atual.tecnico_id,
          id,
          `O chamado ${atual.protocolo} foi reaberto: ${justificativa.trim()}`,
        ]
      );
    }

    return { chamado: rows[0], notificacaoId: notificacao?.rows[0]?.id };
  });

  await notificacoesService.despacharVarios([notificacaoId]);

  return chamado;
}

/**
 * RF09: o solicitante confirma a solução e avalia o atendimento.
 *
 * Avaliar É confirmar: quem não concorda com a conclusão não avalia, reabre
 * (RN09, 48 horas). A tela diz isso antes do botão, e a confirmação entra na
 * linha do tempo com autor e hora, como toda ação relevante do chamado; antes
 * a nota ia só para a tabela `avaliacao` e ninguém que abrisse o chamado sabia
 * que o solicitante tinha dado o serviço por feito.
 *
 * Uma avaliação por chamado. Reenviar troca a nota e o comentário (depois de
 * uma reabertura, por exemplo), atualiza a data e deixa a troca no histórico.
 */
async function avaliar(id, { nota, comentario }, usuario) {
  const chamado = await buscarChamadoBruto(id);

  if (chamado.solicitante_id !== usuario.id) {
    throw new AppError('Apenas o solicitante pode avaliar este chamado.', 403, 'ACESSO_NEGADO');
  }
  if (chamado.estado !== 'concluido') {
    throw new AppError('Só é possível avaliar chamados concluídos.', 409, 'ESTADO_INVALIDO');
  }

  const texto = typeof comentario === 'string' && comentario.trim() ? comentario.trim() : null;

  return transacao(async (client) => {
    const anterior = await client.query('SELECT nota FROM avaliacao WHERE chamado_id = $1 FOR UPDATE', [id]);

    const { rows } = await client.query(
      `INSERT INTO avaliacao (chamado_id, nota, comentario) VALUES ($1, $2, $3)
       ON CONFLICT (chamado_id) DO UPDATE
         SET nota = EXCLUDED.nota, comentario = EXCLUDED.comentario, data = now()
       RETURNING *`,
      [id, nota, texto]
    );

    // O comentário não é copiado para o histórico: texto livre fica num lugar só
    // (a avaliação), para que uma correção pedida pelo titular não precise caçar
    // cópias em registro que não se edita (docs/lgpd.md).
    await registrarHistorico(
      client,
      id,
      usuario.id,
      chamado.estado,
      chamado.estado,
      anterior.rows[0]
        ? `Solicitante alterou a avaliação do atendimento: nota ${nota} de 5 (antes, ${anterior.rows[0].nota}).`
        : `Solicitante confirmou a solução e avaliou o atendimento: nota ${nota} de 5.`
    );

    return rows[0];
  });
}

module.exports = { atribuir, reabrir, mudarEstado, registrarExecucao, avaliar };
