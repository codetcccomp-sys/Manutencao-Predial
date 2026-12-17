# 0008. Teto de pedidos por conta contado no banco

- **Situação**: em vigor
- **Quando**: 2026-12

## Contexto

A análise de segurança de 08/12/2026 achou rotas atrás do login sem limite. Em memória, na Vercel, cada instância teria o seu contador.

## Decisão

300 pedidos por minuto por conta, contados em `uso_api_minuto` (migração 033) dentro do `authenticate`; 429 `LIMITE_DE_PEDIDOS` com `Retry-After`. Contador fora do ar deixa passar.

## Consequências

- Uma escrita a mais por pedido autenticado (UPSERT por chave primária).
- Guarda só conta e número por minuto, apagado em 1 hora (aviso de privacidade e `docs/lgpd.md`).
- As suítes rodam com o teto aberto; só `limiteDaConta.test.js` o aperta.
