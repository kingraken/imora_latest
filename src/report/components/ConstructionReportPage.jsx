import { useEffect, useMemo, useRef, useState } from "react";
import { StagePanel } from "./StagePanel";
import { SummaryCard } from "./SummaryCard";
import { ThreeHouseModel } from "./ThreeHouseModel";
import { useConstructionReport } from "../hooks/useConstructionReport";

const INITIAL_INPUT = {
  area: "",
  floors: "",
  region: "",
  buildingType: "",
  style: "",
  wallMaterial: "",
  roofMaterial: "",
  finishLevel: "",
  budgetRange: ""
};

export function ConstructionReportPage() {
  const [form, setForm] = useState(INITIAL_INPUT);
  const [activeStageIndex, setActiveStageIndex] = useState(0);
  const sectionRefs = useRef([]);
  const { data, stages, loading, error, empty, loadReport } = useConstructionReport(null);

  const activeStage = stages[activeStageIndex] || stages[0] || null;
  const activePart = activeStage?.modelPart || "default";

  const preparedPayload = useMemo(() => ({
    ...form,
    area: Number(form.area),
    floors: Number(form.floors)
  }), [form]);

  useEffect(() => {
    if (!stages.length) return undefined;

    const observer = new IntersectionObserver(entries => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

      if (visible?.target?.dataset.index) {
        setActiveStageIndex(Number(visible.target.dataset.index));
      }
    }, {
      root: null,
      threshold: [0.35, 0.55, 0.75]
    });

    sectionRefs.current.forEach(node => {
      if (node) observer.observe(node);
    });

    return () => observer.disconnect();
  }, [stages]);

  function updateField(event) {
    setForm(current => ({
      ...current,
      [event.target.name]: event.target.value
    }));
  }

  function submit(event) {
    event.preventDefault();
    setActiveStageIndex(0);
    loadReport(preparedPayload);
  }

  return (
    <main className="reportShell">
      <aside className="inputRail">
        <div className="railHeader">
          <b>BuildAI</b>
          <span>3D Report</span>
        </div>
        <form className="reportForm" onSubmit={submit}>
          <label>
            Area
            <input name="area" type="number" min="20" value={form.area} onChange={updateField} required />
          </label>
          <label>
            Floors
            <input name="floors" type="number" min="1" max="5" value={form.floors} onChange={updateField} required />
          </label>
          <label>
            Region
            <input name="region" value={form.region} onChange={updateField} required />
          </label>
          <label>
            Building type
            <input name="buildingType" value={form.buildingType} onChange={updateField} required />
          </label>
          <label>
            Style
            <input name="style" value={form.style} onChange={updateField} required />
          </label>
          <label>
            Wall material
            <input name="wallMaterial" value={form.wallMaterial} onChange={updateField} required />
          </label>
          <label>
            Roof material
            <input name="roofMaterial" value={form.roofMaterial} onChange={updateField} required />
          </label>
          <label>
            Finish level
            <input name="finishLevel" value={form.finishLevel} onChange={updateField} required />
          </label>
          <label>
            Budget range
            <input name="budgetRange" value={form.budgetRange} onChange={updateField} required />
          </label>
          <button type="submit" disabled={loading}>
            {loading ? "Hisob-kitob qilinmoqda" : "Report yaratish"}
          </button>
        </form>
      </aside>

      <section className="modelStage">
        <ThreeHouseModel activePart={activePart} activeStageIndex={activeStageIndex} />
      </section>

      <section className="reportContent">
        {loading ? <div className="stateBox">Hisob-kitob qilinmoqda</div> : null}
        {error ? <div className="stateBox errorBox">{error}</div> : null}
        {empty ? <div className="stateBox">Backend report hali kelmadi</div> : null}

        {data ? <SummaryCard report={data} /> : null}

        <div className="stageScroll">
          {stages.map((stage, index) => (
            <section
              key={stage.id || index}
              ref={node => { sectionRefs.current[index] = node; }}
              data-index={index}
              className="stageSection"
            >
              <StagePanel stage={stage} active={index === activeStageIndex} />
            </section>
          ))}
        </div>
      </section>
    </main>
  );
}
