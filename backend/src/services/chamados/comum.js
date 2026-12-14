/**
 * O que todos os módulos de chamado compartilham: as leituras do relógio (atraso e crítico sem
 * atendimento), a máquina de estados, o histórico e a leitura do chamado com trava.
 */

const pool = require('../../config/db');
const { AppError } = require('../../middlewares/errorHandler');
const { MINUTOS_ATE_ATENDER_CRITICO } = require('../../config/atendimento');

// "Em atraso" não é um estado da máquina, é uma leitura do relógio sobre o
// estado atual: vira e desvira sozinho quando o prazo passa ou quando o
// chamado é concluído. Como estado, precisaria de transições para dentro e
// para fora de todos os outros e ainda assim ficaria desatualizado entre uma
// escrita e outra.
const EM_ATRASO = `(
  estado NOT IN ('concluido', 'cancelado')
  AND prazo_estimado IS NOT NULL
  AND now() > prazo_estimado
)`;

// Chamado crítico parado em `aberto` além do tempo de primeiro atendimento
// (config/atendimento.js). Também é leitura do relógio, e não estado: some
// sozinho quando alguém faz a triagem, e por isso não precisa de transição.
//
// Só corretiva: a preventiva é trabalho planejado, gerado pelo agendador com
// meses de antecedência. Uma preventiva de prioridade crítica esperando na
// fila não é uma emergência esquecida, e alertar nela ensinaria a gestão a
// ignorar o alerta que existe para a emergência de verdade.
//
// O número entra na consulta por interpolação, e não por parâmetro: é uma
// constante inteira do código (conferida abaixo), nunca valor da requisição.
if (!Number.isInteger(MINUTOS_ATE_ATENDER_CRITICO) || MINUTOS_ATE_ATENDER_CRITICO < 1) {
  throw new Error('MINUTOS_ATE_ATENDER_CRITICO deve ser um inteiro positivo.');
}
const SEM_ATENDIMENTO_CRITICO = `(
  prioridade = 'critica'
  AND origem = 'corretiva'
  AND estado = 'aberto'
  AND now() > data_abertura + interval '${MINUTOS_ATE_ATENDER_CRITICO} minutes'
)`;

// As duas leituras do relógio que acompanham todo chamado devolvido pela API.
const CALCULADOS = `${EM_ATRASO} AS em_atraso, ${SEM_ATENDIMENTO_CRITICO} AS sem_atendimento_critico`;

// Transições de estado permitidas (RN implícitas no fluxo de atendimento).
const TRANSICOES = {
  aberto: ['em_triagem', 'cancelado'],
  em_triagem: ['atribuido', 'cancelado'],
  atribuido: ['em_andamento', 'cancelado'],
  em_andamento: ['aguardando_material', 'concluido', 'cancelado'],
  aguardando_material: ['em_andamento', 'cancelado'],
  concluido: [],
  cancelado: [],
};

// Os sete estados do Termo (RF06), na ordem do fluxo. É a lista que o filtro da
// fila aceita: sai das chaves do mapa acima para não existir em dois lugares.
const ESTADOS = Object.keys(TRANSICOES);

// Estados em que o chamado já tem responsável: atribuir de novo aqui é
// reatribuição, não a primeira distribuição.
const ESTADOS_COM_RESPONSAVEL = ['atribuido', 'em_andamento', 'aguardando_material'];

function validarTransicao(estadoAtual, novoEstado) {
  const permitidos = TRANSICOES[estadoAtual] || [];
  if (!permitidos.includes(novoEstado)) {
    throw new AppError(
      `Transição de estado inválida: "${estadoAtual}" → "${novoEstado}".`,
      409,
      'TRANSICAO_INVALIDA'
    );
  }
}

async function registrarHistorico(client, chamadoId, usuarioId, estadoAnterior, estadoNovo, observacao) {
  await client.query(
    `INSERT INTO historico_chamado (chamado_id, usuario_id, estado_anterior, estado_novo, observacao)
     VALUES ($1, $2, $3, $4, $5)`,
    [chamadoId, usuarioId, estadoAnterior, estadoNovo, observacao || null]
  );
}

// Lê o chamado já travando a linha: sem isso, duas mudanças de estado
// simultâneas leem o mesmo estado atual e ambas passam na validação de
// transição, gravando um histórico incoerente.
async function bloquearChamado(client, id) {
  const { rows } = await client.query('SELECT * FROM chamado WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) {
    throw new AppError('Chamado não encontrado.', 404, 'CHAMADO_NAO_ENCONTRADO');
  }
  return rows[0];
}

async function buscarChamadoBruto(id) {
  const { rows } = await pool.query(
    `SELECT *, ${CALCULADOS} FROM chamado WHERE id = $1`,
    [id]
  );
  if (!rows[0]) {
    throw new AppError('Chamado não encontrado.', 404, 'CHAMADO_NAO_ENCONTRADO');
  }
  return rows[0];
}

module.exports = { EM_ATRASO, SEM_ATENDIMENTO_CRITICO, CALCULADOS, ESTADOS, ESTADOS_COM_RESPONSAVEL, validarTransicao, registrarHistorico, bloquearChamado, buscarChamadoBruto };
