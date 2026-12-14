-- Teto geral de pedidos por conta (segurança: limite de requisições).
--
-- Login, 2FA, recuperação, cadastro e telemetria já tinham teto próprio. O resto
-- da API, atrás do login, não tinha nenhum: uma conta válida (ou um token vazado)
-- podia mandar milhares de pedidos por minuto, cada um com consulta ao banco, e
-- gastar a função e a conexão de todo mundo.
--
-- Contagem no banco, e não em memória, porque na Vercel cada instância da função
-- teria o seu mapa: o teto valeria por instância, e não por conta.
--
-- Uma linha por conta e por minuto, só com o número de pedidos. Nada do que foi
-- pedido (rota, corpo, IP) é guardado: não serve para contar.
CREATE TABLE uso_api_minuto (
  usuario_id INTEGER NOT NULL REFERENCES usuario (id) ON DELETE CASCADE,
  minuto     TIMESTAMPTZ NOT NULL,
  pedidos    INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (usuario_id, minuto)
);

-- A limpeza apaga o que passou de uma hora (src/middlewares/limiteDaConta.js);
-- sem o índice ela varreria a tabela inteira.
CREATE INDEX idx_uso_api_minuto_minuto ON uso_api_minuto (minuto);
