/** One label/value pair inside a `<dl className="dfs">`. Empty values get a uniform placeholder. */
export function DetailField({ label, children, tone, sub }: {
  label: string; children?: React.ReactNode; tone?: 'bad'; sub?: React.ReactNode;
}) {
  const empty = children == null || children === '' || children === false;
  return (
    <div className="df">
      <dt>{label}</dt>
      <dd className={tone === 'bad' ? 'df-bad' : undefined}>
        {empty ? <span className="df-none">غير محدد</span> : children}
        {sub && <span className="df-sub">{sub}</span>}
      </dd>
    </div>
  );
}
