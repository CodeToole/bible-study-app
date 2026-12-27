import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

interface SelectionState {
  anchor: number | null;
  focus: number | null;
  dragging: boolean;
}

const initial: SelectionState = { anchor: null, focus: null, dragging: false };

function verseFromPoint(x: number, y: number): number | null {
  const element = document.elementFromPoint(x, y);
  const verse = element?.closest('[data-verse]');
  if (!verse) return null;
  const value = Number(verse.getAttribute('data-verse'));
  return Number.isFinite(value) ? value : null;
}

/**
 * Click, click-and-drag, and Shift+click verse selection within one chapter.
 */
export function useVerseSelection(chapterKey: string) {
  const [state, setState] = useState<SelectionState>(initial);
  const stateRef = useRef(state);
  stateRef.current = state;

  const chapterRef = useRef(chapterKey);
  const keepSelectionRef = useRef(false);

  useEffect(() => {
    if (chapterRef.current === chapterKey) return;
    chapterRef.current = chapterKey;
    if (keepSelectionRef.current) {
      keepSelectionRef.current = false;
      return;
    }
    setState(initial);
  }, [chapterKey]);

  const clearSelection = useCallback(() => setState(initial), []);

  const selectVerse = useCallback((verse: number, extend: boolean, keepAcrossChapter = false) => {
    keepSelectionRef.current = keepAcrossChapter;
    setState((current) => {
      if (extend && current.anchor !== null) {
        return { anchor: current.anchor, focus: verse, dragging: false };
      }
      return { anchor: verse, focus: verse, dragging: false };
    });
  }, []);

  const onPointerDown = useCallback((verse: number, event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (event.shiftKey && stateRef.current.anchor !== null) {
      event.preventDefault();
      setState((current) => ({ anchor: current.anchor, focus: verse, dragging: false }));
      return;
    }
    event.preventDefault();
    setState({ anchor: verse, focus: verse, dragging: true });
  }, []);

  useEffect(() => {
    if (!state.dragging) return;

    const onMove = (event: PointerEvent) => {
      const verse = verseFromPoint(event.clientX, event.clientY);
      if (verse === null) return;
      setState((current) => (current.focus === verse ? current : { ...current, focus: verse }));
    };

    const onUp = () => {
      setState((current) => ({ ...current, dragging: false }));
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [state.dragging]);

  const startVerse =
    state.anchor === null || state.focus === null ? null : Math.min(state.anchor, state.focus);
  const endVerse =
    state.anchor === null || state.focus === null ? null : Math.max(state.anchor, state.focus);

  return {
    startVerse,
    endVerse,
    dragging: state.dragging,
    hasSelection: startVerse !== null && endVerse !== null,
    clearSelection,
    selectVerse,
    onPointerDown,
  };
}
