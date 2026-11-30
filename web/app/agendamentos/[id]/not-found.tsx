import Link from 'next/link';

export default function ConsultaNaoEncontrada() {
  return (
    <>
      <h1>Consulta não encontrada</h1>
      <p className="muted">Essa consulta não existe.</p>
      <p>
        <Link href="/agenda">← Voltar para a agenda</Link>
      </p>
    </>
  );
}
