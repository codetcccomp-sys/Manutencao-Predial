import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';

vi.mock('../src/api/client', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const usuarioAtual = { valor: { id: 1, nome: 'Ana', perfil: 'administrador' } };
const atualizarNome = vi.fn();
vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ usuario: usuarioAtual.valor, atualizarNome }),
}));

import api from '../src/api/client';
import Usuarios from '../src/pages/Usuarios';

const PESSOAS = [
  { id: 1, nome: 'Ana', email: 'ana@exemplo.com', perfil: 'administrador', ativo: true },
  { id: 2, nome: 'Bruno', email: 'bruno@exemplo.com', perfil: 'tecnico', ativo: true },
  { id: 3, nome: 'Célia', email: 'celia@exemplo.com', perfil: 'gestor', ativo: true },
];

function montar(pessoas = PESSOAS) {
  api.get.mockResolvedValue({ data: { usuarios: pessoas } });
  api.patch.mockResolvedValue({ data: {} });
  return render(
    <MemoryRouter>
      <Usuarios />
    </MemoryRouter>
  );
}

/**
 * O seletor de perfil e a tabela que o desenha duas vezes.
 *
 * `Tabela` renderiza a MESMA coluna em duas formas — linha de tabela para o
 * monitor, bloco para o celular — e esconde uma das duas por CSS. As duas
 * ficam no documento: é assim de propósito, e um teste de ponta a ponta
 * afirma isso.
 *
 * A consequência passa despercebida: qualquer `id` dentro de uma coluna
 * aparece duas vezes. Era o caso aqui, com `<label htmlFor="perfil-2">` e
 * `<select id="perfil-2">`. O `htmlFor` casa sempre com a PRIMEIRA ocorrência
 * — a escondida —, então no celular o seletor visível ficava sem nome
 * acessível nenhum: um leitor de tela anunciava "caixa de seleção" e mais
 * nada, numa tela onde há uma por pessoa.
 */
describe('Seletor de perfil na tabela de usuários', () => {
  it('cada seletor se identifica pela pessoa, nas duas formas da tabela', async () => {
    montar();
    // findAllBy, e não findBy: a Tabela desenha cada linha duas vezes.
    await screen.findAllByText('Bruno');

    // Duas formas na árvore: a de tabela e a de blocos. Ambas precisam ter
    // nome, porque qual delas está visível depende da largura da tela.
    const seletores = screen.getAllByRole('combobox', { name: 'Perfil de Bruno' });
    expect(seletores).toHaveLength(2);
    for (const s of seletores) expect(s).toHaveValue('tecnico');
  });

  it('não deixa id repetido no documento', async () => {
    const { container } = montar();
    // findAllBy, e não findBy: a Tabela desenha cada linha duas vezes.
    await screen.findAllByText('Bruno');

    // Guarda geral: `id` repetido quebra `htmlFor`, `aria-labelledby` e
    // `aria-describedby` em silêncio — todos resolvem para a primeira
    // ocorrência. Numa tabela que desenha tudo duas vezes, é fácil reintroduzir.
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id);
    const repetidos = ids.filter((id, i) => ids.indexOf(id) !== i);

    expect(repetidos, `ids repetidos: ${[...new Set(repetidos)].join(', ')}`).toEqual([]);
  });

  it('o seletor da própria conta fica travado', async () => {
    montar();
    await screen.findAllByText(/Ana/);

    // Rebaixar a si mesmo é o caminho mais curto para ficar sem administrador.
    // O servidor recusa; a tela não deve nem oferecer.
    for (const s of screen.getAllByRole('combobox', { name: 'Perfil de Ana' })) {
      expect(s).toBeDisabled();
    }
  });
});

/**
 * Anonimização pela tela (LGPD, docs/lgpd.md §5).
 *
 * A rota existia e a tela não sabia dela. Pior: a conta anonimizada aparecia
 * como um "Desligado" qualquer, com o botão "Reativar" — que falhava sempre,
 * porque conta anonimizada não volta.
 */
describe('Anonimização na tela de usuários', () => {
  const ANONIMA = {
    id: 4,
    nome: 'Usuário removido',
    email: 'removido-4@anonimizado.invalid',
    perfil: 'solicitante',
    ativo: false,
    anonimizado_em: '2026-09-23T10:00:00Z',
  };

  function montarCom(pessoas) {
    api.get.mockResolvedValue({ data: { usuarios: pessoas } });
    api.post.mockResolvedValue({ data: {} });
    return render(
      <MemoryRouter>
        <Usuarios />
      </MemoryRouter>
    );
  }

  it('conta anonimizada não oferece "Reativar" nem troca de perfil', async () => {
    montarCom([...PESSOAS, ANONIMA]);
    const linhas = await screen.findAllByText('Anonimizado');
    expect(linhas.length).toBeGreaterThan(0);

    // Duas formas da tabela, nenhuma com o botão que falha sempre.
    expect(screen.queryAllByRole('button', { name: 'Reativar' })).toHaveLength(0);
    for (const s of screen.getAllByRole('combobox', { name: 'Perfil de Usuário removido' })) {
      expect(s).toBeDisabled();
    }
  });

  it('recusa do servidor ao desligar técnico com chamado aparece na tela, com o motivo', async () => {
    const { fireEvent } = await import('@testing-library/react');
    montarCom(PESSOAS);
    api.patch.mockRejectedValueOnce({
      response: {
        data: {
          erro: {
            codigo: 'CHAMADOS_EM_ABERTO',
            mensagem:
              'Esta pessoa tem 2 chamados em aberto. Reatribua antes de desativar, para nenhum ficar parado sem responsável.',
          },
        },
      },
    });
    await screen.findAllByText('Bruno');

    // Bruno é o segundo da lista; os "Desligar" vêm em ordem, um por forma da tabela.
    fireEvent.click(screen.getAllByRole('button', { name: 'Desligar' })[1]);

    // A mensagem do servidor, e não um "não foi possível" genérico: quem lê
    // precisa saber o que fazer — reatribuir —, não só que falhou.
    expect(await screen.findByText(/Reatribua antes de desativar/)).toBeInTheDocument();
    expect(api.patch).toHaveBeenCalledWith('/usuarios/2', { ativo: false });
  });

  it('anonimizar pede confirmação antes e só então chama a API', async () => {
    const { fireEvent } = await import('@testing-library/react');
    montarCom(PESSOAS);
    await screen.findAllByText('Bruno');

    // Um botão por forma da tabela; qualquer um serve.
    const botoes = screen.getAllByRole('button', { name: 'Anonimizar' });
    fireEvent.click(botoes[0]);

    // Nada foi enviado só por clicar: a ação não tem volta.
    expect(api.post).not.toHaveBeenCalled();
    const dialogo = await screen.findByRole('dialog');
    expect(dialogo.textContent).toMatch(/Não dá para desfazer/);

    // O "Anonimizar" de DENTRO do diálogo é o que confirma; os da tabela só
    // abrem a pergunta.
    const { within } = await import('@testing-library/react');
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Anonimizar' }));

    await vi.waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post.mock.calls[0][0]).toMatch(/^\/usuarios\/\d+\/anonimizar$/);
  });

  it('ninguém recebe o botão de anonimizar a si mesmo', async () => {
    montarCom(PESSOAS);
    await screen.findAllByText('Bruno');
    // Ana (id 1) é quem está logada. São três pessoas e duas formas da
    // tabela: a própria conta fica sem o botão, então sobram quatro.
    expect(screen.getAllByRole('button', { name: 'Anonimizar' })).toHaveLength(4);
  });
});

describe('Lista longa de contas', () => {
  const MUITAS = Array.from({ length: 60 }, (_, i) => ({
    id: i + 10, nome: `Pessoa ${i + 1}`, email: `pessoa${i + 1}@exemplo.com`, perfil: 'solicitante', ativo: true,
  }));
  // A tabela desenha cada linha duas vezes (monitor e celular): um seletor de perfil por forma.
  const linhasDesenhadas = () => screen.queryAllByRole('combobox', { name: /^Perfil de Pessoa/ }).length / 2;

  it('desenha só as primeiras 25 e libera o resto sob demanda', async () => {
    const usuario = userEvent.setup();
    montar(MUITAS);
    await screen.findByText('Mostrando 25 de 60 contas.');
    expect(linhasDesenhadas()).toBe(25);

    await usuario.click(screen.getByRole('button', { name: 'Mostrar mais 25' }));
    expect(linhasDesenhadas()).toBe(50);

    await usuario.click(screen.getByRole('button', { name: 'Mostrar mais 10' }));
    expect(linhasDesenhadas()).toBe(60);
    expect(screen.queryByRole('button', { name: /Mostrar mais/ })).toBeNull();
  });

  it('o filtro por nome ou e-mail alcança contas que ainda não foram desenhadas', async () => {
    const usuario = userEvent.setup();
    montar(MUITAS);
    await screen.findByText('Mostrando 25 de 60 contas.');

    await usuario.type(screen.getByRole('searchbox', { name: 'Filtrar usuários por nome ou e-mail' }), 'pessoa59@');

    expect(linhasDesenhadas()).toBe(1);
    expect(screen.queryByRole('button', { name: /Mostrar mais/ })).toBeNull();
  });

  it('filtro sem resultado diz isso, em vez de "nenhum usuário cadastrado"', async () => {
    const usuario = userEvent.setup();
    montar(MUITAS);
    await screen.findByText('Mostrando 25 de 60 contas.');

    await usuario.type(screen.getByRole('searchbox', { name: 'Filtrar usuários por nome ou e-mail' }), 'zzzz');

    expect(screen.getByText('Nenhuma conta corresponde ao filtro.')).toBeInTheDocument();
  });

  it('com poucas contas não há filtro nem botão', async () => {
    montar();
    await screen.findAllByText('Bruno');

    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /Mostrar mais/ })).toBeNull();
  });
});


// RF03: o limite de anexos é definido pela administração, na mesma tela das
// outras chaves que só ela muda.
describe('Limite de anexos na tela de Usuários', () => {
  it('a administração encontra o campo com o limite em vigor', async () => {
    api.get.mockImplementation(async (caminho) =>
      caminho === '/configuracoes'
        ? { data: { configuracoes: { anexos_por_chamado: 12, cadastro_exige_aprovacao: false, exigir_2fa_gestao: false } } }
        : { data: { usuarios: PESSOAS } }
    );
    render(
      <MemoryRouter>
        <Usuarios />
      </MemoryRouter>
    );

    expect(await screen.findByRole('spinbutton', { name: 'Limite de anexos por chamado' })).toHaveValue(12);
    expect(screen.getByRole('heading', { name: 'Anexos por chamado' })).toBeInTheDocument();
  });
});

describe('Trocar o nome de uma conta (administração)', () => {
  it('abre com o nome atual, salva o novo e avisa', async () => {
    const usuario = userEvent.setup();
    montar();
    api.patch.mockResolvedValueOnce({ data: { usuario: { ...PESSOAS[1], nome: 'Bruno Lima' } } });

    await usuario.click((await screen.findAllByRole('button', { name: 'Trocar o nome de Bruno' }))[0]);
    const janela = screen.getByRole('dialog');
    const campo = within(janela).getByLabelText(/^Nome/);
    expect(campo).toHaveValue('Bruno');
    await usuario.clear(campo);
    await usuario.type(campo, 'Bruno Lima');
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));

    expect(api.patch).toHaveBeenCalledWith('/usuarios/2', { nome: 'Bruno Lima' });
    expect(await screen.findByText('Bruno agora aparece como Bruno Lima.')).toBeInTheDocument();
    expect(atualizarNome).not.toHaveBeenCalled();
  });

  it('ao trocar o próprio nome, o cabeçalho acompanha', async () => {
    const usuario = userEvent.setup();
    montar();
    api.patch.mockResolvedValueOnce({ data: { usuario: { ...PESSOAS[0], nome: 'Ana Paula' } } });

    await usuario.click((await screen.findAllByRole('button', { name: 'Trocar o nome de Ana' }))[0]);
    const janela = screen.getByRole('dialog');
    const campo = within(janela).getByLabelText(/^Nome/);
    await usuario.clear(campo);
    await usuario.type(campo, 'Ana Paula');
    await usuario.click(within(janela).getByRole('button', { name: 'Salvar' }));

    expect(await screen.findByText('Ana agora aparece como Ana Paula.')).toBeInTheDocument();
    expect(atualizarNome).toHaveBeenCalledWith('Ana Paula');
  });
});
