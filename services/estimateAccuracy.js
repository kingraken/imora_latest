export function normalizeGeometryInput(input = {}) {
  const rooms = Array.isArray(input.rooms)
    ? input.rooms.map(room => ({
        id: room.id || "",
        name: room.name || "Xona",
        x: num(room.x),
        y: num(room.y),
        w: positive(room.w),
        l: positive(room.l),
        area: positive(room.area) || positive(room.w) * positive(room.l),
        perimeter: positive(room.perimeter) || 2 * (positive(room.w) + positive(room.l)),
        openings: Array.isArray(room.openings) ? room.openings : []
      })).filter(room => room.area > 0)
    : [];

  return {
    floorHeight: positive(input.floorHeight) || null,
    wallThickness: positive(input.wallThickness) || null,
    interiorWallThickness: positive(input.interiorWallThickness) || positive(input.internalWallThickness) || null,
    footprintLength: positive(input.footprintLength) || null,
    footprintWidth: positive(input.footprintWidth) || null,
    footprintArea: positive(input.footprintArea) || rooms.reduce((sum, room) => sum + room.area, 0) || null,
    wallPerimeter: positive(input.wallPerimeter) || inferExternalPerimeter(rooms),
    internalWallLength: positive(input.internalWallLength) || inferInternalWallLength(rooms),
    rooms,
    openings: normalizeOpenings(input.openings),
    roof: {
      slopeDegrees: positive(input.roof?.slopeDegrees) || null,
      overhang: positive(input.roof?.overhang) || null,
      area: positive(input.roof?.area) || null,
      structureType: input.roof?.structureType || null
    },
    soil: {
      soilType: input.soil?.soilType || null,
      bearingCapacityKpa: positive(input.soil?.bearingCapacityKpa) || null,
      groundwaterLevel: input.soil?.groundwaterLevel ?? null,
      frostDepth: positive(input.soil?.frostDepth) || null
    },
    structure: {
      scheme: input.structure?.scheme || null,
      foundationDepth: positive(input.structure?.foundationDepth) || null,
      foundationWidth: positive(input.structure?.foundationWidth) || null,
      slabThickness: positive(input.structure?.slabThickness) || null,
      columnGrid: input.structure?.columnGrid || null,
      beamSpan: positive(input.structure?.beamSpan) || null,
      liveLoadKpa: positive(input.structure?.liveLoadKpa) || null,
      deadLoadKpa: positive(input.structure?.deadLoadKpa) || null,
      roofLoadKpa: positive(input.structure?.roofLoadKpa) || null
    },
    mep: {
      electricalPoints: positive(input.mep?.electricalPoints) || null,
      cableRouteLength: positive(input.mep?.cableRouteLength) || null,
      plumbingFixtures: positive(input.mep?.plumbingFixtures) || null,
      plumbingRouteLength: positive(input.mep?.plumbingRouteLength) || null,
      wetRooms: positive(input.mep?.wetRooms) || null,
      source: input.mep?.source || null
    }
  };
}

export function buildGeometryMetrics(project) {
  const geometry = normalizeGeometryInput(project.geometry || {});
  const footprintArea = geometry.footprintArea || Number(project.area);
  const floorHeight = geometry.floorHeight || 3;
  const floors = Number(project.floors) || 1;
  const totalArea = footprintArea * floors;
  const openingArea = geometry.openings.totalArea ||
    Math.max(0, (geometry.openings.windowsArea || 0) + (geometry.openings.doorsArea || 0));
  const externalWallArea = geometry.wallPerimeter
    ? Math.max(0, geometry.wallPerimeter * floorHeight * floors - openingArea)
    : null;
  const internalWallArea = geometry.internalWallLength
    ? geometry.internalWallLength * floorHeight * floors
    : null;
  const wallArea = externalWallArea !== null
    ? Math.round(externalWallArea + (internalWallArea || 0))
    : Math.round(totalArea * 2.6);
  const wallThickness = geometry.wallThickness || defaultWallThickness(project.wallType, "external");
  const interiorWallThickness = geometry.interiorWallThickness || defaultWallThickness(project.wallType, "internal");
  const externalWallVolume = externalWallArea !== null ? +(externalWallArea * wallThickness).toFixed(2) : null;
  const internalWallVolume = internalWallArea !== null ? +(internalWallArea * interiorWallThickness).toFixed(2) : null;
  const wallVolume = externalWallVolume !== null
    ? +((externalWallVolume || 0) + (internalWallVolume || 0)).toFixed(2)
    : null;
  const roofArea = geometry.roof.area || inferRoofArea(footprintArea, geometry.roof, project.roofType);
  const windowCount = geometry.openings.windowCount || Math.max(8, Number(project.rooms) + floors * 3);
  const doorCount = geometry.openings.doorCount || Math.max(1, Number(project.rooms));
  const foundation = buildFoundationMetrics(project, geometry, footprintArea);
  const structure = buildStructureMetrics(project, geometry);
  const mep = buildMepMetrics(project, geometry, totalArea);

  return {
    geometry,
    source: geometry.rooms.length ? "planner_geometry" : "concept_formula",
    footprintArea,
    totalArea,
    floorHeight,
    wallPerimeter: geometry.wallPerimeter,
    internalWallLength: geometry.internalWallLength,
    externalWallArea,
    internalWallArea,
    wallArea,
    wallThickness,
    interiorWallThickness,
    externalWallVolume,
    internalWallVolume,
    wallVolume,
    roofArea,
    openingArea,
    windowCount,
    doorCount,
    foundation,
    structure,
    mep
  };
}

export function buildEstimateAccuracy(project, metrics) {
  const missing = [];
  const lockedAssumptions = [];

  if (!project.geometry?.rooms?.length) missing.push("2D planner xonalar geometriyasi");
  if (!metrics.wallPerimeter) missing.push("tashqi devor perimetri");
  if (!metrics.internalWallLength) missing.push("ichki devor uzunligi");
  if (!project.geometry?.openings?.windows?.length && !project.geometry?.openings?.windowCount) missing.push("deraza o‘lchami va soni");
  if (!project.geometry?.roof?.slopeDegrees && !project.geometry?.roof?.area) missing.push("tom qiyaligi yoki real tom yuzasi");
  if (!project.geometry?.soil?.soilType) missing.push("grunt turi");
  if (!project.geometry?.soil?.bearingCapacityKpa) missing.push("grunt ko‘tarish qobiliyati");
  if (!project.geometry?.structure?.scheme) missing.push("konstruktiv sxema");
  if (!project.geometry?.structure?.foundationDepth) missing.push("poydevor chuqurligi");
  if (!project.geometry?.structure?.foundationWidth) missing.push("poydevor kengligi");
  if (!project.geometry?.structure?.liveLoadKpa) missing.push("konstruktiv foydali yuk");
  if (!project.geometry?.wallThickness || !project.geometry?.interiorWallThickness) missing.push("real devor qalinligi");
  if (!project.geometry?.mep?.electricalPoints && !project.geometry?.mep?.cableRouteLength) missing.push("elektr nuqtalari yoki kabel trassasi");
  if (!project.geometry?.mep?.plumbingFixtures && !project.geometry?.mep?.plumbingRouteLength) missing.push("santexnika nuqtalari yoki quvur trassasi");

  if (!metrics.wallPerimeter) lockedAssumptions.push("Devor yuzasi totalArea * 2.6 formula orqali olindi.");
  if (!project.geometry?.wallThickness) lockedAssumptions.push("Tashqi devor qalinligi material turidan taxmin qilindi.");
  if (!project.geometry?.interiorWallThickness) lockedAssumptions.push("Ichki devor qalinligi standart partition qiymatidan olindi.");
  if (!project.geometry?.roof?.slopeDegrees && !project.geometry?.roof?.area) lockedAssumptions.push("Tom yuzasi roof profile coefficient orqali taxmin qilindi.");
  if (!project.geometry?.soil?.soilType) lockedAssumptions.push("Geologiya kiritilmagani uchun poydevor xavfi risk sifatida belgilandi.");
  if (!project.geometry?.mep?.electricalPoints) lockedAssumptions.push("Elektr nuqtalari umumiy maydon bo‘yicha taxmin qilindi.");
  if (!project.geometry?.mep?.plumbingFixtures) lockedAssumptions.push("Santexnika nuqtalari xona turi va maydon bo‘yicha taxmin qilindi.");

  const hasPlannerGeometry = Boolean(project.geometry?.rooms?.length && metrics.wallPerimeter);
  const hasEngineering = Boolean(
    project.geometry?.soil?.soilType &&
    project.geometry?.soil?.bearingCapacityKpa &&
    project.geometry?.structure?.scheme &&
    project.geometry?.structure?.foundationDepth &&
    project.geometry?.structure?.foundationWidth &&
    project.geometry?.structure?.liveLoadKpa &&
    (project.geometry?.roof?.slopeDegrees || project.geometry?.roof?.area) &&
    (project.geometry?.mep?.cableRouteLength || project.geometry?.mep?.electricalPoints) &&
    (project.geometry?.mep?.plumbingRouteLength || project.geometry?.mep?.plumbingFixtures)
  );
  const level = hasEngineering ? "L3" : hasPlannerGeometry ? "L2" : "L1";
  const labels = {
    L1: "Concept Estimate",
    L2: "Geometry-Aware Estimate",
    L3: "Engineering Estimate"
  };
  const base = level === "L3" ? 82 : level === "L2" ? 62 : 42;
  const score = Math.max(20, Math.min(95, base - Math.min(30, missing.length * 3)));

  return {
    level,
    label: labels[level],
    score,
    geometrySource: metrics.source,
    missingInputs: missing,
    lockedAssumptions,
    providedInputs: {
      rooms: project.geometry?.rooms?.length || 0,
      wallPerimeter: metrics.wallPerimeter || null,
      internalWallLength: metrics.internalWallLength || null,
      openingArea: metrics.openingArea || 0,
      wallThickness: metrics.wallThickness || null,
      interiorWallThickness: metrics.interiorWallThickness || null,
      wallVolume: metrics.wallVolume || null,
      roofArea: metrics.roofArea,
      floorHeight: metrics.floorHeight,
      foundationVolume: metrics.foundation?.concreteVolume || null,
      structure: metrics.structure || null,
      mep: metrics.mep || null
    }
  };
}

function buildFoundationMetrics(project, geometry, footprintArea) {
  const type = project.foundationType || "strip";
  const perimeter = geometry.wallPerimeter || Math.sqrt(footprintArea) * 4;
  const depth = geometry.structure.foundationDepth || defaultFoundationDepth(geometry.soil);
  const width = geometry.structure.foundationWidth || defaultFoundationWidth(geometry.soil, project.floors);
  const slabThickness = geometry.structure.slabThickness || (type === "slab" ? 0.22 : 0);
  const concreteVolume = type === "slab"
    ? footprintArea * slabThickness
    : perimeter * width * depth;
  return {
    type,
    depth,
    width,
    slabThickness,
    perimeter,
    concreteVolume: +concreteVolume.toFixed(2),
    source: geometry.structure.foundationDepth && geometry.structure.foundationWidth ? "user_input" : "engineering_default"
  };
}

function buildStructureMetrics(project, geometry) {
  const scheme = geometry.structure.scheme || (project.wallType === "monolith" ? "frame_monolith" : "masonry");
  const baseSchemeCoef = {
    masonry: { concrete: 1, rebar: 1, wall: 1 },
    frame_monolith: { concrete: 1.18, rebar: 1.28, wall: 0.86 },
    monolith: { concrete: 1.34, rebar: 1.42, wall: 0.72 },
    mixed: { concrete: 1.12, rebar: 1.16, wall: 0.92 }
  }[scheme] || { concrete: 1, rebar: 1, wall: 1 };
  const liveLoadKpa = geometry.structure.liveLoadKpa || defaultLiveLoadKpa(project);
  const roofLoadKpa = geometry.structure.roofLoadKpa || defaultRoofLoadKpa(project);
  const deadLoadKpa = geometry.structure.deadLoadKpa || null;
  const loadFactor = buildLoadFactor({ liveLoadKpa, roofLoadKpa, floors: project.floors });
  const schemeCoef = {
    concrete: +(baseSchemeCoef.concrete * loadFactor).toFixed(3),
    rebar: +(baseSchemeCoef.rebar * (1 + (loadFactor - 1) * 1.35)).toFixed(3),
    wall: baseSchemeCoef.wall
  };
  return {
    scheme,
    columnGrid: geometry.structure.columnGrid || null,
    beamSpan: geometry.structure.beamSpan || null,
    liveLoadKpa,
    deadLoadKpa,
    roofLoadKpa,
    loadFactor,
    schemeCoef,
    source: geometry.structure.scheme || geometry.structure.liveLoadKpa ? "user_input" : "auto_inferred"
  };
}

function buildMepMetrics(project, geometry, totalArea) {
  const wetRooms = geometry.mep.wetRooms || inferWetRooms(geometry.rooms);
  const electricalPoints = geometry.mep.electricalPoints || Math.ceil(totalArea / 7);
  const cableRouteLength = geometry.mep.cableRouteLength || Math.ceil(totalArea * 1.65);
  const plumbingFixtures = geometry.mep.plumbingFixtures || Math.max(4, wetRooms * 4);
  const plumbingRouteLength = geometry.mep.plumbingRouteLength || Math.ceil(totalArea * 0.38 + wetRooms * 8);
  return {
    wetRooms,
    electricalPoints,
    cableRouteLength,
    plumbingFixtures,
    plumbingRouteLength,
    source: geometry.mep.source || (geometry.mep.electricalPoints || geometry.mep.plumbingFixtures ? "user_input" : "engineering_default")
  };
}

function defaultWallThickness(wallType, side) {
  if (side === "internal") return wallType === "monolith" ? 0.12 : 0.1;
  if (wallType === "gazoblock") return 0.3;
  if (wallType === "monolith") return 0.25;
  return 0.38;
}

function defaultLiveLoadKpa(project = {}) {
  if (/commercial|office|store/i.test(String(project.buildingType || project.prompt || ""))) return 3;
  return 2;
}

function defaultRoofLoadKpa(project = {}) {
  return project.roofType === "flat" ? 1.2 : 0.75;
}

function buildLoadFactor({ liveLoadKpa, roofLoadKpa, floors }) {
  const liveDelta = Math.max(0, Number(liveLoadKpa || 2) - 2) * 0.035;
  const roofDelta = Math.max(0, Number(roofLoadKpa || 0.75) - 0.75) * 0.045;
  const floorDelta = Math.max(0, Number(floors || 1) - 2) * 0.025;
  return +(1 + Math.min(0.24, liveDelta + roofDelta + floorDelta)).toFixed(3);
}

function defaultFoundationDepth(soil = {}) {
  if (/weak|subsiding|cho.k|loess/i.test(String(soil.soilType || ""))) return 1.4;
  if (/rock|rocky|tosh/i.test(String(soil.soilType || ""))) return 0.8;
  if (Number(soil.bearingCapacityKpa) && Number(soil.bearingCapacityKpa) < 120) return 1.35;
  return 1.1;
}

function defaultFoundationWidth(soil = {}, floors = 1) {
  const base = Number(floors) >= 2 ? 0.55 : 0.45;
  if (/weak|subsiding|cho.k|loess/i.test(String(soil.soilType || ""))) return base + 0.15;
  return base;
}

function inferWetRooms(rooms = []) {
  return rooms.filter(room => /hammom|bath|wc|san|oshxona|kitchen/i.test(String(room.name))).length || 1;
}

function inferRoofArea(footprintArea, roof, roofType) {
  if (roofType === "flat") return Math.ceil(footprintArea * 1.08);
  const slope = roof.slopeDegrees || 25;
  const slopeFactor = 1 / Math.cos((Math.min(55, Math.max(5, slope)) * Math.PI) / 180);
  const overhangFactor = roof.overhang ? 1 + Math.min(0.18, roof.overhang * 0.08) : 1.08;
  return Math.ceil(footprintArea * slopeFactor * overhangFactor);
}

function normalizeOpenings(openings = {}) {
  const windows = Array.isArray(openings.windows) ? openings.windows : [];
  const doors = Array.isArray(openings.doors) ? openings.doors : [];
  const windowsArea = openings.windowsArea ?? areaFromOpenings(windows);
  const doorsArea = openings.doorsArea ?? areaFromOpenings(doors);
  return {
    windows,
    doors,
    windowCount: Number(openings.windowCount || windows.reduce((sum, item) => sum + Number(item.count || 1), 0)) || 0,
    doorCount: Number(openings.doorCount || doors.reduce((sum, item) => sum + Number(item.count || 1), 0)) || 0,
    windowsArea,
    doorsArea,
    totalArea: Number(openings.totalArea || windowsArea + doorsArea) || 0
  };
}

function areaFromOpenings(items) {
  return items.reduce((sum, item) => sum + positive(item.width) * positive(item.height) * (Number(item.count || 1)), 0);
}

function inferExternalPerimeter(rooms) {
  if (!rooms.length) return null;
  const minX = Math.min(...rooms.map(room => room.x));
  const minY = Math.min(...rooms.map(room => room.y));
  const maxX = Math.max(...rooms.map(room => room.x + room.w));
  const maxY = Math.max(...rooms.map(room => room.y + room.l));
  return +((maxX - minX + maxY - minY) * 2).toFixed(2);
}

function inferInternalWallLength(rooms) {
  if (rooms.length <= 1) return null;
  const roomPerimeters = rooms.reduce((sum, room) => sum + room.perimeter, 0);
  const external = inferExternalPerimeter(rooms) || 0;
  return Math.max(0, +((roomPerimeters - external) / 2).toFixed(2));
}

function num(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function positive(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}
