import { useEffect, useState } from 'react';
import api from '../api/client';
import Aviso from './ui/Aviso';
import Cartao from './ui/Cartao';
import Confirmacao from './ui/Confirmacao';

const plural = (n, singular, pluralizado) => `${n} ${n === 1 ? singular : pluralizado}`;

/**
 * Prazos de guarda (docs/lgpd.md §2): a chave que deixa o sistema descartar chamados encerrados há
 * 5 anos e anonimizar contas desligadas há 2. Só a administração vê e muda.
 *
 * Ligar pede confirmação, e o texto diz quanto sairia hoje: o descarte não tem volta, e a decisão
 * é de quem responde pelos dados. Desligar é imediato, porque só interrompe.
 */
function PrazosDeGuarda() {
  const [estado, setEstado] = useState(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [confirmando, setConfirmando] = useState(false);
  const [gravando, setGravando] = useState(false);

  useEffect(() => {
    api
      .get('/operacao/retencao')
      .then(({ data }) => {
        if (!data?.vencidos) throw new Error('resposta sem a contagem');
        setEstado(data);
      })
      .catch(() => setErro('Não foi possível carregar os prazos de guarda.'));
  }, []);

  async function mudar(valor) {
    setErro('');
    setAviso('');
    setGravando(true);
    try {
      const { data } = await api.patch('/configuracoes', { retencao_automatica: valor });
      setEstado((atual) => ({ ...atual, ligada: data.configuracoes.retencao_automatica }));
      setAviso(
        valor
          ? 'Prazos de guarda ligados. A próxima passagem diária aplica o que venceu.'
          : 'Prazos de guarda desligados. Nada mais é apagado até ligar de novo.'
      );
      setConfirmando(false);
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível mudar a configuração.');
      setConfirmando(false);
    } finally {
      setGravando(false);
    }
  }

  if (!estado) {
    return erro ? <Aviso tipo="erro">{erro}</Aviso> : null;
  }

  const { chamados, contas } = estado.vencidos;
  const hoje =
    contas === null
      ? `Hoje: ${plural(chamados, 'chamado venceu', 'chamados venceram')}. As contas só passam a contar depois da migração 034.`
      : `Hoje: ${plural(chamados, 'chamado venceu', 'chamados venceram')} e ${plural(contas, 'conta venceu', 'contas venceram')}.`;

  return (
    <Cartao titulo="Prazos de guarda (LGPD)">
      <div className="grid gap-3 text-sm">
        {erro && <Aviso tipo="erro">{erro}</Aviso>}
        {aviso && <Aviso tipo="sucesso">{aviso}</Aviso>}
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={estado.ligada}
            disabled={gravando}
            onChange={(e) => (e.target.checked ? setConfirmando(true) : mudar(false))}
          />
          <span>
            Apagar chamados encerrados há mais de {estado.anos_chamado} anos e anonimizar contas desligadas há
            mais de {estado.anos_conta}
            <span className="block text-xs text-tinta-2">{hoje}</span>
          </span>
        </label>
      </div>

      <Confirmacao
        aberto={confirmando}
        titulo="Ligar os prazos de guarda?"
        rotuloConfirmar="Ligar"
        carregando={gravando}
        onConfirmar={() => mudar(true)}
        onCancelar={() => setConfirmando(false)}
      >
        Uma vez por dia, o sistema apaga os chamados encerrados há mais de {estado.anos_chamado} anos (com
        histórico, comentários, fotos e avaliação) e anonimiza as contas desligadas há mais de{' '}
        {estado.anos_conta}. {hoje} Não há como desfazer.
      </Confirmacao>
    </Cartao>
  );
}

export default PrazosDeGuarda;
