/* ============================================================
   BuildAI — Interaktiv Planner + 3D uy modeli (Three.js)
   ============================================================ */

const ORANGE = "#ff7a00";
const GRID_M = 0.25;            // snap qadami (metr)
const WORLD_PAD = 2;            // chizmada atrofdagi bo'sh joy (metr)

/* Planner holati (localStorage da saqlanadi) */
let planner = loadPlanner();

function defaultPlanner() {
  return {
    floors: 2,
    floorHeight: 3,
    wallThickness: 0.25,
    style: "Modern",
    wallType: "brick",
    roofType: "metal",
    manualOpenings: [],
    rooms: [
      { id: rid(), name: "Mehmonxona", x: 0,   y: 0,   w: 5, l: 4 },
      { id: rid(), name: "Oshxona",    x: 5,   y: 0,   w: 3.5, l: 4 },
      { id: rid(), name: "Yotoqxona",  x: 0,   y: 4,   w: 4,  l: 3.5 },
      { id: rid(), name: "Hammom",     x: 4,   y: 4,   w: 2,  l: 3.5 },
      { id: rid(), name: "Koridor",    x: 6,   y: 4,   w: 2.5, l: 3.5 }
    ]
  };
}
function rid() { return "r" + Math.random().toString(36).slice(2, 8); }
function loadPlanner() {
  try {
    const s = JSON.parse(localStorage.getItem("buildai_plan") || "null");
    if (s && Array.isArray(s.rooms) && s.rooms.length) {
      if (!Array.isArray(s.manualOpenings)) s.manualOpenings = [];
      return s;
    }
  } catch (e) {}
  return defaultPlanner();
}
function savePlanner() {
  localStorage.setItem("buildai_plan", JSON.stringify(planner));
  syncFormFromPlanner();
}

/* Planner ma'lumotini eski forma inputlari bilan sinxronlash
   (AI smeta /api/plan shu inputlardan o'qiydi) */
function syncFormFromPlanner() {
  const floorArea = footprintArea();
  const area = totalArea();
  const rooms = planner.rooms.length;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set("area", +floorArea.toFixed(1));
  set("pTotalArea", +area.toFixed(1));
  set("rooms", rooms);
  set("floors", planner.floors);
  // selectlarni ham moslab qo'yamiz
  const sel = (id, v) => { const el = document.getElementById(id); if (el) { el.value = v; } };
  sel("style", planner.style);
  sel("wallType", planner.wallType);
  sel("roofType", planner.roofType);
}
function footprintArea() {
  let a = 0;
  planner.rooms.forEach(r => a += r.w * r.l);
  return a;
}
function totalArea() {
  // bir qavat maydoni × qavatlar soni
  return footprintArea() * planner.floors;
}

function roomType(room = {}) {
  const name = String(room.name || "").toLowerCase();
  if (/koridor|corridor|hall/i.test(name)) return "corridor";
  if (/hammom|bath|wc|san/i.test(name)) return "wet";
  if (/oshxona|kitchen/i.test(name)) return "kitchen";
  return "room";
}

function adjacentRoomForSide(room, side, rooms = planner.rooms) {
  const eps = 0.01;
  return rooms.find(other => {
    if (other.id === room.id) return false;
    if (side.orientation === "h") {
      const sameLine = side.side === "top"
        ? Math.abs(other.y + other.l - room.y) < eps
        : Math.abs(other.y - (room.y + room.l)) < eps;
      return sameLine && rangeOverlap(room.x, room.x + room.w, other.x, other.x + other.w) > 0.35;
    }
    const sameLine = side.side === "left"
      ? Math.abs(other.x + other.w - room.x) < eps
      : Math.abs(other.x - (room.x + room.w)) < eps;
    return sameLine && rangeOverlap(room.y, room.y + room.l, other.y, other.y + other.l) > 0.35;
  });
}

function rangeOverlap(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

function roomWallSides(room) {
  return [
    { side: "top", x1: room.x, y1: room.y, x2: room.x + room.w, y2: room.y, orientation: "h" },
    { side: "bottom", x1: room.x, y1: room.y + room.l, x2: room.x + room.w, y2: room.y + room.l, orientation: "h" },
    { side: "left", x1: room.x, y1: room.y, x2: room.x, y2: room.y + room.l, orientation: "v" },
    { side: "right", x1: room.x + room.w, y1: room.y, x2: room.x + room.w, y2: room.y + room.l, orientation: "v" }
  ];
}

function segmentLen(segment) {
  return segment.orientation === "h" ? Math.abs(segment.x2 - segment.x1) : Math.abs(segment.y2 - segment.y1);
}

function plannerOpeningFromSide(segment, { kind, width, height, sill = 0, source }) {
  const length = segmentLen(segment);
  const safeWidth = Math.max(0.45, Math.min(width, Math.max(0.45, length - 0.7)));
  const offset = Math.max(0.35, (length - safeWidth) / 2);
  const x = segment.orientation === "h" ? Math.min(segment.x1, segment.x2) + offset : segment.x1;
  const y = segment.orientation === "h" ? segment.y1 : Math.min(segment.y1, segment.y2) + offset;
  return {
    id: `${kind}-${segment.roomId}-${segment.side}`,
    kind,
    roomId: segment.roomId,
    adjacentRoomId: segment.adjacentRoomId || null,
    side: segment.side,
    orientation: segment.orientation,
    x: +x.toFixed(2),
    y: +y.toFixed(2),
    width: +safeWidth.toFixed(2),
    height,
    sill,
    offset: +offset.toFixed(2),
    source
  };
}

function plannerOpeningsForRooms(rooms = planner.rooms) {
  const manual = normalizeManualOpenings(rooms);
  if (manual.doors.length || manual.windows.length) return manual;

  const sides = rooms.flatMap(room => roomWallSides(room).map(side => {
    const adjacent = adjacentRoomForSide(room, side, rooms);
    return {
      ...side,
      id: `${room.id}-${side.side}`,
      roomId: room.id,
      adjacentRoomId: adjacent?.id || null,
      exterior: !adjacent
    };
  }));
  const corridor = rooms.find(room => roomType(room) === "corridor");
  const doors = [];
  const windows = [];
  const used = new Set();

  rooms.forEach(room => {
    if (roomType(room) === "corridor") return;
    const shared = sides.find(side =>
      side.roomId === room.id &&
      !side.exterior &&
      (!corridor || side.adjacentRoomId === corridor.id) &&
      segmentLen(side) >= 1.55
    );
    if (shared) {
      doors.push(plannerOpeningFromSide(shared, {
        kind: "door",
        width: roomType(room) === "wet" ? 0.75 : 0.9,
        height: 2.1,
        source: "planner_coordinate_shared_wall"
      }));
      used.add(shared.id);
    }
  });

  const entrance = sides
    .filter(side => side.exterior && segmentLen(side) >= 1.75 && !used.has(side.id))
    .sort((a, b) => {
      const ay = Math.max(a.y1, a.y2);
      const by = Math.max(b.y1, b.y2);
      if (Math.abs(by - ay) > 0.01) return by - ay;
      return segmentLen(b) - segmentLen(a);
    })[0];
  if (entrance) {
    doors.unshift(plannerOpeningFromSide(entrance, {
      kind: "entrance",
      width: 1.05,
      height: 2.1,
      source: "planner_coordinate_entrance"
    }));
  }

  rooms.forEach(room => {
    if (roomType(room) === "corridor") return;
    sides
      .filter(side => side.roomId === room.id && side.exterior && segmentLen(side) >= 1.9)
      .sort((a, b) => segmentLen(b) - segmentLen(a))
      .slice(0, room.w * room.l > 22 ? 2 : 1)
      .forEach((side, index) => {
        windows.push(plannerOpeningFromSide(side, {
          kind: "window",
          width: Math.min(1.5, Math.max(1.05, segmentLen(side) * 0.32)),
          height: 1.4,
          sill: 0.9,
          source: index ? "planner_coordinate_secondary_window" : "planner_coordinate_exterior_wall"
        }));
      });
  });

  const dedupe = items => {
    const seen = new Set();
    return items.filter(item => {
      const key = `${item.kind}-${item.roomId}-${item.side}-${item.x}-${item.y}-${item.width}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  };

  return { doors: dedupe(doors), windows: dedupe(windows) };
}

function normalizeManualOpenings(rooms = planner.rooms) {
  const doors = [];
  const windows = [];
  const items = Array.isArray(planner.manualOpenings) ? planner.manualOpenings : [];
  items.forEach(item => {
    const room = rooms.find(r => r.id === item.roomId);
    if (!room) return;
    const opening = openingFromRoomSide(room, {
      id: item.id,
      kind: item.kind,
      side: item.side,
      offset: Number(item.offset),
      width: Number(item.width),
      height: Number(item.height),
      sill: Number(item.sill),
      source: "planner_manual_coordinate"
    });
    if (!opening) return;
    if (opening.kind === "window") windows.push(opening);
    else doors.push(opening);
  });
  return { doors, windows };
}

function openingFromRoomSide(room, config = {}) {
  const side = roomWallSides(room).find(item => item.side === config.side);
  if (!side) return null;
  const length = segmentLen(side);
  const kind = config.kind === "window" ? "window" : "door";
  const width = Math.max(kind === "window" ? 0.5 : 0.65, Math.min(Number(config.width) || (kind === "window" ? 1.2 : 0.9), Math.max(0.45, length - 0.2)));
  const offset = Math.max(0, Math.min(Number(config.offset) || 0, Math.max(0, length - width)));
  const x = side.orientation === "h" ? Math.min(side.x1, side.x2) + offset : side.x1;
  const y = side.orientation === "h" ? side.y1 : Math.min(side.y1, side.y2) + offset;
  const adjacent = adjacentRoomForSide(room, side, planner.rooms);
  return {
    id: config.id || `${kind}-${room.id}-${side.side}-${Date.now()}`,
    kind,
    roomId: room.id,
    adjacentRoomId: adjacent?.id || null,
    side: side.side,
    orientation: side.orientation,
    x: +x.toFixed(2),
    y: +y.toFixed(2),
    width: +width.toFixed(2),
    height: +(Number(config.height) || (kind === "window" ? 1.4 : 2.1)).toFixed(2),
    sill: +(Number(config.sill) || (kind === "window" ? 0.9 : 0)).toFixed(2),
    offset: +offset.toFixed(2),
    source: config.source || "planner_manual_coordinate"
  };
}

/* ============================================================
   2D PLANNER — canvas chizish + drag/resize
   ============================================================ */
let selectedId = null;
let selectedOpeningId = null;
let pcv, pctx, view = { scale: 30, ox: 20, oy: 20 };

function bounds() {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  planner.rooms.forEach(r => {
    minX = Math.min(minX, r.x); minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.l);
  });
  if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: 10, maxY: 8 };
  return { minX, minY, maxX, maxY };
}

function fitView() {
  if (!pcv) return;
  const b = bounds();
  const wW = (b.maxX - b.minX) + WORLD_PAD * 2;
  const wH = (b.maxY - b.minY) + WORLD_PAD * 2;
  const sx = pcv.width / wW, sy = pcv.height / wH;
  view.scale = Math.min(sx, sy);
  const drawW = (b.maxX - b.minX) * view.scale;
  const drawH = (b.maxY - b.minY) * view.scale;
  view.ox = (pcv.width - drawW) / 2 - b.minX * view.scale;
  view.oy = (pcv.height - drawH) / 2 - b.minY * view.scale;
}

const w2s = (mx, my) => ({ x: view.ox + mx * view.scale, y: view.oy + my * view.scale });
const s2w = (px, py) => ({ x: (px - view.ox) / view.scale, y: (py - view.oy) / view.scale });
const snap = v => Math.round(v / GRID_M) * GRID_M;

function drawPlanner() {
  if (!pctx) return;
  if (!drag) fitView();
  const W = pcv.width, H = pcv.height;
  pctx.clearRect(0, 0, W, H);
  pctx.fillStyle = "#fffdfa";
  pctx.fillRect(0, 0, W, H);

  // grid (1 metr)
  pctx.strokeStyle = "rgba(255,122,0,.10)";
  pctx.lineWidth = 1;
  const b = bounds();
  for (let m = Math.floor(b.minX - WORLD_PAD); m <= Math.ceil(b.maxX + WORLD_PAD); m++) {
    const p = w2s(m, 0);
    pctx.beginPath(); pctx.moveTo(p.x, 0); pctx.lineTo(p.x, H); pctx.stroke();
  }
  for (let m = Math.floor(b.minY - WORLD_PAD); m <= Math.ceil(b.maxY + WORLD_PAD); m++) {
    const p = w2s(0, m);
    pctx.beginPath(); pctx.moveTo(0, p.y); pctx.lineTo(W, p.y); pctx.stroke();
  }

  // xonalar
  planner.rooms.forEach(r => {
    const p = w2s(r.x, r.y);
    const w = r.w * view.scale, h = r.l * view.scale;
    const sel = r.id === selectedId;
    pctx.fillStyle = sel ? "rgba(255,122,0,.18)" : "rgba(255,122,0,.07)";
    pctx.strokeStyle = sel ? ORANGE : "#ffb45d";
    pctx.lineWidth = sel ? 3 : 2;
    roundRect(pctx, p.x, p.y, w, h, 6); pctx.fill(); pctx.stroke();

    // nom va o'lcham
    pctx.fillStyle = "#27180a";
    pctx.font = "600 13px Inter, Arial";
    pctx.textAlign = "center";
    pctx.fillText(r.name, p.x + w / 2, p.y + h / 2 - 2);
    pctx.fillStyle = ORANGE;
    pctx.font = "11px Inter, Arial";
    pctx.fillText(`${r.w}×${r.l} m`, p.x + w / 2, p.y + h / 2 + 14);

    // resize handle (pastki o'ng burchak)
    if (sel) {
      pctx.fillStyle = ORANGE;
      pctx.fillRect(p.x + w - 9, p.y + h - 9, 9, 9);
    }
  });

  drawCadDimensions();
  drawPlannerOpenings();

  // o'lcham masshtabi
  pctx.fillStyle = "#7a5d42";
  pctx.font = "11px Inter, Arial";
  pctx.textAlign = "left";
  pctx.fillText(`Jami: ${Math.round(totalArea())} m² · ${planner.rooms.length} xona · ${planner.floors} qavat`, 12, H - 12);
}

function drawPlannerOpenings() {
  const openings = plannerOpeningsForRooms(planner.rooms);
  const drawOpening = (opening, color, label) => {
    const start = w2s(opening.x, opening.y);
    const selected = opening.id === selectedOpeningId;
    pctx.save();
    pctx.lineCap = "round";
    pctx.strokeStyle = selected ? "rgba(17,24,39,.24)" : "#fffdfa";
    pctx.lineWidth = selected ? 12 : 8;
    if (opening.orientation === "h") {
      const end = w2s(opening.x + opening.width, opening.y);
      pctx.beginPath(); pctx.moveTo(start.x, start.y); pctx.lineTo(end.x, end.y); pctx.stroke();
      pctx.strokeStyle = color;
      pctx.lineWidth = selected ? 5 : 3;
      pctx.beginPath(); pctx.moveTo(start.x, start.y); pctx.lineTo(end.x, end.y); pctx.stroke();
      if (label === "D") {
        const swing = opening.side === "bottom" ? 1 : -1;
        pctx.strokeStyle = "rgba(39,24,10,.75)";
        pctx.lineWidth = 1.5;
        pctx.beginPath();
        pctx.arc(start.x, start.y, opening.width * view.scale, 0, swing > 0 ? Math.PI / 2 : -Math.PI / 2, swing < 0);
        pctx.stroke();
      }
    } else {
      const end = w2s(opening.x, opening.y + opening.width);
      pctx.beginPath(); pctx.moveTo(start.x, start.y); pctx.lineTo(end.x, end.y); pctx.stroke();
      pctx.strokeStyle = color;
      pctx.lineWidth = selected ? 5 : 3;
      pctx.beginPath(); pctx.moveTo(start.x, start.y); pctx.lineTo(end.x, end.y); pctx.stroke();
      if (label === "D") {
        const swing = opening.side === "left" ? -1 : 1;
        pctx.strokeStyle = "rgba(39,24,10,.75)";
        pctx.lineWidth = 1.5;
        pctx.beginPath();
        pctx.arc(start.x, start.y, opening.width * view.scale, 0, swing > 0 ? Math.PI / 2 : -Math.PI / 2, swing < 0);
        pctx.stroke();
      }
    }
    pctx.restore();
  };
  openings.windows.forEach(opening => drawOpening(opening, "#0f9b9b", "W"));
  openings.doors.forEach(opening => drawOpening(opening, ORANGE, "D"));
}

function drawCadDimensions() {
  const b = bounds();
  const topLeft = w2s(b.minX, b.minY);
  const topRight = w2s(b.maxX, b.minY);
  const bottomLeft = w2s(b.minX, b.maxY);
  const leftTop = w2s(b.minX, b.minY);
  const leftBottom = w2s(b.minX, b.maxY);
  const offset = 28;
  pctx.save();
  pctx.strokeStyle = "rgba(39,24,10,.55)";
  pctx.fillStyle = "rgba(39,24,10,.72)";
  pctx.lineWidth = 1;
  pctx.font = "10px Inter, Arial";
  pctx.textAlign = "center";

  pctx.beginPath();
  pctx.moveTo(topLeft.x, topLeft.y - offset);
  pctx.lineTo(topRight.x, topRight.y - offset);
  pctx.moveTo(topLeft.x, topLeft.y - offset - 6);
  pctx.lineTo(topLeft.x, topLeft.y - offset + 6);
  pctx.moveTo(topRight.x, topRight.y - offset - 6);
  pctx.lineTo(topRight.x, topRight.y - offset + 6);
  pctx.stroke();
  pctx.fillText(`${+(b.maxX - b.minX).toFixed(2)} m`, (topLeft.x + topRight.x) / 2, topLeft.y - offset - 8);

  pctx.textAlign = "right";
  pctx.beginPath();
  pctx.moveTo(leftTop.x - offset, leftTop.y);
  pctx.lineTo(leftBottom.x - offset, leftBottom.y);
  pctx.moveTo(leftTop.x - offset - 6, leftTop.y);
  pctx.lineTo(leftTop.x - offset + 6, leftTop.y);
  pctx.moveTo(leftBottom.x - offset - 6, leftBottom.y);
  pctx.lineTo(leftBottom.x - offset + 6, leftBottom.y);
  pctx.stroke();
  pctx.save();
  pctx.translate(leftTop.x - offset - 10, (leftTop.y + leftBottom.y) / 2);
  pctx.rotate(-Math.PI / 2);
  pctx.fillText(`${+(b.maxY - b.minY).toFixed(2)} m`, 0, 0);
  pctx.restore();

  const xAxes = uniqueSorted(planner.rooms.flatMap(r => [r.x, r.x + r.w]));
  const yAxes = uniqueSorted(planner.rooms.flatMap(r => [r.y, r.y + r.l]));
  pctx.textAlign = "center";
  xAxes.forEach((x, index) => {
    const p = w2s(x, b.minY);
    pctx.beginPath();
    pctx.setLineDash([4, 4]);
    pctx.moveTo(p.x, topLeft.y - 16);
    pctx.lineTo(p.x, bottomLeft.y + 16);
    pctx.stroke();
    pctx.setLineDash([]);
    pctx.beginPath();
    pctx.arc(p.x, topLeft.y - 46, 11, 0, Math.PI * 2);
    pctx.stroke();
    pctx.fillText(String(index + 1), p.x, topLeft.y - 42);
  });
  pctx.textAlign = "center";
  yAxes.forEach((y, index) => {
    const p = w2s(b.minX, y);
    pctx.beginPath();
    pctx.setLineDash([4, 4]);
    pctx.moveTo(topLeft.x - 16, p.y);
    pctx.lineTo(topRight.x + 16, p.y);
    pctx.stroke();
    pctx.setLineDash([]);
    pctx.beginPath();
    pctx.arc(topLeft.x - 50, p.y, 11, 0, Math.PI * 2);
    pctx.stroke();
    pctx.fillText(String.fromCharCode(65 + index), topLeft.x - 50, p.y + 4);
  });
  pctx.restore();
}

function uniqueSorted(values) {
  return [...new Set(values.map(v => +Number(v).toFixed(2)))].sort((a, b) => a - b);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* pointer interaksiyalari */
let drag = null; // {id, mode:'move'|'resize', offx, offy}
function setupCanvas() {
  pcv = document.getElementById("plannerCanvas");
  if (!pcv) return;
  pctx = pcv.getContext("2d");
  resizeCanvas();
  window.addEventListener("resize", () => { resizeCanvas(); drawPlanner(); });

  pcv.addEventListener("pointerdown", e => {
    const rect = pcv.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (pcv.width / rect.width);
    const py = (e.clientY - rect.top) * (pcv.height / rect.height);
    const opening = hitManualOpening(px, py);
    if (opening) {
      selectManualOpening(opening.id);
      return;
    }
    // tepadan pastga: oxirgi (ustki) xonani birinchi tekshiramiz
    for (let i = planner.rooms.length - 1; i >= 0; i--) {
      const r = planner.rooms[i];
      const p = w2s(r.x, r.y);
      const w = r.w * view.scale, h = r.l * view.scale;
      // resize handle?
      if (r.id === selectedId && px >= p.x + w - 12 && px <= p.x + w + 4 && py >= p.y + h - 12 && py <= p.y + h + 4) {
        drag = { id: r.id, mode: "resize" };
        pcv.setPointerCapture(e.pointerId);
        return;
      }
      if (px >= p.x && px <= p.x + w && py >= p.y && py <= p.y + h) {
        selectedId = r.id;
        selectedOpeningId = null;
        const wpt = s2w(px, py);
        drag = { id: r.id, mode: "move", offx: wpt.x - r.x, offy: wpt.y - r.y };
        renderRoomList(); drawPlanner();
        pcv.setPointerCapture(e.pointerId);
        return;
      }
    }
    selectedId = null; selectedOpeningId = null; renderRoomList(); drawPlanner();
  });

  pcv.addEventListener("pointermove", e => {
    if (!drag) return;
    const rect = pcv.getBoundingClientRect();
    const px = (e.clientX - rect.left) * (pcv.width / rect.width);
    const py = (e.clientY - rect.top) * (pcv.height / rect.height);
    const wpt = s2w(px, py);
    const r = planner.rooms.find(x => x.id === drag.id);
    if (!r) return;
    if (drag.mode === "move") {
      r.x = snap(wpt.x - drag.offx);
      r.y = snap(wpt.y - drag.offy);
    } else {
      r.w = Math.max(1, snap(wpt.x - r.x));
      r.l = Math.max(1, snap(wpt.y - r.y));
    }
    drawPlanner(); renderRoomList();
  });

  const end = e => { if (drag) { drag = null; savePlanner(); } };
  pcv.addEventListener("pointerup", end);
  pcv.addEventListener("pointercancel", end);
}

function resizeCanvas() {
  if (!pcv) return;
  const parent = pcv.parentElement;
  const w = parent.clientWidth - 0;
  pcv.width = Math.max(320, w);
  pcv.height = Math.round(pcv.width * 0.62);
  pcv.style.width = "100%";
  pcv.style.height = pcv.height + "px";
}

/* xona ro'yxati + tahrirlash paneli */
function renderRoomList() {
  const box = document.getElementById("roomList");
  if (!box) return;
  box.innerHTML = planner.rooms.map(r => {
    const sel = r.id === selectedId;
    return `<div class="roomRow ${sel ? "sel" : ""}" onclick="selectRoom('${r.id}')">
      <div class="rn">${r.name}</div>
      <div class="rd">
        <input type="number" step="0.25" value="${r.w}" onchange="editRoom('${r.id}','w',this.value)" onclick="event.stopPropagation()">
        <span>×</span>
        <input type="number" step="0.25" value="${r.l}" onchange="editRoom('${r.id}','l',this.value)" onclick="event.stopPropagation()">
        <span>m</span>
      </div>
      <button class="rdel" onclick="event.stopPropagation();deleteRoom('${r.id}')">✕</button>
    </div>`;
  }).join("");
  renderOpeningList();
}
function renderOpeningList() {
  const box = document.getElementById("openingList");
  if (!box) return;
  const items = Array.isArray(planner.manualOpenings) ? planner.manualOpenings : [];
  if (!items.length) {
    box.innerHTML = `<div class="openingEmpty">Manual opening yo‘q. Hozir planner avtomatik eshik/deraza taklif qiladi.</div>`;
    syncOpeningFormMode();
    return;
  }
  box.innerHTML = items.map(item => {
    const room = planner.rooms.find(r => r.id === item.roomId);
    const label = item.kind === "window" ? "Deraza" : "Eshik";
    const selected = item.id === selectedOpeningId;
    return `<div class="openingRow ${selected ? "sel" : ""}" onclick="selectManualOpening('${item.id}')">
      <div>
        <b>${label}</b>
        <span>${room?.name || "Xona"} · ${sideLabel(item.side)} · offset ${item.offset} m · ${item.width}×${item.height} m</span>
      </div>
      <div class="openingActions">
        <button class="edit" onclick="event.stopPropagation();selectManualOpening('${item.id}')">Edit</button>
        <button onclick="event.stopPropagation();deleteManualOpening('${item.id}')">✕</button>
      </div>
    </div>`;
  }).join("");
  syncOpeningFormMode();
}

window.selectRoom = id => { selectedId = id; selectedOpeningId = null; renderRoomList(); drawPlanner(); };
window.editRoom = (id, key, val) => {
  const r = planner.rooms.find(x => x.id === id); if (!r) return;
  const v = parseFloat(val); if (isFinite(v) && v > 0) r[key] = Math.round(v / GRID_M) * GRID_M;
  savePlanner(); drawPlanner(); renderRoomList();
};
window.deleteRoom = id => {
  planner.rooms = planner.rooms.filter(x => x.id !== id);
  planner.manualOpenings = (planner.manualOpenings || []).filter(item => item.roomId !== id);
  if (selectedId === id) selectedId = null;
  const exists = (planner.manualOpenings || []).some(item => item.id === selectedOpeningId);
  if (!exists) selectedOpeningId = null;
  savePlanner(); drawPlanner(); renderRoomList();
};
window.addRoom = () => {
  const b = bounds();
  const room = { id: rid(), name: "Yangi xona", x: snap(b.maxX + 0.5), y: snap(b.minY), w: 3, l: 3 };
  planner.rooms.push(room); selectedId = room.id;
  savePlanner(); drawPlanner(); renderRoomList();
};
window.renameSelected = () => {
  const r = planner.rooms.find(x => x.id === selectedId);
  if (!r) { alert("Avval xonani tanlang"); return; }
  const n = prompt("Xona nomi:", r.name);
  if (n) { r.name = n.trim().slice(0, 24); savePlanner(); drawPlanner(); renderRoomList(); }
};
function readOpeningForm(room, id = rid()) {
  if (!room) return null;
  const kind = document.getElementById("openingKind")?.value === "window" ? "window" : "door";
  const side = document.getElementById("openingSide")?.value || "bottom";
  const width = readPositive("openingWidth", kind === "window" ? 1.2 : 0.9);
  const height = readPositive("openingHeight", kind === "window" ? 1.4 : 2.1);
  const sill = kind === "window" ? readPositive("openingSill", 0.9) : 0;
  const offset = readNonNegative("openingOffset", 0.6);
  return openingFromRoomSide(room, {
    id,
    kind,
    side,
    width,
    height,
    sill,
    offset,
    source: "planner_manual_coordinate"
  });
}

function openingHasClash(opening, ignoreId = null) {
  return (planner.manualOpenings || []).some(item =>
    item.id !== ignoreId &&
    item.roomId === opening.roomId &&
    item.side === opening.side &&
    intervalsOverlap(Number(item.offset), Number(item.offset) + Number(item.width), opening.offset, opening.offset + opening.width) > 0.1
  );
}

function manualOpeningPayload(opening) {
  return {
    id: opening.id,
    kind: opening.kind,
    roomId: opening.roomId,
    side: opening.side,
    offset: opening.offset,
    width: opening.width,
    height: opening.height,
    sill: opening.sill
  };
}

window.saveManualOpening = () => {
  const room = planner.rooms.find(x => x.id === selectedId);
  if (!room) {
    alert("Avval opening qo‘yiladigan xonani tanlang.");
    return;
  }
  const editing = Boolean(selectedOpeningId);
  const opening = readOpeningForm(room, editing ? selectedOpeningId : rid());
  if (!opening) return;
  const clash = openingHasClash(opening, editing ? selectedOpeningId : null);
  if (clash && !confirm("Bu devorda boshqa opening bilan kesishadi. Baribir qo‘shilsinmi?")) return;
  const payload = manualOpeningPayload(opening);
  planner.manualOpenings = editing
    ? (planner.manualOpenings || []).map(item => item.id === selectedOpeningId ? payload : item)
    : [...(planner.manualOpenings || []), payload];
  selectedOpeningId = payload.id;
  savePlanner();
  drawPlanner();
  renderOpeningList();
};
window.addManualOpening = () => {
  selectedOpeningId = null;
  window.saveManualOpening();
};
window.setOpeningDefaults = () => {
  const kind = document.getElementById("openingKind")?.value === "window" ? "window" : "door";
  const width = document.getElementById("openingWidth");
  const height = document.getElementById("openingHeight");
  const sill = document.getElementById("openingSill");
  if (width) width.value = kind === "window" ? "1.2" : "0.9";
  if (height) height.value = kind === "window" ? "1.4" : "2.1";
  if (sill) sill.value = kind === "window" ? "0.9" : "0";
};
window.deleteManualOpening = id => {
  planner.manualOpenings = (planner.manualOpenings || []).filter(item => item.id !== id);
  if (selectedOpeningId === id) selectedOpeningId = null;
  savePlanner();
  drawPlanner();
  renderOpeningList();
};
window.selectManualOpening = selectManualOpening;
window.clearOpeningSelection = clearOpeningSelection;
window.enableOpeningEditMode = () => {
  const hasManual = (planner.manualOpenings || []).length > 0;
  if (hasManual && !confirm("Hozirgi manual openinglar avtomatik openinglar bilan almashtirilsinmi?")) return;
  const oldManual = planner.manualOpenings;
  planner.manualOpenings = [];
  const auto = plannerOpeningsForRooms(planner.rooms);
  planner.manualOpenings = oldManual;
  const items = [...auto.doors, ...auto.windows].map(opening => manualOpeningPayload({
    ...opening,
    id: rid(),
    kind: opening.kind === "window" ? "window" : "door"
  }));
  if (!items.length) {
    alert("Avtomatik eshik/deraza topilmadi.");
    return;
  }
  planner.manualOpenings = items;
  selectedOpeningId = items[0].id;
  selectedId = items[0].roomId;
  loadOpeningIntoForm(items[0]);
  savePlanner();
  drawPlanner();
  renderRoomList();
};
window.clearManualOpenings = () => {
  if (!planner.manualOpenings?.length) return;
  if (!confirm("Manual openinglar o‘chirilsin va avtomatik eshik/derazaga qaytilsinmi?")) return;
  planner.manualOpenings = [];
  selectedOpeningId = null;
  savePlanner();
  drawPlanner();
  renderOpeningList();
};
window.resetPlanner = () => {
  if (!confirm("Rejani boshlang'ich holatga qaytarish?")) return;
  planner = defaultPlanner(); selectedId = null; selectedOpeningId = null;
  savePlanner(); drawPlanner(); renderRoomList(); syncPlannerControls();
};

function readPositive(id, fallback) {
  const value = Number(document.getElementById(id)?.value);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function readNonNegative(id, fallback) {
  const value = Number(document.getElementById(id)?.value);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function intervalsOverlap(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

function selectManualOpening(id) {
  const item = (planner.manualOpenings || []).find(opening => opening.id === id);
  if (!item) return;
  selectedOpeningId = id;
  selectedId = item.roomId;
  loadOpeningIntoForm(item);
  renderRoomList();
  drawPlanner();
}

function clearOpeningSelection() {
  selectedOpeningId = null;
  syncOpeningFormMode();
  renderOpeningList();
  drawPlanner();
}

function loadOpeningIntoForm(item) {
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.value = value;
  };
  set("openingKind", item.kind === "window" ? "window" : "door");
  set("openingSide", item.side || "bottom");
  set("openingOffset", item.offset ?? 0);
  set("openingWidth", item.width ?? (item.kind === "window" ? 1.2 : 0.9));
  set("openingHeight", item.height ?? (item.kind === "window" ? 1.4 : 2.1));
  set("openingSill", item.kind === "window" ? (item.sill ?? 0.9) : 0);
  syncOpeningFormMode();
}

function syncOpeningFormMode() {
  const saveBtn = document.getElementById("openingSaveBtn");
  const cancelBtn = document.getElementById("openingCancelBtn");
  if (saveBtn) saveBtn.textContent = selectedOpeningId ? "Saqlash" : "+ Qo‘yish";
  if (cancelBtn) cancelBtn.classList.toggle("hidden", !selectedOpeningId);
}

function hitManualOpening(px, py) {
  const manual = normalizeManualOpenings(planner.rooms);
  const openings = [...manual.doors, ...manual.windows];
  let best = null;
  openings.forEach(opening => {
    const a = w2s(opening.x, opening.y);
    const b = opening.orientation === "h" ? w2s(opening.x + opening.width, opening.y) : w2s(opening.x, opening.y + opening.width);
    const dist = distanceToSegment(px, py, a.x, a.y, b.x, b.y);
    if (dist <= 10 && (!best || dist < best.dist)) best = { ...opening, dist };
  });
  return best;
}

function distanceToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (!len2) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  const x = x1 + t * dx;
  const y = y1 + t * dy;
  return Math.hypot(px - x, py - y);
}

function sideLabel(side) {
  return { top: "yuqori", right: "o‘ng", bottom: "pastki", left: "chap" }[side] || side;
}

window.downloadPlannerDxf = () => {
  const dxf = buildPlannerDxf();
  const blob = new Blob([dxf], { type: "application/dxf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `buildai-plan-${new Date().toISOString().slice(0, 10)}.dxf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 800);
};

function buildPlannerDxf() {
  const openings = plannerOpeningsForRooms(planner.rooms);
  const lines = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "6", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  const addLine = (x1, y1, x2, y2, layer = "WALL") => {
    lines.push("0", "LINE", "8", layer, "10", String(x1), "20", String(-y1), "30", "0", "11", String(x2), "21", String(-y2), "31", "0");
  };
  const addText = (x, y, text, height = 0.22, layer = "TEXT") => {
    lines.push("0", "TEXT", "8", layer, "10", String(x), "20", String(-y), "30", "0", "40", String(height), "1", text);
  };
  planner.rooms.forEach(room => {
    addLine(room.x, room.y, room.x + room.w, room.y, "ROOM_WALL");
    addLine(room.x + room.w, room.y, room.x + room.w, room.y + room.l, "ROOM_WALL");
    addLine(room.x + room.w, room.y + room.l, room.x, room.y + room.l, "ROOM_WALL");
    addLine(room.x, room.y + room.l, room.x, room.y, "ROOM_WALL");
    addText(room.x + room.w / 2 - 0.45, room.y + room.l / 2, `${room.name} ${room.w}x${room.l}m`, 0.2, "ROOM_NAME");
  });
  [...openings.doors, ...openings.windows].forEach(item => {
    const layer = item.kind === "window" ? "WINDOW" : "DOOR";
    if (item.orientation === "h") addLine(item.x, item.y, item.x + item.width, item.y, layer);
    else addLine(item.x, item.y, item.x, item.y + item.width, layer);
    addText(item.x + 0.05, item.y + 0.05, `${item.kind} ${item.width}x${item.height}`, 0.14, layer + "_LABEL");
  });
  const b = bounds();
  addText(b.minX, b.maxY + 0.8, `TOTAL ${+(totalArea()).toFixed(1)} m2, FLOORS ${planner.floors}`, 0.25, "TITLE");
  lines.push("0", "ENDSEC", "0", "EOF");
  return lines.join("\n");
}

/* yuqori parametrlar (qavat, balandlik, material, tom) */
window.setPlannerParam = (key, val) => {
  if (key === "floors") planner.floors = Math.max(1, Math.min(5, +val));
  else if (key === "floorHeight") planner.floorHeight = Math.max(2.4, Math.min(4, +val));
  else planner[key] = val;
  savePlanner(); drawPlanner();
};
window.setPlannerTotalArea = val => {
  const targetTotal = Math.max(20, Math.min(5000, Number(val) || totalArea()));
  const currentFloorArea = Math.max(1, footprintArea());
  const targetFloorArea = targetTotal / Math.max(1, planner.floors);
  const scale = Math.sqrt(targetFloorArea / currentFloorArea);
  planner.rooms.forEach(r => {
    r.x = snap(r.x * scale);
    r.y = snap(r.y * scale);
    r.w = Math.max(1, snap(r.w * scale));
    r.l = Math.max(1, snap(r.l * scale));
  });
  savePlanner();
  fitView();
  drawPlanner();
  renderRoomList();
};
window.getBuildAiPlannerSnapshot = () => {
  const openings = plannerOpeningsForRooms(planner.rooms);
  return JSON.parse(JSON.stringify({
    ...planner,
    openings,
    openingSummary: {
      doorCount: openings.doors.length,
      windowCount: openings.windows.length
    }
  }));
};
function syncPlannerControls() {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set("pFloors", planner.floors);
  set("pHeight", planner.floorHeight);
  set("pWall", planner.wallType);
  set("pRoof", planner.roofType);
  set("pStyle", planner.style);
  set("pTotalArea", +totalArea().toFixed(1));
}

function openingOnEdge(opening, edge) {
  const horizontal = Math.abs(edge.c - edge.e) < 0.01;
  if (horizontal && opening.orientation !== "h") return false;
  if (!horizontal && opening.orientation !== "v") return false;
  if (horizontal) {
    if (Math.abs(opening.y - edge.c) > 0.03) return false;
    const start = Math.min(edge.a, edge.d);
    const end = Math.max(edge.a, edge.d);
    return opening.x >= start - 0.03 && opening.x + opening.width <= end + 0.03;
  }
  if (Math.abs(opening.x - edge.a) > 0.03) return false;
  const start = Math.min(edge.c, edge.e);
  const end = Math.max(edge.c, edge.e);
  return opening.y >= start - 0.03 && opening.y + opening.width <= end + 0.03;
}

function openingToWallCut(opening, edge) {
  const horizontal = Math.abs(edge.c - edge.e) < 0.01;
  const start = horizontal ? Math.min(edge.a, edge.d) : Math.min(edge.c, edge.e);
  const openingStart = horizontal ? opening.x : opening.y;
  return {
    type: opening.kind === "window" || opening.type === "window" ? "window" : "door",
    center: openingStart - start + opening.width / 2,
    width: opening.width,
    sill: opening.sill || 0,
    openH: opening.height || (opening.kind === "window" ? 1.4 : 2.1)
  };
}

/* ============================================================
   3D MODEL — Three.js
   ============================================================ */
let three = null; // {scene,camera,renderer,controls,raf}
let arSessionState = null;
let model3dState = {
  materialPreset: localStorage.getItem("buildai_3d_material_preset") || "real",
  cutaway: localStorage.getItem("buildai_3d_cutaway") === "1",
  labels: localStorage.getItem("buildai_3d_labels") !== "0",
  structure: localStorage.getItem("buildai_3d_structure") !== "0",
  mep: localStorage.getItem("buildai_3d_mep") !== "0",
  layers: localStorage.getItem("buildai_3d_layers") !== "0"
};

function wallColor(type) {
  return { brick: 0xc46a4a, gazoblock: 0xd9d3c6, monolith: 0xb9bdc6 }[type] || 0xc46a4a;
}
function roofColor(type) {
  return { metal: 0xb2532a, soft: 0x55524d, flat: 0xcfc9bd }[type] || 0xb2532a;
}

function textureCanvas(kind, base = "#ffffff", line = "#d1d5db") {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = line;
  ctx.lineWidth = 2;
  if (kind === "brick") {
    for (let y = 0; y <= 256; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
      const offset = (y / 32) % 2 ? 32 : 0;
      for (let x = -offset; x <= 256; x += 64) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke();
      }
    }
  } else if (kind === "block") {
    for (let y = 0; y <= 256; y += 42) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
      for (let x = 0; x <= 256; x += 86) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 42); ctx.stroke();
      }
    }
  } else if (kind === "roof") {
    for (let x = -256; x < 256; x += 18) {
      ctx.beginPath(); ctx.moveTo(x, 256); ctx.lineTo(x + 256, 0); ctx.stroke();
    }
  } else if (kind === "floor") {
    for (let y = 0; y <= 256; y += 40) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke();
    }
    for (let x = 0; x <= 256; x += 76) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 256); ctx.stroke();
    }
  } else {
    for (let y = 0; y < 256; y += 16) {
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = y % 32 ? "#ffffff" : line;
      ctx.fillRect(0, y, 256, 8);
    }
    ctx.globalAlpha = 1;
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.5, 2.5);
  texture.anisotropy = 4;
  return texture;
}

function materialSetFor3D() {
  const preset = model3dState.materialPreset;
  const isConcept = preset === "concept";
  const isPremium = preset === "premium";
  const isSeismic = preset === "seismic";
  const wallKind = planner.wallType === "gazoblock" ? "block" : planner.wallType === "monolith" ? "concrete" : "brick";
  const wallBase = isConcept ? "#f3f4f6" : isPremium ? "#e7d5bf" : isSeismic ? "#c9ced8" : `#${wallColor(planner.wallType).toString(16).padStart(6, "0")}`;
  const roofBase = isConcept ? "#d1d5db" : isPremium ? "#2f3437" : `#${roofColor(planner.roofType).toString(16).padStart(6, "0")}`;
  const wallTexture = textureCanvas(wallKind, wallBase, isConcept ? "#cbd5e1" : "#7f5f52");
  const floorTexture = textureCanvas("floor", isPremium ? "#b89468" : "#d8c4a8", "#9b7c55");
  const roofTexture = textureCanvas("roof", roofBase, isPremium ? "#a3a3a3" : "#7c2d12");

  return {
    wall: new THREE.MeshStandardMaterial({ color: isConcept ? 0xf3f4f6 : wallColor(planner.wallType), map: wallTexture, roughness: 0.92 }),
    wallIn: new THREE.MeshStandardMaterial({ color: isConcept ? 0xffffff : 0xf1ece4, roughness: 1 }),
    floor: new THREE.MeshStandardMaterial({ color: isPremium ? 0xb89468 : 0xd8c4a8, map: floorTexture, roughness: 0.95 }),
    floorAlt: new THREE.MeshStandardMaterial({ color: isPremium ? 0xa77f54 : 0xcdb492, map: floorTexture, roughness: 0.95 }),
    roof: new THREE.MeshStandardMaterial({ color: roofColor(planner.roofType), map: roofTexture, roughness: isPremium ? 0.45 : 0.7, metalness: isPremium || planner.roofType === "metal" ? 0.18 : 0.02 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fd0e8, transparent: true, opacity: 0.55, roughness: 0.2, metalness: 0.1 }),
    frame: new THREE.MeshStandardMaterial({ color: isPremium ? 0x2f3437 : 0x8a8a8a }),
    door: new THREE.MeshStandardMaterial({ color: isPremium ? 0x4c2f1e : 0x6e4326, roughness: 0.8 }),
    concrete: new THREE.MeshStandardMaterial({ color: isSeismic ? 0x9ba3af : 0xb8bcc4, roughness: 0.85 }),
    beam: new THREE.MeshStandardMaterial({ color: isSeismic ? 0x6b7280 : 0x8f969f, roughness: 0.8 }),
    facade: new THREE.MeshStandardMaterial({ color: isPremium ? 0xf4efe7 : 0xf2eadf, transparent: true, opacity: isConcept ? 0.2 : 0.34, roughness: 0.95 }),
    insulation: new THREE.MeshStandardMaterial({ color: 0xf7d36c, transparent: true, opacity: isConcept ? 0.15 : 0.26, roughness: 1 }),
    membrane: new THREE.MeshStandardMaterial({ color: 0x2f4157, transparent: true, opacity: 0.34, roughness: 0.65 }),
    cable: new THREE.MeshStandardMaterial({ color: 0x2378ff, emissive: 0x0b3f9f, emissiveIntensity: 0.18, roughness: 0.35 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0x11a8b5, emissive: 0x064b55, emissiveIntensity: 0.12, roughness: 0.32 }),
    rafter: new THREE.MeshStandardMaterial({ color: 0x7b5536, roughness: 0.75 })
  };
}

function createRoomLabelSprite(room, floor, topY) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "rgba(255,255,255,.92)";
  roundRect3DLabel(ctx, 18, 18, 476, 144, 24);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,122,0,.65)";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = "#111827";
  ctx.font = "bold 42px Arial";
  ctx.textAlign = "center";
  ctx.fillText(room.name || "Xona", 256, 78);
  ctx.fillStyle = "#ff7a00";
  ctx.font = "bold 32px Arial";
  ctx.fillText(`${Math.round(room.w * room.l * 10) / 10} m2 · ${floor + 1}-qavat`, 256, 124);

  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.4, 0.9, 1);
  sprite.position.set(room.x + room.w / 2, topY, room.y + room.l / 2);
  sprite.renderOrder = 10;
  return sprite;
}

function roundRect3DLabel(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

window.build3D = function () {
  const wrap = document.getElementById("viewer3d");
  if (!wrap || typeof THREE === "undefined") return;

  // eski sahnani tozalash
  if (three && three.raf) cancelAnimationFrame(three.raf);
  wrap.innerHTML = "";

  const measuredWidth = wrap.clientWidth || wrap.getBoundingClientRect().width || Math.min(1180, window.innerWidth - 32);
  const W = Math.max(320, Math.round(measuredWidth));
  const H = Math.max(420, Math.round(W * 0.6));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeaf1f7);

  const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 2000);
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(W, H);
  renderer.shadowMap.enabled = true;
  wrap.appendChild(renderer.domElement);

  // yorug'lik
  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const sun = new THREE.DirectionalLight(0xffffff, 0.75);
  sun.position.set(30, 50, 25); sun.castShadow = true; scene.add(sun);

  const house = new THREE.Group();
  scene.add(house);

  const b = bounds();
  const cx = (b.minX + b.maxX) / 2, cz = (b.minY + b.maxY) / 2;
  const bw = b.maxX - b.minX, bd = b.maxY - b.minY;
  const fh = planner.floorHeight, th = planner.wallThickness;

  const mats = materialSetFor3D();
  const matWall = mats.wall;
  const matWallIn = mats.wallIn;
  const matFloor = mats.floor;
  const matFloorAlt = mats.floorAlt;
  const matGlass = mats.glass;
  const matFrame = mats.frame;
  const matDoor = mats.door;
  const matConcrete = mats.concrete;
  const matBeam = mats.beam;
  const matFacade = mats.facade;
  const matInsulation = mats.insulation;
  const matMembrane = mats.membrane;
  const matCable = mats.cable;
  const matPipe = mats.pipe;
  const matRafter = mats.rafter;

  const structureGroup = new THREE.Group();
  const layerGroup = new THREE.Group();
  const mepGroup = new THREE.Group();
  const roofGroup = new THREE.Group();
  const labelsGroup = new THREE.Group();
  structureGroup.name = "BIM structure: slabs, beams, columns";
  layerGroup.name = "BIM material layers: facade, insulation, membrane";
  mepGroup.name = "BIM MEP routes";
  roofGroup.name = "Roof and roof framing";
  labelsGroup.name = "Room labels";
  house.add(structureGroup, layerGroup, mepGroup, roofGroup, labelsGroup);

  // helper: koordinatani markazga nisbatan
  const X = x => x - cx;
  const Z = y => y - cz;

  // --- yer maydoni (hovli) ---
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(bw, bd) * 3 + 20, Math.max(bw, bd) * 3 + 20),
    new THREE.MeshStandardMaterial({ color: 0xbcd49a, roughness: 1 })
  );
  ground.name = "buildaiGround";
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true;
  house.add(ground);

  /* Devorni teshiklar bilan quradi.
     Lokal: devor +X bo'ylab 0..len, qalinlik Z bo'yicha, baseY dan boshlanadi. */
  function addWall(x1, z1, x2, z2, baseY, height, thickness, mat, openings) {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const ang = Math.atan2(dz, dx);
    const g = new THREE.Group();
    g.position.set(X(x1), baseY, Z(z1));
    g.rotation.y = -ang;

    const segBox = (sx, ex, yb, yt) => {
      const w = ex - sx, h = yt - yb;
      if (w <= 0.001 || h <= 0.001) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, thickness), mat);
      m.castShadow = true; m.receiveShadow = true;
      m.position.set(sx + w / 2, yb + h / 2, 0);
      g.add(m);
    };

    const ops = (openings || []).slice().sort((a, c) => a.center - c.center);
    let cursor = 0;
    ops.forEach(o => {
      const half = o.width / 2;
      const s = Math.max(0, o.center - half), e = Math.min(len, o.center + half);
      if (s > cursor) segBox(cursor, s, 0, height);     // teshikgacha to'liq devor
      segBox(s, e, 0, o.sill);                            // teshik ostidagi (deraza tagligi)
      segBox(s, e, o.sill + o.openH, height);            // teshik ustidagi (lintel)
      // shisha yoki eshik
      if (o.type === "window") {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(e - s - 0.06, o.openH - 0.06, 0.05), matGlass);
        glass.position.set((s + e) / 2, o.sill + o.openH / 2, 0); g.add(glass);
        addOpeningFrame(g, s, e, o.sill, o.openH, 0.085, matFrame, "window");
      } else {
        const door = new THREE.Mesh(new THREE.BoxGeometry(e - s - 0.06, o.openH - 0.04, 0.06), matDoor);
        door.position.set((s + e) / 2, o.openH / 2, 0); g.add(door);
        addOpeningFrame(g, s, e, 0, o.openH, 0.09, matFrame, "door");
      }
      cursor = e;
    });
    if (cursor < len) segBox(cursor, len, 0, height);
    house.add(g);
  }

  function addOpeningFrame(group, s, e, sill, openH, depth, mat, type) {
    const width = Math.max(0.08, e - s);
    const bar = 0.055;
    const z = depth * 0.28;
    const add = (geo, x, y) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      group.add(mesh);
    };
    add(new THREE.BoxGeometry(bar, openH, depth), s + bar / 2, sill + openH / 2);
    add(new THREE.BoxGeometry(bar, openH, depth), e - bar / 2, sill + openH / 2);
    add(new THREE.BoxGeometry(width, bar, depth), (s + e) / 2, sill + openH - bar / 2);
    if (type === "window") {
      add(new THREE.BoxGeometry(width, bar, depth), (s + e) / 2, sill + bar / 2);
      add(new THREE.BoxGeometry(bar, openH, depth), (s + e) / 2, sill + openH / 2);
    }
  }

  function addLinearBox(group, edge, baseY, height, thickness, mat, yOffset = 0, zOffset = 0) {
    const dx = edge.d - edge.a;
    const dz = edge.e - edge.c;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return null;
    const angle = Math.atan2(dz, dx);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, height, thickness), mat);
    mesh.position.set(X((edge.a + edge.d) / 2), baseY + yOffset, Z((edge.c + edge.e) / 2));
    mesh.rotation.y = -angle;
    mesh.translateZ(zOffset);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  function addColumn(group, x, z, baseY, height) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.24, height, 0.24), matConcrete);
    col.position.set(X(x), baseY + height / 2, Z(z));
    col.castShadow = true;
    col.receiveShadow = true;
    group.add(col);
  }

  // --- xona qirralarini yig'ish (dedup): count 1 = tashqi, count > 1 = ichki ---
  function collectRoomEdges() {
    const map = new Map();
    const addSegment = (x1, y1, x2, y2) => {
      const ax = Math.round(x1 / GRID_M), ay = Math.round(y1 / GRID_M);
      const bx = Math.round(x2 / GRID_M), by = Math.round(y2 / GRID_M);
      const f = (ax < bx || (ax === bx && ay <= by));
      const A = f ? [ax, ay] : [bx, by], B = f ? [bx, by] : [ax, ay];
      const k = A.join(",") + "|" + B.join(",");
      if (map.has(k)) map.get(k).count++;
      else map.set(k, { ax:A[0], ay:A[1], bx:B[0], by:B[1], count:1 });
    };
    const splitEdge = (x1, y1, x2, y2) => {
      const steps = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / GRID_M));
      for (let i = 0; i < steps; i++) {
        const t1 = i / steps, t2 = (i + 1) / steps;
        addSegment(
          x1 + (x2 - x1) * t1,
          y1 + (y2 - y1) * t1,
          x1 + (x2 - x1) * t2,
          y1 + (y2 - y1) * t2
        );
      }
    };
    planner.rooms.forEach(r => {
      const edges = [
        [r.x, r.y, r.x + r.w, r.y],
        [r.x + r.w, r.y, r.x + r.w, r.y + r.l],
        [r.x + r.w, r.y + r.l, r.x, r.y + r.l],
        [r.x, r.y + r.l, r.x, r.y]
      ];
      edges.forEach(([a, c, d, e]) => splitEdge(a, c, d, e));
    });
    const groups = { external: new Map(), interior: new Map() };
    const push = (kind, line, start, end, fixed, horizontal) => {
      const k = `${horizontal ? "h" : "v"}|${line}|${kind}`;
      if (!groups[kind].has(k)) groups[kind].set(k, { horizontal, line, fixed, spans: [] });
      groups[kind].get(k).spans.push([start, end]);
    };
    map.forEach(o => {
      const kind = o.count > 1 ? "interior" : "external";
      if (o.ay === o.by) push(kind, o.ay, o.ax, o.bx, o.ay, true);
      else push(kind, o.ax, o.ay, o.by, o.ax, false);
    });
    const merge = source => {
      const out = [];
      source.forEach(g => {
        const spans = g.spans.sort((u, v) => u[0] - v[0]);
        let cur = null;
        spans.forEach(s => {
          if (!cur) cur = s.slice();
          else if (s[0] <= cur[1]) cur[1] = Math.max(cur[1], s[1]);
          else { out.push(toEdge(g, cur)); cur = s.slice(); }
        });
        if (cur) out.push(toEdge(g, cur));
      });
      return out;
    };
    const toEdge = (g, span) => {
      if (g.horizontal) return { a: span[0] * GRID_M, c: g.fixed * GRID_M, d: span[1] * GRID_M, e: g.fixed * GRID_M };
      return { a: g.fixed * GRID_M, c: span[0] * GRID_M, d: g.fixed * GRID_M, e: span[1] * GRID_M };
    };
    return {
      external: merge(groups.external),
      interior: merge(groups.interior)
    };
  }

  function uniqueStructuralPoints(edges) {
    const seen = new Set();
    const points = [];
    [...edges.external, ...edges.interior].forEach(edge => {
      [[edge.a, edge.c], [edge.d, edge.e]].forEach(([x, y]) => {
        const key = `${x.toFixed(2)},${y.toFixed(2)}`;
        if (seen.has(key)) return;
        seen.add(key);
        points.push({ x, y });
      });
    });
    return points;
  }

  function shouldPlaceColumn(point, box) {
    const onExterior =
      Math.abs(point.x - box.minX) < 0.02 ||
      Math.abs(point.x - box.maxX) < 0.02 ||
      Math.abs(point.y - box.minY) < 0.02 ||
      Math.abs(point.y - box.maxY) < 0.02;
    if (onExterior) return true;
    return planner.wallType === "monolith" || planner.rooms.length > 5;
  }

  function addRoofFraming(room, along, topY, roofH, span, ridge) {
    const count = Math.max(3, Math.min(10, Math.round(ridge / 1.1)));
    const step = ridge / (count - 1);
    for (let i = 0; i < count; i++) {
      const local = -ridge / 2 + i * step;
      const rafterA = new THREE.Mesh(new THREE.BoxGeometry(span / 2 + 0.18, 0.07, 0.08), matRafter);
      const rafterB = new THREE.Mesh(new THREE.BoxGeometry(span / 2 + 0.18, 0.07, 0.08), matRafter);
      const pitch = Math.atan2(roofH, span / 2);
      const cxRoom = X(room.x + room.w / 2);
      const czRoom = Z(room.y + room.l / 2);
      const y = topY + roofH / 2;
      if (along === "x") {
        rafterA.position.set(cxRoom + local, y, czRoom - span / 4);
        rafterB.position.set(cxRoom + local, y, czRoom + span / 4);
        rafterA.rotation.z = pitch;
        rafterB.rotation.z = -pitch;
      } else {
        rafterA.position.set(cxRoom - span / 4, y, czRoom + local);
        rafterB.position.set(cxRoom + span / 4, y, czRoom + local);
        rafterA.rotation.x = -pitch;
        rafterB.rotation.x = pitch;
      }
      rafterA.castShadow = true;
      rafterB.castShadow = true;
      roofGroup.add(rafterA, rafterB);
    }
    const ridgeBeam = new THREE.Mesh(new THREE.BoxGeometry(along === "x" ? ridge : 0.1, 0.09, along === "x" ? 0.1 : ridge), matRafter);
    ridgeBeam.position.set(X(room.x + room.w / 2), topY + roofH, Z(room.y + room.l / 2));
    ridgeBeam.castShadow = true;
    roofGroup.add(ridgeBeam);
  }

  function addBimMepRoutes(group, rooms, box, topY) {
    const wetRooms = rooms.filter(room => /hammom|bath|wc|san|oshxona|kitchen/i.test(String(room.name)));
    const serviceRooms = wetRooms.length ? wetRooms : rooms.slice(0, 2);
    const cableY = Math.max(1.8, planner.floorHeight * 0.78);
    const pipeY = 0.42;
    const addCable = (x1, y1, x2, y2, floor = 0) => {
      addRouteBox(group, x1, y1, x2, y2, floor * planner.floorHeight + cableY, 0.045, matCable);
    };
    const addPipe = (x1, y1, x2, y2, floor = 0) => {
      addRouteBox(group, x1, y1, x2, y2, floor * planner.floorHeight + pipeY, 0.065, matPipe);
    };
    for (let f = 0; f < planner.floors; f++) {
      addCable(box.minX + 0.35, box.minY + 0.35, box.maxX - 0.35, box.minY + 0.35, f);
      addCable(box.maxX - 0.35, box.minY + 0.35, box.maxX - 0.35, box.maxY - 0.35, f);
      rooms.forEach(room => {
        const cxRoom = room.x + room.w / 2;
        const cyRoom = room.y + room.l / 2;
        addCable(Math.min(box.maxX - 0.35, cxRoom), box.minY + 0.35, cxRoom, cyRoom, f);
        const point = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 12), matCable);
        point.position.set(X(cxRoom), f * planner.floorHeight + cableY, Z(cyRoom));
        group.add(point);
      });
      serviceRooms.forEach(room => {
        const cxRoom = room.x + room.w / 2;
        const cyRoom = room.y + room.l / 2;
        addPipe(box.maxX - 0.45, box.maxY - 0.45, cxRoom, cyRoom, f);
        const riser = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, planner.floorHeight, 16), matPipe);
        riser.position.set(X(cxRoom), f * planner.floorHeight + planner.floorHeight / 2, Z(cyRoom));
        group.add(riser);
      });
    }
    const mainRiser = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, topY, 18), matPipe);
    mainRiser.position.set(X(box.maxX - 0.45), topY / 2, Z(box.maxY - 0.45));
    group.add(mainRiser);
  }

  function addRouteBox(group, x1, y1, x2, y2, y, thickness, mat) {
    const dx = x2 - x1;
    const dz = y2 - y1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, thickness, thickness), mat);
    mesh.position.set(X((x1 + x2) / 2), y, Z((y1 + y2) / 2));
    mesh.rotation.y = -Math.atan2(dz, dx);
    mesh.castShadow = true;
    group.add(mesh);
  }

  const roomEdges = collectRoomEdges();
  const structuralPoints = uniqueStructuralPoints(roomEdges)
    .filter((_, index) => index < 72);
  const preciseOpenings = plannerOpeningsForRooms(planner.rooms);
  const openingsForWall = (edge, floor, kind) => {
    const candidates = [
      ...preciseOpenings.windows.map(item => ({ ...item, type: "window" })),
      ...preciseOpenings.doors
        .filter(item => item.source !== "planner_coordinate_entrance" || floor === 0)
        .map(item => ({ ...item, type: "door" }))
    ];
    return candidates
      .filter(item => kind === "external" ? !item.adjacentRoomId : Boolean(item.adjacentRoomId))
      .filter(item => openingOnEdge(item, edge))
      .map(item => openingToWallCut(item, edge));
  };

  // --- har qavat uchun quramiz ---
  for (let f = 0; f < planner.floors; f++) {
    const baseY = f * fh;

    // pol plitalari xonalar bo'yicha quriladi, shunda L-shape va notekis planlar aniqroq ko'rinadi
    planner.rooms.forEach((r, idx) => {
      const concreteSlab = new THREE.Mesh(new THREE.BoxGeometry(r.w + 0.04, 0.18, r.l + 0.04), matConcrete);
      concreteSlab.position.set(X(r.x + r.w / 2), baseY + 0.02, Z(r.y + r.l / 2));
      concreteSlab.castShadow = true;
      concreteSlab.receiveShadow = true;
      structureGroup.add(concreteSlab);

      const slab = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.12, r.l), idx % 2 ? matFloorAlt : matFloor);
      slab.position.set(X(r.x + r.w / 2), baseY + 0.16, Z(r.y + r.l / 2));
      slab.receiveShadow = true;
      house.add(slab);
    });

    const win = (len) => len > 2.6
      ? [{ type: "window", center: len / 2, width: 1.5, sill: 1.0, openH: 1.3 }]
      : [];

    roomEdges.external.forEach(o => {
      const openings = openingsForWall(o, f, "external");
      addWall(o.a, o.c, o.d, o.e, baseY, fh, th, matWall, openings);
      addLinearBox(layerGroup, o, baseY, fh * 0.96, 0.035, matInsulation, fh * 0.48, th * 0.72);
      addLinearBox(layerGroup, o, baseY, fh * 0.94, 0.018, matFacade, fh * 0.48, th * 1.05);
      addLinearBox(structureGroup, o, baseY, 0.18, 0.26, matBeam, fh - 0.09, 0);
    });

    // ichki devorlar (eshik bilan)
    roomEdges.interior.forEach(o => {
      const opening = openingsForWall(o, f, "interior");
      addWall(o.a, o.c, o.d, o.e, baseY, fh, 0.12, matWallIn, opening);
      addLinearBox(structureGroup, o, baseY, 0.14, 0.18, matBeam, fh - 0.08, 0);
    });

    structuralPoints.forEach(point => {
      if (shouldPlaceColumn(point, b)) addColumn(structureGroup, point.x, point.y, baseY, fh);
    });
  }

  // --- TOM ---
  const topY = planner.floors * fh;
  if (planner.roofType === "flat") {
    planner.rooms.forEach(room => {
      const r = new THREE.Mesh(new THREE.BoxGeometry(room.w + 0.25, 0.26, room.l + 0.25),
        mats.roof);
      r.position.set(X(room.x + room.w / 2), topY + 0.13, Z(room.y + room.l / 2));
      r.castShadow = true;
      roofGroup.add(r);
      const membrane = new THREE.Mesh(new THREE.BoxGeometry(room.w + 0.32, 0.035, room.l + 0.32), matMembrane);
      membrane.position.set(X(room.x + room.w / 2), topY + 0.29, Z(room.y + room.l / 2));
      layerGroup.add(membrane);
    });
  } else {
    // xonalar footprinti bo'yicha tom seksiyalari — L-shape planlarda ham uy shakli saqlanadi
    planner.rooms.forEach(room => {
      const along = room.w >= room.l ? "x" : "z";
      const span = along === "x" ? room.l : room.w;
      const ridge = along === "x" ? room.w : room.l;
      const rh = Math.max(0.9, span * 0.34);
      const half = span / 2 + 0.22;

      const shape = new THREE.Shape();
      shape.moveTo(-half, 0); shape.lineTo(half, 0); shape.lineTo(0, rh); shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: ridge + 0.42, bevelEnabled: false });
      geo.translate(0, 0, -(ridge + 0.42) / 2);
      const roof = new THREE.Mesh(geo, mats.roof);
      roof.castShadow = true;
      roof.position.set(X(room.x + room.w / 2), topY, Z(room.y + room.l / 2));
      if (along === "x") roof.rotation.y = Math.PI / 2;
      roofGroup.add(roof);

      addRoofFraming(room, along, topY, rh, span, ridge);
    });
  }

  addBimMepRoutes(mepGroup, planner.rooms, b, topY);

  for (let f = 0; f < planner.floors; f++) {
    planner.rooms.forEach(room => {
      const sprite = createRoomLabelSprite(room, f, f * planner.floorHeight + 1.75);
      sprite.position.set(X(room.x + room.w / 2), f * planner.floorHeight + 1.75, Z(room.y + room.l / 2));
      labelsGroup.add(sprite);
    });
  }

  // --- kamera & controls ---
  const span = Math.max(bw, bd, topY) ;
  camera.position.set(span * 1.4, span * 1.2, span * 1.7);
  camera.lookAt(0, topY / 2, 0);

  let controls = null;
  if (THREE.OrbitControls) {
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, topY / 2, 0);
    controls.maxPolarAngle = Math.PI / 2.05;
  }

  let auto = true;
  renderer.domElement.addEventListener("pointerdown", () => { auto = false; });

  function loop() {
    three.raf = requestAnimationFrame(loop);
    if (auto) house.rotation.y += 0.0035;
    labelsGroup.children.forEach(label => label.quaternion.copy(camera.quaternion));
    if (controls) controls.update();
    renderer.render(scene, camera);
  }
  three = {
    scene,
    camera,
    renderer,
    controls,
    raf: null,
    house,
    groups: { structureGroup, layerGroup, mepGroup, roofGroup, labelsGroup },
    meta: { centerX: cx, centerZ: cz, width: bw, depth: bd, height: topY }
  };
  apply3DLayerState();
  window.__buildaiHouseTemplate = house.clone(true);
  window.__buildaiHouseTemplate.children
    .filter(child => child.name === "buildaiGround")
    .forEach(child => window.__buildaiHouseTemplate.remove(child));
  window.__buildaiHouseMeta = { width: bw, depth: bd, height: topY };
  loop();

  // info paneli
  const info = document.getElementById("model3dInfo");
  if (info) {
    info.innerHTML =
      `<b>${Math.round(totalArea())} m²</b> umumiy · <b>${planner.floors}</b> qavat · <b>${planner.rooms.length}</b> xona<br>` +
      `Devor: ${({brick:"Pishiq g'isht",gazoblock:"Gazoblok",monolith:"Monolit"})[planner.wallType]} · ` +
      `Tom: ${({metal:"Metallocherepitsa",soft:"Yumshoq",flat:"Yassi"})[planner.roofType]} · ` +
      `Balandlik: ${planner.floorHeight} m<br>` +
      `<small>BIM layerlar: slab, beam/column, roof framing, MEP route, facade/insulation, room label, window/door frame</small>`;
  }
};

function apply3DLayerState() {
  if (!three?.groups) return;
  three.groups.labelsGroup.visible = model3dState.labels;
  three.groups.structureGroup.visible = model3dState.structure;
  three.groups.mepGroup.visible = model3dState.mep;
  three.groups.layerGroup.visible = model3dState.layers;
  three.groups.roofGroup.visible = !model3dState.cutaway;
  const setActive = (id, active) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle("active", Boolean(active));
  };
  setActive("toggle3dLabels", model3dState.labels);
  setActive("toggle3dCutaway", model3dState.cutaway);
  setActive("toggle3dStructure", model3dState.structure);
  setActive("toggle3dMep", model3dState.mep);
  setActive("toggle3dLayers", model3dState.layers);
  const preset = document.getElementById("model3dMaterialPreset");
  if (preset) preset.value = model3dState.materialPreset;
}

window.toggle3DLayer = function (key) {
  if (!(key in model3dState)) return;
  model3dState[key] = !model3dState[key];
  localStorage.setItem(`buildai_3d_${key}`, model3dState[key] ? "1" : "0");
  apply3DLayerState();
};

window.set3DMaterialPreset = function (value) {
  model3dState.materialPreset = value || "real";
  localStorage.setItem("buildai_3d_material_preset", model3dState.materialPreset);
  window.build3D?.();
};

window.set3DView = function (view) {
  if (!three?.camera) {
    window.build3D?.();
    return;
  }
  const { camera, controls, meta } = three;
  const span = Math.max(meta?.width || 10, meta?.depth || 10, meta?.height || 4);
  const target = new THREE.Vector3(0, (meta?.height || 4) / 2, 0);
  const positions = {
    front: new THREE.Vector3(0, span * 0.9, span * 1.75),
    side: new THREE.Vector3(span * 1.75, span * 0.85, 0),
    top: new THREE.Vector3(0.01, span * 2.2, 0.01),
    walk: new THREE.Vector3(-span * 0.35, 1.65, span * 0.35),
    orbit: new THREE.Vector3(span * 1.4, span * 1.2, span * 1.7)
  };
  camera.position.copy(positions[view] || positions.orbit);
  camera.lookAt(target);
  if (controls) {
    controls.target.copy(view === "walk" ? new THREE.Vector3(0, 1.55, 0) : target);
    controls.update();
  }
};

window.download3DScreenshot = function () {
  if (!three?.renderer) {
    window.build3D?.();
    return;
  }
  three.renderer.render(three.scene, three.camera);
  const url = three.renderer.domElement.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = url;
  link.download = `buildai-3d-${new Date().toISOString().slice(0, 10)}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
};

window.exportPlannerJson = function () {
  const blob = new Blob([JSON.stringify({
    type: "buildai-planner-3d",
    version: 1,
    exportedAt: new Date().toISOString(),
    planner
  }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `buildai-project-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 800);
};

window.importPlannerJsonFile = function (input) {
  const file = input?.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(String(reader.result || "{}"));
      const next = data.planner || data;
      if (!Array.isArray(next.rooms) || !next.rooms.length) throw new Error("rooms topilmadi");
      planner = {
        ...defaultPlanner(),
        ...next,
        rooms: next.rooms.map(room => ({
          id: room.id || rid(),
          name: room.name || "Xona",
          x: Number(room.x) || 0,
          y: Number(room.y) || 0,
          w: Math.max(0.5, Number(room.w) || 3),
          l: Math.max(0.5, Number(room.l) || 3)
        })),
        manualOpenings: Array.isArray(next.manualOpenings) ? next.manualOpenings : []
      };
      savePlanner();
      drawPlanner();
      window.build3D?.();
      const status = document.getElementById("arStatus");
      if (status) {
        status.classList.remove("hidden");
        status.textContent = "JSON project import qilindi va 3D model yangilandi.";
      }
    } catch (error) {
      alert("JSON import xatoligi: " + (error.message || "format noto‘g‘ri"));
    } finally {
      input.value = "";
    }
  };
  reader.readAsText(file);
};

function ensureHouseTemplate() {
  if (!window.__buildaiHouseTemplate) window.build3D?.();
  return window.__buildaiHouseTemplate || null;
}

async function startCameraARFallback(setStatus, reason = "") {
  const template = ensureHouseTemplate();
  if (!template) {
    setStatus("Avval 3D modelni yarating.");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    window.build3D?.();
    setStatus("Bu brauzer kamera AR fallbackni ham qo‘llamaydi. 3D preview ochildi.");
    return;
  }

  setStatus(reason || "WebXR topilmadi. Kamera overlay AR fallback ochilmoqda...");

  const overlay = document.createElement("div");
  overlay.className = "arOverlay cameraFallback";
  overlay.style.cssText = "position:fixed;inset:0;z-index:9998;background:#000;overflow:hidden;touch-action:none";
  document.body.appendChild(overlay);

  const video = document.createElement("video");
  video.setAttribute("playsinline", "");
  video.muted = true;
  video.autoplay = true;
  video.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover";
  overlay.appendChild(video);

  const close = document.createElement("button");
  close.textContent = "AR dan chiqish";
  close.style.cssText = "position:absolute;top:16px;right:16px;z-index:3;border:0;border-radius:14px;padding:12px 16px;background:#fff;color:#ff7a00;font-weight:900";
  overlay.appendChild(close);

  const tools = document.createElement("div");
  tools.style.cssText = "position:absolute;left:14px;right:14px;bottom:18px;z-index:3;display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;padding:10px;border-radius:16px;background:rgba(255,255,255,.92);color:#27180a;font-weight:800";
  tools.innerHTML = `
    <button type="button" data-action="smaller" style="border:0;border-radius:12px;padding:10px 12px;background:#27180a;color:#fff;font-weight:900">-</button>
    <div style="text-align:center;font-size:13px;line-height:1.35">Kamera AR fallback: modelni barmoq bilan suring, ikki barmoq bilan kattalashtiring.</div>
    <button type="button" data-action="larger" style="border:0;border-radius:12px;padding:10px 12px;background:#ff7a00;color:#fff;font-weight:900">+</button>
  `;
  overlay.appendChild(tools);

  let stream = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    overlay.remove();
    window.build3D?.();
    setStatus("Kamera ochilmadi. Brauzer ruxsatini, HTTPS/localhost va kamera permissionlarini tekshiring.");
    return;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
  camera.position.set(0, 1.4, 7);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c7ff, 1.7));
  const light = new THREE.DirectionalLight(0xffffff, 0.9);
  light.position.set(2, 6, 4);
  scene.add(light);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;z-index:2";
  overlay.appendChild(renderer.domElement);

  const scaleEl = document.getElementById("arScale");
  let modelScale = Number(scaleEl?.value || 0.05) * 5;
  const model = template.clone(true);
  model.traverse(object => {
    if (object.isSprite) object.visible = false;
  });
  model.scale.setScalar(modelScale);
  model.position.set(0, -1.15, -1.8);
  scene.add(model);

  const pointers = new Map();
  let lastPinch = 0;
  let raf = 0;

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function cleanup() {
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", resize);
    stream?.getTracks().forEach(track => track.stop());
    renderer.dispose();
    overlay.remove();
    arSessionState = null;
    setStatus("AR fallback yopildi.");
  }

  function updateScale(nextScale) {
    modelScale = Math.max(0.04, Math.min(2.5, nextScale));
    model.scale.setScalar(modelScale);
  }

  function pointerDistance() {
    const points = [...pointers.values()];
    if (points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }

  function renderLoop() {
    raf = requestAnimationFrame(renderLoop);
    model.rotation.y += 0.004;
    renderer.render(scene, camera);
  }

  close.onclick = cleanup;
  tools.addEventListener("click", event => {
    const action = event.target?.dataset?.action;
    if (action === "smaller") updateScale(modelScale * 0.82);
    if (action === "larger") updateScale(modelScale * 1.18);
  });
  renderer.domElement.addEventListener("pointerdown", event => {
    renderer.domElement.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    lastPinch = pointerDistance();
  });
  renderer.domElement.addEventListener("pointermove", event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size >= 2) {
      const distance = pointerDistance();
      if (lastPinch) updateScale(modelScale * (distance / lastPinch));
      lastPinch = distance;
      return;
    }
    model.position.x += (event.clientX - previous.x) / window.innerWidth * 4;
    model.position.y -= (event.clientY - previous.y) / window.innerHeight * 3;
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach(type => {
    renderer.domElement.addEventListener(type, event => {
      pointers.delete(event.pointerId);
      lastPinch = pointerDistance();
    });
  });
  window.addEventListener("resize", resize);
  arSessionState = { overlay, renderer, cleanup };
  renderLoop();
}

window.startHouseAR = async function () {
  const status = document.getElementById("arStatus");
  const setStatus = msg => {
    if (!status) return;
    status.classList.remove("hidden");
    status.textContent = msg;
  };

  if (typeof THREE === "undefined") {
    setStatus("Three.js yuklanmagan. Internet/CDN ulanishini tekshiring.");
    return;
  }
  if (arSessionState?.cleanup) {
    arSessionState.cleanup();
    return;
  }
  if (!navigator.xr) {
    await startCameraARFallback(setStatus, "Bu brauzer WebXR AR ni qo‘llamaydi. Kamera overlay AR fallback ochildi.");
    return;
  }

  let supported = false;
  try {
    supported = await navigator.xr.isSessionSupported("immersive-ar");
  } catch (e) {}
  if (!supported) {
    await startCameraARFallback(setStatus, "Bu qurilmada immersive AR topilmadi. Kamera overlay AR fallback ochildi.");
    return;
  }

  if (!ensureHouseTemplate()) {
    setStatus("Avval 3D modelni yarating.");
    return;
  }

  if (arSessionState?.session) {
    arSessionState.session.end();
    return;
  }

  setStatus("AR kamera ochilmoqda...");

  const overlay = document.createElement("div");
  overlay.className = "arOverlay";
  overlay.style.cssText = "position:fixed;inset:0;z-index:9998;background:#000;overflow:hidden";
  document.body.appendChild(overlay);

  const close = document.createElement("button");
  close.textContent = "AR dan chiqish";
  close.style.cssText = "position:absolute;top:16px;right:16px;z-index:2;border:0;border-radius:14px;padding:12px 16px;background:#fff;color:#ff7a00;font-weight:900";
  overlay.appendChild(close);

  const hint = document.createElement("div");
  hint.textContent = "Telefonni sekin harakatlantiring. Sirt belgisi chiqqanda ekranga bosing.";
  hint.style.cssText = "position:absolute;left:16px;right:16px;bottom:22px;z-index:2;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,.9);color:#27180a;font-weight:800;text-align:center";
  overlay.appendChild(hint);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  overlay.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xbbbbff, 1.6));
  const light = new THREE.DirectionalLight(0xffffff, 0.75);
  light.position.set(2, 6, 3);
  scene.add(light);

  const scaleEl = document.getElementById("arScale");
  const arScale = Number(scaleEl?.value || 0.05);
  const model = window.__buildaiHouseTemplate.clone(true);
  model.traverse(object => {
    if (object.isSprite) object.visible = false;
  });
  model.visible = false;
  model.scale.setScalar(arScale);
  scene.add(model);

  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.18, 0.22, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xff7a00 })
  );
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  const controller = renderer.xr.getController(0);
  controller.addEventListener("select", () => {
    if (!reticle.visible) return;
    model.position.setFromMatrixPosition(reticle.matrix);
    model.visible = true;
    hint.textContent = "Model joylashtirildi. Telefonni aylantirib real muhitda ko‘ring.";
  });
  scene.add(controller);

  let hitTestSource = null;
  let hitTestSourceRequested = false;
  let localSpace = null;

  const sessionInit = {
    requiredFeatures: ["hit-test"],
    optionalFeatures: ["dom-overlay", "local", "local-floor"],
    domOverlay: { root: overlay }
  };
  let session;
  try {
    session = await navigator.xr.requestSession("immersive-ar", sessionInit);
  } catch (e) {
    renderer.dispose();
    overlay.remove();
    await startCameraARFallback(setStatus, "WebXR sessiya ochilmadi. Kamera overlay AR fallback ochildi.");
    return;
  }
  arSessionState = { session, renderer, overlay };
  close.onclick = () => session.end();

  session.addEventListener("end", () => {
    renderer.setAnimationLoop(null);
    renderer.dispose();
    overlay.remove();
    arSessionState = null;
    setStatus("AR sessiya tugadi.");
  });

  try {
    await renderer.xr.setSession(session);
    try {
      localSpace = await session.requestReferenceSpace("local");
    } catch (error) {
      localSpace = await session.requestReferenceSpace("local-floor");
    }
  } catch (e) {
    session.end();
    setStatus("AR reference space ochilmadi. Brauzer WebXR hit-testni to‘liq qo‘llamasligi mumkin.");
    return;
  }

  function onResize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener("resize", onResize);
  session.addEventListener("end", () => window.removeEventListener("resize", onResize));

  renderer.setAnimationLoop((timestamp, frame) => {
    if (frame) {
      const xrSession = renderer.xr.getSession();
      if (!hitTestSourceRequested) {
        xrSession.requestReferenceSpace("viewer").then(viewerSpace => {
          xrSession.requestHitTestSource({ space: viewerSpace }).then(source => {
            hitTestSource = source;
          }).catch(() => {
            hint.textContent = "Hit-test ochilmadi. Qurilma ARCore/WebXR surface detectionni qo‘llamasligi mumkin.";
          });
        }).catch(() => {
          hint.textContent = "Viewer reference space ochilmadi. Kamera AR fallbackdan foydalaning.";
        });
        xrSession.addEventListener("end", () => {
          hitTestSourceRequested = false;
          hitTestSource = null;
        });
        hitTestSourceRequested = true;
      }

      if (hitTestSource && localSpace) {
        const hitTestResults = frame.getHitTestResults(hitTestSource);
        if (hitTestResults.length) {
          const hit = hitTestResults[0];
          const pose = hit.getPose(localSpace);
          reticle.visible = true;
          reticle.matrix.fromArray(pose.transform.matrix);
        } else {
          reticle.visible = false;
        }
      }
    }
    renderer.render(scene, camera);
  });
};

window.openModelFromPlanner = function () {
  savePlanner();
  openPage("ai3d");
  setTimeout(() => window.build3D(), 60);
};

/* ============================================================
   Sahifa ochilganda ishga tushirish
   ============================================================ */
window.onPageOpen = function (name) {
  if (name === "planner") {
    if (!pcv) setupCanvas();
    else resizeCanvas();
    syncPlannerControls();
    renderRoomList();
    drawPlanner();
  }
};

document.addEventListener("DOMContentLoaded", () => {
  syncFormFromPlanner();
  // planner allaqachon ochiq bo'lsa
  if (document.getElementById("page-planner")?.classList.contains("active")) {
    window.onPageOpen("planner");
  }
});
