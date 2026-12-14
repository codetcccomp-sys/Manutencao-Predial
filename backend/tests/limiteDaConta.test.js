const request = require('supertest');
const app = require('../src/app');
const pool = require('../src/config/db');
const { criarUsuarioELogar } = require('./apoio/contas');
const { ipDaSuite } = require('./apoio/ip');

/**
 * Teto geral de pedidos por conta, atrás do login (middlewares/limiteDaConta.js, migração 033).
 *
 * As suítes rodam com o teto aberto (apoio/ambiente.js); aqui ele é apertado para 5, e a contagem
 * do minuto é preparada direto no banco, para o teste não depender de fazer centenas de pedidos.
 */

const IP = ipDaSuite(__filename);
const TETO = 5;
let pessoa;
let outra;
let tetoAnterior;

const minutoAtual = (usuarioId, pedidos) =>
  pool.query(
    `INSERT INTO uso_api_minuto (usuario_id, minuto, pedidos) VALUES ($1, date_trunc('minute', now()), $2)
     ON CONFLICT (usuario_id, minuto) DO UPDATE SET pedidos = EXCLUDED.pedidos`,
    [usuarioId, pedidos]
  );

// Preparar a contagem e pedir precisam cair no mesmo minuto.
async function longeDaViradaDoMinuto() {
  const segundos = new Date().getUTCSeconds();
  if (segundos >= 57) await new Promise((r) => setTimeout(r, (61 - segundos) * 1000));
}

beforeAll(async () => {
  pessoa = await criarUsuarioELogar('tecnico', { ip: IP, rotulo: 'teto' });
  outra = await criarUsuarioELogar('tecnico', { ip: IP, rotulo: 'teto2' });
  tetoAnterior = process.env.API_MAX_POR_MINUTO;
  process.env.API_MAX_POR_MINUTO = String(TETO);
});

afterAll(async () => {
  process.env.API_MAX_POR_MINUTO = tetoAnterior;
  await pool.end();
});

beforeEach(longeDaViradaDoMinuto);

describe('Teto geral de pedidos por conta', () => {
  it('até o teto, atende; passou dele, 429 com o tempo de espera', async () => {
    await minutoAtual(pessoa.usuario.id, TETO - 1);

    const noTeto = await request(app).get('/usuarios/me').set(pessoa.cabecalho);
    expect(noTeto.status).toBe(200);

    const acima = await request(app).get('/usuarios/me').set(pessoa.cabecalho);
    expect(acima.status).toBe(429);
    expect(acima.body.erro.codigo).toBe('LIMITE_DE_PEDIDOS');
    const espera = Number(acima.headers['retry-after']);
    expect(espera).toBeGreaterThan(0);
    expect(espera).toBeLessThanOrEqual(60);
  });

  it('vale para escrita também, e o pedido recusado não chega a ser feito', async () => {
    await minutoAtual(pessoa.usuario.id, TETO);
    const resp = await request(app).patch('/usuarios/me').set(pessoa.cabecalho).send({ nome: 'Nome Que Não Entra' });
    expect(resp.status).toBe(429);
    const { rows } = await pool.query('SELECT nome FROM usuario WHERE id = $1', [pessoa.usuario.id]);
    expect(rows[0].nome).not.toBe('Nome Que Não Entra');
  });

  it('é por conta: o excesso de uma não trava a outra', async () => {
    await minutoAtual(pessoa.usuario.id, TETO + 10);
    const resp = await request(app).get('/usuarios/me').set(outra.cabecalho);
    expect(resp.status).toBe(200);
  });

  it('o minuto seguinte começa do zero', async () => {
    await pool.query('DELETE FROM uso_api_minuto WHERE usuario_id = $1', [pessoa.usuario.id]);
    await pool.query(
      `INSERT INTO uso_api_minuto (usuario_id, minuto, pedidos)
       VALUES ($1, date_trunc('minute', now()) - interval '1 minute', $2)`,
      [pessoa.usuario.id, TETO * 10]
    );
    const resp = await request(app).get('/usuarios/me').set(pessoa.cabecalho);
    expect(resp.status).toBe(200);
  });

  it('token inválido não conta: não gasta a vaga de ninguém', async () => {
    await pool.query('DELETE FROM uso_api_minuto WHERE usuario_id = $1', [outra.usuario.id]);
    const resp = await request(app).get('/usuarios/me').set('Authorization', 'Bearer nao-e-um-token');
    expect(resp.status).toBe(401);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM uso_api_minuto WHERE usuario_id = $1', [
      outra.usuario.id,
    ]);
    expect(rows[0].n).toBe(0);
  });

  it('contador fora do ar (tabela ainda não criada em produção) deixa o pedido passar', async () => {
    await minutoAtual(pessoa.usuario.id, TETO * 10);
    const original = pool.query.bind(pool);
    const espiao = jest.spyOn(pool, 'query').mockImplementation((sql, ...resto) => {
      if (typeof sql === 'string' && sql.includes('INSERT INTO uso_api_minuto')) {
        const erro = new Error('relation "uso_api_minuto" does not exist');
        erro.code = '42P01';
        return Promise.reject(erro);
      }
      return original(sql, ...resto);
    });
    const silencio = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const resp = await request(app).get('/usuarios/me').set(pessoa.cabecalho);
      expect(resp.status).toBe(200);
    } finally {
      espiao.mockRestore();
      silencio.mockRestore();
    }
  });
});
