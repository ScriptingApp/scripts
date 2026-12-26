import { useEffect, useObservable, useState } from "scripting";

const SEARCH_DEBOUNCE_MS = 180;

// Let the native field handle keystrokes. Only a settled query reaches the list.
export function useDebouncedQuery() {
  const field = useObservable("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    function changed(value: string) {
      clearTimeout(timer);
      const next = value.trim();
      if (!next) {
        setQuery("");
        return;
      }
      timer = setTimeout(() => setQuery(next), SEARCH_DEBOUNCE_MS);
    }
    field.subscribe(changed);
    return () => {
      field.unsubscribe(changed);
      clearTimeout(timer);
    };
  }, [field]);

  return { field, query };
}
