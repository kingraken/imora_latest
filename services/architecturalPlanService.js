function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function num(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function meters(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";
  return number.toFixed(2).replace(/\.00$/, "");
}

export function buildArchitecturalModel(geometry = {}, project = {}) {
  const rooms = normalizeRooms(geometry?.rooms);
  const standards = architecturalStandards(project, geometry);
  if (!rooms.length) {
    return { rooms: [], standards, openings: { doors: [], windows: [] }, notes: ["2D planner rooms missing."] };
  }
  const bounds = roomBounds(rooms);
  const segments = buildWallSegments(rooms, bounds, standards);
  const manualOpenings = normalizeOpenings(geometry?.openings);
  const inferred = inferOpenings(rooms, segments, bounds, standards, manualOpenings);
  const hasManualDoors = hasPlacedOpenings(manualOpenings.doors);
  const hasManualWindows = hasPlacedOpenings(manualOpenings.windows);
  const openings = {
    doors: hasManualDoors ? manualOpenings.doors : inferred.doors,
    windows: hasManualWindows ? manualOpenings.windows : inferred.windows
  };
  return {
    rooms,
    bounds,
    standards,
    segments,
    openings,
    axes: buildAxes(rooms),
    notes: [
      ...(hasManualDoors || hasManualWindows ? ["Openings placed from planner coordinates."] : ["Openings auto-inferred from planner geometry; confirm before construction documentation."]),
      ...inferred.notes
    ]
  };
}

export function renderArchitecturalPage({ row = {}, report = {} } = {}) {
  const geometry = row.request?.geometry || report.project?.geometry || report.geometry || {};
  const project = report.project || {};
  const model = buildArchitecturalModel(geometry, project);
  const created = row.createdAt ? new Date(row.createdAt) : new Date();
  const date = Number.isNaN(created.getTime()) ? "" : created.toLocaleDateString("uz-UZ", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
  const projectTitle = `${project.style || row.request?.style || ""} ${project.buildingType || "RESIDENTIAL HOUSE"}`.trim();
  const projectCode = String(row.id || row.reportId || "DRAFT").slice(0, 8).toUpperCase();

  return `<section class="sheet architectural">
    <div class="archFrame">
      <div class="archMain">
        ${model.rooms.length ? renderPlanSvg(model) : `<div class="archEmpty"><div><b>2D planirovka topilmadi</b><br>A-01 sahifa uchun geometry.rooms kerak.</div></div>`}
        ${renderScaleBar()}
        <div class="archNotes"><b>NOTES:</b><br>
          1. All dimensions are in meters.<br>
          2. External wall: ${meters(model.standards.externalWall)} m; internal partition: ${meters(model.standards.interiorWall)} m.<br>
          3. Door/window placement source: ${model.openings.doors[0]?.source || model.openings.windows[0]?.source || "not_available"}.<br>
          ${model.notes.map((note, index) => `${index + 4}. ${esc(note)}<br>`).join("")}
        </div>
      </div>
      <aside class="archSide">
        ${renderNorthArrow()}
        ${renderRoomSchedule(model.rooms)}
        ${renderOpeningSchedule(model.openings)}
        ${renderLegend(model.standards)}
        <div class="archTitle">
          <div><small>PROJECT:</small><br><b>${esc(projectTitle || "BUILD AI RESIDENTIAL PROJECT")}</b></div>
          <div><small>DRAWING TITLE:</small><br><b>FLOOR PLAN</b></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;padding:0"><span style="padding:3mm;border-right:1px solid #111">SCALE:<br><b>1:50 @ A4</b></span><span style="padding:3mm">DATE:<br><b>${esc(date)}</b></span></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;padding:0"><span style="padding:3mm;border-right:1px solid #111">PROJECT ID:<br><b>${esc(projectCode)}</b></span><span style="padding:3mm">REV:<br><b>00</b></span></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;padding:0"><span style="padding:3mm;border-right:1px solid #111">DRAWN BY:<br><b>BuildAI</b></span><span style="padding:3mm">CHECKED:<br><b>Prelim.</b></span></div>
          <div><small>DRAWING NO.:</small><br><b class="drawingNo">A-01</b></div>
        </div>
      </aside>
    </div>
  </section>`;
}

export function architecturalPrintCss() {
  return `.architectural{padding:7mm;background:#fff;color:#111}.archFrame{border:2px solid #111;height:183mm;display:grid;grid-template-columns:1fr 58mm;gap:5mm;padding:5mm;box-sizing:border-box}.archMain{position:relative;min-width:0}.archSide{display:flex;flex-direction:column;gap:3mm}.archTitle{border:1.5px solid #111;text-align:center}.archTitle div{border-bottom:1px solid #111;padding:2.4mm}.archTitle div:last-child{border-bottom:0}.archTitle b{font-size:11px}.archTitle .drawingNo{font-size:20px}.archBox{border:1.5px solid #111}.archBox h3{margin:0;padding:1.6mm;text-align:center;border-bottom:1px solid #111;font-size:10.5px}.archBox table{margin:0;font-size:7.2px;width:100%;border-collapse:collapse}.archBox th,.archBox td{border:1px solid #111;padding:1mm;text-align:center}.archSvg{width:100%;height:100%}.archNotes{position:absolute;left:0;bottom:0;width:67mm;border:1px solid #111;padding:2mm;font-size:7px;line-height:1.35;background:#fff}.archScaleBar{position:absolute;right:5mm;bottom:4mm;width:74mm;border:1px solid #111;background:#fff;padding:1.8mm 2.4mm;font-size:7px}.archScaleTrack{height:4mm;display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #111;margin:1mm 0}.archScaleTrack span:nth-child(odd){background:#111}.archScaleLabels{display:flex;justify-content:space-between}.archEmpty{display:grid;place-items:center;height:100%;border:1px dashed #999;color:#555;text-align:center;padding:16mm}.legendItem{display:grid;grid-template-columns:12mm 1fr;gap:3mm;align-items:center;padding:1.4mm 3mm;font-size:7.2px}.legendSample{height:5mm;border:1px solid #111;background:repeating-linear-gradient(135deg,#bbb 0,#bbb 1px,#fff 1px,#fff 3px)}.legendSample.thin{height:2mm}.legendSample.window{height:2mm;background:#fff;border-top:3px double #111;border-bottom:0}.legendSample.door{height:10mm;border:0;border-left:1px solid #111;border-bottom:1px solid #111;border-radius:0 0 10mm 0;background:transparent}`;
}

function renderScaleBar() {
  return `<div class="archScaleBar">
    <b>SCALE BAR</b> · 1:50 at A4 landscape
    <div class="archScaleTrack"><span></span><span></span><span></span><span></span></div>
    <div class="archScaleLabels"><span>0 m</span><span>1 m</span><span>2 m</span><span>3 m</span><span>4 m</span></div>
  </div>`;
}

function normalizeRooms(rooms = []) {
  return Array.isArray(rooms)
    ? rooms.map((room, index) => {
      const w = Math.max(0, num(room.w));
      const l = Math.max(0, num(room.l));
      return {
        id: room.id || `room-${index + 1}`,
        name: room.name || `ROOM ${index + 1}`,
        type: inferRoomType(room.name || ""),
        x: num(room.x),
        y: num(room.y),
        w,
        l,
        area: num(room.area, w * l) || w * l
      };
    }).filter(room => room.w > 0 && room.l > 0)
    : [];
}

function inferRoomType(name) {
  const q = String(name).toLowerCase();
  if (/corridor|koridor|hall/i.test(q)) return "corridor";
  if (/hammom|bath|wc|san/i.test(q)) return "wet";
  if (/oshxona|kitchen/i.test(q)) return "kitchen";
  return "room";
}

function architecturalStandards(project = {}, geometry = {}) {
  const wall = String(project.wallMaterial || project.wallType || geometry?.wallType || "").toLowerCase();
  const externalWall = num(geometry?.wallThickness) || (
    wall.includes("gaz") || wall.includes("block") ? 0.30 :
      wall.includes("brick") || wall.includes("g'isht") ? 0.38 :
        wall.includes("monolith") || wall.includes("concrete") ? 0.20 : 0.25
  );
  return {
    externalWall,
    interiorWall: num(geometry?.interiorWallThickness, 0.12),
    doorWidth: num(geometry?.standards?.doorWidth, 0.90),
    entranceDoorWidth: num(geometry?.standards?.entranceDoorWidth, 1.00),
    windowWidth: num(geometry?.standards?.windowWidth, 1.20),
    windowHeight: num(geometry?.standards?.windowHeight, 1.40)
  };
}

function roomBounds(rooms) {
  return rooms.reduce((acc, room) => ({
    minX: Math.min(acc.minX, room.x),
    minY: Math.min(acc.minY, room.y),
    maxX: Math.max(acc.maxX, room.x + room.w),
    maxY: Math.max(acc.maxY, room.y + room.l)
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
}

function buildWallSegments(rooms, bounds, standards) {
  const segments = [];
  rooms.forEach(room => {
    const sides = [
      { side: "top", x1: room.x, y1: room.y, x2: room.x + room.w, y2: room.y, orientation: "h" },
      { side: "bottom", x1: room.x, y1: room.y + room.l, x2: room.x + room.w, y2: room.y + room.l, orientation: "h" },
      { side: "left", x1: room.x, y1: room.y, x2: room.x, y2: room.y + room.l, orientation: "v" },
      { side: "right", x1: room.x + room.w, y1: room.y, x2: room.x + room.w, y2: room.y + room.l, orientation: "v" }
    ];
    sides.forEach(side => {
      splitWallSide(room, side, rooms).forEach((part, index) => {
        segments.push({
          id: `${room.id}-${side.side}-${index + 1}`,
          roomId: room.id,
          adjacentRoomId: part.adjacentRoomId || null,
          side: side.side,
          x1: part.x1,
          y1: part.y1,
          x2: part.x2,
          y2: part.y2,
          orientation: side.orientation,
          exterior: !part.adjacentRoomId,
          thickness: part.adjacentRoomId ? standards.interiorWall : standards.externalWall
        });
      });
    });
  });
  return segments;
}

function splitWallSide(room, side, rooms) {
  const length = side.orientation === "h" ? Math.abs(side.x2 - side.x1) : Math.abs(side.y2 - side.y1);
  const intervals = [];
  rooms.forEach(other => {
    if (other.id === room.id) return;
    const overlap = adjacentOverlapInterval(room, other, side);
    if (overlap && overlap.end - overlap.start > 0.01) {
      intervals.push({ ...overlap, adjacentRoomId: other.id });
    }
  });
  const cuts = [0, length, ...intervals.flatMap(item => [item.start, item.end])]
    .map(value => +Math.max(0, Math.min(length, value)).toFixed(3))
    .filter((value, index, arr) => arr.indexOf(value) === index)
    .sort((a, b) => a - b);

  return cuts.slice(0, -1).map((start, index) => {
    const end = cuts[index + 1];
    if (end - start <= 0.01) return null;
    const adjacent = intervals.find(item => start >= item.start - 0.01 && end <= item.end + 0.01);
    return segmentPartFromOffset(side, start, end, adjacent?.adjacentRoomId || null);
  }).filter(Boolean);
}

function adjacentOverlapInterval(room, other, side) {
  const eps = 0.01;
  if (side.orientation === "h") {
    const sameLine = side.side === "top"
      ? Math.abs(other.y + other.l - room.y) < eps
      : Math.abs(other.y - (room.y + room.l)) < eps;
    if (!sameLine) return null;
    const startAbs = Math.max(room.x, other.x);
    const endAbs = Math.min(room.x + room.w, other.x + other.w);
    if (endAbs - startAbs <= 0.01) return null;
    return { start: startAbs - room.x, end: endAbs - room.x };
  }
  const sameLine = side.side === "left"
    ? Math.abs(other.x + other.w - room.x) < eps
    : Math.abs(other.x - (room.x + room.w)) < eps;
  if (!sameLine) return null;
  const startAbs = Math.max(room.y, other.y);
  const endAbs = Math.min(room.y + room.l, other.y + other.l);
  if (endAbs - startAbs <= 0.01) return null;
  return { start: startAbs - room.y, end: endAbs - room.y };
}

function segmentPartFromOffset(side, start, end, adjacentRoomId) {
  if (side.orientation === "h") {
    const baseX = Math.min(side.x1, side.x2);
    return {
      x1: baseX + start,
      y1: side.y1,
      x2: baseX + end,
      y2: side.y1,
      adjacentRoomId
    };
  }
  const baseY = Math.min(side.y1, side.y2);
  return {
    x1: side.x1,
    y1: baseY + start,
    x2: side.x1,
    y2: baseY + end,
    adjacentRoomId
  };
}

function findAdjacentRoom(room, side, rooms) {
  const eps = 0.01;
  return rooms.find(other => {
    if (other.id === room.id) return false;
    if (side.orientation === "h") {
      const sameLine = side.side === "top" ? Math.abs(other.y + other.l - room.y) < eps : Math.abs(other.y - (room.y + room.l)) < eps;
      return sameLine && rangesOverlap(room.x, room.x + room.w, other.x, other.x + other.w) > 0.35;
    }
    const sameLine = side.side === "left" ? Math.abs(other.x + other.w - room.x) < eps : Math.abs(other.x - (room.x + room.w)) < eps;
    return sameLine && rangesOverlap(room.y, room.y + room.l, other.y, other.y + other.l) > 0.35;
  });
}

function rangesOverlap(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

function normalizeOpenings(openings = {}) {
  const normalize = (items, kind) => Array.isArray(items)
    ? items.map((item, index) => ({
      id: item.id || `${kind}-${index + 1}`,
      roomId: item.roomId || null,
      adjacentRoomId: item.adjacentRoomId || null,
      side: item.side || null,
      orientation: item.orientation || null,
      x: item.x === null || item.x === undefined ? null : num(item.x),
      y: item.y === null || item.y === undefined ? null : num(item.y),
      x1: item.x1 === null || item.x1 === undefined ? null : num(item.x1),
      y1: item.y1 === null || item.y1 === undefined ? null : num(item.y1),
      x2: item.x2 === null || item.x2 === undefined ? null : num(item.x2),
      y2: item.y2 === null || item.y2 === undefined ? null : num(item.y2),
      width: num(item.width, kind === "doors" ? 0.9 : 1.2),
      height: num(item.height, kind === "doors" ? 2.1 : 1.4),
      sill: num(item.sill, kind === "doors" ? 0 : 0.9),
      offset: num(item.offset, 0),
      source: item.source || "manual"
    })).filter(item => item.width > 0)
    : [];
  return { doors: normalize(openings.doors, "doors"), windows: normalize(openings.windows, "windows") };
}

function hasPlacedOpenings(items = []) {
  return items.some(isPlacedOpening);
}

function isPlacedOpening(item = {}) {
  return Boolean(
    (item.roomId && item.side) ||
    (item.orientation && item.x !== null && item.y !== null)
  );
}

function inferOpenings(rooms, segments, bounds, standards, manual) {
  const notes = [];
  const doors = manual.doors.filter(isPlacedOpening);
  const windows = manual.windows.filter(isPlacedOpening);
  const corridor = rooms.find(room => room.type === "corridor");
  const used = [];

  rooms.forEach(room => {
    if (room.type === "corridor") return;
    const shared = segments.find(segment =>
      segment.roomId === room.id &&
      !segment.exterior &&
      (!corridor || segment.adjacentRoomId === corridor.id) &&
      segmentLength(segment) >= standards.doorWidth + 0.7
    );
    if (shared) {
      doors.push(openingFromSegment(shared, standards.doorWidth, 2.1, "door", "auto_inferred"));
      used.push(shared.id);
      return;
    }
    const fallback = segments.find(segment => segment.roomId === room.id && segment.exterior && segmentLength(segment) >= standards.doorWidth + 0.7);
    if (fallback) doors.push(openingFromSegment(fallback, standards.doorWidth, 2.1, "door", "auto_inferred"));
    else notes.push(`Door skipped for ${room.name}: no segment long enough.`);
  });

  const entrance = longestSegment(segments.filter(segment => segment.exterior && segmentLength(segment) >= standards.entranceDoorWidth + 0.8 && !used.includes(segment.id)));
  if (entrance) doors.unshift(openingFromSegment(entrance, standards.entranceDoorWidth, 2.1, "entrance", "auto_inferred"));

  rooms.forEach(room => {
    if (room.type === "corridor") return;
    const exteriorSegments = segments
      .filter(segment => segment.roomId === room.id && segment.exterior && segmentLength(segment) >= standards.windowWidth + 0.7)
      .sort((a, b) => segmentLength(b) - segmentLength(a));
    const count = room.area > 22 ? 2 : 1;
    exteriorSegments.slice(0, count).forEach(segment => {
      windows.push(openingFromSegment(segment, standards.windowWidth, standards.windowHeight, "window", "auto_inferred"));
    });
    if (!exteriorSegments.length) notes.push(`Window skipped for ${room.name}: no exterior segment long enough.`);
  });

  return { doors: compactOpenings(doors), windows: compactOpenings(windows), notes };
}

function segmentLength(segment) {
  return segment.orientation === "h" ? Math.abs(segment.x2 - segment.x1) : Math.abs(segment.y2 - segment.y1);
}

function longestSegment(segments) {
  return segments.sort((a, b) => segmentLength(b) - segmentLength(a))[0] || null;
}

function openingFromSegment(segment, width, height, kind, source) {
  const length = segmentLength(segment);
  return {
    id: `${kind}-${segment.id}`,
    roomId: segment.roomId,
    side: segment.side,
    width,
    height,
    offset: Math.max(0.35, (length - width) / 2),
    source,
    segmentId: segment.id
  };
}

function compactOpenings(items) {
  const seen = new Set();
  return items.filter(item => {
    const key = `${item.roomId}-${item.side}-${item.width}-${Math.round(item.offset * 10)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildAxes(rooms) {
  const xs = [...new Set(rooms.flatMap(room => [room.x, room.x + room.w]).map(value => +value.toFixed(2)))].sort((a, b) => a - b);
  const ys = [...new Set(rooms.flatMap(room => [room.y, room.y + room.l]).map(value => +value.toFixed(2)))].sort((a, b) => a - b);
  return { xs, ys };
}

function renderPlanSvg(model) {
  const { rooms, bounds, standards, openings, axes, segments } = model;
  const planW = Math.max(1, bounds.maxX - bounds.minX);
  const planH = Math.max(1, bounds.maxY - bounds.minY);
  const vbW = 920;
  const vbH = 620;
  const pad = 76;
  const scale = Math.min((vbW - pad * 2) / planW, (vbH - pad * 2) / planH);
  const toX = x => pad + (x - bounds.minX) * scale;
  const toY = y => pad + (y - bounds.minY) * scale;
  const sw = Math.max(2, standards.interiorWall * scale);
  const ew = Math.max(5, standards.externalWall * scale);
  const roomShapes = rooms.map(room => {
    const x = toX(room.x);
    const y = toY(room.y);
    const w = room.w * scale;
    const h = room.l * scale;
    const label = `${room.name}\n${meters(room.w)} x ${meters(room.l)} m\n${meters(room.area)} m2`;
    return `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#c9c9c9" stroke-width="0.6"/>${svgText(label, x + w / 2, y + h / 2 - 16, 13)}</g>`;
  }).join("");
  const wallSvg = renderWallSegments(segments, toX, toY, sw, ew);
  const openingSvg = [...openings.doors.map(item => renderDoor(item, rooms, toX, toY, scale)), ...openings.windows.map(item => renderWindow(item, rooms, toX, toY, scale))].join("");
  return `<svg class="archSvg" viewBox="0 0 ${vbW} ${vbH}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <marker id="dimArrow" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,4 L8,0 L8,8 Z" fill="#111"/></marker>
    </defs>
    <rect x="0" y="0" width="${vbW}" height="${vbH}" fill="#fff"/>
    ${renderGridAxes(axes, bounds, toX, toY, vbW, vbH, pad)}
    ${roomShapes}
    ${wallSvg}
    ${openingSvg}
    ${renderDimensions(bounds, axes, toX, toY, planW, planH)}
  </svg>`;
}

function renderWallSegments(segments = [], toX, toY, sw, ew) {
  const unique = [];
  const seen = new Set();
  segments
    .slice()
    .sort((a, b) => (a.exterior === b.exterior ? 0 : a.exterior ? 1 : -1))
    .forEach(segment => {
      const x1 = +segment.x1.toFixed(3);
      const y1 = +segment.y1.toFixed(3);
      const x2 = +segment.x2.toFixed(3);
      const y2 = +segment.y2.toFixed(3);
      const a = `${x1},${y1}`;
      const b = `${x2},${y2}`;
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (seen.has(key)) return;
      seen.add(key);
      unique.push(segment);
    });
  return unique.map(segment => {
    const stroke = segment.exterior ? ew : sw;
    const hatch = segment.exterior
      ? `<line x1="${toX(segment.x1)}" y1="${toY(segment.y1)}" x2="${toX(segment.x2)}" y2="${toY(segment.y2)}" stroke="#777" stroke-width="${Math.max(1, stroke - 3)}" stroke-dasharray="2 3" stroke-linecap="square"/>`
      : "";
    return `<g>
      <line x1="${toX(segment.x1)}" y1="${toY(segment.y1)}" x2="${toX(segment.x2)}" y2="${toY(segment.y2)}" stroke="#111" stroke-width="${stroke}" stroke-linecap="square"/>
      ${hatch}
    </g>`;
  }).join("");
}

function renderGridAxes(axes, bounds, toX, toY, vbW, vbH, pad) {
  const cols = axes.xs.map((x, i) => {
    const sx = toX(x);
    return `<line x1="${sx}" y1="${pad - 28}" x2="${sx}" y2="${vbH - pad + 28}" stroke="#999" stroke-dasharray="6 5"/>
      <circle cx="${sx}" cy="${pad - 39}" r="14" fill="#fff" stroke="#111"/><text x="${sx}" y="${pad - 34}" text-anchor="middle" font-size="13">${i + 1}</text>`;
  }).join("");
  const rows = axes.ys.map((y, i) => {
    const sy = toY(y);
    const label = String.fromCharCode(65 + i);
    return `<line x1="${pad - 28}" y1="${sy}" x2="${vbW - pad + 28}" y2="${sy}" stroke="#999" stroke-dasharray="6 5"/>
      <circle cx="${pad - 42}" cy="${sy}" r="14" fill="#fff" stroke="#111"/><text x="${pad - 42}" y="${sy + 5}" text-anchor="middle" font-size="13">${label}</text>`;
  }).join("");
  return cols + rows;
}

function renderDoor(opening, rooms, toX, toY, scale) {
  const room = rooms.find(item => item.id === opening.roomId);
  const width = opening.width * scale;
  const o = openingPosition(opening, room, toX, toY, scale);
  if (!o) return "";
  if (o.orientation === "h") {
    const swing = o.side === "bottom" ? 1 : -1;
    return `<line x1="${o.x}" y1="${o.y}" x2="${o.x + width}" y2="${o.y}" stroke="#fff" stroke-width="9"/>
      <path d="M${o.x},${o.y} A${width},${width} 0 0 ${swing > 0 ? 0 : 1} ${o.x + width},${o.y + swing * width}" fill="none" stroke="#111" stroke-width="1.4"/>
      <line x1="${o.x}" y1="${o.y}" x2="${o.x}" y2="${o.y + swing * width}" stroke="#111" stroke-width="1.4"/>`;
  }
  const swing = o.side === "left" ? -1 : 1;
  return `<line x1="${o.x}" y1="${o.y}" x2="${o.x}" y2="${o.y + width}" stroke="#fff" stroke-width="9"/>
    <path d="M${o.x},${o.y} A${width},${width} 0 0 ${swing > 0 ? 0 : 1} ${o.x + swing * width},${o.y + width}" fill="none" stroke="#111" stroke-width="1.4"/>
    <line x1="${o.x}" y1="${o.y}" x2="${o.x + swing * width}" y2="${o.y}" stroke="#111" stroke-width="1.4"/>`;
}

function renderWindow(opening, rooms, toX, toY, scale) {
  const room = rooms.find(item => item.id === opening.roomId);
  const width = opening.width * scale;
  const o = openingPosition(opening, room, toX, toY, scale);
  if (!o) return "";
  if (o.orientation === "h") {
    return `<line x1="${o.x}" y1="${o.y}" x2="${o.x + width}" y2="${o.y}" stroke="#fff" stroke-width="9"/>
      <line x1="${o.x}" y1="${o.y - 3}" x2="${o.x + width}" y2="${o.y - 3}" stroke="#111" stroke-width="1"/>
      <line x1="${o.x}" y1="${o.y + 3}" x2="${o.x + width}" y2="${o.y + 3}" stroke="#111" stroke-width="1"/>`;
  }
  return `<line x1="${o.x}" y1="${o.y}" x2="${o.x}" y2="${o.y + width}" stroke="#fff" stroke-width="9"/>
    <line x1="${o.x - 3}" y1="${o.y}" x2="${o.x - 3}" y2="${o.y + width}" stroke="#111" stroke-width="1"/>
    <line x1="${o.x + 3}" y1="${o.y}" x2="${o.x + 3}" y2="${o.y + width}" stroke="#111" stroke-width="1"/>`;
}

function openingPosition(opening, room, toX, toY, scale) {
  if (opening.orientation && opening.x !== null && opening.y !== null) {
    return {
      orientation: opening.orientation,
      side: opening.side,
      x: toX(opening.x),
      y: toY(opening.y)
    };
  }
  if (!room) return null;
  const offset = opening.offset * scale;
  if (opening.side === "top") return { orientation: "h", x: toX(room.x) + offset, y: toY(room.y) };
  if (opening.side === "bottom") return { orientation: "h", x: toX(room.x) + offset, y: toY(room.y + room.l) };
  if (opening.side === "left") return { orientation: "v", x: toX(room.x), y: toY(room.y) + offset };
  if (opening.side === "right") return { orientation: "v", x: toX(room.x + room.w), y: toY(room.y) + offset };
  return null;
}

function renderDimensions(bounds, axes, toX, toY, planW, planH) {
  const x1 = toX(bounds.minX);
  const x2 = toX(bounds.maxX);
  const y1 = toY(bounds.minY);
  const y2 = toY(bounds.maxY);
  const bottom = y2 + 42;
  const top = y1 - 28;
  const left = x1 - 42;
  const chain = axes.xs.slice(1).map((x, i) => {
    const prev = axes.xs[i];
    const sx1 = toX(prev);
    const sx2 = toX(x);
    return `<line x1="${sx1}" y1="${top}" x2="${sx2}" y2="${top}" stroke="#111" marker-start="url(#dimArrow)" marker-end="url(#dimArrow)"/><text x="${(sx1 + sx2) / 2}" y="${top - 6}" text-anchor="middle" font-size="11">${meters(x - prev)}</text>`;
  }).join("");
  return `${chain}<line x1="${x1}" y1="${bottom}" x2="${x2}" y2="${bottom}" stroke="#111" marker-start="url(#dimArrow)" marker-end="url(#dimArrow)"/>
    <text x="${(x1 + x2) / 2}" y="${bottom - 8}" text-anchor="middle" font-size="13">${meters(planW)} m</text>
    <line x1="${left}" y1="${y1}" x2="${left}" y2="${y2}" stroke="#111" marker-start="url(#dimArrow)" marker-end="url(#dimArrow)"/>
    <text x="${left - 12}" y="${(y1 + y2) / 2}" text-anchor="middle" font-size="13" transform="rotate(-90 ${left - 12} ${(y1 + y2) / 2})">${meters(planH)} m</text>`;
}

function svgText(text, x, y, size) {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Arial" font-size="${size}" font-weight="700">${text.split("\n").map((line, index) => `<tspan x="${x}" dy="${index ? size + 3 : 0}">${esc(line)}</tspan>`).join("")}</text>`;
}

function renderRoomSchedule(rooms) {
  const total = rooms.reduce((sum, room) => sum + room.area, 0);
  const rows = rooms.map((room, index) => `<tr><td>${index + 1}</td><td>${esc(room.name)}</td><td>${meters(room.w)} x ${meters(room.l)}</td><td>${meters(room.area)}</td></tr>`).join("");
  return `<div class="archBox"><h3>ROOM SCHEDULE</h3><table><thead><tr><th>No.</th><th>ROOM</th><th>DIM.</th><th>AREA</th></tr></thead><tbody>${rows}<tr><th colspan="3">TOTAL NET AREA</th><th>${meters(total)} m2</th></tr></tbody></table></div>`;
}

function renderOpeningSchedule(openings) {
  const rows = [
    ...openings.doors.map((item, index) => `<tr><td>D${index + 1}</td><td>Door</td><td>${meters(item.width)} x ${meters(item.height)}</td><td>${esc(item.source)}</td></tr>`),
    ...openings.windows.map((item, index) => `<tr><td>W${index + 1}</td><td>Window</td><td>${meters(item.width)} x ${meters(item.height)}</td><td>${esc(item.source)}</td></tr>`)
  ].join("");
  return `<div class="archBox"><h3>OPENINGS</h3><table><thead><tr><th>ID</th><th>TYPE</th><th>SIZE</th><th>SOURCE</th></tr></thead><tbody>${rows || `<tr><td colspan="4">No openings</td></tr>`}</tbody></table></div>`;
}

function renderLegend(standards) {
  return `<div class="archBox"><h3>LEGEND</h3>
    <div class="legendItem"><span class="legendSample"></span><span>LOAD-BEARING WALL<br>THK ${meters(standards.externalWall)} m</span></div>
    <div class="legendItem"><span class="legendSample thin"></span><span>INTERIOR WALL<br>THK ${meters(standards.interiorWall)} m</span></div>
    <div class="legendItem"><span class="legendSample window"></span><span>WINDOW</span></div>
    <div class="legendItem"><span class="legendSample door"></span><span>DOOR 90 SWING</span></div>
  </div>`;
}

function renderNorthArrow() {
  return `<svg viewBox="0 0 120 82" style="width:100%;height:24mm" xmlns="http://www.w3.org/2000/svg">
    <text x="60" y="14" text-anchor="middle" font-size="17" font-weight="700">N</text>
    <circle cx="60" cy="47" r="28" fill="none" stroke="#111"/>
    <path d="M60 18 L76 74 L60 63 L44 74 Z" fill="#111"/>
    <line x1="60" y1="4" x2="60" y2="80" stroke="#111"/>
    <line x1="22" y1="47" x2="98" y2="47" stroke="#111"/>
  </svg>`;
}
