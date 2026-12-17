# 0010. Serviço e tela do chamado divididos por área

- **Situação**: em vigor
- **Quando**: 2026-12

## Contexto

`chamados.service.js` chegou a 1.299 linhas e `ChamadoDetalhe.jsx` a 1.376, com ~40 estados numa função só. Toda mudança passava pelo arquivo inteiro.

## Decisão

Backend: `services/chamados/` (comum, acesso, consulta, abertura, atendimento, edicao), com `chamados.service.js` como fachada. Frontend: uma seção por componente em `components/chamados/`, cada uma com o próprio estado; a página guarda o chamado, as mensagens e quem pode o quê.

## Consequências

- O código foi cortado do original, sem reescrever; as mutações que citavam os arquivos foram remapeadas e continuam acusadas.
- Anexos e comentários só montam depois que o chamado abriu, o que mantém a regra de não pedir o que um 403 negaria.
