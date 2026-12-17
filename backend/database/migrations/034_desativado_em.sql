-- Retenção (docs/lgpd.md §2): conta de pessoa desligada é anonimizada 2 anos depois do
-- desligamento. O sistema não sabia QUANDO alguém foi desligado: `ativo` é só verdadeiro
-- ou falso. Esta coluna guarda o instante, gravado pela tela de Usuários ao desativar e
-- apagado ao reativar (services/usuarios.service.js).
ALTER TABLE usuario ADD COLUMN desativado_em TIMESTAMPTZ;

-- Quem já estava desligado conta a partir de hoje, e não de uma data inventada: anonimizar
-- alguém antes dos 2 anos seria apagar cedo o que a política promete guardar. Pedido de
-- cadastro pendente também é `ativo = false`, mas não é desligamento (some na recusa).
UPDATE usuario SET desativado_em = now()
 WHERE NOT ativo AND anonimizado_em IS NULL AND cadastro_pendente_desde IS NULL;
