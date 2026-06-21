import { CostTable } from "./CostTable";
import { formatAmountObject, textOrFallback } from "../utils/formatters";

export function StagePanel({ stage, active }) {
  return (
    <article className={`stagePanel ${active ? "active" : ""}`}>
      <div className="stageHeader">
        <div>
          <p className="eyebrow">Bosqich {stage.order ?? ""}</p>
          <h2>{textOrFallback(stage.name)}</h2>
        </div>
        <strong>{formatAmountObject(stage.stageTotalCost)}</strong>
      </div>

      <p className="stageDescription">{textOrFallback(stage.description)}</p>

      <CostTable materials={stage.materials || []} />

      <div className="stageCosts">
        <div>
          <small>Ish haqi</small>
          <b>{formatAmountObject(stage.laborCost)}</b>
        </div>
        <div>
          <small>Texnika</small>
          <b>{formatAmountObject(stage.equipmentCost)}</b>
        </div>
        <div>
          <small>Manba</small>
          <b>{textOrFallback(stage.supplier?.name || stage.supplier?.source)}</b>
        </div>
      </div>

      {stage.risks?.length ? (
        <div className="noteBlock">
          <h3>Risklar</h3>
          {stage.risks.map((risk, index) => <p key={index}>{risk}</p>)}
        </div>
      ) : null}

      {stage.recommendations?.length ? (
        <div className="noteBlock">
          <h3>Tavsiyalar</h3>
          {stage.recommendations.map((item, index) => <p key={index}>{item}</p>)}
        </div>
      ) : null}
    </article>
  );
}
