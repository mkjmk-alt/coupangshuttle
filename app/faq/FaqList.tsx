'use client';

import Link from 'next/link';
import { useState } from 'react';

interface Question {
  question: string;
  answer: string;
  href: string;
  label: string;
}

const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, '');

export default function FaqList({ questions }: { questions: Question[] }) {
  const [query, setQuery] = useState('');
  const visible = questions.filter(({ question, answer }) => normalize(question + answer).includes(normalize(query)));

  return (
    <>
      <input type="search" className="premium-input mb-4" aria-label="질문 또는 답변 검색"
        value={query} onChange={(event) => setQuery(event.target.value)} placeholder="질문 또는 답변 검색" />
      <span role="status" className="sr-only">{visible.length}개 질문</span>
      <section className="faq-list" aria-label="자주 묻는 질문 목록">
        {visible.map((item) => (
          <details key={item.question}>
            <summary>{item.question}</summary>
            <p>
              {item.answer}
              <br />
              <Link className="inline-flex min-h-11 items-center font-bold text-[var(--primary-dark)] underline underline-offset-4" href={item.href}>
                {item.label}
              </Link>
            </p>
          </details>
        ))}
        {visible.length === 0 && <p className="py-6">일치하는 질문이 없습니다. 다른 검색어를 입력해 주세요.</p>}
      </section>
    </>
  );
}
