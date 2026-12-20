import { useEffect, useMemo, useState } from "scripting";

const SEARCH_DEBOUNCE_MS = 180;

type SearchTimer = {
  id: ReturnType<typeof setTimeout> | null;
};

export function useDebouncedQuery(
  value: string,
  onChange: (value: string) => void,
): { value: string; onChanged: (value: string) => void } {
  const [draft, setDraft] = useState(value);
  const timer = useMemo<SearchTimer>(() => ({ id: null }), []);

  useEffect(() => {
    if (timer.id !== null) {
      clearTimeout(timer.id);
      timer.id = null;
    }
    setDraft(value);
  }, [value, timer]);

  useEffect(() => {
    return () => {
      if (timer.id !== null) {
        clearTimeout(timer.id);
        timer.id = null;
      }
    };
  }, [timer]);

  function onChanged(next: string) {
    setDraft(next);
    if (timer.id !== null) clearTimeout(timer.id);
    timer.id = setTimeout(() => {
      timer.id = null;
      onChange(next);
    }, SEARCH_DEBOUNCE_MS);
  }

  return { value: draft, onChanged };
}
