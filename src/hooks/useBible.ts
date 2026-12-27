import { useEffect, useState } from 'react';
import { loadBible } from '../services/bibleService';
import type { BibleData } from '../types/bible';

interface BibleState {
  data: BibleData | null;
  loading: boolean;
  error: string | null;
}

export function useBible(): BibleState {
  const [state, setState] = useState<BibleState>({ data: null, loading: true, error: null });

  useEffect(() => {
    let cancelled = false;
    loadBible()
      .then((data) => {
        if (!cancelled) setState({ data, loading: false, error: null });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({
            data: null,
            loading: false,
            error: error instanceof Error ? error.message : 'Could not load the KJV text.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
