const pool = require('../config/db');
const { transacao } = require('../config/transacao');
const configuracao = require('./configuracao.service');
const execucoes = require('./execucoes.service');
const usuariosService = require('./usuarios.service');

/**
 * Prazos de guarda (docs/lgpd.md §2), executados pelo sistema.
 *
 * - Chamado encerrado (concluído ou cancelado) há mais de 5 anos é descartado, com histórico,
 *   comentários, avaliação, materiais, anexos e avisos.
 * - Conta desligada há mais de 2 anos é anonimizada, pelo mesmo caminho do pedido de remoção.
 *
 * Os prazos eram só texto: "nenhum dos dois é executado automaticamente hoje". Agora a rotina
 * roda uma vez por dia, na passagem do agendador, mas **apaga só com a chave
 * `retencao_automatica` ligada** pela administração. Desligada (o padrão), conta o que venceria e
 * grava o número em `execucao_tarefa`: quem decide ligar vê antes o tamanho do que vai sair.
 * Descartar registro é sem volta, e ligar é decisão do dono, não efeito de deploy.
 */
const ANOS_CHAMADO = 5;
const ANOS_CONTA = 2;
// Por passagem. Um lote grande numa função serverless arrisca o tempo-limite no meio; o que
// sobrar sai na passagem do dia seguinte.
const LOTE = 100;
const INTERVALO_HORAS = 24;

// Quando o chamado encerrou: a conclusão, ou o cancelamento registrado no histórico.
const ENCERRADO_EM = `COALESCE(c.data_conclusao,
  (SELECT max(h.data) FROM historico_chamado h WHERE h.chamado_id = c.id AND h.estado_novo = 'cancelado'))`;

// Anexo fora do banco (Storage) não é apagado por esta rotina: a linha sairia e o arquivo
// ficaria. Esses chamados esperam, e o resumo diz quantos são.
const CHAMADO_VENCIDO = `c.estado IN ('concluido', 'cancelado')
  AND ${ENCERRADO_EM} < now() - interval '${ANOS_CHAMADO} years'
  AND NOT EXISTS (SELECT 1 FROM anexo a WHERE a.chamado_id = c.id AND a.armazenamento <> 'banco')`;

const CONTA_VENCIDA = `NOT u.ativo AND u.anonimizado_em IS NULL AND u.cadastro_pendente_desde IS NULL
  AND u.desativado_em < now() - interval '${ANOS_CONTA} years'`;

async function contar(client = pool) {
  const chamados = (await client.query(`SELECT count(*)::int AS n FROM chamado c WHERE ${CHAMADO_VENCIDO}`)).rows[0].n;
  try {
    const contas = (await client.query(`SELECT count(*)::int AS n FROM usuario u WHERE ${CONTA_VENCIDA}`)).rows[0].n;
    return { chamados, contas };
  } catch (err) {
    // Antes de `npm run migrate` aplicar a 034 na produção não há `desativado_em`: sem a data do
    // desligamento, nenhuma conta vence (null, e não 0, para a tela dizer que falta a migração).
    if (err.code !== '42703') throw err;
    return { chamados, contas: null };
  }
}

async function descartarChamados() {
  return transacao(async (client) => {
    // Trava e confere de novo dentro da transação: a gestão pode reabrir um chamado antigo
    // (RN05) entre a contagem e o descarte, e um chamado reaberto não está mais encerrado.
    const { rows } = await client.query(
      `SELECT c.id FROM chamado c WHERE ${CHAMADO_VENCIDO} ORDER BY c.id LIMIT ${LOTE} FOR UPDATE OF c SKIP LOCKED`
    );
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return 0;
    for (const tabela of ['anexo', 'avaliacao', 'chamado_material', 'comentario', 'historico_chamado', 'notificacao']) {
      await client.query(`DELETE FROM ${tabela} WHERE chamado_id = ANY($1::int[])`, [ids]);
    }
    const apagados = await client.query('DELETE FROM chamado WHERE id = ANY($1::int[])', [ids]);
    return apagados.rowCount;
  });
}

async function anonimizarContas() {
  const { rows } = await pool.query(`SELECT u.id FROM usuario u WHERE ${CONTA_VENCIDA} ORDER BY u.id LIMIT ${LOTE}`);
  let anonimizadas = 0;
  const puladas = [];
  // Mesmas travas do pedido de remoção (último administrador, chamado em aberto). A conta que
  // não passa fica para a passagem seguinte, e o motivo vai no resumo.
  const sistema = { id: 0 };
  for (const { id } of rows) {
    try {
      await usuariosService.anonimizar(id, sistema);
      anonimizadas += 1;
    } catch (err) {
      puladas.push({ id, motivo: err.code || err.message });
    }
  }
  return { anonimizadas, puladas };
}

/** Uma passagem: conta sempre; apaga e anonimiza só com a chave ligada. */
async function aplicar() {
  const ligada = await configuracao.retencaoAutomatica();
  const vencidos = await contar();
  if (!ligada) return { ligada: false, chamados_vencidos: vencidos.chamados, contas_vencidas: vencidos.contas };

  const chamadosDescartados = await descartarChamados();
  const { anonimizadas, puladas } = vencidos.contas === null ? { anonimizadas: 0, puladas: [] } : await anonimizarContas();
  return {
    ligada: true,
    chamados_vencidos: vencidos.chamados,
    contas_vencidas: vencidos.contas,
    chamados_descartados: chamadosDescartados,
    contas_anonimizadas: anonimizadas,
    contas_puladas: puladas,
  };
}

/**
 * Roda na passagem de 15 minutos, uma vez por dia (como a conferência do e-mail): o agendador
 * da Vercel Hobby não tem vaga para mais uma tarefa, e a primeira passagem sai minutos depois do
 * deploy, em vez de deixar a conferência diária acusar "nunca rodou".
 *
 * Falha aqui não derruba o aviso de atraso: fica registrada na tarefa e aparece no painel.
 */
async function aplicarSeVencida() {
  try {
    const recente = await pool.query(
      `SELECT 1 FROM execucao_tarefa
        WHERE tarefa = 'aplicar-retencao' AND sucesso AND iniciada_em > now() - make_interval(hours => $1)`,
      [INTERVALO_HORAS]
    );
    if (recente.rows.length) return { aplicada: false };
    return { aplicada: true, ...(await execucoes.registrar('aplicar-retencao', aplicar)) };
  } catch (err) {
    console.error('[retencao] passagem falhou:', err.message);
    return { aplicada: true, erro: err.message };
  }
}

module.exports = { aplicar, aplicarSeVencida, contar, ANOS_CHAMADO, ANOS_CONTA, LOTE };
