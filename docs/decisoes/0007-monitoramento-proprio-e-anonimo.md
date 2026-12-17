# 0007. Monitoramento próprio e anônimo

- **Situação**: em vigor
- **Quando**: 2026-11

## Contexto

Ferramentas de análise de mercado colocam cookie, identificam aparelho e mandam dados para fora; a Vercel Hobby guarda log por 1 hora.

## Decisão

Contadores diários próprios (`telemetria_diaria`), pela rota-modelo e nunca pelo caminho, sem pessoa, sessão, IP ou aparelho; "Não rastrear" desliga. Erros 5xx guardados 30 dias em `erro_aplicacao`, sem usuário, IP nem corpo.

## Consequências

- Nenhum cookie de análise, nenhum consentimento a pedir.
- Coluna nova nessas tabelas exige decisão de privacidade (um teste barra) e mudar o aviso e `docs/lgpd.md`.
