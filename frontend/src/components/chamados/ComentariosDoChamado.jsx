import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client';
import { registrarAcao } from '../../monitoramento';

/**
 * A conversa do chamado. Como os anexos, só monta depois que o chamado abriu.
 */
function ComentariosDoChamado({ chamado, usuario, encerrado, iniciarAcao, setAviso, setErro }) {
  const id = chamado.id;
  const [comentarios, setComentarios] = useState([]);
  const [novoComentario, setNovoComentario] = useState('');
  const [enviandoComentario, setEnviandoComentario] = useState(false);

  const carregarComentarios = useCallback(() => {
    api
      .get(`/chamados/${id}/comentarios`)
      .then(({ data }) => setComentarios(data.comentarios))
      .catch(() => setErro('Não foi possível carregar os comentários.'));
  }, [id]);

  useEffect(() => {
    carregarComentarios();
  }, [carregarComentarios]);

  async function comentar(e) {
    e.preventDefault();
    iniciarAcao();
    setEnviandoComentario(true);
    try {
      const { data } = await api.post(`/chamados/${id}/comentarios`, {
        texto: novoComentario.trim(),
      });
      // Acrescenta o que voltou do servidor em vez de recarregar a lista: o
      // servidor é quem define id, data e autor, e recarregar perderia o
      // texto se a rede falhasse no meio.
      setComentarios((atuais) => [...atuais, data.comentario]);
      setNovoComentario('');
      setAviso('Comentário enviado.');
      registrarAcao('comentario_enviado');
    } catch (err) {
      setErro(err.response?.data?.erro?.mensagem || 'Não foi possível enviar o comentário.');
    } finally {
      setEnviandoComentario(false);
    }
  }

  return (
    <div className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-4">
      <div>
        <h2 className="font-medium text-navy">Comentários</h2>
        <p className="text-xs text-tinta-2">
          {encerrado
            ? 'O chamado está encerrado: a conversa fica registrada, mas não recebe novos comentários.'
            : 'É por aqui que se acrescenta informação sem mexer no que já orientou a triagem. Quem participa do chamado é avisado.'}
        </p>
      </div>

      {comentarios.length === 0 ? (
        <p className="text-sm text-tinta-2">Nenhum comentário ainda.</p>
      ) : (
        <ul className="grid gap-3">
          {comentarios.map((c) => (
            <li
              key={c.id}
              className={`border rounded px-3 py-2 ${
                c.usuario_id === usuario.id ? 'bg-fundo' : ''
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs mb-1">
                <span className="font-medium text-navy">
                  {c.usuario_nome}
                  <span className="text-tinta-2 font-normal"> ({c.usuario_perfil})</span>
                </span>
                <span className="text-tinta-2">{new Date(c.data).toLocaleString('pt-BR')}</span>
              </div>
              <p className="text-sm text-gray-800 whitespace-pre-line">{c.texto}</p>
            </li>
          ))}
        </ul>
      )}

      {!encerrado && (
        <form onSubmit={comentar} className="grid gap-2">
          <label className="grid gap-1 text-sm">
            <span className="sr-only">Novo comentário</span>
            <textarea
              required
              minLength={2}
              maxLength={4000}
              rows={3}
              value={novoComentario}
              onChange={(e) => setNovoComentario(e.target.value)}
              placeholder="Escreva um comentário"
              className="w-full min-w-0 rounded-sm border border-borda-forte bg-superficie px-3 py-2 text-sm"
            />
          </label>
          <button
            disabled={enviandoComentario || !novoComentario.trim()}
            className="bg-navy text-white rounded-sm py-2 px-6 text-sm font-medium hover:bg-navy-2 disabled:opacity-50 justify-self-start"
          >
            {enviandoComentario ? 'Enviando...' : 'Comentar'}
          </button>
        </form>
      )}
    </div>
  );
}

export default ComentariosDoChamado;
