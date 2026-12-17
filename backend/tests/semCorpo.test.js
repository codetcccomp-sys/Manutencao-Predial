const fs = require('fs');
const path = require('path');
const request = require('supertest');
const app = require('../src/app');
const pool = require('../src/config/db');
const { criarUsuarioELogar } = require('./apoio/contas');
const { ipDaSuite } = require('./apoio/ip');

/**
 * Pedido de escrita sem corpo é entrada malformada: 4xx, nunca 500.
 *
 * No Express 5 o corpo ausente chega como `undefined` (no 4 era `{}`), e a troca de versão fez
 * todo POST vazio a /auth/registrar, /auth/login e afins responder 500 (17/12/2026). As rotas saem
 * do contrato (docs/api/openapi.json, conferido contra o código por contratoDaApi.test.js), então
 * rota nova entra aqui sozinha.
 */

const IP = ipDaSuite(__filename);
const CONTRATO = JSON.parse(fs.readFileSync(path.join(__dirname, '../../docs/api/openapi.json'), 'utf8'));
// /tarefas responde 503 sem CRON_SECRET de propósito; as duas de sair encerrariam a sessão do teste.
const FORA = ['/auth/sair', '/auth/sair-de-todos'];

afterAll(() => pool.end());

it('sem corpo, nenhuma rota de escrita responde 5xx', async () => {
  const admin = await criarUsuarioELogar('administrador', { ip: IP, rotulo: 'semcorpo' });
  const com500 = [];
  for (const [caminho, operacoes] of Object.entries(CONTRATO.paths)) {
    if (caminho.startsWith('/tarefas') || FORA.includes(caminho)) continue;
    for (const metodo of Object.keys(operacoes).filter((m) => m !== 'get')) {
      const url = caminho
        .replace('{data}', '2026-01-01')
        .replace('{prioridade}', 'alta')
        .replace('{codigo}', 'X')
        .replace(/\{\w+\}/g, '999999');
      const resp = await request(app)[metodo](url).set(admin.cabecalho).set('X-Real-IP', IP);
      if (resp.status >= 500) com500.push(`${metodo.toUpperCase()} ${url} -> ${resp.status}`);
    }
  }
  expect(com500).toEqual([]);
});
