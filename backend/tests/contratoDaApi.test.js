const fs = require('fs');
const path = require('path');
const app = require('../src/app');

/**
 * O contrato da API (docs/api/openapi.json) e as rotas que o Express de fato atende andam juntos.
 *
 * Um contrato escrito à parte envelhece calado: rota nova entra no código e não no documento, ou
 * rota removida continua documentada. Aqui as rotas saem da pilha do próprio Express, depois de
 * `app.js` montar tudo, e são comparadas com o arquivo nos dois sentidos.
 */

const CONTRATO = JSON.parse(fs.readFileSync(path.join(__dirname, '../../docs/api/openapi.json'), 'utf8'));
const METODOS = ['get', 'post', 'put', 'patch', 'delete'];

// O prefixo de um roteador montado com app.use('/chamados', ...). O Express 5 guarda o caminho
// como foi escrito (`rawPath`); o '/' de um middleware geral não é prefixo.
function prefixo(camada) {
  return typeof camada.rawPath === 'string' && camada.rawPath !== '/' ? camada.rawPath : '';
}

function rotasDoExpress() {
  const rotas = [];
  (function andar(pilha, base) {
    for (const camada of pilha) {
      if (camada.route) {
        for (const metodo of Object.keys(camada.route.methods)) {
          const caminho = `${base}${camada.route.path}`.replace(/\/$/, '').replace(/:(\w+)/g, '{$1}');
          rotas.push(`${metodo.toUpperCase()} ${caminho}`);
        }
      } else if (camada.handle?.stack) {
        andar(camada.handle.stack, base + prefixo(camada));
      }
    }
  })(app.router.stack, '');
  return [...new Set(rotas)].sort();
}

function rotasDoContrato() {
  return Object.entries(CONTRATO.paths)
    .flatMap(([caminho, operacoes]) =>
      Object.keys(operacoes)
        .filter((m) => METODOS.includes(m))
        .map((m) => `${m.toUpperCase()} ${caminho}`)
    )
    .sort();
}

describe('Contrato da API (docs/api/openapi.json)', () => {
  it('a leitura das rotas do Express acha os roteadores todos', () => {
    // A leitura usa a forma interna do Express (5: `app.router`, `rawPath`). Se ela mudar numa
    // versão nova, a lista volta vazia e os testes de baixo passariam comparando nada com nada.
    const rotas = rotasDoExpress();
    expect(rotas.length).toBeGreaterThan(100);
    expect(rotas).toContain('PATCH /chamados/{id}/estado');
  });

  it('toda rota do código está no contrato', () => {
    const documentadas = new Set(rotasDoContrato());
    expect(rotasDoExpress().filter((r) => !documentadas.has(r))).toEqual([]);
  });

  it('o contrato não cita rota que o código não atende', () => {
    const atendidas = new Set(rotasDoExpress());
    expect(rotasDoContrato().filter((r) => !atendidas.has(r))).toEqual([]);
  });

  it('toda operação diz o que faz, a que grupo pertence e como se autentica', () => {
    const esquemas = Object.keys(CONTRATO.components.securitySchemes);
    const incompletas = [];
    for (const [caminho, operacoes] of Object.entries(CONTRATO.paths)) {
      for (const [metodo, op] of Object.entries(operacoes)) {
        const seguranca = op.security?.flatMap((s) => Object.keys(s));
        const ok =
          op.summary?.length > 5 &&
          op.tags?.length === 1 &&
          Array.isArray(op.security) &&
          seguranca.every((s) => esquemas.includes(s)) &&
          (caminho.match(/\{\w+\}/g) || []).every((p) => op.parameters?.some((x) => `{${x.name}}` === p));
        if (!ok) incompletas.push(`${metodo.toUpperCase()} ${caminho}`);
      }
    }
    expect(incompletas).toEqual([]);
  });

  it('as rotas de /tarefas pedem o segredo do agendador, e as públicas são só as de entrada', () => {
    const publicas = [];
    for (const [caminho, operacoes] of Object.entries(CONTRATO.paths)) {
      for (const [metodo, op] of Object.entries(operacoes)) {
        if (caminho.startsWith('/tarefas')) expect(op.security).toEqual([{ segredoDoAgendador: [] }]);
        if (op.security.length === 0) publicas.push(`${metodo.toUpperCase()} ${caminho}`);
      }
    }
    expect(publicas.every((r) => /^(GET|POST) \/(health|auth|telemetria)/.test(r))).toBe(true);
  });
});
