const pool = require('../config/db');
const { AppError } = require('./errorHandler');

/**
 * Teto geral de pedidos por conta, em toda rota atrás do login (análise de segurança, 08/12/2026).
 *
 * Os tetos que já existiam protegem portas específicas (login, 2FA, recuperação, cadastro,
 * telemetria). Atrás do login não havia nenhum: uma conta válida, ou um token vazado, mandava
 * quantos pedidos quisesse, e cada um custa consulta ao banco. 300 por minuto (5 por segundo,
 * contínuos) está muito acima do que uma pessoa faz pela tela, que abre uma tela com poucas
 * chamadas, e muito abaixo do que um script faz.
 *
 * Conta no banco (migração 033), e não em memória: na Vercel cada instância teria o seu mapa.
 */
const MAX_POR_MINUTO_PADRAO = 300;
const RETENCAO = '1 hour';
const CHANCE_LIMPEZA = 0.01;

function maximoPorMinuto() {
  const valor = Number(process.env.API_MAX_POR_MINUTO);
  return Number.isInteger(valor) && valor > 0 ? valor : MAX_POR_MINUTO_PADRAO;
}

async function limparAntigos() {
  try {
    await pool.query(`DELETE FROM uso_api_minuto WHERE minuto < now() - interval '${RETENCAO}'`);
  } catch (err) {
    console.error('[limiteDaConta] falha ao limpar contagens antigas:', err.message);
  }
}

/**
 * Conta o pedido e diz se a conta passou do teto neste minuto.
 *
 * Falha do contador (inclusive antes de `npm run migrate` aplicar a 033, código 42P01) deixa o
 * pedido passar: contador indisponível não pode virar sistema indisponível. É a mesma escolha
 * dos outros tetos (middlewares/rateLimit.js).
 */
async function passouDoTeto(usuarioId) {
  let pedidos;
  try {
    const { rows } = await pool.query(
      `INSERT INTO uso_api_minuto (usuario_id, minuto) VALUES ($1, date_trunc('minute', now()))
       ON CONFLICT (usuario_id, minuto) DO UPDATE SET pedidos = uso_api_minuto.pedidos + 1
       RETURNING pedidos`,
      [usuarioId]
    );
    pedidos = rows[0].pedidos;
  } catch (err) {
    console.error('[limiteDaConta] falha ao contar o pedido:', err.message);
    return false;
  }
  if (Math.random() < CHANCE_LIMPEZA) limparAntigos();
  return pedidos > maximoPorMinuto();
}

function erroDeTeto(res) {
  // O minuto que vem zera a conta: a tela (ou o script) sabe quando tentar de novo.
  res.set('Retry-After', String(60 - new Date().getUTCSeconds()));
  return new AppError(
    'Muitos pedidos desta conta em pouco tempo. Espere um minuto e tente de novo.',
    429,
    'LIMITE_DE_PEDIDOS'
  );
}

module.exports = { passouDoTeto, erroDeTeto, MAX_POR_MINUTO_PADRAO };
