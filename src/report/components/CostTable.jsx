import { formatMoney, textOrFallback } from "../utils/formatters";

export function CostTable({ materials = [] }) {
  if (!materials.length) {
    return <p className="mutedState">Ma'lumot backenddan kelmadi</p>;
  }

  return (
    <div className="costTableWrap">
      <table className="costTable">
        <thead>
          <tr>
            <th>Material</th>
            <th>Obyom</th>
            <th>Manba</th>
            <th>Xarajat</th>
          </tr>
        </thead>
        <tbody>
          {materials.map((item, index) => (
            <tr key={`${item.name || "material"}-${index}`}>
              <td>{textOrFallback(item.name)}</td>
              <td>
                {item.quantity ?? "Hisob-kitob qilinmoqda"} {item.unit || ""}
              </td>
              <td>{textOrFallback(item.supplierName || item.supplierType || item.source)}</td>
              <td>{formatMoney(item.estimatedCost, item.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
