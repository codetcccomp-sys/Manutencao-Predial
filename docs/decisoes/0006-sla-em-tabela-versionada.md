# 0006. Prazo (SLA) em tabela, com versão

- **Situação**: em vigor
- **Quando**: 2026-11

## Contexto

O prazo era constante no código e mudava só com deploy; a folha de validação da instituição trouxe valores próprios.

## Decisão

Prazo e régua (horas corridas ou úteis) por prioridade na tabela `sla`, alterados pela tela; cada alteração grava uma linha em `sla_versao` (RN12).

## Consequências

- Mudar o SLA só afeta chamados novos: o prazo é calculado na abertura.
- `UPDATE sla` por SQL direto não deixa versão; na produção, altere pela tela.
