const request = require('supertest');
const app = require('../src/app');
const pool = require('../src/config/db');
const retencao = require('../src/services/retencao.service');
const { criarUsuarioELogar } = require('./apoio/contas');
const { garantirLocal } = require('./apoio/local');
const { ipDaSuite } = require('./apoio/ip');

/**
 * Prazos de guarda (docs/lgpd.md §2, services/retencao.service.js): chamado encerrado há 5 anos
 * é descartado e conta desligada há 2 anos é anonimizada, mas só com `retencao_automatica`
 * ligada. Desligada, a rotina só conta.
 */

const IP = ipDaSuite(__filename);
let admin;
let solicitante;
let categoriaId;
let localId;

async function abrirChamado(titulo) {
  const resp = await request(app)
    .post('/chamados')
    .set(solicitante.cabecalho)
    .send({ titulo, descricao: `${titulo} — descrição longa o bastante`, categoria_id: categoriaId, local_id: localId });
  return resp.body.chamado.id;
}

async function encerrar(id, estado, ha) {
  await pool.query(
    `UPDATE chamado SET estado = $2::estado_chamado,
            data_conclusao = CASE WHEN $2 = 'concluido' THEN now() - $3::interval END,
            servico_realizado = CASE WHEN $2 = 'concluido' THEN 'Serviço feito e conferido.' END,
            epi_confirmado_em = CASE WHEN $2 = 'concluido' THEN now() - $3::interval END,
            epi_confirmado_por = CASE WHEN $2 = 'concluido' THEN $4::int END
      WHERE id = $1`,
    [id, estado, ha, admin.usuario.id]
  );
  if (estado === 'cancelado') {
    await pool.query(
      `INSERT INTO historico_chamado (chamado_id, usuario_id, estado_anterior, estado_novo, data)
       VALUES ($1, $2, 'aberto', 'cancelado', now() - $3::interval)`,
      [id, admin.usuario.id, ha]
    );
  }
}

const existe = async (id) => (await pool.query('SELECT 1 FROM chamado WHERE id = $1', [id])).rowCount === 1;

async function ligar(valor) {
  await pool.query(
    `INSERT INTO configuracao (chave, valor) VALUES ('retencao_automatica', $1::jsonb)
     ON CONFLICT (chave) DO UPDATE SET valor = EXCLUDED.valor`,
    [JSON.stringify(valor)]
  );
}

beforeAll(async () => {
  admin = await criarUsuarioELogar('administrador', { ip: IP, rotulo: 'ret' });
  solicitante = await criarUsuarioELogar('solicitante', { ip: IP, rotulo: 'ret' });
  categoriaId = (await pool.query('SELECT id FROM categoria LIMIT 1')).rows[0].id;
  localId = await garantirLocal({ unidade: 'Unidade Retenção' });
});

afterAll(async () => {
  await pool.query("DELETE FROM configuracao WHERE chave = 'retencao_automatica'");
  await pool.query("DELETE FROM execucao_tarefa WHERE tarefa = 'aplicar-retencao'");
  await pool.end();
});

describe('Desligada (o padrão)', () => {
  it('só conta o que venceria, e não apaga nada', async () => {
    await pool.query("DELETE FROM configuracao WHERE chave = 'retencao_automatica'");
    const id = await abrirChamado('Vencido mas guardado');
    await encerrar(id, 'concluido', '6 years');

    const resultado = await retencao.aplicar();

    expect(resultado.ligada).toBe(false);
    expect(resultado.chamados_vencidos).toBeGreaterThanOrEqual(1);
    expect(resultado.chamados_descartados).toBeUndefined();
    expect(await existe(id)).toBe(true);
    await pool.query('DELETE FROM historico_chamado WHERE chamado_id = $1', [id]);
    await pool.query('DELETE FROM chamado WHERE id = $1', [id]);
  });
});

describe('Ligada', () => {
  beforeAll(() => ligar(true));
  afterAll(() => ligar(false));

  it('descarta o chamado concluído há mais de 5 anos, com histórico e comentários', async () => {
    const id = await abrirChamado('Concluído há seis anos');
    await request(app).post(`/chamados/${id}/comentarios`).set(solicitante.cabecalho).send({ texto: 'Ainda pinga.' });
    await encerrar(id, 'concluido', '6 years');

    const resultado = await retencao.aplicar();

    expect(resultado.chamados_descartados).toBeGreaterThanOrEqual(1);
    expect(await existe(id)).toBe(false);
    const resto = await pool.query(
      `SELECT (SELECT count(*)::int FROM historico_chamado WHERE chamado_id = $1)
            + (SELECT count(*)::int FROM comentario WHERE chamado_id = $1) AS n`,
      [id]
    );
    expect(resto.rows[0].n).toBe(0);
  });

  it('descarta o cancelado há mais de 5 anos, pela data do cancelamento', async () => {
    const id = await abrirChamado('Cancelado há seis anos');
    await encerrar(id, 'cancelado', '6 years');
    await retencao.aplicar();
    expect(await existe(id)).toBe(false);
  });

  it('guarda o encerrado há menos de 5 anos e o que está em aberto', async () => {
    const recente = await abrirChamado('Concluído há quatro anos');
    await encerrar(recente, 'concluido', '4 years');
    const aberto = await abrirChamado('Aberto e antigo');
    await pool.query("UPDATE chamado SET data_abertura = now() - interval '7 years' WHERE id = $1", [aberto]);

    await retencao.aplicar();

    expect(await existe(recente)).toBe(true);
    expect(await existe(aberto)).toBe(true);
    for (const id of [recente, aberto]) {
      await pool.query('DELETE FROM historico_chamado WHERE chamado_id = $1', [id]);
      await pool.query('DELETE FROM chamado WHERE id = $1', [id]);
    }
  });

  it('guarda o chamado com anexo fora do banco: a linha sairia e o arquivo ficaria', async () => {
    const id = await abrirChamado('Com foto no Storage');
    await pool.query(
      `INSERT INTO anexo (chamado_id, usuario_id, tipo, nome_arquivo, mime_type, tamanho_bytes, armazenamento, chave_externa)
       VALUES ($1, $2, 'foto', 'foto.jpg', 'image/jpeg', 10, 'supabase', 'x/foto.jpg')`,
      [id, solicitante.usuario.id]
    );
    await encerrar(id, 'concluido', '6 years');

    await retencao.aplicar();

    expect(await existe(id)).toBe(true);
    for (const tabela of ['anexo', 'historico_chamado']) {
      await pool.query(`DELETE FROM ${tabela} WHERE chamado_id = $1`, [id]);
    }
    await pool.query('DELETE FROM chamado WHERE id = $1', [id]);
  });

  it('anonimiza a conta desligada há mais de 2 anos, e não a desligada há 1', async () => {
    const antiga = await criarUsuarioELogar('tecnico', { ip: IP, rotulo: 'ret-antiga' });
    const recente = await criarUsuarioELogar('tecnico', { ip: IP, rotulo: 'ret-recente' });
    await pool.query("UPDATE usuario SET ativo = FALSE, desativado_em = now() - interval '3 years' WHERE id = $1", [
      antiga.usuario.id,
    ]);
    await pool.query("UPDATE usuario SET ativo = FALSE, desativado_em = now() - interval '1 year' WHERE id = $1", [
      recente.usuario.id,
    ]);

    const resultado = await retencao.aplicar();

    expect(resultado.contas_anonimizadas).toBeGreaterThanOrEqual(1);
    const { rows } = await pool.query('SELECT id, nome, anonimizado_em FROM usuario WHERE id = ANY($1::int[]) ORDER BY id', [
      [antiga.usuario.id, recente.usuario.id],
    ]);
    expect(rows[0].nome).toBe('Usuário removido');
    expect(rows[0].anonimizado_em).not.toBeNull();
    expect(rows[1].anonimizado_em).toBeNull();
  });
});

describe('Data do desligamento', () => {
  it('desativar pela tela grava a data, e reativar a apaga', async () => {
    const pessoa = await criarUsuarioELogar('tecnico', { ip: IP, rotulo: 'ret-data' });
    const data = async () =>
      (await pool.query('SELECT desativado_em FROM usuario WHERE id = $1', [pessoa.usuario.id])).rows[0].desativado_em;

    await request(app).patch(`/usuarios/${pessoa.usuario.id}`).set(admin.cabecalho).send({ ativo: false }).expect(200);
    expect(await data()).not.toBeNull();

    await request(app).patch(`/usuarios/${pessoa.usuario.id}`).set(admin.cabecalho).send({ ativo: true }).expect(200);
    expect(await data()).toBeNull();
  });
});

describe('O que a administração vê antes de ligar', () => {
  it('GET /operacao/retencao diz se está ligada e quanto venceria; só para a administração', async () => {
    const resp = await request(app).get('/operacao/retencao').set(admin.cabecalho);
    expect(resp.status).toBe(200);
    expect(resp.body).toMatchObject({ anos_chamado: 5, anos_conta: 2 });
    expect(typeof resp.body.ligada).toBe('boolean');
    expect(Number.isInteger(resp.body.vencidos.chamados)).toBe(true);

    const gestor = await criarUsuarioELogar('gestor', { ip: IP, rotulo: 'ret-gestor' });
    expect((await request(app).get('/operacao/retencao').set(gestor.cabecalho)).status).toBe(403);
  });
});

describe('Uma vez por dia', () => {
  it('a passagem de 15 minutos aplica só se a última passou de 24 horas', async () => {
    await pool.query("DELETE FROM execucao_tarefa WHERE tarefa = 'aplicar-retencao'");
    expect((await retencao.aplicarSeVencida()).aplicada).toBe(true);
    expect((await retencao.aplicarSeVencida()).aplicada).toBe(false);
  });

  it('a passagem do agendador (/tarefas/notificar-atrasos) dispara a rotina', async () => {
    const segredoAnterior = process.env.CRON_SECRET;
    process.env.CRON_SECRET = 'segredo-da-retencao-no-teste';
    try {
      await pool.query("DELETE FROM execucao_tarefa WHERE tarefa = 'aplicar-retencao'");
      await request(app)
        .post('/tarefas/notificar-atrasos')
        .set('Authorization', 'Bearer segredo-da-retencao-no-teste')
        .expect(200);
      const { rows } = await pool.query("SELECT sucesso FROM execucao_tarefa WHERE tarefa = 'aplicar-retencao'");
      expect(rows).toEqual([{ sucesso: true }]);
    } finally {
      process.env.CRON_SECRET = segredoAnterior;
    }
  });
});
