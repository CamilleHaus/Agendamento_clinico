import Link from 'next/link';

export default function ProfissionalNaoEncontrado() {
  return (
    <>
      <h1>Profissional não encontrado</h1>
      <p className="muted">Esse profissional não existe.</p>
      <p>
        <Link href="/profissionais">← Voltar para a lista de profissionais</Link>
      </p>
    </>
  );
}
