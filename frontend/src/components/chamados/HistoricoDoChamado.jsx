import { rotuloEstado } from '../../dominio/rotulos';

function HistoricoDoChamado({ historico }) {
  return (
    <>
      {/*
        O histórico é o painel mais longo da tela e o menos consultado: é
        registro de auditoria, não ferramenta de trabalho. Aberto sempre, ele
        empurrava comentários e anexos — que são de uso diário — para longe do
        alcance, e num celular isso vira muita rolagem.

        <details> nativo em vez de estado em React: o navegador já sabe abrir,
        fechar, receber foco e anunciar "recolhido/expandido" ao leitor de
        tela. Reimplementar isso com um botão e um booleano seria trocar
        comportamento pronto e correto por código para manter.
      */}
      <details className="group bg-superficie rounded-lg border border-borda shadow-sm">
        <summary className="alvo-toque flex cursor-pointer items-center justify-between gap-2 rounded-lg p-6 font-medium text-navy">
          <span>
            Histórico{' '}
            <span className="font-normal text-tinta-2">
              ({historico?.length ?? 0}{' '}
              {historico?.length === 1 ? 'registro' : 'registros'})
            </span>
          </span>
          <span aria-hidden="true" className="text-tinta-2 group-open:hidden">
            mostrar
          </span>
          <span aria-hidden="true" className="hidden text-tinta-2 group-open:inline">
            ocultar
          </span>
        </summary>

        <ul className="grid gap-2 px-6 pb-6 text-sm text-tinta-2">
          {historico?.map((h) => (
            <li key={h.id} className="border-l-2 border-amber-claro pl-3">
              <strong>{rotuloEstado(h.estado_novo)}</strong> —{' '}
              {new Date(h.data).toLocaleString('pt-BR')}
              {h.observacao && <p className="text-tinta-2">{h.observacao}</p>}
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

export default HistoricoDoChamado;
