import { useCallback, useEffect, useState } from "react";

/**
 * Runs `loader` (a stable function, wrap it in useCallback) on mount and whenever it changes.
 * Returns { data, error, reload }. Stale responses are ignored.
 */
export function useLoad(loader) {
  const [result, setResult] = useState({ data: null, error: "" });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let ignore = false;
    loader()
      .then((data) => {
        if (!ignore) setResult({ data, error: "" });
      })
      .catch((e) => {
        if (!ignore) setResult((r) => ({ ...r, error: e.message }));
      });
    return () => {
      ignore = true;
    };
  }, [loader, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: result.data, error: result.error, reload };
}
