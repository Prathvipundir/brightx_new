'use client';

import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Accordion } from '@/components/ui/interactive';
import type { FaqGroup } from '@/lib/api/catalog';
import { cn } from '@/lib/utils';

const slugify = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

function highlight(text: string, query: string) {
  if (!query) return text;
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className="bg-mint-soft text-ink">{text.slice(index, index + query.length)}</mark>
      {text.slice(index + query.length)}
    </>
  );
}

export function FaqBrowser({ faqGroups }: { faqGroups: FaqGroup[] }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<string>('all');
  const q = query.trim();

  const groups = useMemo(
    () =>
      faqGroups
        .filter((item) => group === 'all' || item.title === group)
        .map((item) => ({
          ...item,
          items: item.items.filter(
            (faq) => !q || `${faq.q} ${faq.a}`.toLowerCase().includes(q.toLowerCase()),
          ),
        }))
        .filter((item) => item.items.length),
    [faqGroups, group, q],
  );
  const total = groups.reduce((sum, item) => sum + item.items.length, 0);

  return (
    <div className="grid grid-cols-1 gap-12 lg:grid-cols-[260px_1fr]">
      <aside className="min-w-0 lg:sticky lg:top-28 lg:self-start">
        <label className="bg-paper ring-line focus-within:ring-forest flex h-12 items-center gap-3 rounded-full px-4 ring-1">
          <Search className="text-muted size-4" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search questions"
            aria-label="Search questions"
            className="min-w-0 flex-1 bg-transparent text-sm focus:outline-none"
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear search">
              <X className="size-4" />
            </button>
          )}
        </label>
        <nav
          aria-label="FAQ topics"
          className="mt-6 flex scrollbar-none gap-2 overflow-x-auto lg:flex-col lg:gap-0"
        >
          {['all', ...faqGroups.map((item) => item.title)].map((title) => (
            <button
              key={title}
              type="button"
              onClick={() => setGroup(title)}
              aria-pressed={group === title}
              className={cn(
                'shrink-0 rounded-full px-4 py-2 text-left text-sm ring-1 transition-colors lg:rounded-none lg:border-l-2 lg:px-4 lg:py-2.5 lg:ring-0',
                group === title
                  ? 'bg-forest text-ivory ring-forest lg:border-forest lg:text-forest lg:bg-transparent'
                  : 'ring-line lg:text-muted lg:hover:text-ink lg:border-transparent',
              )}
            >
              {title === 'all' ? 'All topics' : title}
            </button>
          ))}
        </nav>
      </aside>

      <div>
        {q && (
          <p className="text-muted mb-8 text-sm" aria-live="polite">
            {total} {total === 1 ? 'answer' : 'answers'} for “{q}”
          </p>
        )}
        {groups.length === 0 ? (
          <div className="border-line-strong border border-dashed p-12 text-center">
            <p className="font-display text-2xl">No answers found</p>
            <p className="text-muted mt-2 text-sm">
              Try another word, or contact our team directly.
            </p>
          </div>
        ) : (
          <div className="space-y-14">
            {groups.map((item) => (
              <section key={item.title} id={slugify(item.title)}>
                <h2 className="font-display mb-4 text-3xl">{item.title}</h2>
                <Accordion
                  key={q}
                  defaultOpen={q ? `${slugify(item.title)}-0` : undefined}
                  items={item.items.map((faq, index) => ({
                    id: `${slugify(item.title)}-${index}`,
                    title: highlight(faq.q, q),
                    content: <p className="max-w-2xl">{highlight(faq.a, q)}</p>,
                  }))}
                />
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
