/**
 * A fila (com filtros, ordenação e paginação) e o chamado completo, com histórico e avaliação.
 */

const pool = require('../../config/db');
const { rotuloSql } = require('../locais.service');
const { MINUTOS_ATE_ATENDER_CRITICO } = require('../../config/atendimento');
const { CALCULADOS, EM_ATRASO, SEM_ATENDIMENTO_CRITICO } = require('./comum');
const { daEquipeDoTecnico, garantirLeitura } = require('./acesso');

// Mapa fechado pelo mesmo motivo das ordenações: o valor vem da requisição e
// vira SQL. Nome desconhecido não filtra nada.
const SITUACOES = {
  abertos: "estado NOT IN ('concluido', 'cancelado')",
  encerrados: "estado IN ('concluido', 'cancelado')",
};

/**
 * Ordenações que a lista aceita.
 *
 * Mapa fechado, e não texto vindo da requisição: `ORDER BY` não aceita
 * parâmetro do driver, então qualquer trecho que chegasse de fora entraria na
 * consulta por interpolação — que é injeção de SQL pela porta que o resto do
 * código fecha com $1, $2. Nome desconhecido cai no padrão em vez de recusar:
 * ordenação errada não justifica derrubar a tela.
 *
 * `recentes` é o padrão histórico e serve para quem acompanha o que chegou.
 *
 * `prazo` existe para a fila de quem executa. A pergunta de um técnico é "o
 * que eu faço agora", e a resposta é o que está mais perto de estourar — que
 * frequentemente é o mais ANTIGO, ou seja, o último da ordenação por data.
 *
 * O `NULLS LAST` é redundante e está escrito assim de propósito: no Postgres
 * o ASC já ordena nulo por último (o padrão só muda para NULLS FIRST no DESC).
 * Escrever explícito custa nada e diz a intenção — chamado sem prazo não é
 * urgente, é indefinido, e indefinido não abre fila de trabalho. Quem for
 * inverter esta ordenação um dia herda o cuidado em vez de descobrir o padrão
 * na hora errada.
 */
const ORDENACOES = {
  recentes: 'data_abertura DESC, id DESC',
  prazo: 'prazo_estimado ASC NULLS LAST, data_abertura ASC, id ASC',
};

const LIMITE_PADRAO = 20;
const LIMITE_MAXIMO = 100;

// Um parâmetro de paginação inválido ("abc", -5, 10000) não é motivo para
// recusar o pedido, mas também não pode virar um SELECT sem teto: cai no
// padrão ou no extremo mais próximo.
function normalizarPaginacao({ pagina, limite } = {}) {
  const limiteNum = Number.parseInt(limite, 10);
  const paginaNum = Number.parseInt(pagina, 10);

  return {
    limite: Number.isNaN(limiteNum) ? LIMITE_PADRAO : Math.min(Math.max(limiteNum, 1), LIMITE_MAXIMO),
    pagina: Number.isNaN(paginaNum) ? 1 : Math.max(paginaNum, 1),
  };
}

async function listar(usuario, filtros = {}) {
  const condicoes = [];
  const params = [];

  if (usuario.perfil === 'solicitante') {
    params.push(usuario.id);
    condicoes.push(`solicitante_id = $${params.length}`);
  } else if (usuario.perfil === 'tecnico') {
    params.push(usuario.id);
    // RN06: o técnico vê o que lhe foi designado e o que foi atribuído só à
    // equipe dele (sem técnico), até que um deles o assuma.
    condicoes.push(
      `(tecnico_id = $${params.length}
        OR (tecnico_id IS NULL AND equipe_id IN (SELECT equipe_id FROM equipe_tecnico WHERE usuario_id = $${params.length})))`
    );
  }
  // gestor e administrador enxergam todos os chamados.

  if (filtros.estado) {
    params.push(filtros.estado);
    condicoes.push(`estado = $${params.length}`);
  }
  if (filtros.categoria_id) {
    params.push(filtros.categoria_id);
    condicoes.push(`categoria_id = $${params.length}`);
  }
  if (filtros.equipamento_id) {
    params.push(filtros.equipamento_id);
    condicoes.push(`equipamento_id = $${params.length}`);
  }
  // Mapa fechado, como as situações: só os dois valores do enum viram SQL.
  if (['corretiva', 'preventiva'].includes(filtros.origem)) {
    params.push(filtros.origem);
    condicoes.push(`origem = $${params.length}::origem_chamado`);
  }
  if (filtros.atrasados === 'true') {
    condicoes.push(EM_ATRASO);
  }
  // Crítico parado sem atendimento: o recorte que o alerta da gestão abre.
  if (filtros.sem_atendimento === 'true') {
    condicoes.push(SEM_ATENDIMENTO_CRITICO);
  }

  // Chamado em aberto sem técnico designado.
  //
  // É o recorte que a gestão mais precisa e o único que não dava para pedir.
  // A diferença dele para "atrasado" é quem pode agir: num chamado atrasado
  // com técnico, alguém já está com ele na mão; sem técnico, ninguém está —
  // e o relógio corre igual. O atraso da distribuição é invisível na lista
  // ordenada por data, porque o chamado parado não se move nem chama atenção.
  //
  // `estado NOT IN (concluido, cancelado)` junto: chamado encerrado sem
  // técnico é normal (foi cancelado antes de distribuir) e não é pendência.
  // Em aberto ou encerrado, filtrado no servidor.
  //
  // As telas por perfil faziam esse corte no navegador, sobre uma página de
  // cem. Na fila do técnico, ordenada por prazo, os chamados encerrados — os
  // de prazo mais antigo — vinham primeiro e ocupavam a página: com cem
  // encerrados no histórico, a fila aparecia vazia com cinco chamados em
  // aberto designados. Filtro feito depois da paginação só filtra o que
  // coube na página.
  if (SITUACOES[filtros.situacao]) {
    condicoes.push(SITUACOES[filtros.situacao]);
  }

  if (filtros.sem_tecnico === 'true') {
    condicoes.push("tecnico_id IS NULL AND estado NOT IN ('concluido', 'cancelado')");
  }
  // RF03 pede protocolo pesquisável. Buscar também no título custa nada e é
  // o que a pessoa tenta primeiro quando não anotou o número.
  if (filtros.busca && filtros.busca.trim()) {
    params.push(`%${filtros.busca.trim()}%`);
    condicoes.push(`(protocolo ILIKE $${params.length} OR titulo ILIKE $${params.length})`);
  }

  const { pagina, limite } = normalizarPaginacao(filtros);
  const offset = (pagina - 1) * limite;

  const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';
  const ordem = ORDENACOES[filtros.ordenar] || ORDENACOES.recentes;

  // count(*) OVER () traz o total junto com a página, numa varredura só, em
  // vez de repetir o mesmo WHERE num SELECT count separado.
  params.push(limite, offset);
  const { rows } = await pool.query(
    `SELECT *, ${CALCULADOS}, count(*) OVER () AS total_registros
       FROM chamado
       ${where}
      ORDER BY ${ordem}
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );

  // A janela só devolve o total quando há pelo menos uma linha. Numa página
  // além do fim isso daria total 0, como se o filtro não tivesse achado nada
  // — então nesse caso (e só nele) vale a contagem separada.
  let total;
  if (rows.length > 0) {
    total = Number(rows[0].total_registros);
  } else {
    const contagem = await pool.query(
      `SELECT count(*) AS total FROM chamado ${where}`,
      params.slice(0, -2)
    );
    total = Number(contagem.rows[0].total);
  }

  const chamados = rows.map(({ total_registros, ...chamado }) => chamado);

  return {
    chamados,
    paginacao: { pagina, limite, total, paginas: Math.ceil(total / limite) },
    // O alerta de crítico sem atendimento diz o tempo na tela; vir daqui evita
    // um segundo número, copiado no navegador, que divergiria do usado na consulta.
    atendimento_critico_minutos: MINUTOS_ATE_ATENDER_CRITICO,
  };
}

async function buscarPorId(id, usuario) {
  const chamado = await garantirLeitura(id, usuario);

  const historico = await pool.query(
    'SELECT * FROM historico_chamado WHERE chamado_id = $1 ORDER BY data',
    [id]
  );

  // O chamado guarda só os ids. Sem resolvê-los, a tela do técnico designado
  // mostrava o que houve e para quando, mas não onde nem de que tipo — e é
  // justamente onde ele precisa ir. A planilha e o relatório já traziam o
  // local; a tela, que é por onde se trabalha, não trazia.
  const contexto = await pool.query(
    `SELECT ${rotuloSql('l')} AS local_rotulo, cat.nome AS categoria_nome,
            e.codigo AS equipamento_codigo, e.nome AS equipamento_nome,
            p.titulo AS plano_titulo
       FROM chamado c
       JOIN local l ON l.id = c.local_id
       JOIN categoria cat ON cat.id = c.categoria_id
       LEFT JOIN equipamento e ON e.id = c.equipamento_id
       LEFT JOIN plano_preventivo p ON p.id = c.plano_id
      WHERE c.id = $1`,
    [id]
  );

  // A tela precisa saber se o técnico pode começar um chamado que é só da equipe
  // dele; quem decide é o servidor, o mesmo que vai conferir ao mudar o estado.
  const podeAssumir = await daEquipeDoTecnico(pool, chamado, usuario);

  // RF09: a confirmação e a nota do solicitante, para quem abre o chamado. Só
  // enquanto ele está concluído: depois de reaberto, a avaliação do ciclo
  // anterior deixou de valer como confirmação (continua na linha do tempo).
  const avaliacao =
    chamado.estado === 'concluido'
      ? (await pool.query('SELECT nota, comentario, data FROM avaliacao WHERE chamado_id = $1', [id])).rows[0] || null
      : null;

  return { ...chamado, ...contexto.rows[0], historico: historico.rows, pode_assumir: podeAssumir, avaliacao };
}

module.exports = { listar, buscarPorId };
