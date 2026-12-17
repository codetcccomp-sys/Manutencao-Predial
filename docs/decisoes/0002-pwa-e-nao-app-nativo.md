# 0002. PWA, e não aplicativo nativo

- **Situação**: em vigor
- **Quando**: 2026-09

## Contexto

O técnico usa o celular no campo, às vezes sem sinal; a gestão usa o computador. Publicar em loja exigiria conta de desenvolvedor, revisão e duas bases de código.

## Decisão

Um único site React/Vite instalável (PWA), com service worker que guarda as leituras (fila e chamado).

## Consequências

- Uma base só para celular e computador; o e2e roda nos projetos `computador` e `celular`.
- Armazenamento local, se vier, é IndexedDB (nada de WatermelonDB ou React Native).
- A fila, o chamado e a abertura ficam no pacote principal (não sob demanda) porque precisam abrir sem conexão.
