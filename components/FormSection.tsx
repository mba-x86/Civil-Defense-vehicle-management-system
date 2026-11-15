/** Numbered group of related fields inside a framed form. */
export function FormSection({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  const id = `fs-${n}`;
  return (
    <section className="fs" aria-labelledby={id}>
      <header className="fs-h">
        <span className="fs-n" aria-hidden="true">{n}</span>
        <div><h2 id={id}>{title}</h2>{hint && <p className="xs">{hint}</p>}</div>
      </header>
      <div className="fs-b">{children}</div>
    </section>
  );
}
