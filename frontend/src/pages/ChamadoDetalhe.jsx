import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import Aviso from '../components/ui/Aviso';
import Confirmacao from '../components/ui/Confirmacao';
import LinkVoltar from '../components/ui/LinkVoltar';
import RegistroIndisponivel, { causaDaFalha } from '../components/ui/RegistroIndisponivel';
import MateriaisDoChamado from '../components/chamados/MateriaisDoChamado';
import CabecalhoDoChamado from '../components/chamados/CabecalhoDoChamado';
import RegistroDoAtendimento from '../components/chamados/RegistroDoAtendimento';
import PriorizacaoDoChamado from '../components/chamados/PriorizacaoDoChamado';
import ReaberturaDoChamado from '../components/chamados/ReaberturaDoChamado';
import AtribuicaoDoChamado from '../components/chamados/AtribuicaoDoChamado';
import ExecucaoDoChamado from '../components/chamados/ExecucaoDoChamado';
import MudancaDeEstado from '../components/chamados/MudancaDeEstado';
import { AvaliacaoDoSolicitante, FormularioDeAvaliacao } from '../components/chamados/AvaliacaoDoChamado';
import AnexosDoChamado from '../components/chamados/AnexosDoChamado';
import ComentariosDoChamado from '../components/chamados/ComentariosDoChamado';
import HistoricoDoChamado from '../components/chamados/HistoricoDoChamado';

const PROXIMOS_ESTADOS = {
  aberto: ['em_triagem', 'cancelado'],
  em_triagem: ['atribuido', 'cancelado'],
  atribuido: ['em_andamento', 'cancelado'],
  em_andamento: ['aguardando_material', 'concluido', 'cancelado'],
  aguardando_material: ['em_andamento', 'cancelado'],
  concluido: [],
  cancelado: [],
};

/**
 * A tela do chamado. Chegou a 1.376 linhas com todas as seções juntas; cada seção mora agora em
 * `components/chamados/` com o próprio estado (14/12/2026), e esta página guarda só o chamado,
 * as mensagens, a confirmação de ação destrutiva e quem pode o quê. Fica no arquivo principal (não
 * sob demanda) porque o técnico a lê sem conexão.
 */
function ChamadoDetalhe() {
  const { id } = useParams();
  const { usuario } = useAuth();
  const [chamado, setChamado] = useState(null);
  const [erro, setErro] = useState('');
  // Por que o chamado não abriu (404, 403, sem rede, falha): decide o que a tela diz e oferece.
  const [falhaDeCarga, setFalhaDeCarga] = useState(null);
  // A confirmação do que deu certo (item 11 do levantamento de usabilidade): sem ela, quem
  // conclui ou atribui só via a tela recarregar, sem saber se o clique valeu. Vem
  // também de quem abriu o chamado, que chega aqui logo depois de "Abrir chamado".
  const local = useLocation();
  const navegar = useNavigate();
  const [aviso, setAviso] = useState(local.state?.aviso ?? '');
  const [confirmacao, setConfirmacao] = useState(null);
  const [confirmando, setConfirmando] = useState(false);

  const podeGerenciar = ['administrador', 'gestor'].includes(usuario.perfil);

  // Uma ação nova apaga o resultado da anterior, de erro ou de sucesso: os dois
  // juntos na tela contariam duas histórias.
  function iniciarAcao() {
    setErro('');
    setAviso('');
  }

  // A confirmação que veio na navegação (abrir chamado) some do histórico depois
  // de lida: recarregar a página não deve repeti-la.
  useEffect(() => {
    if (local.state?.aviso) navegar(local.pathname + local.search, { replace: true, state: null });
    // Só na chegada: o estado some na própria navegação.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const carregar = useCallback(() => {
    // Devolve a promessa: quem tenta de novo precisa saber se o chamado carregou.
    return api
      .get(`/chamados/${id}`)
      .then(({ data }) => {
        setChamado(data.chamado);
      })
      .then(() => true)
      .catch((err) => {
        setFalhaDeCarga(causaDaFalha(err));
        setErro('Não foi possível carregar o chamado.');
        // Devolve false em vez de rejeitar: `carregar` é chamado solto depois
        // de cada ação da tela, e uma rejeição ali viraria erro não tratado.
        return false;
      });
  }, [id]);

  // Anexos e comentários só depois do chamado, e não em paralelo: as seções deles montam quando o
  // chamado já está na tela. Quem não pode ler o chamado também não pode ler o resto, e as três
  // chamadas falhavam juntas; a última a responder deixava na tela "não foi possível carregar os
  // anexos", uma explicação errada para um acesso negado.
  useEffect(() => {
    carregar();
  }, [carregar]);

  // "Tentar de novo" da tela de chamado que não abriu: volta ao "Carregando..."
  // (senão o botão parece não ter feito nada enquanto a rede não responde) e
  // refaz a abertura inteira; anexos e comentários vêm quando o chamado chegar.
  function abrirDeNovo() {
    setFalhaDeCarga(null);
    setErro('');
    carregar();
  }

  // A ação destrutiva pendente de confirmação. `null` quando não há diálogo.
  async function confirmar() {
    setConfirmando(true);
    try {
      await confirmacao.executar();
      setConfirmacao(null);
    } finally {
      setConfirmando(false);
    }
  }

  if (!chamado) {
    return falhaDeCarga ? (
      <RegistroIndisponivel
        oQue="chamado"
        causa={falhaDeCarga}
        aoTentarDeNovo={abrirDeNovo}
        rotuloVoltar="Voltar à lista de chamados"
      />
    ) : (
      <p className="text-tinta-2 text-sm">Carregando...</p>
    );
  }

  // `pode_assumir`: o chamado foi atribuído só à equipe do técnico (RN06) e ele
  // pode começá-lo. Quem decide é o servidor; a tela só mostra o botão.
  const podeMudarEstado = podeGerenciar || chamado.tecnico_id === usuario.id || chamado.pode_assumir === true;
  // RN05: cancelar é da gestão. O técnico vê só os passos do próprio
  // trabalho; o servidor recusa o resto de qualquer jeito, e oferecer o botão
  // seria convidar a um 403.
  const proximosEstados = (PROXIMOS_ESTADOS[chamado.estado] || []).filter(
    (estado) => podeGerenciar || estado !== 'cancelado'
  );
  const podeAvaliar = usuario.perfil === 'solicitante' && chamado.estado === 'concluido';

  // Estados em que o chamado já tem responsável: distribuir de novo é
  // reatribuição, que a RF05 manda justificar.
  const ehReatribuicao = ['atribuido', 'em_andamento', 'aguardando_material'].includes(chamado.estado);
  const podeDistribuir = podeGerenciar && (chamado.estado === 'em_triagem' || ehReatribuicao);

  // RN09: a janela de 48 horas é conferida no servidor; aqui ela apenas
  // decide se vale mostrar o formulário, para não oferecer uma ação que já
  // seria recusada.
  const horasDesdeConclusao = chamado.data_conclusao
    ? (Date.now() - new Date(chamado.data_conclusao).getTime()) / 3_600_000
    : null;
  // RN03: o solicitante corrige o que escreveu enquanto o chamado não saiu da
  // triagem; depois disso o texto já orientou a distribuição, e mudá-lo é ação
  // da gestão. O servidor confere de novo — aqui é só para não oferecer um
  // botão que seria recusado.
  const encerrado = ['concluido', 'cancelado'].includes(chamado.estado);
  const podeEditar =
    !encerrado &&
    (podeGerenciar ||
      (chamado.solicitante_id === usuario.id &&
        ['aberto', 'em_triagem'].includes(chamado.estado)));

  // RN05 e RN09: o solicitante reabre em até 48 horas; a gestão, também depois
  // delas, com justificativa. O servidor confere de novo.
  const foraDaJanelaDeReabertura = horasDesdeConclusao !== null && horasDesdeConclusao > 48;
  const podeReabrir =
    chamado.estado === 'concluido' &&
    horasDesdeConclusao !== null &&
    (podeGerenciar || (chamado.solicitante_id === usuario.id && !foraDaJanelaDeReabertura));

  const acoes = { iniciarAcao, setAviso, setErro, carregar };

  return (
    <div className="grid gap-6">
      <LinkVoltar>Voltar à lista de chamados</LinkVoltar>

      {erro && <Aviso tipo="erro">{erro}</Aviso>}
      {aviso && <Aviso tipo="sucesso">{aviso}</Aviso>}

      <CabecalhoDoChamado
        key={`cabecalho-${chamado.id}`}
        chamado={chamado}
        usuario={usuario}
        podeGerenciar={podeGerenciar}
        podeEditar={podeEditar}
        {...acoes}
      />

      {/* Chamado encerrado vira registro: o que foi apurado e feito precisa
          continuar visível para quem consultar o histórico depois. */}
      {(chamado.diagnostico || chamado.servico_realizado) && (
        <RegistroDoAtendimento chamado={chamado} />
      )}

      <MateriaisDoChamado
        key={chamado.id}
        chamadoId={chamado.id}
        podeLancar={!encerrado && (podeGerenciar || chamado.tecnico_id === usuario.id)}
        ehGestao={podeGerenciar}
        aoRegistrar={carregar}
      />

      {podeGerenciar && !['concluido', 'cancelado'].includes(chamado.estado) && (
        <PriorizacaoDoChamado key={`priorizacao-${chamado.id}`} chamado={chamado} podeGerenciar={podeGerenciar} {...acoes} />
      )}

      {podeReabrir && (
        <ReaberturaDoChamado
          key={`reabertura-${chamado.id}`}
          chamado={chamado}
          foraDaJanelaDeReabertura={foraDaJanelaDeReabertura}
          {...acoes}
        />
      )}

      {podeDistribuir && (
        <AtribuicaoDoChamado
          key={`atribuicao-${chamado.id}`}
          chamado={chamado}
          podeGerenciar={podeGerenciar}
          ehReatribuicao={ehReatribuicao}
          {...acoes}
        />
      )}

      {podeMudarEstado && !['concluido', 'cancelado'].includes(chamado.estado) && (
        <ExecucaoDoChamado key={`execucao-${chamado.id}`} chamado={chamado} {...acoes} />
      )}

      {podeMudarEstado && proximosEstados.length > 0 && (
        <MudancaDeEstado
          key={`estado-${chamado.id}`}
          chamado={chamado}
          proximosEstados={proximosEstados}
          setConfirmacao={setConfirmacao}
          {...acoes}
        />
      )}

      {/* RF09: avaliar é confirmar a solução. Quem discorda da conclusão reabre, e a
          tela diz isso antes do botão, para a nota não virar o lugar da reclamação. */}
      {podeAvaliar && (
        <FormularioDeAvaliacao key={`avaliacao-${chamado.id}`} chamado={chamado} {...acoes} />
      )}

      {!podeAvaliar && chamado.avaliacao && <AvaliacaoDoSolicitante avaliacao={chamado.avaliacao} />}

      <AnexosDoChamado
        key={`anexos-${chamado.id}`}
        chamado={chamado}
        usuario={usuario}
        podeGerenciar={podeGerenciar}
        setConfirmacao={setConfirmacao}
        {...acoes}
      />

      <ComentariosDoChamado
        key={`comentarios-${chamado.id}`}
        chamado={chamado}
        usuario={usuario}
        encerrado={encerrado}
        {...acoes}
      />

      <HistoricoDoChamado historico={chamado.historico} />

      <Confirmacao
        aberto={confirmacao !== null}
        titulo={confirmacao?.titulo}
        rotuloConfirmar={confirmacao?.rotulo}
        carregando={confirmando}
        onConfirmar={confirmar}
        onCancelar={() => setConfirmacao(null)}
      >
        {confirmacao?.descricao}
      </Confirmacao>
    </div>
  );
}

export default ChamadoDetalhe;
