import styles from './PolicyContents.module.css';

type ContentsItem = readonly [id: string, label: string];

export function PolicyContents({ items, sidebar = false }: { items: readonly ContentsItem[]; sidebar?: boolean }) {
  const links = (
    <ol>
      {items.map(([id, label]) => (
        <li key={id}><a href={`#${id}`}>{label}</a></li>
      ))}
    </ol>
  );

  return (
    <nav className={sidebar ? styles.sidebar : undefined} aria-label="이 페이지의 목차">
      {sidebar && <div className={styles.desktop}><strong>이 페이지의 목차</strong>{links}</div>}
      <details className="policy-contents">
        <summary>이 페이지의 목차</summary>
        {links}
      </details>
    </nav>
  );
}
