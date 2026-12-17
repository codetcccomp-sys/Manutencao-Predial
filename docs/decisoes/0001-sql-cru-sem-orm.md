# 0001. SQL cru com `pg`, sem ORM

- **Situação**: em vigor
- **Quando**: 2026-09

## Contexto

O sistema começou com poucas tabelas e regras que vivem nas consultas: prazo em horas úteis (`prazo_sla`, `horas_uteis_entre`), atraso calculado na leitura, travas `FOR UPDATE` contra corrida. Um ORM esconderia exatamente o que precisa ser lido e revisado.

## Decisão

Consultas SQL escritas à mão com `pg`, parâmetros `$1, $2` sempre (nunca interpolação de valor vindo da requisição), schema em `backend/database/migrations/NNN_*.sql` aplicado por `database/migrate.js`.

## Consequências

- O schema é o SQL das migrações; a validação é `npm run migrate` num banco limpo e `tests/migracoes.test.js`.
- `ORDER BY` e filtros que viram SQL usam mapas fechados (`ORDENACOES`, `SITUACOES`), porque o driver não parametriza nome de coluna.
- Não existe `prisma`, `sequelize` nem gerador de modelo; quem chega esperando um precisa ler `CLAUDE.md`.
