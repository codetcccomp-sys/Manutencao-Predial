import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import AlertaDeCriticos from './AlertaDeCriticos';
import AvisoDeConexao from './AvisoDeConexao';
import FaixaDeDemonstracao from './FaixaDeDemonstracao';
import { useAuth } from '../context/AuthContext';
import Avisos from './Avisos';
import LimiteDeErro from './LimiteDeErro';
import Marca from './ui/Marca';
import Rodape from './Rodape';
import { rotuloPerfil } from '../dominio/rotulos';

/**
 * Invólucro das telas autenticadas.
 *
 * Sobre não haver barra lateral: são quatro destinos. Uma sidebar cobraria uns
 * 240px permanentes de largura para listar quatro links — o contrário do que
 * um sistema de dados operacionais precisa. Barra superior é a forma certa
 * nesta escala; se um dia a navegação passar de sete ou oito itens, aí sim a
 * conversa muda.
 */

const LINK_BASE =
  'text-sm font-medium shrink-0 rounded-sm px-2 py-1 transition-colors hover:bg-navy-2';

// `aria-current="page"` não é enfeite: é o que faz um leitor de tela anunciar
// "página atual" no item ativo. O sublinhado é o mesmo sinal para quem enxerga.
const LINK_ATIVO = 'bg-navy-2 underline underline-offset-4';

function ItemDeMenu({ para, children }) {
  return (
    <NavLink
      to={para}
      end
      className={({ isActive }) =>
        `${LINK_BASE} ${isActive ? LINK_ATIVO : 'text-tinta-clara'}`
      }
    >
      {children}
    </NavLink>
  );
}

function Layout() {
  const localizacao = useLocation();
  const { usuario, logout } = useAuth();
  // Enquanto a verificação exigida não é ligada, o menu levaria a telas que a
  // API recusa: só fica Minha conta (RotaProtegida).
  const restrito = Boolean(usuario?.dois_fatores_pendente);
  const podeVerRelatorios = ['administrador', 'gestor'].includes(usuario?.perfil) && !restrito;
  const ehAdministrador = usuario?.perfil === 'administrador' && !restrito;
  // Quem pode abrir chamado (a API recusa o técnico). Na tela inicial, que já traz o
  // botão no alto, e no próprio formulário, o do cabeçalho seria o mesmo duas vezes.
  const podeAbrirChamado = ['solicitante', 'gestor', 'administrador'].includes(usuario?.perfil) && !restrito;
  const mostraNovoChamado =
    podeAbrirChamado && !['/', '/chamados/novo'].includes(localizacao.pathname);

  return (
    <div className="min-h-screen bg-fundo">
      {/*
        Primeiro elemento focável da página, invisível até receber foco. Sem
        ele, quem navega por teclado percorre os cinco links do cabeçalho em
        toda troca de tela antes de chegar ao conteúdo.
      */}
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-sm focus:bg-superficie focus:px-4 focus:py-2 focus:font-medium focus:text-navy focus:shadow-md"
      >
        Pular para o conteúdo
      </a>

      {/* Em telas estreitas o título e a identificação do usuário disputavam a
          mesma linha: o título quebrava em três linhas e espremia o botão Sair.
          Abaixo de sm eles viram duas linhas; a partir de sm voltam lado a lado. */}
      {/* Fora do papel: a tela de etiquetas imprime só as etiquetas. */}
      <header className="bg-navy text-white print:hidden">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          {/* flex-wrap nos dois níveis: os itens de menu ganharam preenchimento
              próprio para virar alvo tocável, e três deles mais o título não
              cabem nos 393px de um celular. Sem a quebra, o último link sai
              pela direita — e `shrink-0` neles impede que encolham para
              caber, de propósito: link espremido a ponto de cortar a palavra
              é pior que link na linha de baixo. */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            <Link to="/" className="mr-2 rounded-sm px-1 shrink-0">
              <Marca invertido />
            </Link>

            <nav
              aria-label="Seções do sistema"
              className="flex flex-wrap items-center gap-1 min-w-0"
            >
              {podeVerRelatorios && <ItemDeMenu para="/relatorios">Relatórios</ItemDeMenu>}
              {podeVerRelatorios && <ItemDeMenu para="/preventiva">Preventiva</ItemDeMenu>}
              {podeVerRelatorios && <ItemDeMenu para="/cadastros">Cadastros</ItemDeMenu>}
              {ehAdministrador && <ItemDeMenu para="/usuarios">Usuários</ItemDeMenu>}
            </nav>

            {/* A ação principal do sistema fica à vista em qualquer tela, e não só na
                inicial. Branco sobre o azul do cabeçalho (11,6:1). */}
            {mostraNovoChamado && (
              <Link
                to="/chamados/novo"
                className="alvo-toque shrink-0 rounded-sm bg-white px-3 py-1 text-sm font-medium text-navy hover:bg-fundo"
              >
                + Novo chamado
              </Link>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 text-sm sm:justify-end">
            {/* O truncamento fica no <span> de dentro, e não no link: o link
                precisa de espaço para o alvo de toque (alvo-toque desenha uma
                área maior por ::after, que o overflow do próprio link cortaria),
                e o py-1 o leva de 20px a 28px de altura (WCAG 2.5.8, mínimo 24). */}
            <Link to="/conta" className="alvo-toque min-w-0 rounded-sm py-1 hover:underline" title="Minha conta">
              <span className="block truncate">
                {usuario?.nome} <span className="text-tinta-clara">({rotuloPerfil(usuario?.perfil)})</span>
              </span>
            </Link>
            {/* O sino chama uma rota que a API recusa enquanto a verificação exigida
                não está ligada: ficaria um controle morto, com painel vazio, e
                uma requisição recusada a cada minuto. */}
            {!restrito && <Avisos />}
            <button
              onClick={logout}
              className="bg-navy-2 rounded-sm px-3 py-1 shrink-0 hover:opacity-90"
            >
              Sair
            </button>
          </div>
        </div>
      </header>

      <FaixaDeDemonstracao />

      <AvisoDeConexao />

      {/* Só quem distribui: os outros perfis não podem agir sobre chamado sem
          técnico, e a API de listagem de quem executa nem o devolveria. Fora
          do estado restrito, em que a API recusa tudo menos Minha conta. */}
      {podeVerRelatorios && <AlertaDeCriticos />}

      {/*
        A largura saiu de 896px para 1280px.
        Num monitor de 1920px o sistema ocupava menos da metade da tela
        enquanto as tabelas de relatório rolavam na horizontal dentro de um
        container apertado. Formulários continuam estreitos por conta própria
        — medida de leitura confortável é outra coisa que largura de tabela.
      */}
      <main id="conteudo" className="max-w-7xl mx-auto px-4 py-8">
        {/* A chave é o caminho: cada tela nova remonta o envoltório e a entrada
            (de desfocado para nítido) roda de novo. Trocar só os filtros da
            mesma tela não muda o caminho, então não pisca. */}
        <div key={localizacao.pathname} className="animate-pagina-in">
          {/* As telas de gestão vêm sob demanda (telaSobDemanda): o cabeçalho e o
              menu ficam de pé enquanto o pedaço chega, e se ele não chegar o
              LimiteDeErro diz o que fazer em vez de deixar a página em branco. */}
          <LimiteDeErro>
            <Suspense
              fallback={
                <p role="status" className="text-sm text-tinta-2">
                  Carregando...
                </p>
              }
            >
              <Outlet />
            </Suspense>
          </LimiteDeErro>
        </div>
      </main>

      <Rodape />
    </div>
  );
}

export default Layout;
