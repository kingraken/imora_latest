import { useCallback, useMemo, useState } from "react";
import { fetchConstructionReport } from "../api/constructionReportApi";

export function useConstructionReport(initialInput) {
  const [input, setInput] = useState(initialInput);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadReport = useCallback(async nextInput => {
    const payload = nextInput || input;
    setInput(payload);
    setLoading(true);
    setError("");

    try {
      const report = await fetchConstructionReport(payload);
      setData(report);
      return report;
    } catch (err) {
      setData(null);
      setError(err.message || "Xatolik yuz berdi");
      return null;
    } finally {
      setLoading(false);
    }
  }, [input]);

  const stages = useMemo(() => {
    return [...(data?.stages || [])].sort((a, b) => {
      return Number(a.order || 0) - Number(b.order || 0);
    });
  }, [data]);

  return {
    input,
    setInput,
    data,
    stages,
    loading,
    error,
    empty: !loading && !error && (!data || stages.length === 0),
    loadReport
  };
}
