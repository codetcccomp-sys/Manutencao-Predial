/**
 * Chamados: a fachada que controladores e outros serviços usam.
 *
 * O arquivo chegou a 1.300 linhas com tudo junto. As regras moram agora em `chamados/`, uma área
 * por arquivo (14/12/2026); daqui só sai o que o resto do sistema chama, para que nenhum `require`
 * de fora precise saber da divisão.
 *
 * - `chamados/comum.js`: atraso e crítico sem atendimento, estados, histórico, trava da linha
 * - `chamados/acesso.js`: quem vê e quem executa (RN06)
 * - `chamados/consulta.js`: fila e chamado completo
 * - `chamados/abertura.js`: abertura, prioridade pela situação, distribuição automática
 * - `chamados/atendimento.js`: atribuição, estados, execução, reabertura, avaliação
 * - `chamados/edicao.js`: priorização e correção dos dados
 */
const { ESTADOS } = require('./chamados/comum');
const { garantirLeitura, garantirExecucao } = require('./chamados/acesso');
const { listar, buscarPorId } = require('./chamados/consulta');
const { criar } = require('./chamados/abertura');
const { atribuir, mudarEstado, registrarExecucao, reabrir, avaliar } = require('./chamados/atendimento');
const { priorizar, editar } = require('./chamados/edicao');

module.exports = {
  criar,
  listar,
  buscarPorId,
  atribuir,
  mudarEstado,
  avaliar,
  priorizar,
  registrarExecucao,
  reabrir,
  editar,
  garantirLeitura,
  garantirExecucao,
  ESTADOS,
};
