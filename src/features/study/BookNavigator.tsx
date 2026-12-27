import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import type { BibleBook, BibleData } from '../../types/bible';

interface BookNavigatorProps {
  bible: BibleData;
  currentBookNumber: number;
  currentChapter: number;
  onSelect: (bookNumber: number, chapter: number) => void;
  onClose: () => void;
}

type Testament = 'OT' | 'NT';

/**
 * Book and chapter picker modeled on the Flutter app's
 * "Canonical Scripture Navigator": book search, Old/New Testament tabs,
 * an accordion list of numbered books, and a chapter grid inside the open book.
 */
export function BookNavigator({ bible, currentBookNumber, currentChapter, onSelect, onClose }: BookNavigatorProps) {
  const [tab, setTab] = useState<Testament>(currentBookNumber >= 40 ? 'NT' : 'OT');
  const [expanded, setExpanded] = useState<number | null>(currentBookNumber);
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const expandedRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    expandedRef.current?.scrollIntoView({ block: 'nearest' });
  }, [tab]);

  const needle = query.trim().toLowerCase();

  const books = useMemo(() => {
    const inTab = bible.books.filter((book) => book.testament === tab);
    if (!needle) return inTab;
    // While searching, look across both testaments so "John" is always findable.
    return bible.books.filter((book) => book.name.toLowerCase().includes(needle));
  }, [bible.books, tab, needle]);

  function renderBook(book: BibleBook) {
    const isExpanded = expanded === book.bookNumber || (needle.length > 0 && books.length === 1);
    const isCurrent = book.bookNumber === currentBookNumber;
    return (
      <div key={book.bookNumber} ref={isCurrent ? expandedRef : undefined} className={isExpanded ? 'nav-book expanded' : 'nav-book'}>
        <button
          type="button"
          className={isCurrent ? 'nav-book-head current' : 'nav-book-head'}
          aria-expanded={isExpanded}
          onClick={() => setExpanded(isExpanded ? null : book.bookNumber)}
        >
          <span className={isCurrent ? 'nav-badge current' : 'nav-badge'}>{book.bookNumber}</span>
          <span className="nav-book-name">{book.name}</span>
          <span className="nav-chapters-count">
            {book.chapters.length} {book.chapters.length === 1 ? 'ch' : 'chs'}
          </span>
          {isExpanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
        </button>
        {isExpanded ? (
          <div className="nav-chapter-grid" role="group" aria-label={`${book.name} chapters`}>
            {book.chapters.map((chapter) => {
              const selected = isCurrent && chapter.chapter === currentChapter;
              return (
                <button
                  key={chapter.chapter}
                  type="button"
                  className={selected ? 'nav-chapter selected' : 'nav-chapter'}
                  aria-current={selected ? 'true' : undefined}
                  aria-label={`${book.name} ${chapter.chapter}`}
                  onClick={() => {
                    onSelect(book.bookNumber, chapter.chapter);
                    onClose();
                  }}
                >
                  {chapter.chapter}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal navigator"
        role="dialog"
        aria-modal="true"
        aria-labelledby="navigator-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="navigator-head">
          <BookOpen size={20} aria-hidden="true" className="navigator-icon" />
          <h2 id="navigator-title">Choose a book and chapter</h2>
          <button type="button" className="ghost icon-button" onClick={onClose} aria-label="Close book navigator">
            <X size={18} />
          </button>
        </div>
        <label className="search-field navigator-search">
          <Search size={16} aria-hidden="true" />
          <input
            ref={searchRef}
            type="search"
            value={query}
            placeholder="Search books (e.g. Genesis, 1 Kings, John)..."
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="navigator-tabs" role="tablist" aria-label="Testament">
          {(['OT', 'NT'] as Testament[]).map((item) => (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={!needle && tab === item}
              className={!needle && tab === item ? 'navigator-tab active' : 'navigator-tab'}
              onClick={() => {
                setTab(item);
                setQuery('');
              }}
            >
              {item === 'OT' ? 'Old Testament (1–39)' : 'New Testament (40–66)'}
            </button>
          ))}
        </div>
        <div className="navigator-list">
          {books.length === 0 ? <p className="muted center">No books matching “{query.trim()}”</p> : books.map(renderBook)}
        </div>
      </div>
    </div>
  );
}
