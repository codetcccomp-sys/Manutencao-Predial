# Registros de decisão

Cada arquivo registra uma decisão de arquitetura que não se descobre lendo o código: o contexto, o que foi decidido e o que isso custa. Decisão nova ganha número novo; decisão revista ganha um registro que cita a anterior, em vez de reescrevê-la.

| Nº | Decisão | Quando |
| --- | --- | --- |
| 0001 | [SQL cru com `pg`, sem ORM](0001-sql-cru-sem-orm.md) | 2026-09 |
| 0002 | [PWA, e não aplicativo nativo](0002-pwa-e-nao-app-nativo.md) | 2026-09 |
| 0003 | [Sem fila de escrita offline](0003-escrita-offline-nao.md) | 2026-10 |
| 0004 | [Sessão em cookie HttpOnly e 2FA por TOTP](0004-sessao-em-cookie-e-2fa.md) | 2026-10 |
| 0005 | [Prioridade calculada pelo servidor, não escolhida por quem abre](0005-prioridade-calculada-pelo-servidor.md) | 2026-11 |
| 0006 | [Prazo (SLA) em tabela, com versão](0006-sla-em-tabela-versionada.md) | 2026-11 |
| 0007 | [Monitoramento próprio e anônimo](0007-monitoramento-proprio-e-anonimo.md) | 2026-11 |
| 0008 | [Teto de pedidos por conta contado no banco](0008-teto-de-pedidos-no-banco.md) | 2026-12 |
| 0009 | [Prazos de guarda com rotina, desligada por padrão](0009-retencao-desligada-por-padrao.md) | 2026-12 |
| 0010 | [Serviço e tela do chamado divididos por área](0010-divisao-por-area.md) | 2026-12 |
| 0011 | [A API conecta com papel próprio, de privilégio mínimo](0011-papel-proprio-no-banco.md) | 2026-10 |

Decisões que ainda dependem do dono do projeto (ciclo de vida do equipamento, fila de escrita offline) estão em `CLAUDE.md`, seção "Diretrizes recebidas e ainda não implementadas".
