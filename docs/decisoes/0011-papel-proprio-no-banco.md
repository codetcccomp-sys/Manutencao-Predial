# 0011. A API conecta com papel próprio, de privilégio mínimo

- **Situação**: em vigor (conferido na produção em 17/12/2026)
- **Quando**: 2026-10

## Contexto

Com o dono das tabelas (`postgres`), uma injeção de SQL ou uma credencial vazada poderia apagar
tabelas, criar funções ou ler o que a API nunca lê. A análise de segurança de 08/12/2026 levantou a
dúvida de a API conectar como superusuário.

## Decisão

A API conecta pelo pooler com o papel `smp_backend`, que:

- não é superusuário, não cria papel nem banco, não ignora RLS;
- não é dono de nenhuma tabela e não pode criar objeto no schema `public`;
- tem só `SELECT, INSERT, UPDATE, DELETE` nas tabelas e `USAGE, SELECT` nas sequências, concedidos
  pelos privilégios padrão do `postgres`: tabela criada por migração nova já nasce acessível;
- não pode `TRUNCATE` (0 de 31 tabelas, conferido);
- executa só as funções que cada migração concede a ele (023; `tests/migracoes.test.js` cobra).

As migrações rodam com o dono (`postgres`), fora da API, por `npm run migrate`. O backup usa outro
papel, `smp_backup`, só de leitura.

## Consequências

- A API não consegue alterar o schema: migração nova precisa ser aplicada por quem administra
  (`docs/piloto.md`), e até lá o código tolera a tabela ou coluna ausente (42P01, 42703).
- A consulta usada na conferência está abaixo, para repetir quando houver dúvida:

```sql
SELECT r.rolsuper, r.rolcreaterole, r.rolcreatedb, r.rolbypassrls,
       has_schema_privilege(r.rolname, 'public', 'CREATE') AS cria_no_public,
       (SELECT count(*) FROM pg_tables t WHERE t.schemaname = 'public' AND t.tableowner = r.rolname) AS tabelas_proprias
  FROM pg_roles r WHERE r.rolname = 'smp_backend';
```
