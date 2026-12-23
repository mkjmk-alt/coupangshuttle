import type { ReactNode } from 'react';
import styles from './insights.module.css';

type Props<T extends string> = {
  title: string;
  sections: readonly T[];
  active: T;
  onChange: (section: T) => void;
  disabled?: boolean;
  children: ReactNode;
};

export default function AdminNavigation<T extends string>({
  title, sections, active, onChange, disabled, children,
}: Props<T>) {
  return (
    <>
      <header className={styles.panel + ' ' + styles.header}>
        <div>
          <span>셔틀맵 관리자</span>
          <h1>{title}</h1>
        </div>
        <div className={styles.actions}>{children}</div>
      </header>
      <nav aria-label={title}
        className={styles.panel + ' ' + styles.tabs + (sections.length === 4 ? ' ' + styles.fourTabs : '')}>
        {sections.map(section => (
          <button type="button" key={section} disabled={disabled}
            aria-pressed={active === section} onClick={() => onChange(section)}>
            {section}
          </button>
        ))}
      </nav>
    </>
  );
}
