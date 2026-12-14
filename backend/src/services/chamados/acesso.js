/**
 * Quem enxerga e quem executa um chamado (RN06). Anexos, materiais e comentários usam as mesmas
 * funções, para que as rotas filhas não reimplementem (e não divirjam d)essas regras.
 */

const pool = require('../../config/db');
const { AppError } = require('../../middlewares/errorHandler');
const { buscarChamadoBruto } = require('./comum');

/**
 * RN06: chamado atribuído só a uma equipe (sem técnico) é de todos os técnicos
 * dela, até que um o assuma. Quem inicia o atendimento passa a ser o técnico
 * designado; antes disso, o chamado não é de ninguém em particular e, por isso,
 * qualquer um da equipe o enxerga e pode começá-lo.
 */
async function daEquipeDoTecnico(executor, chamado, usuario) {
  if (usuario.perfil !== 'tecnico' || chamado.tecnico_id || !chamado.equipe_id) return false;
  const { rowCount } = await executor.query(
    'SELECT 1 FROM equipe_tecnico WHERE equipe_id = $1 AND usuario_id = $2',
    [chamado.equipe_id, usuario.id]
  );
  return rowCount > 0;
}

/**
 * Quem enxerga o chamado: gestão vê todos; solicitante vê o que abriu;
 * técnico vê o que lhe foi designado, ou à equipe dele enquanto ninguém o assumiu. Usado também por anexos e materiais,
 * para que as rotas filhas não reimplementem (e não divirjam d)essa regra.
 */
async function garantirLeitura(id, usuario) {
  const chamado = await buscarChamadoBruto(id);

  const podeVer =
    usuario.perfil === 'administrador' ||
    usuario.perfil === 'gestor' ||
    chamado.solicitante_id === usuario.id ||
    chamado.tecnico_id === usuario.id ||
    (await daEquipeDoTecnico(pool, chamado, usuario));

  if (!podeVer) {
    throw new AppError('Você não tem acesso a este chamado.', 403, 'ACESSO_NEGADO');
  }

  return chamado;
}

/**
 * Quem registra execução (material consumido) no chamado: a gestão e o
 * técnico designado. O solicitante enxerga o chamado, mas não executa nele.
 */
async function garantirExecucao(id, usuario) {
  const chamado = await buscarChamadoBruto(id);

  const podeExecutar =
    usuario.perfil === 'administrador' ||
    usuario.perfil === 'gestor' ||
    chamado.tecnico_id === usuario.id;

  if (!podeExecutar) {
    throw new AppError(
      'Apenas a gestão ou o técnico designado podem registrar execução neste chamado.',
      403,
      'ACESSO_NEGADO'
    );
  }

  return chamado;
}

module.exports = { daEquipeDoTecnico, garantirLeitura, garantirExecucao };
