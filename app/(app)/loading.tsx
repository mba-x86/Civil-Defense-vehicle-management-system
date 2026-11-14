export default function Loading() {
  return (
    <div className="stack" aria-busy="true" aria-label="جارٍ التحميل">
      <div className="sk" style={{ width: 220, height: 28 }} />
      <div className="card pad stack"><div className="sk" /><div className="sk" style={{ width: '70%' }} /><div className="sk" style={{ width: '40%' }} /></div>
    </div>
  );
}
