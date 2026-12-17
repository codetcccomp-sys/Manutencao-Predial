# 0005. Prioridade calculada pelo servidor, não escolhida por quem abre

- **Situação**: em vigor
- **Quando**: 2026-11

## Contexto

O formulário vinha com "baixa" marcada: um elevador parado aberto às pressas esperava o prazo da baixa; quem marcava "crítica" em tudo saturava o alerta de 15 minutos.

## Decisão

Quem abre responde três perguntas de situação (urgência, impacto, risco); o servidor calcula com a regra vigente (`prioridadeNaAbertura`). A gestão pode divergir com justificativa; a regra de distribuição define o mínimo; sem informação, `media`.

## Consequências

- A `prioridade` enviada por solicitante é ignorada, não recusada (aba com PWA antigo).
- A sugestão aparece na tela da gestão vinda do servidor, para não haver duas fórmulas.
