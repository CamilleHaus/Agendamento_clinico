import Link from 'next/link';

export default function PacienteNaoEncontrado() {
  return (
    <>
      <h1>Paciente não encontrado</h1>
      <p className="muted">Esse paciente não existe ou foi removido.</p>
      <p>
        <Link href="/pacientes">← Voltar para a lista de pacientes</Link>
      </p>
    </>
  );
}
