import { formatAmountObject, textOrFallback } from "../utils/formatters";

export function SummaryCard({ report }) {
  const summary = report?.houseSummary;
  const project = report?.project;

  return (
    <section className="summaryBand">
      <div className="summaryText">
        <p className="eyebrow">Interactive 3D Construction Report</p>
        <h1>{textOrFallback(summary?.text || "AI construction report")}</h1>
        <div className="summaryMeta">
          <span>{textOrFallback(project?.region)}</span>
          <span>{project?.area ?? "Ma'lumot backenddan kelmadi"} m2</span>
          <span>{project?.floors ?? "Ma'lumot backenddan kelmadi"} qavat</span>
        </div>
      </div>
      <div className="summaryMetrics">
        <div>
          <small>Jami</small>
          <strong>{formatAmountObject(report?.totalEstimatedCost)}</strong>
        </div>
        <div>
          <small>Muddat</small>
          <strong>
            {report?.durationEstimate?.value ?? "Hisob-kitob qilinmoqda"}{" "}
            {report?.durationEstimate?.unit || ""}
          </strong>
        </div>
        <div>
          <small>Tayyorgarlik</small>
          <strong>{summary?.readinessScore ?? "Hisob-kitob qilinmoqda"}%</strong>
        </div>
      </div>
      {summary?.readinessBreakdown?.length ? (
        <details className="readinessDetails">
          <summary>Nega aynan {summary.readinessScore}%?</summary>
          <div className="readinessGrid">
            {summary.readinessBreakdown.map(item => (
              <div key={item.key} className="readinessItem">
                <b>{item.points > 0 ? `+${item.points}` : item.points}</b>
                <span>{item.label}</span>
                <small>{item.reason}</small>
              </div>
            ))}
          </div>
          <p>{summary.readinessFormula?.explanation}</p>
        </details>
      ) : null}
    </section>
  );
}
