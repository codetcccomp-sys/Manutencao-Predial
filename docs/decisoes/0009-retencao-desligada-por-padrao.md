# 0009. Prazos de guarda com rotina, desligada por padrão

- **Situação**: em vigor
- **Quando**: 2026-12

## Contexto

A política (5 anos para chamado encerrado, 2 anos para conta desligada) estava escrita, mas nada a cumpria. Descartar registro de manutenção não tem volta.

## Decisão

Rotina diária (`retencao.service`, na passagem de 15 minutos) que **só conta** até a administração ligar `retencao_automatica` na tela de Usuários, com confirmação que diz quanto sairia. Ligada, descarta até 100 chamados por dia e anonimiza contas vencidas pelo caminho do pedido de remoção.

## Consequências

- Ninguém perde registro por um deploy: ligar é decisão de quem responde pelos dados.
- Chamado com anexo no Storage espera (a linha sairia, o arquivo ficaria).
- A data do desligamento (`desativado_em`, migração 034) conta a partir da migração para quem já estava desligado.
