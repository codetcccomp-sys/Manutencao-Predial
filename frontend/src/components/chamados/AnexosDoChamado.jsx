import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client';
import { registrarAcao } from '../../monitoramento';
import { LIMITE_BYTES, formatarTamanho, prepararAnexo } from '../../dominio/prepararAnexo';

/**
 * Fotos e PDFs do chamado. Só monta depois que o chamado abriu: quem não pode lê-lo também não
 * pode ler os anexos, e pedir antes só trazia uma explicação errada para o acesso negado.
 */
function AnexosDoChamado({ chamado, usuario, podeGerenciar, setConfirmacao, iniciarAcao, setAviso, setErro }) {
  const id = chamado.id;
  const [anexos, setAnexos] = useState([]);
  // Quantos anexos o chamado aceita; vem da API, que é quem faz valer o limite.
  const [limiteAnexos, setLimiteAnexos] = useState(null);
  // null, 'preparando' (reduzindo a foto) ou 'enviando'.
  const [enviandoAnexo, setEnviandoAnexo] = useState(null);

  const carregarAnexos = useCallback(() => {
    api
      .get(`/chamados/${id}/anexos`)
      .then(({ data }) => {
        setAnexos(data.anexos);
        setLimiteAnexos(data.limite ?? null);
      })
      .catch(() => setErro('Não foi possível carregar os anexos.'));
  }, [id]);

  useEffect(() => {
    carregarAnexos();
  }, [carregarAnexos]);

  async function enviarAnexo(e) {
    const escolhido = e.target.files?.[0];
    if (!escolhido) return;

    iniciarAcao();
    setEnviandoAnexo('preparando');

    try {
      const arquivo = await prepararAnexo(escolhido);
      // Só chega aqui acima do limite o que não é foto (um PDF grande) ou uma
      // foto que o navegador não conseguiu reduzir. Avisar antes de mandar
      // poupa a espera de um envio que o servidor recusaria de qualquer jeito.
      if (arquivo.size > LIMITE_BYTES) {
        setErro(
          `"${arquivo.name}" tem ${formatarTamanho(arquivo.size)}; o limite é ${formatarTamanho(LIMITE_BYTES)}.`
        );
        return;
      }

      setEnviandoAnexo('enviando');
      const dados = new FormData();
      dados.append('arquivo', arquivo);
      await api.post(`/chamados/${id}/anexos`, dados);
      setAviso('Anexo enviado.');
      registrarAcao('anexo_enviado');
      carregarAnexos();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível enviar o anexo.');
      // Outra pessoa pode ter ocupado a última vaga: a lista na tela está desatualizada.
      if (err.response?.data?.erro?.codigo === 'LIMITE_DE_ANEXOS') carregarAnexos();
    } finally {
      setEnviandoAnexo(null);
      // Limpa o input para que escolher o mesmo arquivo de novo dispare
      // outro onChange.
      e.target.value = '';
    }
  }

  // Busca pelo axios e entrega o blob ao navegador: um erro de permissão vira
  // mensagem na tela, não uma aba com JSON cru.
  async function baixarAnexo(anexo) {
    iniciarAcao();
    try {
      const { data } = await api.get(`/chamados/${id}/anexos/${anexo.id}/conteudo`, {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = anexo.nome_arquivo;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setErro('Não foi possível baixar o anexo.');
    }
  }

  async function removerAnexo(anexoId) {
    iniciarAcao();
    try {
      await api.delete(`/chamados/${id}/anexos/${anexoId}`);
      setAviso('Anexo removido.');
      carregarAnexos();
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível remover o anexo.');
    }
  }

  const anexosNoLimite = limiteAnexos != null && anexos.length >= limiteAnexos;

  return (
    <div className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-3">
      <div>
        <h2 className="font-medium text-navy">Anexos</h2>
        {limiteAnexos != null && (
          <p className="text-xs text-tinta-2">
            {anexos.length} de {limiteAnexos}
          </p>
        )}
      </div>

      {anexos.length === 0 ? (
        <p className="text-sm text-tinta-2">Nenhum anexo neste chamado.</p>
      ) : (
        <ul className="grid gap-2">
          {anexos.map((a) => (
            <li
              key={a.id}
              className="flex items-center justify-between gap-3 border rounded-sm px-3 py-2 text-sm"
            >
              <div className="min-w-0">
                <button
                  onClick={() => baixarAnexo(a)}
                  className="text-navy font-medium hover:underline truncate block max-w-full text-left"
                >
                  {a.nome_arquivo}
                </button>
                <span className="text-xs text-tinta-2">
                  {formatarTamanho(a.tamanho_bytes)} · {a.usuario_nome} ·{' '}
                  {new Date(a.data_upload).toLocaleString('pt-BR')}
                </span>
              </div>
              {(podeGerenciar || a.usuario_id === usuario.id) && (
                <button
                  // O arquivo é apagado, não desativado: não há de onde
                  // trazer de volta uma foto do problema que já foi
                  // resolvido.
                  onClick={() =>
                    setConfirmacao({
                      titulo: 'Remover este anexo?',
                      descricao: `"${a.nome_arquivo}" será apagado do chamado. Não há como recuperá-lo depois.`,
                      rotulo: 'Remover',
                      executar: () => removerAnexo(a.id),
                    })
                  }
                  className="text-xs text-erro hover:underline shrink-0"
                >
                  Remover
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <label className="text-sm">
        <span className="text-tinta-2">
          {enviandoAnexo === 'preparando'
            ? 'Preparando a foto...'
            : enviandoAnexo === 'enviando'
              ? 'Enviando...'
              : anexosNoLimite
                ? `O chamado já tem ${limiteAnexos} anexos, que é o limite. Remova um para enviar outro.`
                : 'Adicionar anexo (foto ou PDF). Fotos grandes são reduzidas antes do envio; PDF até 4 MB.'}
        </span>
        <input
          type="file"
          onChange={enviarAnexo}
          disabled={Boolean(enviandoAnexo) || anexosNoLimite}
          accept="image/jpeg,image/png,image/webp,application/pdf"
          className="mt-1 block w-full text-sm file:mr-3 file:rounded-sm file:border-0 file:bg-navy file:px-3 file:py-2 file:text-white hover:file:bg-navy-2 disabled:opacity-50"
        />
      </label>
    </div>
  );
}

export default AnexosDoChamado;
