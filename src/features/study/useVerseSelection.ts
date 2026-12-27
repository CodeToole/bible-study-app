import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

interface SelectionState {
  anchor: number | null;
  focus: number | null;
  dragging: boolean;
}

const initial: SelectionState = { anchor: null, focus: null, dragging: false };

/** Touch: hold this long without moving to start a drag selection. */
const LONG_PRESS_MS = 350;
/** Touch: moving farther than this before the long-press fires means the user is scrolling. */
const MOVE_TOLERANCE_PX = 10;
/** Touch: a press shorter than this that does not move is a tap. */
const TAP_MAX_MS = 500;

interface TouchGesture {
  pointerId: number;
  verse: number;
  x: number;
  y: number;
  startedAt: number;
  timer: number | null;
  /** Long-press fired: the finger is now drag-selecting and scrolling is locked. */
  active: boolean;
  /** Finger moved past the tolerance (scroll or swipe), so this is not a tap. */
  moved: boolean;
}

function verseFromPoint(x: number, y: number): number | null {
  const element = document.elementFromPoint(x, y);
  const verse = element?.closest('[data-verse]');
  if (!verse) return null;
  const value = Number(verse.getAttribute('data-verse'));
  return Number.isFinite(value) ? value : null;
}

function clearTimer(gesture: TouchGesture | null) {
  if (gesture && gesture.timer !== null) {
    window.clearTimeout(gesture.timer);
    gesture.timer = null;
  }
}

/**
 * Click, click-and-drag, and Shift+click verse selection within one chapter (mouse / pen).
 *
 * Touch: a short tap selects a verse (tap another verse to extend the range, tap the same
 * single verse to clear). A long-press starts a drag selection and locks page scrolling
 * until the finger lifts. A swipe that moves before the long-press fires scrolls normally
 * and never selects.
 */
export function useVerseSelection(chapterKey: string) {
  const [state, setState] = useState<SelectionState>(initial);
  const stateRef = useRef(state);
  stateRef.current = state;

  const chapterRef = useRef(chapterKey);
  const keepSelectionRef = useRef(false);
  const touchRef = useRef<TouchGesture | null>(null);
  const [touchSelecting, setTouchSelecting] = useState(false);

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

  const endTouchGesture = useCallback(() => {
    const gesture = touchRef.current;
    clearTimer(gesture);
    touchRef.current = null;
    if (gesture?.active) {
      setTouchSelecting(false);
      setState((current) => (current.dragging ? { ...current, dragging: false } : current));
    }
  }, []);

  const onPointerDown = useCallback((verse: number, event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'touch') {
      // A second finger (pinch/zoom) cancels any pending long-press.
      if (!event.isPrimary) {
        const pending = touchRef.current;
        if (pending && !pending.active) {
          clearTimer(pending);
          pending.moved = true;
        }
        return;
      }
      // Never select on touch-down: wait to see whether this is a tap, a long-press, or a scroll.
      endTouchGesture();
      const gesture: TouchGesture = {
        pointerId: event.pointerId,
        verse,
        x: event.clientX,
        y: event.clientY,
        startedAt: performance.now(),
        timer: null,
        active: false,
        moved: false,
      };
      gesture.timer = window.setTimeout(() => {
        const current = touchRef.current;
        if (!current || current !== gesture || current.moved) return;
        current.timer = null;
        current.active = true;
        try {
          navigator.vibrate?.(15);
        } catch {
          // Haptics are optional.
        }
        setTouchSelecting(true);
        // Start a fresh selection at the pressed verse; dragging extends it.
        setState({ anchor: current.verse, focus: current.verse, dragging: true });
      }, LONG_PRESS_MS);
      touchRef.current = gesture;
      return;
    }

    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (event.shiftKey && stateRef.current.anchor !== null) {
      event.preventDefault();
      setState((current) => ({ anchor: current.anchor, focus: verse, dragging: false }));
      return;
    }
    event.preventDefault();
    setState({ anchor: verse, focus: verse, dragging: true });
  }, [endTouchGesture]);

  // Touch tracking: runs for the whole lifetime so movement before the long-press is seen.
  useEffect(() => {
    const onPointerMove = (event: PointerEvent) => {
      const gesture = touchRef.current;
      if (!gesture || event.pointerType !== 'touch' || event.pointerId !== gesture.pointerId) return;
      if (!gesture.active) {
        if (gesture.moved) return;
        const distance = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
        if (distance > MOVE_TOLERANCE_PX) {
          gesture.moved = true;
          clearTimer(gesture);
        }
        return;
      }
      const verse = verseFromPoint(event.clientX, event.clientY);
      if (verse === null) return;
      setState((current) => (current.focus === verse ? current : { ...current, focus: verse }));
    };

    const onPointerUp = (event: PointerEvent) => {
      const gesture = touchRef.current;
      if (!gesture || event.pointerType !== 'touch' || event.pointerId !== gesture.pointerId) return;
      const wasActive = gesture.active;
      const isTap =
        !wasActive &&
        !gesture.moved &&
        event.type === 'pointerup' &&
        performance.now() - gesture.startedAt < TAP_MAX_MS + LONG_PRESS_MS;
      const verse = gesture.verse;
      clearTimer(gesture);
      touchRef.current = null;
      if (wasActive) {
        setTouchSelecting(false);
        setState((current) => ({ ...current, dragging: false }));
        return;
      }
      if (!isTap) return;
      setState((current) => {
        if (current.anchor === null || current.focus === null) {
          return { anchor: verse, focus: verse, dragging: false };
        }
        // Tapping the same single selected verse clears the selection.
        if (current.anchor === current.focus && current.anchor === verse) return initial;
        // Otherwise extend the range from the anchor verse to the tapped verse.
        return { anchor: current.anchor, focus: verse, dragging: false };
      });
    };

    // Lock scrolling while a long-press touch selection is being dragged.
    const onTouchMove = (event: TouchEvent) => {
      if (touchRef.current?.active && event.cancelable) event.preventDefault();
    };
    // Stop the native long-press callout / text selection menu on verses.
    const onContextMenu = (event: Event) => {
      const target = event.target;
      const touchLike =
        window.matchMedia?.('(hover: none), (pointer: coarse)').matches ||
        (event as Partial<PointerEvent>).pointerType === 'touch';
      if (touchLike && target instanceof Element && target.closest('.reader .verse')) event.preventDefault();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('contextmenu', onContextMenu);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('contextmenu', onContextMenu);
      clearTimer(touchRef.current);
    };
  }, []);

  // Mouse / pen drag selection (unchanged).
  useEffect(() => {
    if (!state.dragging) return;

    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      const verse = verseFromPoint(event.clientX, event.clientY);
      if (verse === null) return;
      setState((current) => (current.focus === verse ? current : { ...current, focus: verse }));
    };

    const onUp = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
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
    /** True while a long-press touch drag selection is in progress (scrolling locked). */
    touchSelecting,
    hasSelection: startVerse !== null && endVerse !== null,
    clearSelection,
    selectVerse,
    onPointerDown,
  };
}
