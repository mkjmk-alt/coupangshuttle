export function PolicyContents({ items }: { items: readonly (readonly [id: string, label: string])[] }) {
  return (
    <details className="policy-contents">
      <summary>이 페이지의 목차</summary>
      <ol>
        {items.map(([id, label]) => (
          <li key={id}><a href={`#${id}`}>{label}</a></li>
        ))}
      </ol>
    </details>
  );
}
