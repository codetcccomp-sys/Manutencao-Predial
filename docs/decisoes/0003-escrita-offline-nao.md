# 0003. Sem fila de escrita offline

- **Situação**: em vigor
- **Quando**: 2026-10

## Contexto

Registrar ações sem conexão e sincronizar depois exigiria resolver conflito: dois técnicos mudando o mesmo chamado, um gestor cancelando o que o técnico concluiu offline.

## Decisão

Sem conexão, a tela lê o que está guardado e **recusa escrever na hora**, dizendo que nada foi registrado (cabeçalho de `frontend/public/sw.js`).

## Consequências

- Nenhum registro de manutenção é inventado por um conflito mal resolvido.
- O técnico precisa de sinal para concluir. Se vier fila offline, a sugestão registrada é só para ações que apenas acrescentam (comentários), nunca mudança de estado.
