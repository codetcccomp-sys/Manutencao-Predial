/**
 * Chamado encerrado vira registro: o que foi apurado e feito continua visível para quem consultar
 * o histórico depois.
 */
function RegistroDoAtendimento({ chamado }) {
  return (
    <div className="bg-superficie rounded-lg border border-borda shadow-sm p-6 grid gap-3 text-sm">
      <h2 className="font-medium text-navy">Registro do atendimento</h2>
      {chamado.diagnostico && (
        <div>
          <p className="text-tinta-2 text-xs uppercase tracking-wide">Diagnóstico</p>
          <p className="text-gray-800 whitespace-pre-line">{chamado.diagnostico}</p>
        </div>
      )}
      {chamado.servico_realizado && (
        <div>
          <p className="text-tinta-2 text-xs uppercase tracking-wide">Serviço executado</p>
          <p className="text-gray-800 whitespace-pre-line">{chamado.servico_realizado}</p>
        </div>
      )}
      {chamado.tempo_empregado_minutos && (
        <p className="text-tinta-2">
          Tempo empregado: <strong>{chamado.tempo_empregado_minutos} min</strong>
        </p>
      )}
      {chamado.epi_confirmado_em && (
        <p className="text-tinta-2">
          Uso de EPI confirmado em{' '}
          <strong>{new Date(chamado.epi_confirmado_em).toLocaleString('pt-BR')}</strong>
        </p>
      )}
    </div>
  );
}

export default RegistroDoAtendimento;
