# 0004. Sessão em cookie HttpOnly e 2FA por TOTP

- **Situação**: em vigor
- **Quando**: 2026-10

## Contexto

Token em `localStorage` é legível por qualquer script injetado na página. A gestão mexe em dados de todos.

## Decisão

Sessão em cookie `HttpOnly`, `Secure`, `SameSite`, com cabeçalho próprio exigido nas escritas (CSRF). Segundo fator por aplicativo autenticador (TOTP); a administração pode exigi-lo da gestão (`exigir_2fa_gestao`). O token leva só `{id, sv}`; perfil e situação vêm do banco a cada pedido.

## Consequências

- Desativar, rebaixar ou "sair de todos os aparelhos" vale na hora, não em 8 horas.
- Uma consulta por pedido no `authenticate`, por chave primária.
- A demonstração precisa de `JWT_SECRET` próprio: a mesma chave faria o token de lá valer aqui.
