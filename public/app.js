const STORAGE_USER_KEY = "buildai_user";
const STORAGE_SESSION_KEY = "buildai_session";
const STORAGE_PROJECTS_KEY = "buildai_projects";
const STORAGE_FAVORITES_KEY = "buildai_favorites";

let currentUser = JSON.parse(localStorage.getItem(STORAGE_USER_KEY) || "null");
let currentSession = JSON.parse(localStorage.getItem(STORAGE_SESSION_KEY) || "null");
let currentPlan = null;
let roleMode = currentUser?.role || "customer";
let currentListings = [];
let currentOrders = [];
let materialOptions = [];
let marketKeyOptions = { equipment: [], service: [] };
let editingListingId = null;
let savedProjects = JSON.parse(localStorage.getItem(STORAGE_PROJECTS_KEY) || "[]");
let projectCardsCache = [];
let projectCardsLoaded = false;
let favoriteListingIds = JSON.parse(localStorage.getItem(STORAGE_FAVORITES_KEY) || "[]");
let constructionJourneyState = null;
let sellerDashboard = null;
let adminListingsLoaded = false;
let reportHistory = [];
let reportDetailsCache = {};
let selectedReportCompareIds = [];
let activeReportChatId = null;
let reportChatMessages = [];
let reportChatProviderHealth = null;
let sellerDashboardTab = "dashboard";
let sellerProductFilters = { search: "", type: "all", status: "all", sort: "updated", page: 1, pageSize: 6 };
let sellerOrderFilter = "all";
let sellerModalListingId = null;
let activeSellerConversationId = null;
let sellerConversationDetail = null;
let sellerChatAttachments = [];
let messageConversations = [];
let activeMessageConversationId = null;
let messageConversationDetail = null;
let messageChatAttachments = [];
let adminSelectedListingIds = [];
let adminModerationAction = null;
let adminDashboardLoaded = false;
let adminPanelTab = "overview";
let adminDashboardData = { orders: [], conversations: [], reports: [], users: [] };
let adminUsersLoaded = false;
let adminUserFilters = { role: "all", status: "all", phone: "all", query: "" };

const ROLE_HOME = {
  customer: "customer-home",
  provider: "provider-home",
  admin: "admin-home"
};

const ROLE_PAGES = {
  customer: new Set([
    "customer-home",
    "projects",
    "reports",
    "marketplace-all",
    "ready-projects",
    "messages",
    "favorites",
    "settings",
    "planner",
    "market",
    "equipment",
    "ai3d",
    "result"
  ]),
  provider: new Set(["provider-home", "provider", "marketplace-all", "settings"]),
  admin: new Set(["admin-home", "messages", "marketplace-all", "settings"])
};

const SIDEBAR_ITEMS = {
  customer: [
    { page: "customer-home", label: "Asosiy" },
    { page: "projects", label: "Prayektlar" },
    { page: "reports", label: "Hisobotlar" },
    { page: "marketplace-all", label: "Material, texnika va quruvchilar" },
    { page: "ready-projects", label: "Tayyor uy proyektlari" },
    { page: "messages", label: "Habarlar" },
    { page: "favorites", label: "Yoqtirganlar" },
    { page: "settings", label: "Sozlanmalar" }
  ],
  provider: [
    { page: "provider-home", sellerTab: "dashboard", label: "Dashboard" },
    { page: "provider-home", sellerTab: "products", label: "Mahsulotlar" },
    { page: "provider-home", sellerTab: "leads", label: "AI Leadlar" },
    { page: "provider-home", sellerTab: "orders", label: "Buyurtmalar" },
    { page: "provider-home", sellerTab: "prices", label: "Narxlar" },
    { page: "provider-home", sellerTab: "warehouse", label: "Ombor" },
    { page: "provider-home", sellerTab: "statistics", label: "Statistika" },
    { page: "provider-home", sellerTab: "messages", label: "Xabarlar" },
    { page: "provider-home", sellerTab: "profile", label: "Profil" },
    { page: "marketplace-all", label: "Market ko‘rinishi" },
    { page: "settings", label: "Sozlanmalar" }
  ],
  admin: [
    { page: "admin-home", label: "Admin dashboard" },
    { page: "messages", label: "Xabarlar monitoring" },
    { page: "marketplace-all", label: "Market view" },
    { page: "settings", label: "Profil" }
  ]
};

const SELLER_TAB_LABELS = {
  dashboard: "Dashboard",
  products: "Mahsulotlar",
  leads: "AI Leadlar",
  orders: "Buyurtmalar",
  prices: "Narxlar",
  warehouse: "Ombor",
  statistics: "Statistika",
  messages: "Xabarlar",
  profile: "Profil"
};

const NAV_PAGE_LABELS = {
  "provider-home": () => SELLER_TAB_LABELS[sellerDashboardTab] || "Dashboard",
  "marketplace-all": () => currentUser?.role === "provider" ? "Market ko‘rinishi" : currentUser?.role === "admin" ? "Market view" : "Marketplace",
  settings: () => currentUser?.role === "provider" ? "Sozlanmalar" : "",
  messages: () => currentUser?.role === "admin" ? "Xabarlar monitoring" : "Habarlar",
  "admin-home": () => "Admin dashboard"
};

function byId(id) {
  return document.getElementById(id);
}

function setText(id, value) {
  const el = byId(id);
  if (el) el.textContent = value;
}

function showLogin(event) {
  if (event) event.preventDefault();
  closeLandingMenu();

  byId("landingPage")?.classList.add("hidden");
  const registerPage = byId("registerPage");
  registerPage?.classList.remove("hidden");
  registerPage?.scrollIntoView({ behavior: "smooth", block: "start" });
  byId("regName")?.focus({ preventScroll: true });
}

function handleRegisterRoleChange() {
  byId("adminCodeWrap")?.classList.toggle("hidden", inputValue("regRole") !== "admin");
}

function inputValue(id, fallback = "") {
  return byId(id)?.value ?? fallback;
}

function inputNumber(id, fallback = 0) {
  const value = Number(inputValue(id, fallback));
  return Number.isFinite(value) ? value : fallback;
}

function inputPositiveNumber(id, fallback = 0) {
  const raw = byId(id)?.value;
  if (raw === undefined || raw === null || String(raw).trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function money(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "Verified narx yo‘q";
  return `${Math.round(value).toLocaleString("uz-UZ")} so‘m`;
}

function compactMillion(value) {
  return `${Math.round(value / 1000000)} mln`;
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("uz-UZ");
}

function currentUserLabel() {
  if (!currentUser) return "";
  const roleLabel = currentUser.role === "admin"
    ? "Admin"
    : currentUser.role === "provider"
      ? "E’lon beruvchi"
      : "Uy quruvchi";
  return `${currentUser.name} · ${currentUser.city} · ${roleLabel}`;
}

function authHeaders(extra = {}) {
  const token = currentSession?.token || "";
  const csrfToken = currentSession?.csrfToken || "";
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {})
  };
}

async function apiFetch(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: authHeaders(options.headers || {})
  });
  if (response.status !== 401 || !currentSession?.refreshToken || url.includes("/api/auth/refresh")) {
    return response;
  }
  const refreshed = await refreshAuthSession();
  if (!refreshed) return response;
  return fetch(url, {
    ...options,
    headers: authHeaders(options.headers || {})
  });
}

async function apiFetchWithTimeout(url, options = {}, timeoutMs = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await apiFetch(url, {
      ...options,
      signal: controller.signal
    });
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("AI chat javobi sekinlashdi. Ollama ishlamayotgan bo‘lsa fallback uchun qayta urinib ko‘ring.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function refreshAuthSession() {
  try {
    const response = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: currentSession?.refreshToken || "" })
    });
    const session = await response.json();
    if (session.error) return false;
    currentUser = session.user;
    currentSession = {
      token: session.token,
      refreshToken: session.refreshToken,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      refreshExpiresAt: session.refreshExpiresAt
    };
    localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(currentUser));
    localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(currentSession));
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[char]);
}

function statusClass(score) {
  if (score >= 90) return "ok";
  if (score >= 75) return "warn";
  return "bad";
}

function statusText(score) {
  if (score >= 90) return "Ishonchli";
  if (score >= 75) return "O‘rtacha";
  return "Tekshirish kerak";
}

function init() {
  if (!currentUser) return;

  byId("landingPage")?.classList.add("hidden");
  byId("registerPage")?.classList.add("hidden");
  byId("app")?.classList.remove("hidden");
  document.body.classList.toggle("sellerRole", currentUser.role === "provider");
  setText("userMini", currentUserLabel());
  renderRoleSidebar();
  byId("customerSidebar")?.classList.remove("hidden");
  document.querySelector(".appLayout")?.classList.remove("providerMode");
  fillSettingsForm();

  setRoleMode(currentUser.role || "customer");
  openHome();
  loadMaterialOptions();
  loadMarketKeyOptions();
  loadListings();
  loadOrders();
  loadSellerDashboard();
  loadAdminModeration();
}

async function registerUser() {
  const name = inputValue("regName").trim();
  const phone = inputValue("regPhone").trim();
  const password = inputValue("regPassword");
  const city = inputValue("regCity");
  const role = inputValue("regRole");
  const adminCode = inputValue("regAdminCode", "");

  if (!name || !phone || password.length < 8) {
    alert("Ism, telefon va kamida 8 belgili parol kiriting.");
    return;
  }

  try {
    const response = await fetch("/api/auth/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone, password, city, role, adminCode })
    });
    const session = await response.json();
    if (session.error) {
      alert(session.error);
      return;
    }
    currentUser = session.user;
    currentSession = {
      token: session.token,
      refreshToken: session.refreshToken,
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
      refreshExpiresAt: session.refreshExpiresAt
    };
    roleMode = currentUser.role;
    localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(currentUser));
    localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(currentSession));
    init();
  } catch (error) {
    alert("Serverga ulanishda xatolik. npm run dev ishlayotganini tekshiring.");
  }
}

async function logout() {
  if (currentSession?.token) {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => null);
  }
  localStorage.removeItem(STORAGE_USER_KEY);
  localStorage.removeItem(STORAGE_SESSION_KEY);
  location.reload();
}

function openPage(name) {
  if (!canOpenPage(name)) {
    openHome();
    showToast("Bu bo‘lim sizning rolingiz uchun yopiq.", false);
    return;
  }

  closeSidebarMenu();
  document.querySelectorAll(".page").forEach(page => page.classList.remove("active"));
  byId(`page-${name}`)?.classList.add("active");
  updateSidebarActive(name);
  updateTopNavigationTitle(name);
  window.scrollTo({ top: 0, behavior: "smooth" });

  if (name === "customer-home") renderHomeProjects();
  if (name === "provider-home") loadSellerDashboard();
  if (name === "admin-home") loadAdminModeration();
  if (name === "projects") renderSavedProjects();
  if (name === "reports") loadReportHistory();
  if (name === "marketplace-all") renderListings();
  if (name === "messages") loadMessagesInbox();
  if (name === "favorites") renderFavorites();
  if (name === "settings") fillSettingsForm();

  if (typeof window.onPageOpen === "function") {
    window.onPageOpen(name);
  }
}

function openHome() {
  const role = currentUser?.role || "customer";
  openPage(ROLE_HOME[role] || ROLE_HOME.customer);
}

function canOpenPage(name) {
  if (!currentUser) return name === "customer-home";
  const role = currentUser.role || "customer";
  return ROLE_PAGES[role]?.has(name);
}

function setRoleMode(role) {
  roleMode = role;
  renderRoleSidebar();
}

function renderRoleSidebar() {
  const menu = document.querySelector("#customerSidebar .sideMenu");
  if (!menu) return;
  const role = currentUser?.role || roleMode || "customer";
  const items = SIDEBAR_ITEMS[role] || SIDEBAR_ITEMS.customer;
  menu.innerHTML = items.map(item => {
    const tabAttr = item.sellerTab ? ` data-seller-tab="${escapeHtml(item.sellerTab)}"` : "";
    const action = item.sellerTab
      ? `openSellerDashboardTab('${escapeHtml(item.sellerTab)}')`
      : `openPage('${escapeHtml(item.page)}')`;
    return `<button data-page="${escapeHtml(item.page)}"${tabAttr} onclick="${action}" class="sideLink">${escapeHtml(item.label)}</button>`;
  }).join("");
}

function updateTopNavigationTitle(name = document.querySelector(".page.active")?.id?.replace("page-", "")) {
  const title = byId("navPageTitle");
  if (!title) return;
  const resolver = NAV_PAGE_LABELS[name];
  title.textContent = resolver ? resolver() : "";
}

function updateSidebarActive(name) {
  const activePage = {
    planner: "projects",
    result: "projects",
    ai3d: "projects",
    market: "projects",
    reports: "reports",
    equipment: "marketplace-all"
  }[name] || name;

  const activeSellerTab = activePage === "provider-home" ? sellerDashboardTab : "";
  document.querySelectorAll(".sideLink").forEach(link => {
    const isActive = link.dataset.sellerTab
      ? link.dataset.page === activePage && link.dataset.sellerTab === activeSellerTab
      : link.dataset.page === activePage && !activeSellerTab;
    link.classList.toggle("active", isActive);
  });
}

function toggleSidebarMenu() {
  document.body.classList.toggle("sidebarOpen");
}

function closeSidebarMenu() {
  document.body.classList.remove("sidebarOpen");
}

function toggleLandingMenu() {
  document.body.classList.toggle("landingMenuOpen");
}

function closeLandingMenu() {
  document.body.classList.remove("landingMenuOpen");
}

window.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeSidebarMenu();
    closeLandingMenu();
  }
});

window.addEventListener("resize", () => {
  if (window.innerWidth > 1400) {
    closeSidebarMenu();
  }
  if (window.innerWidth > 1050) {
    closeLandingMenu();
  }
});

function openResultOutput() {
  openPage("result");
  setTimeout(() => {
    byId("projectOutput")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, 80);
}

function buildPlannerGeometryPayload() {
  const snapshot = typeof window.getBuildAiPlannerSnapshot === "function"
    ? window.getBuildAiPlannerSnapshot()
    : null;
  const rooms = Array.isArray(snapshot?.rooms)
    ? snapshot.rooms
      .map(room => ({
        id: room.id,
        name: room.name,
        x: Number(room.x) || 0,
        y: Number(room.y) || 0,
        w: Number(room.w) || 0,
        l: Number(room.l) || 0,
        area: Math.max(0, (Number(room.w) || 0) * (Number(room.l) || 0)),
        perimeter: Math.max(0, 2 * ((Number(room.w) || 0) + (Number(room.l) || 0)))
      }))
      .filter(room => room.area > 0)
    : [];

  if (!rooms.length) return null;

  const bounds = roomBounds(rooms);
  const footprintLength = Math.max(0, bounds.maxX - bounds.minX);
  const footprintWidth = Math.max(0, bounds.maxY - bounds.minY);
  const footprintArea = rooms.reduce((sum, room) => sum + room.area, 0);
  const wallPerimeter = 2 * (footprintLength + footprintWidth);
  const roomPerimeters = rooms.reduce((sum, room) => sum + room.perimeter, 0);
  const internalWallLength = Math.max(0, (roomPerimeters - wallPerimeter) / 2);
  const floors = Math.max(1, Number(snapshot?.floors || inputNumber("floors", 1)));
  const snapshotOpenings = {
    doors: Array.isArray(snapshot?.openings?.doors) ? snapshot.openings.doors : [],
    windows: Array.isArray(snapshot?.openings?.windows) ? snapshot.openings.windows : []
  };
  const plannerOpenings = snapshotOpenings.doors.length || snapshotOpenings.windows.length
    ? snapshotOpenings
    : buildPlannerOpenings(rooms);
  const windowCount = plannerOpenings.windows.length || Math.max(8, rooms.length + floors * 3);
  const doorCount = plannerOpenings.doors.length || Math.max(1, rooms.length);
  const roofType = snapshot?.roofType || inputValue("roofType", "metal");
  const defaultSlopeDegrees = roofType === "flat" ? 2 : roofType === "soft" ? 18 : 25;
  const slopeDegrees = inputPositiveNumber("roofSlopeDegrees", defaultSlopeDegrees);
  const wetRooms = rooms.filter(room => /hammom|bath|wc|oshxona|kitchen|san/i.test(room.name)).length || 1;
  const totalPlannerArea = footprintArea * floors;
  const electricalPoints = inputPositiveNumber("electricalPoints", Math.ceil(totalPlannerArea / 7));
  const cableRouteLength = inputPositiveNumber("electricalRouteLength", Math.ceil(totalPlannerArea * 1.65));
  const plumbingFixtures = inputPositiveNumber("plumbingFixtures", Math.max(4, wetRooms * 4));
  const plumbingRouteLength = inputPositiveNumber("plumbingRouteLength", Math.ceil(totalPlannerArea * 0.38 + wetRooms * 8));
  const defaultSoil = currentUser?.city === "Toshkent" ? "normal_clay" : "unknown";
  const structureScheme = inputValue(
    "structuralScheme",
    inputValue("wallType", "brick") === "monolith" ? "frame_monolith" : "masonry"
  );
  const selectedWallType = inputValue("wallType", "brick");
  const defaultExternalWallThickness = selectedWallType === "gazoblock" ? 0.3 : selectedWallType === "monolith" ? 0.25 : 0.38;
  const externalWallThickness = inputPositiveNumber("externalWallThickness", Number(snapshot?.wallThickness || defaultExternalWallThickness));
  const internalWallThickness = inputPositiveNumber("internalWallThickness", 0.12);
  const foundationType = inputValue("foundationType", "strip");

  return {
    schemaVersion: "engineering-geometry-v1",
    source: "planner3d",
    floors,
    floorHeight: Number(snapshot?.floorHeight || 3),
    wallThickness: externalWallThickness,
    interiorWallThickness: internalWallThickness,
    footprintLength: +footprintLength.toFixed(2),
    footprintWidth: +footprintWidth.toFixed(2),
    footprintArea: +footprintArea.toFixed(2),
    wallPerimeter: +wallPerimeter.toFixed(2),
    internalWallLength: +internalWallLength.toFixed(2),
    rooms,
    openings: {
      windowCount,
      doorCount,
      windows: plannerOpenings.windows.length
        ? plannerOpenings.windows
        : [{ width: 1.2, height: 1.4, count: windowCount, source: "planner_assumption" }],
      doors: plannerOpenings.doors.length
        ? plannerOpenings.doors
        : [{ width: 0.9, height: 2.1, count: doorCount, source: "planner_assumption" }]
    },
    roof: {
      slopeDegrees,
      overhang: inputPositiveNumber("roofOverhang", 0.4),
      structureType: roofType
    },
    soil: {
      soilType: inputValue("soilType", defaultSoil),
      bearingCapacityKpa: inputPositiveNumber("soilBearingKpa", 180),
      groundwaterLevel: inputValue("groundwaterLevel", "unknown"),
      frostDepth: inputPositiveNumber("frostDepth", 0.7),
      source: byId("soilType") ? "user_input" : "engineering_default"
    },
    structure: {
      scheme: structureScheme,
      foundationDepth: inputPositiveNumber("foundationDepth", 1.1),
      foundationWidth: inputPositiveNumber("foundationWidth", Number(snapshot?.floors || 1) >= 2 ? 0.55 : 0.45),
      slabThickness: foundationType === "slab" ? 0.22 : null,
      liveLoadKpa: inputPositiveNumber("liveLoadKpa", 2),
      deadLoadKpa: inputPositiveNumber("deadLoadKpa", 0),
      roofLoadKpa: inputPositiveNumber("roofLoadKpa", roofType === "flat" ? 1.2 : 0.75),
      beamSpan: Math.max(3, Math.min(6, footprintLength / 2 || 4)),
      source: byId("structuralScheme") ? "user_input" : "engineering_default"
    },
    mep: {
      electricalPoints,
      cableRouteLength,
      plumbingFixtures,
      plumbingRouteLength,
      wetRooms,
      source: byId("electricalRouteLength") || byId("plumbingRouteLength") ? "user_input" : "engineering_default"
    }
  };
}

function buildPlannerOpenings(rooms = []) {
  const segments = plannerWallSegmentsForOpenings(rooms);
  const doors = [];
  const windows = [];
  const corridor = rooms.find(room => /koridor|corridor|hall/i.test(room.name));
  const usedDoorSegments = new Set();

  rooms.forEach(room => {
    if (/koridor|corridor|hall/i.test(room.name)) return;
    const shared = segments.find(segment =>
      segment.roomId === room.id &&
      !segment.exterior &&
      (!corridor || segment.adjacentRoomId === corridor.id) &&
      plannerSegmentLength(segment) >= 1.55
    );
    if (shared) {
      doors.push(plannerOpeningFromSegment(shared, {
        kind: "door",
        width: room.name.match(/hammom|wc|san|bath/i) ? 0.75 : 0.9,
        height: 2.1,
        source: "planner_coordinate_shared_wall"
      }));
      usedDoorSegments.add(shared.id);
    }
  });

  const entrance = segments
    .filter(segment => segment.exterior && plannerSegmentLength(segment) >= 1.75 && !usedDoorSegments.has(segment.id))
    .sort((a, b) => {
      const ay = Math.max(a.y1, a.y2);
      const by = Math.max(b.y1, b.y2);
      if (Math.abs(by - ay) > 0.01) return by - ay;
      return plannerSegmentLength(b) - plannerSegmentLength(a);
    })[0];
  if (entrance) {
    doors.unshift(plannerOpeningFromSegment(entrance, {
      kind: "entrance",
      width: 1.05,
      height: 2.1,
      source: "planner_coordinate_entrance"
    }));
  }

  rooms.forEach(room => {
    if (/koridor|corridor|hall/i.test(room.name)) return;
    const exterior = segments
      .filter(segment => segment.roomId === room.id && segment.exterior && plannerSegmentLength(segment) >= 1.9)
      .sort((a, b) => plannerSegmentLength(b) - plannerSegmentLength(a));
    const count = room.area > 22 ? 2 : 1;
    exterior.slice(0, count).forEach((segment, index) => {
      windows.push(plannerOpeningFromSegment(segment, {
        kind: "window",
        width: Math.min(1.5, Math.max(1.05, plannerSegmentLength(segment) * 0.32)),
        height: 1.4,
        sill: 0.9,
        source: index ? "planner_coordinate_secondary_window" : "planner_coordinate_exterior_wall"
      }));
    });
  });

  return {
    doors: dedupePlannerOpenings(doors),
    windows: dedupePlannerOpenings(windows)
  };
}

function plannerWallSegmentsForOpenings(rooms = []) {
  const segments = [];
  rooms.forEach(room => {
    [
      { side: "top", x1: room.x, y1: room.y, x2: room.x + room.w, y2: room.y, orientation: "h" },
      { side: "bottom", x1: room.x, y1: room.y + room.l, x2: room.x + room.w, y2: room.y + room.l, orientation: "h" },
      { side: "left", x1: room.x, y1: room.y, x2: room.x, y2: room.y + room.l, orientation: "v" },
      { side: "right", x1: room.x + room.w, y1: room.y, x2: room.x + room.w, y2: room.y + room.l, orientation: "v" }
    ].forEach(side => {
      const adjacent = plannerAdjacentRoom(room, side, rooms);
      segments.push({
        id: `${room.id}-${side.side}`,
        roomId: room.id,
        adjacentRoomId: adjacent?.id || null,
        exterior: !adjacent,
        ...side
      });
    });
  });
  return segments;
}

function plannerAdjacentRoom(room, side, rooms = []) {
  const eps = 0.01;
  return rooms.find(other => {
    if (other.id === room.id) return false;
    if (side.orientation === "h") {
      const sameLine = side.side === "top"
        ? Math.abs(other.y + other.l - room.y) < eps
        : Math.abs(other.y - (room.y + room.l)) < eps;
      return sameLine && plannerRangeOverlap(room.x, room.x + room.w, other.x, other.x + other.w) > 0.35;
    }
    const sameLine = side.side === "left"
      ? Math.abs(other.x + other.w - room.x) < eps
      : Math.abs(other.x - (room.x + room.w)) < eps;
    return sameLine && plannerRangeOverlap(room.y, room.y + room.l, other.y, other.y + other.l) > 0.35;
  });
}

function plannerRangeOverlap(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

function plannerSegmentLength(segment) {
  return segment.orientation === "h" ? Math.abs(segment.x2 - segment.x1) : Math.abs(segment.y2 - segment.y1);
}

function plannerOpeningFromSegment(segment, { kind, width, height, sill = 0, source }) {
  const length = plannerSegmentLength(segment);
  const clampedWidth = Math.max(0.45, Math.min(width, Math.max(0.45, length - 0.7)));
  const offset = Math.max(0.35, (length - clampedWidth) / 2);
  const startX = segment.orientation === "h" ? Math.min(segment.x1, segment.x2) + offset : segment.x1;
  const startY = segment.orientation === "h" ? segment.y1 : Math.min(segment.y1, segment.y2) + offset;
  return {
    id: `${kind}-${segment.id}`,
    roomId: segment.roomId,
    adjacentRoomId: segment.adjacentRoomId || null,
    side: segment.side,
    orientation: segment.orientation,
    x: +startX.toFixed(2),
    y: +startY.toFixed(2),
    x1: +segment.x1.toFixed(2),
    y1: +segment.y1.toFixed(2),
    x2: +segment.x2.toFixed(2),
    y2: +segment.y2.toFixed(2),
    width: +clampedWidth.toFixed(2),
    height,
    sill,
    offset: +offset.toFixed(2),
    source
  };
}

function dedupePlannerOpenings(items = []) {
  const seen = new Set();
  return items.filter(item => {
    const key = `${item.roomId}-${item.side}-${item.orientation}-${item.x}-${item.y}-${item.width}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function buildPlanPayload() {
  return {
    user: currentUser,
    prompt: inputValue("prompt"),
    area: inputNumber("area"),
    floors: inputNumber("floors"),
    rooms: inputNumber("rooms"),
    budget: inputNumber("budget"),
    city: currentUser?.city || "Toshkent",
    style: inputValue("style", "Modern"),
    wallType: inputValue("wallType", "brick"),
    foundationType: inputValue("foundationType", "strip"),
    roofType: inputValue("roofType", "metal"),
    seismicZone: inputNumber("seismicZone", 8),
    geometry: buildPlannerGeometryPayload()
  };
}

async function fetchPlan() {
  const response = await apiFetch("/api/plan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildPlanPayload())
  });
  return response.json();
}

function buildConstructionReportPayload() {
  const roofValue = inputValue("roofType", "metal");
  return {
    area: inputNumber("area"),
    floors: inputNumber("floors"),
    region: currentUser?.city || "Toshkent",
    buildingType: "residential",
    style: inputValue("style", "Modern"),
    wallMaterial: inputValue("wallType", "brick"),
    roofMaterial: roofValue === "metal" ? "metal_tile" : roofValue,
    finishLevel: inputValue("finishLevel", "medium"),
    budgetRange: inputValue("budgetRange", "standard"),
    geometry: buildPlannerGeometryPayload()
  };
}

async function fetchConstructionReport() {
  const response = await apiFetch("/api/construction/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildConstructionReportPayload())
  });
  return response.json();
}

async function createPlan() {
  setText("aiText", "AI hisob-kitob tayyorlayapti...");
  openPage("result");

  let data;
  let report;
  try {
    [data, report] = await Promise.all([
      fetchPlan(),
      fetchConstructionReport().catch(error => ({ error: error.message || "3D report kelmadi" }))
    ]);
  } catch (error) {
    setText("aiText", "Serverga ulanishda xatolik. `npm run dev` ishlayotganini tekshiring.");
    return null;
  }

  if (data.error) {
    setText("aiText", data.error);
    return null;
  }

  data.constructionReport = report?.error ? null : report;
  data.constructionReportError = report?.error || "";
  currentPlan = data;
  renderResult(data);
  saveProjectSnapshot(data);
  return data;
}

function saveProjectSnapshot(data) {
  if (!data?.project || !currentUser) return;

  const totalArea = Math.round(Number(data.project.area) * Number(data.project.floors));
  const reportId = data.constructionReport?.reportId || data.reportId || "";
  const item = {
    id: reportId ? `REPORT-${reportId}` : `PR-${Date.now().toString(36).toUpperCase()}`,
    reportId,
    title: `${totalArea} m² ${data.project.style || "uy"} loyihasi`,
    city: currentUser.city || data.project.city || "Toshkent",
    createdAt: new Date().toISOString(),
    plan: data
  };

  savedProjects = [item, ...savedProjects.filter(project => project.reportId !== reportId && project.id !== item.id)].slice(0, 12);
  localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(savedProjects));
  renderHomeProjects();
  renderSavedProjects();
}

function projectCard(project, index, compact = false) {
  const data = project.plan || {};
  const p = data.project || {};
  const summary = project.reportSummary || {};
  const totalArea = Math.round(Number(p.area || 0) * Number(p.floors || 1));
  const totalCost = data.costs?.totalCost || summary.totalCostAmount || 0;
  const months = data.prediction?.months || summary.durationValue || 0;
  const hasReport = Boolean(projectReportId(project));
  return `
    <div class="projectCard">
      <div class="projectImage">
        <span>🏠</span>
      </div>
      <div class="projectBody">
        <h3>${escapeHtml(project.title || "Uy loyihasi")}</h3>
        <p>${totalArea || "-"} m² · ${p.floors || "-"} qavat · ${escapeHtml(project.city || p.city || "")}</p>
        <span class="tag blue">${totalCost ? compactMillion(totalCost) : "Hisoblangan"}</span>
        ${compact ? "" : `
          <div class="projectActions">
            <button onclick="downloadProjectEstimate(${index})" class="ord" ${hasReport ? "" : "title=\"Bu eski projectda reportId yo‘q\""}>Smeta PDF</button>
            <button onclick="openProjectReport(${index})" class="ord ghostAction">Hisobotni ko‘rish</button>
            ${hasReport ? `<button onclick="exportSavedReportArchive('${escapeHtml(projectReportId(project))}')" class="ord ghostAction">ZIP export</button>` : ""}
          </div>
          <small>${months ? `${months} oy taxmin` : "Smeta va maslahat saqlangan"}</small>
        `}
      </div>
    </div>
  `;
}

function newProjectCard() {
  return `
    <button class="projectCard newProject" onclick="openPage('planner')">
      <span class="plus">＋</span>
      <b>Yangi prayekt yaratish</b>
    </button>
  `;
}

function renderHomeProjects() {
  const box = byId("homeProjects");
  if (!box) return;
  if (currentUser && !projectCardsLoaded) {
    refreshProjectCards().then(renderHomeProjects).catch(() => null);
  }
  const source = projectCardsCache.length ? projectCardsCache : buildProjectCards();
  const cards = source.slice(0, 3).map((project, index) => projectCard(project, index, true));
  box.innerHTML = cards.join("") + newProjectCard();
}

async function renderSavedProjects() {
  const box = byId("savedProjects");
  if (!box) return;
  box.innerHTML = `<div class="emptyState"><h3>Projectlar yuklanmoqda...</h3><p>Backend report history va local draftlar tekshirilyapti.</p></div>`;
  await refreshProjectCards();
  box.innerHTML = projectCardsCache.length
    ? projectCardsCache.map((project, index) => projectCard(project, index)).join("") + newProjectCard()
    : `<div class="emptyState"><h3>Hali saqlangan prayekt yo‘q.</h3><p>Planner orqali AI hisob-kitob qilsangiz, natija avtomatik shu yerga tushadi.</p></div>${newProjectCard()}`;
}

function restoreProject(index, target = "result") {
  const item = projectCardsCache[index] || savedProjects[index];
  if (!item?.plan) return;
  currentPlan = item.plan;
  renderResult(currentPlan);
  openPage(target);
  if (target === "ai3d" && typeof build3D === "function") {
    setTimeout(build3D, 120);
  }
}

function projectReportId(project) {
  return project?.reportId || project?.plan?.constructionReport?.reportId || project?.plan?.reportId || "";
}

function projectGeometry(project) {
  return project?.reportDetail?.request?.geometry ||
    project?.reportDetail?.response?.project?.geometry ||
    project?.reportDetail?.response?.geometry ||
    project?.reportDetail?.response?.request?.geometry ||
    project?.reportDetail?.response?.houseSummary?.geometry ||
    project?.reportSummary?.geometry ||
    project?.request?.geometry ||
    project?.response?.project?.geometry ||
    project?.response?.geometry ||
    project?.response?.request?.geometry ||
    project?.response?.houseSummary?.geometry ||
    project?.plan?.constructionReport?.request?.geometry ||
    project?.plan?.constructionReport?.geometry ||
    project?.plan?.project?.geometry ||
    null;
}

function buildProjectCards() {
  const reportCards = reportHistory.map(reportToProjectCard);
  const reportIds = new Set(reportCards.map(project => project.reportId).filter(Boolean));
  const localCards = savedProjects
    .filter(project => !project.reportId || !reportIds.has(project.reportId))
    .map(localProjectToCard);
  return [...reportCards, ...localCards];
}

async function refreshProjectCards(force = false) {
  if (force) projectCardsLoaded = false;
  if (currentUser && (!reportHistory.length || force)) {
    try {
      const response = await apiFetch("/api/reports?limit=50");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Report history kelmadi");
      reportHistory = data.reports || [];
    } catch (error) {
      showToast(error.message || "Backend projectlar yuklanmadi", false);
    }
  }
  projectCardsCache = buildProjectCards();
  projectCardsLoaded = true;
  return projectCardsCache;
}

function localProjectToCard(project) {
  return {
    ...project,
    source: "local",
    reportId: projectReportId(project)
  };
}

function reportToProjectCard(report) {
  const area = Number(report.area || 0);
  const floors = Number(report.floors || 1);
  return {
    id: `REPORT-${report.id}`,
    source: "db",
    reportId: report.id,
    projectId: report.projectId,
    title: report.title || `${Math.round(area * floors)} m² ${report.style || "uy"} loyihasi`,
    city: report.city || "",
    createdAt: report.createdAt,
    reportSummary: report,
    plan: {
      project: {
        area,
        floors,
        rooms: report.rooms || "",
        city: report.city || "",
        style: report.style || "",
        wallType: report.wallType || "",
        roofType: report.roofType || ""
      },
      costs: {
        totalCost: report.totalCostAmount || 0
      },
      prediction: {
        months: report.durationValue || 0,
        unit: report.durationUnit || ""
      }
    }
  };
}

async function hydrateProjectReportDetail(project) {
  const reportId = projectReportId(project);
  if (!reportId || project.reportDetail) return project;
  const response = await apiFetch(`/api/reports/${encodeURIComponent(reportId)}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Report detail ochilmadi");
  project.reportDetail = data.report;
  if (!project.plan?.constructionReport) {
    project.plan = {
      ...(project.plan || {}),
      constructionReport: {
        ...(data.report?.response || {}),
        reportId
      }
    };
  }
  return project;
}

function projectFallbackGeometry(project) {
  return project?.plan?.constructionReport?.request?.geometry ||
    project?.plan?.constructionReport?.geometry ||
    project?.plan?.project?.geometry ||
    null;
}

async function downloadProjectEstimate(index) {
  const project = projectCardsCache[index] || savedProjects[index];
  const reportId = projectReportId(project);
  if (!reportId) {
    showToast("Bu project eski formatda saqlangan: smeta PDF uchun projectni qayta hisoblang.", false);
    restoreProject(index, "result");
    return;
  }
  await exportSavedReportPdf(reportId);
}

async function openProjectReport(index) {
  const project = projectCardsCache[index] || savedProjects[index];
  if (!project) return;
  const reportId = projectReportId(project);

  if (!reportId) {
    if (project.plan) {
      restoreProject(index, "result");
      return;
    }
    showToast("Bu project eski formatda: hisobot uchun projectni qayta hisoblang.", false);
    return;
  }

  openPage("result");
  const journey = byId("constructionJourney");
  const output = byId("projectOutput");
  const stagesBox = byId("stages");
  if (output) {
    output.classList.add("hidden");
    output.innerHTML = "";
  }
  if (stagesBox) stagesBox.innerHTML = "";
  if (journey) {
    journey.classList.remove("hidden");
    journey.innerHTML = `<div class="journeyState">Hisobot ochilmoqda...</div>`;
  }

  try {
    await hydrateProjectReportDetail(project);
    renderProjectReportResult(project);
  } catch (error) {
    if (journey) {
      journey.innerHTML = `<div class="journeyState error">Hisobot ochilmadi: ${escapeHtml(error.message || "backend xatolik")}</div>`;
    }
    showToast(error.message || "Hisobot ochilmadi", false);
  }
}

function renderProjectReportResult(project) {
  const reportId = projectReportId(project);
  const reportRow = project.reportDetail || {};
  const report = {
    ...(reportRow.response || project.plan?.constructionReport || {}),
    reportId
  };
  const output = byId("projectOutput");
  if (output) {
    output.classList.add("hidden");
    output.innerHTML = "";
  }
  renderResultDownloads({ constructionReport: report });
  renderInteractiveConstructionReport(report);
  renderStages((report.stages || []).map(stage => `${stage.name || "Bosqich"} · ${reportStageCost(stage)}`));
  activateReportChat(reportId, reportRow.project?.title || project.title || "Saved report");
}

async function downloadProjectArchitecture(index) {
  const project = projectCardsCache[index] || savedProjects[index];
  try {
    await hydrateProjectReportDetail(project);
  } catch (error) {
    if (!projectFallbackGeometry(project)) {
      showToast(error.message || "Report geometry yuklanmadi", false);
      return;
    }
  }
  const geometry = projectGeometry(project);
  if (!geometry?.rooms?.length) {
    showToast("Arxitekturik chizma uchun 2D planner geometry topilmadi. Projectni planner orqali qayta hisoblang.", false);
    restoreProject(index, "result");
    return;
  }
  try {
    downloadDxf(buildProjectDxf(project), `buildai-a01-${new Date().toISOString().slice(0, 10)}.dxf`);
    showToast("A-01 DXF chizma yuklandi.");
  } catch (error) {
    showToast(error.message || "A-01 chizma generatsiyasida xatolik", false);
  }
}

async function openProjectArchitecturePreview(index) {
  const project = projectCardsCache[index] || savedProjects[index];
  const modal = ensureArchitecturePreviewModal();
  modal.innerHTML = `
    <div class="sellerModalBackdrop" onclick="closeArchitecturePreview()"></div>
    <section class="sellerModalPanel architecturePreviewPanel">
      <header>
        <div><span>A-01 preview</span><h3>${escapeHtml(project?.title || "Arxitekturik chizma")}</h3></div>
        <button onclick="closeArchitecturePreview()">×</button>
      </header>
      <div class="sellerModalBody"><div class="sellerState">A-01 chizma tayyorlanmoqda...</div></div>
    </section>
  `;
  modal.classList.remove("hidden");
  try {
    await hydrateProjectReportDetail(project);
  } catch (error) {
    if (!projectFallbackGeometry(project)) {
      modal.querySelector(".sellerModalBody").innerHTML = `<div class="emptyState"><h3>A-01 preview ochilmadi</h3><p>${escapeHtml(error.message || "Report detail yuklanmadi")}</p></div>`;
      return;
    }
  }
  const geometry = projectGeometry(project);
  if (!geometry?.rooms?.length) {
    modal.querySelector(".sellerModalBody").innerHTML = `<div class="emptyState"><h3>2D geometry topilmadi</h3><p>Bu project eski formatda. A-01 preview uchun projectni planner orqali qayta hisoblang.</p></div>`;
    return;
  }
  modal.dataset.projectIndex = String(index);
  const row = {
    request: { geometry, style: project.plan?.project?.style || project.reportSummary?.style || "" },
    createdAt: project.createdAt || new Date().toISOString()
  };
  const report = {
    project: {
      ...(project.reportDetail?.response?.project || {}),
      ...(project.plan?.project || {}),
      style: project.plan?.project?.style || project.reportSummary?.style || project.reportDetail?.response?.project?.style || "Residential"
    },
    geometry
  };
  modal.querySelector(".sellerModalBody").innerHTML = `
    <div class="architecturePreviewActions">
      <button class="btn small" onclick="downloadArchitecturePreviewPng()">PNG yuklab olish</button>
      <button class="btn ghost small" onclick="printArchitecturePreviewPdf()">PDF / print</button>
      <button class="btn ghost small" onclick="downloadArchitecturePreviewDxf()">DXF yuklab olish</button>
      ${projectReportId(project) ? `<button class="btn ghost small" onclick="exportSavedReportPdf('${escapeHtml(projectReportId(project))}')">Smeta + A-01 PDF</button>` : ""}
      ${projectReportId(project) ? `<button class="btn ghost small" onclick="exportSavedReportArchive('${escapeHtml(projectReportId(project))}')">Export ZIP</button>` : ""}
    </div>
    <div class="architecturePreviewCanvas">
      ${buildArchitecturalPrintPage(row, report)}
    </div>
  `;
}

function ensureArchitecturePreviewModal() {
  let modal = byId("architecturePreviewModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "architecturePreviewModal";
    modal.className = "sellerModal hidden";
    document.body.appendChild(modal);
  }
  return modal;
}

function closeArchitecturePreview() {
  byId("architecturePreviewModal")?.classList.add("hidden");
}

function architecturePreviewProject() {
  const modal = byId("architecturePreviewModal");
  const index = Number(modal?.dataset.projectIndex);
  return Number.isFinite(index) ? (projectCardsCache[index] || savedProjects[index]) : null;
}

function downloadArchitecturePreviewDxf() {
  const project = architecturePreviewProject();
  if (!project) return;
  try {
    downloadDxf(buildProjectDxf(project), `buildai-a01-${new Date().toISOString().slice(0, 10)}.dxf`);
    showToast("A-01 DXF chizma yuklandi.");
  } catch (error) {
    showToast(error.message || "DXF generatsiyasida xatolik", false);
  }
}

async function downloadArchitecturePreviewPng() {
  const modal = byId("architecturePreviewModal");
  const svg = modal?.querySelector(".archSvg");
  if (!svg) {
    showToast("PNG uchun A-01 SVG topilmadi", false);
    return;
  }
  try {
    const blob = await svgToPngBlob(svg, 2);
    downloadBlob(blob, `buildai-a01-${new Date().toISOString().slice(0, 10)}.png`);
    showToast("A-01 PNG preview yuklandi.");
  } catch (error) {
    showToast(error.message || "PNG generatsiyasida xatolik", false);
  }
}

function printArchitecturePreviewPdf() {
  const sheet = byId("architecturePreviewModal")?.querySelector(".architecturePreviewCanvas .architectural");
  if (!sheet) {
    showToast("PDF uchun A-01 preview topilmadi", false);
    return;
  }
  const win = window.open("", "_blank", "width=1200,height=800");
  if (!win) {
    showToast("Popup bloklangan. Browser popup ruxsatini tekshiring.", false);
    return;
  }
  win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>A-01 Floor Plan</title><style>
    @page{size:A4 landscape;margin:8mm}
    *{box-sizing:border-box}body{margin:0;background:#fff;color:#111;font-family:Arial,sans-serif}
    .architectural{padding:7mm;background:#fff;color:#111}.archFrame{border:2px solid #111;height:183mm;display:grid;grid-template-columns:1fr 58mm;gap:5mm;padding:5mm;box-sizing:border-box}.archMain{position:relative;min-width:0}.archSide{display:flex;flex-direction:column;gap:4mm}.archTitle{border:1.5px solid #111;text-align:center}.archTitle div{border-bottom:1px solid #111;padding:3mm}.archTitle div:last-child{border-bottom:0}.archTitle b{font-size:12px}.archTitle .drawingNo{font-size:21px}.archBox{border:1.5px solid #111}.archBox h3{margin:0;padding:1.8mm;text-align:center;border-bottom:1px solid #111;font-size:11px}.archBox table{margin:0;font-size:7.5px;width:100%;border-collapse:collapse}.archBox th,.archBox td{border:1px solid #111;padding:1.1mm;text-align:center}.archSvg{width:100%;height:100%;border:0}.archNotes{position:absolute;left:0;bottom:0;width:67mm;border:1px solid #111;padding:2mm;font-size:7px;line-height:1.35;background:#fff}.archScaleBar{position:absolute;right:5mm;bottom:4mm;width:74mm;border:1px solid #111;background:#fff;padding:1.8mm 2.4mm;font-size:7px}.archScaleTrack{height:4mm;display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #111;margin:1mm 0}.archScaleTrack span:nth-child(odd){background:#111}.archScaleLabels{display:flex;justify-content:space-between}.archEmpty{display:grid;place-items:center;height:100%;border:1px dashed #999;color:#555;text-align:center;padding:16mm}.legendItem{display:grid;grid-template-columns:12mm 1fr;gap:3mm;align-items:center;padding:1.6mm 3mm;font-size:7.5px}.legendSample{height:5mm;border:1px solid #111;background:repeating-linear-gradient(135deg,#bbb 0,#bbb 1px,#fff 1px,#fff 3px)}.legendSample.thin{height:2mm}.legendSample.window{height:2mm;background:#fff;border-top:3px double #111;border-bottom:0}.legendSample.door{height:10mm;border:0;border-left:1px solid #111;border-bottom:1px solid #111;border-radius:0 0 10mm 0;background:transparent}
  </style></head><body>${sheet.outerHTML}<script>window.onload=()=>{setTimeout(()=>window.print(),150)}<\/script></body></html>`);
  win.document.close();
}

function svgToPngBlob(svg, scale = 2) {
  return new Promise((resolve, reject) => {
    const clone = svg.cloneNode(true);
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const width = Number(svg.getAttribute("viewBox")?.split(/\s+/)[2]) || svg.clientWidth || 1200;
    const height = Number(svg.getAttribute("viewBox")?.split(/\s+/)[3]) || svg.clientHeight || 800;
    clone.setAttribute("width", String(width));
    clone.setAttribute("height", String(height));
    const source = new XMLSerializer().serializeToString(clone);
    const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml;charset=utf-8" }));
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(width * scale);
      canvas.height = Math.ceil(height * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG blob yaratilmadi")), "image/png");
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("SVG preview PNGga aylantirilmadi"));
    };
    image.src = url;
  });
}

function downloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}

function buildProjectDxf(project) {
  const geometry = projectGeometry(project);
  const rooms = normalizeDxfRooms(geometry?.rooms);
  if (!rooms.length) throw new Error("DXF uchun xona koordinatalari topilmadi");
  const openings = {
    doors: Array.isArray(geometry?.openings?.doors) ? geometry.openings.doors : [],
    windows: Array.isArray(geometry?.openings?.windows) ? geometry.openings.windows : []
  };
  const fallbackOpenings = openings.doors.length || openings.windows.length ? openings : buildPlannerOpenings(rooms);
  const lines = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "6", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"];
  const addLine = (x1, y1, x2, y2, layer = "A-WALL") => {
    lines.push("0", "LINE", "8", layer, "10", String(+x1.toFixed(3)), "20", String(+(-y1).toFixed(3)), "30", "0", "11", String(+x2.toFixed(3)), "21", String(+(-y2).toFixed(3)), "31", "0");
  };
  const addText = (x, y, text, height = 0.22, layer = "A-TEXT") => {
    lines.push("0", "TEXT", "8", layer, "10", String(+x.toFixed(3)), "20", String(+(-y).toFixed(3)), "30", "0", "40", String(height), "1", String(text || ""));
  };
  rooms.forEach(room => {
    addLine(room.x, room.y, room.x + room.w, room.y, "A-WALL-ROOM");
    addLine(room.x + room.w, room.y, room.x + room.w, room.y + room.l, "A-WALL-ROOM");
    addLine(room.x + room.w, room.y + room.l, room.x, room.y + room.l, "A-WALL-ROOM");
    addLine(room.x, room.y + room.l, room.x, room.y, "A-WALL-ROOM");
    addText(room.x + room.w / 2 - 0.45, room.y + room.l / 2, `${room.name} ${room.w}x${room.l}m`, 0.2, "A-ROOM-NAME");
  });
  [...fallbackOpenings.doors, ...fallbackOpenings.windows].forEach(item => {
    const kind = item.kind === "window" ? "WINDOW" : "DOOR";
    const orientation = item.orientation || (item.side === "left" || item.side === "right" ? "v" : "h");
    const width = Number(item.width) || 0.9;
    const x = Number(item.x) || 0;
    const y = Number(item.y) || 0;
    if (orientation === "h") addLine(x, y, x + width, y, `A-${kind}`);
    else addLine(x, y, x, y + width, `A-${kind}`);
    addText(x + 0.05, y + 0.05, `${kind.toLowerCase()} ${width}m`, 0.14, `A-${kind}-LABEL`);
  });
  const b = roomBounds(rooms);
  addText(b.minX, b.maxY + 0.8, `A-01 PLAN · ${project?.title || "BuildAI project"}`, 0.25, "A-TITLE");
  lines.push("0", "ENDSEC", "0", "EOF");
  return lines.join("\n");
}

function normalizeDxfRooms(rooms = []) {
  return Array.isArray(rooms)
    ? rooms.map((room, index) => ({
      id: room.id || `room-${index + 1}`,
      name: room.name || `Xona ${index + 1}`,
      x: Number(room.x) || 0,
      y: Number(room.y) || 0,
      w: Number(room.w || room.width) || 0,
      l: Number(room.l || room.length) || 0,
      area: Number(room.area) || Math.max(0, (Number(room.w || room.width) || 0) * (Number(room.l || room.length) || 0))
    })).filter(room => room.w > 0 && room.l > 0)
    : [];
}

function downloadDxf(content, fileName) {
  const blob = new Blob([content], { type: "application/dxf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}

async function loadReportHistory(force = false) {
  const grid = byId("reportHistoryGrid");
  if (!grid) return;
  if (reportHistory.length && !force) {
    renderReportHistory();
    return;
  }

  grid.innerHTML = `<div class="emptyState"><h3>Hisobotlar yuklanmoqda...</h3><p>DB’dan saqlangan reportlar olinmoqda.</p></div>`;
  try {
    const response = await apiFetch("/api/reports?limit=50");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Report history kelmadi");
    reportHistory = data.reports || [];
    renderReportHistory();
  } catch (error) {
    grid.innerHTML = `<div class="emptyState"><h3>Report history ochilmadi</h3><p>${escapeHtml(error.message || "Backend xatolik")}</p></div>`;
  }
}

function renderReportHistory() {
  const grid = byId("reportHistoryGrid");
  if (!grid) return;
  const query = inputValue("reportSearch", "").toLowerCase().trim();
  const accuracy = inputValue("reportAccuracyFilter", "all");
  const partial = inputValue("reportPartialFilter", "all");
  const filtered = reportHistory.filter(report => {
    const haystack = `${report.title} ${report.city} ${report.style} ${report.wallType} ${report.roofType}`.toLowerCase();
    return (!query || haystack.includes(query)) &&
      (accuracy === "all" || report.accuracyLevel === accuracy) &&
      (partial === "all" || (partial === "partial" ? report.isPartial : !report.isPartial));
  });

  renderReportCompareBar();
  grid.innerHTML = filtered.length
    ? filtered.map(report => reportHistoryCard(report)).join("")
    : `<div class="emptyState"><h3>Hisobot topilmadi</h3><p>Filterlarni yengillashtiring yoki yangi AI smeta yarating.</p></div>`;
}

function reportHistoryCard(report) {
  const checked = selectedReportCompareIds.includes(report.id) ? "checked" : "";
  const created = report.createdAt ? new Date(report.createdAt).toLocaleString("uz-UZ") : "";
  return `
    <article class="reportCard">
      <div class="reportCardTop">
        <label class="compareCheck"><input type="checkbox" ${checked} onchange="toggleReportCompare('${escapeHtml(report.id)}', this.checked)"> Compare</label>
        <span class="${report.isPartial ? "tag red" : "tag green"}">${report.isPartial ? "Partial" : "To‘liq"}</span>
      </div>
      <h3>${escapeHtml(report.title || "Construction report")}</h3>
      <p>${escapeHtml(report.city || "-")} · ${escapeHtml(report.area || "-")} m² · ${escapeHtml(report.floors || "-")} qavat · ${escapeHtml(report.style || "-")}</p>
      <div class="reportMetrics">
        <div><small>Jami</small><b>${reportMoney({ amount: report.totalCostAmount, currency: report.totalCostCurrency })}</b></div>
        <div><small>Accuracy</small><b>${escapeHtml(report.accuracyLevel || "L1")} ${report.accuracyScore ? `${escapeHtml(report.accuracyScore)}%` : ""}</b></div>
        <div><small>Tayyorgarlik</small><b>${escapeHtml(report.readinessScore ?? "-")}%</b></div>
      </div>
      <small class="reportDate">${escapeHtml(created)}</small>
      <div class="reportActions">
        <button class="ord" onclick="openSavedReport('${escapeHtml(report.id)}')">Ochish</button>
        <button class="ord ghostAction" onclick="recalculateSavedReport('${escapeHtml(report.id)}')">Qayta hisoblash</button>
      </div>
    </article>
  `;
}

function toggleReportCompare(id, checked) {
  selectedReportCompareIds = checked
    ? [...selectedReportCompareIds.filter(item => item !== id), id].slice(-2)
    : selectedReportCompareIds.filter(item => item !== id);
  renderReportHistory();
  renderReportCompareBar();
}

function renderReportCompareBar() {
  const bar = byId("reportCompareBar");
  if (!bar) return;
  bar.classList.toggle("hidden", !selectedReportCompareIds.length);
  if (!selectedReportCompareIds.length) {
    bar.innerHTML = "";
    return;
  }
  const labels = selectedReportCompareIds.map(id => reportHistory.find(item => item.id === id)?.title || id);
  bar.innerHTML = `
    <div><b>${selectedReportCompareIds.length}/2 report tanlandi</b><span>${labels.map(escapeHtml).join(" vs ")}</span></div>
    <button class="btn small" ${selectedReportCompareIds.length < 2 ? "disabled" : ""} onclick="compareSelectedReports()">Solishtirish</button>
    <button class="btn ghost small" onclick="selectedReportCompareIds=[]; renderReportHistory();">Tozalash</button>
  `;
}

async function fetchSavedReport(id) {
  if (reportDetailsCache[id]) return reportDetailsCache[id];
  const response = await apiFetch(`/api/reports/${encodeURIComponent(id)}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Report topilmadi");
  reportDetailsCache[id] = data.report;
  return data.report;
}

async function openSavedReport(id) {
  const box = byId("reportDetailView");
  if (!box) return;
  box.classList.remove("hidden");
  box.innerHTML = `<div class="emptyState"><h3>Report ochilmoqda...</h3><p>Saqlangan JSON qayta render qilinyapti.</p></div>`;
  byId("reportCompareView")?.classList.add("hidden");
  try {
    const reportRow = await fetchSavedReport(id);
    renderReportDetail(reportRow);
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    box.innerHTML = `<div class="emptyState"><h3>Report ochilmadi</h3><p>${escapeHtml(error.message || "Backend xatolik")}</p></div>`;
  }
}

function renderReportDetail(reportRow) {
  const box = byId("reportDetailView");
  if (!box) return;
  const report = reportRow.response || {};
  const diagnostics = reportRow.diagnostics || report.diagnostics || {};
  const created = reportRow.createdAt ? new Date(reportRow.createdAt).toLocaleString("uz-UZ") : "";
  const accuracy = report.estimateAccuracy || report.houseSummary?.estimateAccuracy || {};
  activateReportChat(reportRow.id, reportRow.project?.title || "Saved report");
  box.innerHTML = `
    <section class="reportDetail">
      <div class="reportDetailHead">
        <div>
          <span class="badge">Saved report</span>
          <h2>${escapeHtml(reportRow.project?.title || "AI smeta report")}</h2>
          <p>${escapeHtml(created)} dagi backend JSON asosida qayta ochildi.</p>
        </div>
        <div class="reportDetailActions">
          <button class="btn small" onclick="renderSavedReportJourney('${escapeHtml(reportRow.id)}')">3D reportni ko‘rsatish</button>
          <button class="btn ghost small" onclick="exportSavedReportPdf('${escapeHtml(reportRow.id)}')">PDF + A-01 plan</button>
          <button class="btn ghost small" onclick="exportSavedReportArchive('${escapeHtml(reportRow.id)}')">ZIP export</button>
          <button class="btn ghost small" onclick="recalculateSavedReport('${escapeHtml(reportRow.id)}')">Yangi narxlar bilan</button>
        </div>
      </div>
      <div class="reportMetrics detail">
        <div><small>Jami smeta</small><b>${reportMoney(report.totalEstimatedCost)}</b></div>
        <div><small>Accuracy</small><b>${escapeHtml(accuracy.level || "-")} ${accuracy.score ? `${escapeHtml(accuracy.score)}%` : ""}</b></div>
        <div><small>Stage</small><b>${escapeHtml(report.stages?.length || 0)} ta</b></div>
        <div><small>Status</small><b>${report.totalEstimatedCost?.isPartial ? "Partial" : "To‘liq"}</b></div>
      </div>
      <div class="reportStageTable">
        ${(report.stages || []).map(stage => `
          <div>
            <span>${escapeHtml(stage.order || "")}. ${escapeHtml(stage.name || "")}</span>
            <b>${reportStageCost(stage)}</b>
            <small>${escapeHtml(stage.stageTotalCost?.isPartial ? "Partial narx" : "Verified narx")}</small>
          </div>
        `).join("") || `<p>Stage kelmadi.</p>`}
      </div>
      ${diagnostics.score !== undefined ? `<div class="reportDetailDiagnostics">${renderReportDiagnosticsPanel(diagnostics)}</div>` : ""}
      <div id="savedReportJourney"></div>
    </section>
  `;
}

async function renderSavedReportJourney(id) {
  const row = await fetchSavedReport(id);
  const target = byId("savedReportJourney");
  if (!target) return;
  const old = byId("constructionJourney");
  if (old) old.id = "constructionJourneyResult";
  target.id = "constructionJourney";
  renderInteractiveConstructionReport(row.response);
  target.id = "savedReportJourney";
  if (old) old.id = "constructionJourney";
}

async function compareSelectedReports() {
  if (selectedReportCompareIds.length < 2) return;
  const box = byId("reportCompareView");
  if (!box) return;
  box.classList.remove("hidden");
  box.innerHTML = `<div class="emptyState"><h3>Compare tayyorlanmoqda...</h3></div>`;
  const [left, right] = await Promise.all(selectedReportCompareIds.map(fetchSavedReport));
  renderReportCompare(left, right);
  box.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderReportCompare(leftRow, rightRow) {
  const box = byId("reportCompareView");
  const left = leftRow.response || {};
  const right = rightRow.response || {};
  const delta = Number(right.totalEstimatedCost?.amount || 0) - Number(left.totalEstimatedCost?.amount || 0);
  const materialDelta = compareStageCosts(left.stages, right.stages);
  box.innerHTML = `
    <section class="reportCompare">
      <div class="reportDetailHead">
        <div><span class="badge">Compare</span><h2>Report solishtirish</h2><p>Chapdagi eski, o‘ngdagi tanlangan report.</p></div>
        <button class="btn ghost small" onclick="byId('reportCompareView')?.classList.add('hidden')">Yopish</button>
      </div>
      <div class="compareGrid">
        ${compareSummaryColumn(leftRow)}
        <div class="compareDelta">
          <small>Jami farq</small>
          <b class="${delta > 0 ? "badText" : "goodText"}">${delta >= 0 ? "+" : ""}${reportMoney({ amount: delta, currency: right.totalEstimatedCost?.currency || "UZS" })}</b>
          <span>${delta > 0 ? "Yangi report qimmatroq" : delta < 0 ? "Yangi report arzonroq" : "Narx teng"}</span>
        </div>
        ${compareSummaryColumn(rightRow)}
      </div>
      <div class="reportStageTable compare">
        ${materialDelta.map(item => `
          <div>
            <span>${escapeHtml(item.name)}</span>
            <b>${item.delta >= 0 ? "+" : ""}${reportMoney({ amount: item.delta, currency: "UZS" })}</b>
            <small>${reportMoney({ amount: item.left, currency: "UZS" })} → ${reportMoney({ amount: item.right, currency: "UZS" })}</small>
          </div>
        `).join("")}
      </div>
    </section>
  `;
}

function compareSummaryColumn(row) {
  const report = row.response || {};
  const accuracy = report.estimateAccuracy || report.houseSummary?.estimateAccuracy || {};
  return `
    <article class="compareColumn">
      <h3>${escapeHtml(row.project?.title || "Report")}</h3>
      <p>${escapeHtml(new Date(row.createdAt).toLocaleString("uz-UZ"))}</p>
      <div><small>Jami</small><b>${reportMoney(report.totalEstimatedCost)}</b></div>
      <div><small>Accuracy</small><b>${escapeHtml(accuracy.level || "-")} ${accuracy.score || ""}%</b></div>
      <div><small>Partial</small><b>${report.totalEstimatedCost?.isPartial ? "Ha" : "Yo‘q"}</b></div>
    </article>
  `;
}

function compareStageCosts(leftStages = [], rightStages = []) {
  const ids = new Set([...leftStages.map(s => s.id), ...rightStages.map(s => s.id)]);
  return [...ids].map(id => {
    const left = leftStages.find(stage => stage.id === id) || {};
    const right = rightStages.find(stage => stage.id === id) || {};
    const leftAmount = Number(left.stageTotalCost?.amount || 0);
    const rightAmount = Number(right.stageTotalCost?.amount || 0);
    return {
      id,
      name: right.name || left.name || id,
      left: leftAmount,
      right: rightAmount,
      delta: rightAmount - leftAmount
    };
  });
}

async function recalculateSavedReport(id, overrides = {}, sourceLabel = "") {
  try {
    const row = await fetchSavedReport(id);
    if (!row.request) throw new Error("Report request JSON saqlanmagan");
    const nextRequest = mergeReportRequestOverrides(row.request, overrides);
    showToast(sourceLabel ? `${sourceLabel}: qayta hisoblanmoqda...` : "Yangi narxlar bilan qayta hisoblanmoqda...");
    const response = await apiFetch("/api/construction/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nextRequest)
    });
    const report = await response.json();
    if (!response.ok) throw new Error(report.error || "Qayta hisoblashda xatolik");
    reportHistory = [];
    reportDetailsCache = {};
    await loadReportHistory(true);
    openPage("reports");
    if (report.reportId) {
      await openSavedReport(report.reportId);
    }
    showToast(sourceLabel ? "Variant bo‘yicha yangi report saqlandi." : "Yangi report saqlandi.");
  } catch (error) {
    showToast(error.message || "Qayta hisoblashda xatolik", false);
  }
}

function mergeReportRequestOverrides(request = {}, overrides = {}) {
  const cleanOverrides = overrides && typeof overrides === "object" ? overrides : {};
  return {
    ...request,
    ...cleanOverrides,
    geometry: {
      ...(request.geometry || {}),
      ...(cleanOverrides.geometry || {})
    },
    recalculationMeta: {
      source: "report_ai_chat",
      overrides: cleanOverrides,
      recalculatedAt: new Date().toISOString()
    }
  };
}

async function exportSavedReportPdf(id) {
  try {
    showToast("Backend PDF tayyorlanmoqda...");
    const response = await apiFetch(`/api/reports/${encodeURIComponent(id)}/pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json" }
    }, 45000);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `PDF generatsiya bo‘lmadi (${response.status})`);
    const url = data.pdf?.downloadUrl;
    if (!url) throw new Error("PDF yaratildi, lekin download link kelmadi");
    showToast("PDF tayyor. Fayl yuklab olinmoqda...");
    const pdfResponse = await apiFetch(url);
    if (!pdfResponse.ok) {
      const err = await pdfResponse.json().catch(() => ({}));
      throw new Error(err.error || `PDF faylini yuklab olish ochilmadi (${pdfResponse.status})`);
    }
    const blob = await pdfResponse.blob();
    if (!blob.size) throw new Error("PDF fayl bo‘sh keldi");
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = data.pdf.fileName || "buildai-report.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    showToast(`PDF v${data.pdf.version || ""} tayyor.`);
  } catch (error) {
    showToast(error.message || "PDF export xatolik", false);
  }
}

async function exportSavedReportArchive(id) {
  try {
    showToast("Professional export ZIP tayyorlanmoqda...");
    const response = await apiFetch(`/api/reports/${encodeURIComponent(id)}/archive`, {}, 60000);
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || `ZIP export ochilmadi (${response.status})`);
    }
    const blob = await response.blob();
    if (!blob.size) throw new Error("ZIP fayl bo‘sh keldi");
    downloadBlob(blob, fileNameFromContentDisposition(response.headers.get("content-disposition")) || `buildai-export-${id}.zip`);
    showToast("ZIP export yuklab olindi.");
  } catch (error) {
    showToast(error.message || "ZIP export xatolik", false);
  }
}

function fileNameFromContentDisposition(value = "") {
  const utf = String(value).match(/filename\*=UTF-8''([^;]+)/i);
  if (utf?.[1]) return decodeURIComponent(utf[1].replace(/["']/g, ""));
  const ascii = String(value).match(/filename="?([^";]+)"?/i);
  return ascii?.[1] || "";
}

function buildReportPrintHtml(row, report) {
  const project = report.project || {};
  const accuracy = report.estimateAccuracy || report.houseSummary?.estimateAccuracy || {};
  const architecturalPage = buildArchitecturalPrintPage(row, report);
  return `<!doctype html><html><head><meta charset="utf-8"><title>BuildAI Report</title><style>
    @page{size:A4 landscape;margin:10mm}
    body{font-family:Arial,sans-serif;color:#111827;margin:0;background:#fff}
    .sheet{box-sizing:border-box;min-height:190mm;padding:14mm;page-break-after:always}
    .sheet:last-child{page-break-after:auto}
    h1{margin:0 0 8px}table{width:100%;border-collapse:collapse;margin-top:18px}td,th{border:1px solid #e5e7eb;padding:10px;text-align:left}.muted{color:#6b7280}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:20px 0}.card{border:1px solid #e5e7eb;border-radius:10px;padding:12px}small{color:#6b7280;display:block}
    .architectural{padding:7mm;background:#fff;color:#111}.archFrame{border:2px solid #111;height:183mm;display:grid;grid-template-columns:1fr 56mm;gap:6mm;padding:5mm;box-sizing:border-box}.archMain{position:relative;min-width:0}.archSide{display:flex;flex-direction:column;gap:5mm}.archTitle{border:1.5px solid #111;text-align:center}.archTitle div{border-bottom:1px solid #111;padding:3mm}.archTitle div:last-child{border-bottom:0}.archTitle b{font-size:13px}.archTitle .drawingNo{font-size:22px}.archBox{border:1.5px solid #111}.archBox h3{margin:0;padding:2mm;text-align:center;border-bottom:1px solid #111;font-size:12px}.archBox table{margin:0;font-size:8px}.archBox th,.archBox td{border-color:#111;padding:1.5mm;text-align:center}.archSvg{width:100%;height:100%}.archNotes{position:absolute;left:0;bottom:0;width:54mm;border:1px solid #111;padding:2mm;font-size:7px;line-height:1.35}.archScaleBar{position:absolute;right:5mm;bottom:4mm;width:74mm;border:1px solid #111;background:#fff;padding:1.8mm 2.4mm;font-size:7px}.archScaleTrack{height:4mm;display:grid;grid-template-columns:repeat(4,1fr);border:1px solid #111;margin:1mm 0}.archScaleTrack span:nth-child(odd){background:#111}.archScaleLabels{display:flex;justify-content:space-between}.archEmpty{display:grid;place-items:center;height:100%;border:1px dashed #999;color:#555;text-align:center;padding:16mm}.legendItem{display:grid;grid-template-columns:12mm 1fr;gap:3mm;align-items:center;padding:2mm 4mm;font-size:8px}.legendSample{height:5mm;border:1px solid #111;background:repeating-linear-gradient(135deg,#bbb 0,#bbb 1px,#fff 1px,#fff 3px)}.legendSample.thin{height:2mm}.legendSample.window{height:2mm;background:linear-gradient(#fff,#fff);border-top:3px double #111;border-bottom:0}.legendSample.door{height:10mm;border:0;border-left:1px solid #111;border-bottom:1px solid #111;border-radius:0 0 10mm 0;background:transparent}@media print{button{display:none}.sheet{min-height:auto}}
  </style></head><body><section class="sheet">
    <h1>BuildAI Construction Report</h1>
    <p class="muted">${escapeHtml(new Date(row.createdAt).toLocaleString("uz-UZ"))} · ${escapeHtml(project.region || row.project?.city || "")}</p>
    <div class="grid">
      <div class="card"><small>Maydon</small><b>${escapeHtml(project.area || "-")} m²</b></div>
      <div class="card"><small>Qavat</small><b>${escapeHtml(project.floors || "-")}</b></div>
      <div class="card"><small>Jami</small><b>${reportMoney(report.totalEstimatedCost)}</b></div>
      <div class="card"><small>Accuracy</small><b>${escapeHtml(accuracy.level || "-")} ${accuracy.score || ""}%</b></div>
    </div>
    <h2>Bosqichlar</h2>
    <table><thead><tr><th>#</th><th>Bosqich</th><th>Xarajat</th><th>Status</th></tr></thead><tbody>
      ${(report.stages || []).map(stage => `<tr><td>${escapeHtml(stage.order || "")}</td><td>${escapeHtml(stage.name || "")}</td><td>${reportStageCost(stage)}</td><td>${stage.stageTotalCost?.isPartial ? "Partial" : "Verified"}</td></tr>`).join("")}
    </tbody></table>
    <h2>Assumptions</h2>
    <p>${escapeHtml((report.houseSummary?.assumptions || []).join(" "))}</p>
  </section>${architecturalPage}</body></html>`;
}

function buildArchitecturalPrintPage(row, report) {
  const geometry = row.request?.geometry || report.project?.geometry || report.geometry || null;
  const rooms = normalizeArchitecturalRooms(geometry?.rooms);
  const project = report.project || {};
  const standards = architecturalStandards(project, geometry);
  const created = row.createdAt ? new Date(row.createdAt) : new Date();
  const date = created.toLocaleDateString("uz-UZ", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
  const projectTitle = `${project.style || row.request?.style || ""} ${project.buildingType || "RESIDENTIAL HOUSE"}`.trim();
  const projectCode = String(row.id || report.reportId || "DRAFT").slice(0, 8).toUpperCase();

  return `<section class="sheet architectural">
    <div class="archFrame">
      <div class="archMain">
        ${rooms.length ? buildArchitecturalSvg(rooms, standards, geometry) : `<div class="archEmpty"><div><b>2D planirovka topilmadi</b><br>Bu A-01 sahifa uchun report request ichida geometry.rooms kelishi kerak.</div></div>`}
        ${buildArchitecturalScaleBar()}
        <div class="archNotes"><b>NOTES:</b><br>
          1. Barcha o‘lchamlar metrda.<br>
          2. Tashqi devor standarti: ${formatMeters(standards.externalWall)} m.<br>
          3. Ichki partition devor standarti: ${formatMeters(standards.interiorWall)} m.<br>
          4. Manual planner openings bo‘lsa, eshik/deraza aniq koordinata bilan chiziladi.
        </div>
      </div>
      <aside class="archSide">
        ${buildNorthArrow()}
        ${buildRoomSchedule(rooms)}
        ${buildArchitecturalLegend(standards)}
        ${buildElevationSectionBox(rooms, standards, geometry)}
        <div class="archTitle">
          <div><small>PROJECT:</small><br><b>${escapeHtml(projectTitle || "BUILD AI RESIDENTIAL PROJECT")}</b></div>
          <div><small>DRAWING TITLE:</small><br><b>FLOOR PLAN</b></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;padding:0"><span style="padding:3mm;border-right:1px solid #111">SCALE:<br><b>1:50 @ A4</b></span><span style="padding:3mm">DATE:<br><b>${escapeHtml(date)}</b></span></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;padding:0"><span style="padding:3mm;border-right:1px solid #111">PROJECT ID:<br><b>${escapeHtml(projectCode)}</b></span><span style="padding:3mm">REV:<br><b>00</b></span></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;padding:0"><span style="padding:3mm;border-right:1px solid #111">DRAWN BY:<br><b>BuildAI</b></span><span style="padding:3mm">CHECKED:<br><b>Prelim.</b></span></div>
          <div><small>DRAWING NO.:</small><br><b class="drawingNo">A-01</b></div>
        </div>
      </aside>
    </div>
  </section>`;
}

function buildArchitecturalScaleBar() {
  return `<div class="archScaleBar">
    <b>SCALE BAR</b> · 1:50 at A4 landscape
    <div class="archScaleTrack"><span></span><span></span><span></span><span></span></div>
    <div class="archScaleLabels"><span>0 m</span><span>1 m</span><span>2 m</span><span>3 m</span><span>4 m</span></div>
  </div>`;
}

function normalizeArchitecturalRooms(rooms = []) {
  return Array.isArray(rooms)
    ? rooms.map((room, index) => {
      const w = Math.max(0, Number(room.w) || 0);
      const l = Math.max(0, Number(room.l) || 0);
      return {
        id: room.id || `room-${index + 1}`,
        name: room.name || `ROOM ${index + 1}`,
        x: Number(room.x) || 0,
        y: Number(room.y) || 0,
        w,
        l,
        area: Number(room.area) || w * l
      };
    }).filter(room => room.w > 0 && room.l > 0)
    : [];
}

function architecturalStandards(project = {}, geometry = {}) {
  const wall = String(project.wallMaterial || project.wallType || geometry?.wallType || "").toLowerCase();
  const externalWall = Number(geometry?.wallThickness) || (
    wall.includes("gaz") || wall.includes("block") ? 0.30 :
      wall.includes("brick") || wall.includes("g'isht") ? 0.38 :
        wall.includes("concrete") ? 0.20 : 0.25
  );
  return {
    externalWall,
    interiorWall: Number(geometry?.interiorWallThickness) || 0.12,
    doorWidth: 0.90,
    windowWidth: 1.20,
    overhang: Number(geometry?.roof?.overhang) || 0.40
  };
}

function buildArchitecturalSvg(rooms, standards, geometry = {}) {
  const b = roomBounds(rooms);
  const planW = Math.max(1, b.maxX - b.minX);
  const planH = Math.max(1, b.maxY - b.minY);
  const vbW = 900;
  const vbH = 610;
  const pad = 72;
  const scale = Math.min((vbW - pad * 2) / planW, (vbH - pad * 2) / planH);
  const toX = x => pad + (x - b.minX) * scale;
  const toY = y => pad + (y - b.minY) * scale;
  const sw = Math.max(2, standards.interiorWall * scale);
  const ew = Math.max(5, standards.externalWall * scale);
  const totalArea = rooms.reduce((sum, room) => sum + room.area, 0);
  const grid = buildArchitecturalGrid(planW, planH, b, toX, toY, vbW, vbH, pad);
  const preciseOpenings = normalizeArchitecturalOpenings(geometry?.openings);
  const roomShapes = rooms.map((room, index) => {
    const x = toX(room.x);
    const y = toY(room.y);
    const w = room.w * scale;
    const h = room.l * scale;
    const label = `${room.name}\\n${formatMeters(room.w)} × ${formatMeters(room.l)} m\\n${formatMeters(room.area)} m²`;
    return `<g>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="#111" stroke-width="${sw}"/>
      ${preciseOpenings.length ? "" : buildIndicativeDoor(x, y, w, h, standards.doorWidth * scale, index)}
      ${preciseOpenings.length ? "" : buildIndicativeWindow(x, y, w, h, standards.windowWidth * scale, room, b)}
      ${svgMultilineText(label, x + w / 2, y + h / 2 - 16, 14)}
    </g>`;
  }).join("");
  const openingSvg = preciseOpenings.map(opening => buildArchitecturalOpeningSvg(opening, toX, toY, scale)).join("");
  const outline = `<rect x="${toX(b.minX)}" y="${toY(b.minY)}" width="${planW * scale}" height="${planH * scale}" fill="none" stroke="#111" stroke-width="${ew}"/>`;
  const dims = buildDimensionLines(b, toX, toY, scale, planW, planH);

  return `<svg class="archSvg" viewBox="0 0 ${vbW} ${vbH}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <pattern id="wallHatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#777" stroke-width="1"/></pattern>
      <marker id="dimArrow" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto"><path d="M0,4 L8,0 L8,8 Z" fill="#111"/></marker>
    </defs>
    <rect x="0" y="0" width="${vbW}" height="${vbH}" fill="#fff"/>
    ${grid}
    ${roomShapes}
    ${openingSvg}
    ${outline}
    ${dims}
    <text x="${pad}" y="${vbH - 18}" font-size="12" font-family="Arial" fill="#111">TOTAL NET AREA: ${formatMeters(totalArea)} m² · WALL ${formatMeters(standards.externalWall)} m / ${formatMeters(standards.interiorWall)} m</text>
  </svg>`;
}

function buildArchitecturalGrid(planW, planH, b, toX, toY, vbW, vbH, pad) {
  const colCount = Math.max(2, Math.min(8, Math.ceil(planW / 4)));
  const rowCount = Math.max(2, Math.min(8, Math.ceil(planH / 3)));
  const cols = Array.from({ length: colCount + 1 }, (_, i) => b.minX + (planW / colCount) * i);
  const rows = Array.from({ length: rowCount + 1 }, (_, i) => b.minY + (planH / rowCount) * i);
  const colLines = cols.map((x, i) => {
    const sx = toX(x);
    return `<line x1="${sx}" y1="${pad - 28}" x2="${sx}" y2="${vbH - pad + 28}" stroke="#999" stroke-dasharray="6 5"/>
      <circle cx="${sx}" cy="${pad - 38}" r="14" fill="#fff" stroke="#111"/><text x="${sx}" y="${pad - 33}" text-anchor="middle" font-size="13">${i + 1}</text>`;
  }).join("");
  const rowLines = rows.map((y, i) => {
    const sy = toY(y);
    const label = String.fromCharCode(65 + i);
    return `<line x1="${pad - 28}" y1="${sy}" x2="${vbW - pad + 28}" y2="${sy}" stroke="#999" stroke-dasharray="6 5"/>
      <circle cx="${pad - 40}" cy="${sy}" r="14" fill="#fff" stroke="#111"/><text x="${pad - 40}" y="${sy + 5}" text-anchor="middle" font-size="13">${label}</text>`;
  }).join("");
  return colLines + rowLines;
}

function buildDimensionLines(b, toX, toY, scale, planW, planH) {
  const x1 = toX(b.minX);
  const x2 = toX(b.maxX);
  const y1 = toY(b.minY);
  const y2 = toY(b.maxY);
  const bottom = y2 + 42;
  const left = x1 - 42;
  return `<line x1="${x1}" y1="${bottom}" x2="${x2}" y2="${bottom}" stroke="#111" marker-start="url(#dimArrow)" marker-end="url(#dimArrow)"/>
    <text x="${(x1 + x2) / 2}" y="${bottom - 8}" text-anchor="middle" font-size="13">${formatMeters(planW)} m</text>
    <line x1="${left}" y1="${y1}" x2="${left}" y2="${y2}" stroke="#111" marker-start="url(#dimArrow)" marker-end="url(#dimArrow)"/>
    <text x="${left - 12}" y="${(y1 + y2) / 2}" text-anchor="middle" font-size="13" transform="rotate(-90 ${left - 12} ${(y1 + y2) / 2})">${formatMeters(planH)} m</text>`;
}

function normalizeArchitecturalOpenings(openings = {}) {
  const windows = Array.isArray(openings?.windows)
    ? openings.windows.map(item => ({ ...item, kind: "window" }))
    : [];
  const doors = Array.isArray(openings?.doors)
    ? openings.doors.map(item => ({ ...item, kind: "door" }))
    : [];
  return [...windows, ...doors].filter(item =>
    Number.isFinite(Number(item.x)) &&
    Number.isFinite(Number(item.y)) &&
    Number(item.width) > 0 &&
    (item.orientation === "h" || item.orientation === "v")
  );
}

function buildArchitecturalOpeningSvg(opening, toX, toY, scale) {
  const x = toX(Number(opening.x));
  const y = toY(Number(opening.y));
  const width = Math.max(8, Number(opening.width || 0.9) * scale);
  const isWindow = opening.kind === "window";
  if (opening.orientation === "h") {
    const x2 = x + width;
    const arc = isWindow ? "" : `<path d="M${x},${y} A${width},${width} 0 0 0 ${x2},${y - width}" fill="none" stroke="#111" stroke-width="1.5"/>`;
    const windowBars = isWindow ? `<line x1="${x}" y1="${y - 3}" x2="${x2}" y2="${y - 3}" stroke="#111" stroke-width="1"/><line x1="${x}" y1="${y + 3}" x2="${x2}" y2="${y + 3}" stroke="#111" stroke-width="1"/>` : "";
    return `<g><line x1="${x}" y1="${y}" x2="${x2}" y2="${y}" stroke="#fff" stroke-width="9"/><line x1="${x}" y1="${y}" x2="${x2}" y2="${y}" stroke="#111" stroke-width="1.8"/>${arc}${windowBars}</g>`;
  }
  const y2 = y + width;
  const arc = isWindow ? "" : `<path d="M${x},${y} A${width},${width} 0 0 1 ${x + width},${y2}" fill="none" stroke="#111" stroke-width="1.5"/>`;
  const windowBars = isWindow ? `<line x1="${x - 3}" y1="${y}" x2="${x - 3}" y2="${y2}" stroke="#111" stroke-width="1"/><line x1="${x + 3}" y1="${y}" x2="${x + 3}" y2="${y2}" stroke="#111" stroke-width="1"/>` : "";
  return `<g><line x1="${x}" y1="${y}" x2="${x}" y2="${y2}" stroke="#fff" stroke-width="9"/><line x1="${x}" y1="${y}" x2="${x}" y2="${y2}" stroke="#111" stroke-width="1.8"/>${arc}${windowBars}</g>`;
}

function buildIndicativeDoor(x, y, w, h, doorW, index) {
  const size = Math.min(Math.max(doorW, 26), Math.max(28, w * 0.38), h * 0.45);
  const dx = x + w / 2 - size / 2;
  const dy = y + h - 1;
  const flip = index % 2 ? 1 : -1;
  return `<line x1="${dx}" y1="${dy}" x2="${dx + size}" y2="${dy}" stroke="#fff" stroke-width="7"/>
    <path d="M${dx},${dy} A${size},${size} 0 0 ${flip > 0 ? 1 : 0} ${dx + size},${dy - size}" fill="none" stroke="#111" stroke-width="1.5"/>
    <line x1="${dx}" y1="${dy}" x2="${dx}" y2="${dy - size}" stroke="#111" stroke-width="1.5"/>`;
}

function buildIndicativeWindow(x, y, w, h, winW, room, bounds) {
  const pieces = [];
  const size = Math.min(Math.max(winW, 28), Math.max(30, w * 0.45));
  if (Math.abs(room.y - bounds.minY) < 0.01) {
    pieces.push(`<line x1="${x + w / 2 - size / 2}" y1="${y}" x2="${x + w / 2 + size / 2}" y2="${y}" stroke="#fff" stroke-width="7"/><line x1="${x + w / 2 - size / 2}" y1="${y}" x2="${x + w / 2 + size / 2}" y2="${y}" stroke="#111" stroke-width="1.5"/>`);
  }
  if (Math.abs(room.x - bounds.minX) < 0.01) {
    const vSize = Math.min(Math.max(winW, 28), Math.max(30, h * 0.45));
    pieces.push(`<line x1="${x}" y1="${y + h / 2 - vSize / 2}" x2="${x}" y2="${y + h / 2 + vSize / 2}" stroke="#fff" stroke-width="7"/><line x1="${x}" y1="${y + h / 2 - vSize / 2}" x2="${x}" y2="${y + h / 2 + vSize / 2}" stroke="#111" stroke-width="1.5"/>`);
  }
  return pieces.join("");
}

function svgMultilineText(text, x, y, size) {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Arial" font-size="${size}" font-weight="700">${text.split("\\n").map((line, index) => `<tspan x="${x}" dy="${index ? size + 3 : 0}">${escapeHtml(line)}</tspan>`).join("")}</text>`;
}

function buildRoomSchedule(rooms) {
  const total = rooms.reduce((sum, room) => sum + room.area, 0);
  const rows = rooms.map((room, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(room.name)}</td><td>${formatMeters(room.w)} × ${formatMeters(room.l)}</td><td>${formatMeters(room.area)}</td></tr>`).join("");
  return `<div class="archBox"><h3>ROOM SCHEDULE</h3><table><thead><tr><th>No.</th><th>ROOM NAME</th><th>DIMENSIONS<br>(m)</th><th>AREA<br>(m²)</th></tr></thead><tbody>${rows || `<tr><td colspan="4">2D plan kelmadi</td></tr>`}<tr><th colspan="3">TOTAL NET AREA</th><th>${formatMeters(total)} m²</th></tr></tbody></table></div>`;
}

function buildArchitecturalLegend(standards) {
  return `<div class="archBox"><h3>LEGEND</h3>
    <div class="legendItem"><span class="legendSample"></span><span>LOAD-BEARING WALL<br>THICKNESS ${formatMeters(standards.externalWall)} m</span></div>
    <div class="legendItem"><span class="legendSample thin"></span><span>INTERIOR PARTITION WALL<br>THICKNESS ${formatMeters(standards.interiorWall)} m</span></div>
    <div class="legendItem"><span class="legendSample window"></span><span>WINDOW ${formatMeters(standards.windowWidth)} m</span></div>
    <div class="legendItem"><span class="legendSample door"></span><span>DOOR 90° SWING ${formatMeters(standards.doorWidth)} m</span></div>
  </div>`;
}

function buildElevationSectionBox(rooms, standards, geometry = {}) {
  const floorHeight = Number(geometry?.floorHeight) || 3;
  const floors = Number(geometry?.floors) || Number(document.getElementById("floors")?.value) || 1;
  const roofSlope = Number(geometry?.roof?.slopeDegrees) || 25;
  const b = rooms.length ? roomBounds(rooms) : { minX: 0, maxX: 10, minY: 0, maxY: 8 };
  const width = Math.max(1, b.maxX - b.minX);
  const totalHeight = floorHeight * floors;
  const vbW = 210;
  const vbH = 130;
  const sx = 150 / width;
  const sy = 72 / Math.max(3, totalHeight + 1.4);
  const baseY = 106;
  const bodyW = width * sx;
  const bodyH = totalHeight * sy;
  const x = 24;
  const roofH = Math.max(10, Math.min(28, roofSlope * 0.55));
  return `<div class="archBox">
    <h3>SECTION / ELEVATION</h3>
    <svg viewBox="0 0 ${vbW} ${vbH}" style="width:100%;height:31mm" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="${vbW}" height="${vbH}" fill="#fff"/>
      <path d="M${x - 5},${baseY - bodyH} L${x + bodyW / 2},${baseY - bodyH - roofH} L${x + bodyW + 5},${baseY - bodyH}" fill="none" stroke="#111" stroke-width="2"/>
      <rect x="${x}" y="${baseY - bodyH}" width="${bodyW}" height="${bodyH}" fill="none" stroke="#111" stroke-width="2"/>
      ${Array.from({ length: Math.max(0, floors - 1) }, (_, i) => `<line x1="${x}" y1="${baseY - floorHeight * sy * (i + 1)}" x2="${x + bodyW}" y2="${baseY - floorHeight * sy * (i + 1)}" stroke="#111" stroke-width="1"/>`).join("")}
      <line x1="${x + bodyW + 16}" y1="${baseY}" x2="${x + bodyW + 16}" y2="${baseY - bodyH}" stroke="#111"/>
      <text x="${x + bodyW + 22}" y="${baseY - bodyH / 2}" font-size="9" transform="rotate(-90 ${x + bodyW + 22} ${baseY - bodyH / 2})">${formatMeters(totalHeight)} m</text>
      <text x="${x}" y="122" font-size="8">Elevation ${formatMeters(width)} m · roof ${formatMeters(roofSlope)}° · wall ${formatMeters(standards.externalWall)} m</text>
    </svg>
  </div>`;
}

function buildNorthArrow() {
  return `<svg viewBox="0 0 120 95" style="width:100%;height:30mm" xmlns="http://www.w3.org/2000/svg">
    <text x="60" y="16" text-anchor="middle" font-size="18" font-weight="700">N</text>
    <circle cx="60" cy="52" r="32" fill="none" stroke="#111"/>
    <path d="M60 18 L78 82 L60 70 L42 82 Z" fill="#111"/>
    <line x1="60" y1="8" x2="60" y2="92" stroke="#111"/>
    <line x1="18" y1="52" x2="102" y2="52" stroke="#111"/>
  </svg>`;
}

function formatMeters(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "-";
  return number.toFixed(2).replace(/\.00$/, "");
}

async function activateReportChat(reportId, label = "") {
  activeReportChatId = reportId;
  reportChatProviderHealth = null;
  const root = byId("reportAiChat");
  const status = byId("reportChatStatus");
  if (!root) return;
  root.classList.toggle("hidden", !reportId);
  if (status) status.textContent = reportId ? label || "Report chat faol" : "Report tanlanmagan";
  reportChatMessages = [];
  renderReportChatMessages();
  if (!reportId) return;
  try {
    const response = await apiFetch(`/api/reports/${encodeURIComponent(reportId)}/chat`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Chat history kelmadi");
    reportChatMessages = data.messages || [];
    renderReportChatMessages();
  } catch (error) {
    reportChatMessages = [{
      role: "assistant",
      body: `Chat history ochilmadi: ${error.message || "backend xatolik"}`,
      provider: "local"
    }];
    renderReportChatMessages();
  }
}

function toggleReportChat() {
  const panel = byId("reportChatPanel");
  if (!panel) return;
  panel.classList.toggle("hidden");
  if (!panel.classList.contains("hidden")) byId("reportChatInput")?.focus();
}

async function sendReportChatQuestion(event) {
  event.preventDefault();
  const input = byId("reportChatInput");
  const question = String(input?.value || "").trim();
  await submitReportChatQuestion(question);
  if (input) input.value = "";
}

async function askReportQuickQuestion(question) {
  const panel = byId("reportChatPanel");
  if (panel?.classList.contains("hidden")) panel.classList.remove("hidden");
  await submitReportChatQuestion(question);
}

async function submitReportChatQuestion(question) {
  if (!activeReportChatId) return;
  const finalQuestion = String(question || "").trim();
  if (!finalQuestion) return;
  reportChatMessages.push({ role: "user", body: finalQuestion, provider: "user" });
  reportChatMessages.push({ role: "assistant", body: "Report faktlari tekshirilyapti...", provider: "loading" });
  renderReportChatMessages();

  try {
    const response = await apiFetchWithTimeout(`/api/reports/${encodeURIComponent(activeReportChatId)}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: finalQuestion })
    }, 20000);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Chat javobi kelmadi");
    reportChatProviderHealth = data.providerHealth || null;
    reportChatMessages = reportChatMessages.filter(item => item.provider !== "loading");
    if (data.userMessage) {
      const lastUserIndex = reportChatMessages.map(item => item.role).lastIndexOf("user");
      if (lastUserIndex >= 0) reportChatMessages[lastUserIndex] = data.userMessage;
    }
    reportChatMessages.push(data.assistantMessage);
    renderReportChatMessages();
  } catch (error) {
    reportChatMessages = reportChatMessages.filter(item => item.provider !== "loading");
    reportChatMessages.push({
      role: "assistant",
      body: error.message || "Chat xatolik. Savolni qisqaroq qilib qayta yuboring.",
      provider: "error"
    });
    renderReportChatMessages();
  }
}

function renderReportChatMessages() {
  const box = byId("reportChatMessages");
  if (!box) return;
  const starter = activeReportChatId
    ? [{
      role: "assistant",
        body: "Savolingizni yozing. Men faqat shu report JSON asosida javob beraman.",
        provider: "grounded_rules"
      }]
    : [];
  const messages = reportChatMessages.length ? reportChatMessages : starter;
  box.innerHTML = messages.map(message => `
    <div class="reportChatBubble ${message.role === "user" ? "user" : "assistant"}">
      <p>${escapeHtml(message.body || "").replace(/\n/g, "<br>")}</p>
      ${renderReportChatMeta(message)}
    </div>
  `).join("");
  box.scrollTop = box.scrollHeight;
}

function renderReportChatMeta(message) {
  const meta = message.metadata || {};
  const health = meta.providerHealth || reportChatProviderHealth || {};
  const provider = providerLabel(health.provider || message.provider);
  const model = health.model || message.model || "";
  const confidence = meta.confidence ? ` · ${Math.round(Number(meta.confidence) * 100)}%` : "";
  const intent = meta.intent || meta.matchedIntent || "";
  const limitations = Array.isArray(meta.limitations) && meta.limitations.length
    ? `<span class="reportChatLimit">${escapeHtml(meta.limitations.slice(0, 2).join(" · "))}</span>`
    : "";
  return `<small><b>${escapeHtml(provider)}</b>${model ? ` · ${escapeHtml(model)}` : ""}${intent ? ` · ${escapeHtml(intent)}` : ""}${confidence}</small>${limitations}`;
}

function renderReportActionChips() {
  return "";
}

function providerLabel(provider = "") {
  if (provider === "ollama") return "Ollama";
  if (provider === "rule_fallback" || provider === "grounded_rules") return "Grounded rules";
  if (provider === "error") return "Fallback kerak";
  if (provider === "loading") return "Tekshirilmoqda";
  return provider || "Assistant";
}

function handleReportChatAction(id, type = "", encodedPayload = "") {
  if (!activeReportChatId) return;
  const payload = parseActionPayload(encodedPayload);
  if (type === "recalculate_with_overrides") {
    recalculateSavedReport(activeReportChatId, payload.overrides || {}, payload.summary || id);
    return;
  }
  if (id === "recalculate") {
    recalculateSavedReport(activeReportChatId, payload.overrides || {}, payload.summary || "");
    return;
  }
  if (id === "open_market") {
    openPage("marketplace-all");
    return;
  }
  if (id === "export_pdf") {
    exportSavedReportPdf(activeReportChatId);
    return;
  }
  if (id === "missing_inputs") {
    askReportQuickQuestion("Qaysi inputlar yetishmayapti?");
    return;
  }
  if (id === "smart_fallback" || type === "ask") {
    askReportQuickQuestion("Report bo‘yicha qisqa xulosa va keyingi qadam nima?");
  }
}

function parseActionPayload(encodedPayload = "") {
  if (!encodedPayload) return {};
  try {
    return JSON.parse(decodeURIComponent(encodedPayload));
  } catch {
    return {};
  }
}

function buildReportChatMetadata(clientAction = null) {
  return {
    clientAction
  };
}

function drawPlan(project) {
  const svg = byId("floorPlan");
  if (!svg) return;

  const floorArea = Number(project.area);
  const floors = Number(project.floors);
  const totalArea = floorArea * floors;
  const roomCount = Number(project.rooms);

  svg.innerHTML = `
    <rect width="560" height="340" fill="#fff"/>
    <rect x="22" y="22" width="516" height="286" fill="none" stroke="#ff7a00" stroke-width="3"/>
  `;

  addSvgRoom(svg, 35, 35, 200, 112, "Mehmonxona", Math.round(floorArea * 0.22));
  addSvgRoom(svg, 235, 35, 135, 112, "Oshxona", Math.round(floorArea * 0.15), "room2");
  addSvgRoom(svg, 370, 35, 150, 75, "Hammom", Math.max(7, Math.round(floorArea * 0.05)), "room2");
  addSvgRoom(svg, 370, 110, 150, 185, "Yotoqxona", Math.round(floorArea * 0.14));
  addSvgRoom(svg, 35, 147, 155, 148, "Yotoqxona 2", Math.round(floorArea * 0.13));
  addSvgRoom(svg, 190, 147, 180, 148, "Koridor/Garaj", Math.round(floorArea * 0.18), "room2");

  svg.innerHTML += `
    <text x="280" y="328" fill="#7a5d42" font-size="13" text-anchor="middle">
      ${Math.round(totalArea)} m² umumiy · ${floors} qavat · ${roomCount} xona · ${escapeHtml(project.style)}
    </text>
  `;
}

function addSvgRoom(svg, x, y, width, height, name, area, className = "room") {
  svg.innerHTML += `
    <rect class="${className}" x="${x}" y="${y}" width="${width}" height="${height}" rx="8"/>
    <text x="${x + width / 2}" y="${y + height / 2 - 5}" fill="#27180a" font-size="14" text-anchor="middle">${name}</text>
    <text x="${x + width / 2}" y="${y + height / 2 + 14}" fill="#ff7a00" font-size="12" text-anchor="middle">${area} m²</text>
  `;
}

function renderResult(data) {
  drawPlan(data.project);
  renderResultDownloads(data);
  renderProjectOutput(data);
  renderInteractiveConstructionReport(data.constructionReport, data.constructionReportError);
  activateReportChat(data.constructionReport?.reportId || null, data.constructionReport?.houseSummary?.text || "Joriy AI report");

  const { costs, prediction, project } = data;
  const totalArea = Math.round(project.area * project.floors);

  setText("rTotal", compactMillion(costs.totalCost));
  setText("rDuration", `${prediction.months} oy`);
  setText("rWorkers", `${prediction.workers} ta`);
  setText("rArea", `${totalArea} m²`);

  setText("totalCost", compactMillion(costs.totalCost));
  setText("materialCost", compactMillion(costs.materialTotal));
  setText("workersCount", `${prediction.workers} ta`);
  setText("duration", `${prediction.months} oy`);

  renderCostBreakdown(costs);
  renderNeedsList(data.materials);
  renderMaterialsTable(data.materials, data.suppliers[0]);
  renderSuppliers(data.suppliers);
  renderTools(data.tools);
  renderMasters(data.masters);
  renderStages(prediction.stages);
}

function renderResultDownloads(data) {
  const box = byId("resultDownloads");
  if (!box) return;
  const reportId = data?.constructionReport?.reportId;
  box.classList.toggle("hidden", !reportId);
  if (!reportId) {
    box.innerHTML = "";
    return;
  }
  box.innerHTML = `
    <button class="btn small" onclick="exportSavedReportPdf('${escapeHtml(reportId)}')">Smeta PDF + A-01 chizma</button>
    <button class="btn ghost small" onclick="exportSavedReportArchive('${escapeHtml(reportId)}')">Professional ZIP export</button>
    <button class="btn ghost small" onclick="downloadPlannerDxf()">A-01 DXF chizma</button>
    <button class="btn ghost small" onclick="openPage('ai3d')">3D / AR ko‘rish</button>
  `;
}

function renderAiInsight(text) {
  const box = byId("aiText");
  if (!box) return;

  const raw = String(text || "").trim();
  if (!raw) {
    box.textContent = "AI xulosa hali tayyor emas.";
    return;
  }

  const sections = [
    { key: "summary", title: "Asosiy xulosa", tone: "orange", match: ["AI xulosa", "Loyiha:", "Tanlangan konstruktiv"] },
    { key: "cost", title: "Smeta signallari", tone: "violet", match: ["Materiallar", "Budjet", "1 m²", "Eng mos"] },
    { key: "risk", title: "Risk va tekshiruvlar", tone: "red", match: ["Risk", "Muhim ogohlantirish", "Knowledge base", "Standart"] },
    { key: "next", title: "Keyingi qadamlar", tone: "green", match: ["Keyingi", "Boshlashdan oldin", "hujjat"] }
  ];
  const paragraphs = raw.split(/\n{2,}/).map(item => item.trim()).filter(Boolean);
  const grouped = sections.map(section => ({ ...section, items: [] }));
  const fallback = [];

  paragraphs.forEach(paragraph => {
    const target = grouped.find(section =>
      section.match.some(word => paragraph.toLowerCase().includes(word.toLowerCase()))
    );
    if (target) target.items.push(paragraph);
    else fallback.push(paragraph);
  });

  if (fallback.length) grouped[0].items.push(...fallback);

  box.innerHTML = grouped
    .filter(section => section.items.length)
    .map(section => `
      <article class="aiInsightCard ${section.tone}">
        <h3>${section.title}</h3>
        ${section.items.map(item => `<p>${formatAiParagraph(item)}</p>`).join("")}
      </article>
    `).join("");
}

function formatAiParagraph(value) {
  return escapeHtml(value)
    .replace(/\n- /g, "<br><span>• </span>")
    .replace(/\n/g, "<br>");
}

function renderProjectOutput(data) {
  const box = byId("projectOutput");
  if (!box) return;

  const { project, materials, costs, prediction } = data;
  const totalArea = Math.round(Number(project.area) * Number(project.floors));
  const budget = Number(project.budget || 0);
  const materialRows = materials.slice(0, 4);
  const maxTotal = Math.max(...materialRows.map(item => item.total || 0), 1);
  const steps = (prediction.stages || []).slice(0, 4);

  box.classList.remove("hidden");
  box.innerHTML = `
    <div class="project-header">
      <button class="projectBack" onclick="openPage('planner')">←</button>
      <h2>Proyekt va rejalashtirish</h2>
    </div>

    <div class="tabs">
      <button onclick="openPage('planner')">Planner</button>
      <button class="active">AI hisob-kitob</button>
      <button onclick="openPage('ai3d')">3D/AR model</button>
      <button onclick="document.getElementById('projectSteps')?.scrollIntoView({behavior:'smooth'})">Bosqichma-bosqich yo‘riqnoma</button>
    </div>

    <div class="project-grid">
      <div class="info-card">
        <h3>Proyekt parametrlari</h3>
        <p><b>Obyekt turi</b><br>Shaxsiy uy</p>
        <p><b>Maydon</b><br>${totalArea} m²</p>
        <p><b>Qavat</b><br>${escapeHtml(project.floors)} qavat</p>
        <p><b>Uslub</b><br>${escapeHtml(project.style || "Modern")}</p>
        <p><b>Budjet</b><br>${budget ? `${budget.toLocaleString("uz-UZ")} mln so‘m` : "Kiritilmagan"}</p>
        <button onclick="openPage('planner')">Tahrirlash</button>
      </div>

      <div class="info-card">
        <h3>AI material hisob-kitobi</h3>
        <p><b>Devor materiali</b><br>${escapeHtml(project.wallType === "gazoblock" ? "Gazoblok" : project.wallType === "monolith" ? "Monolit karkas + to‘ldiruvchi devor" : "Pishiq g‘isht")}</p>
        ${materialRows.map(material => `
          <div class="material">
            <span>${escapeHtml(material.name)}<br><b>${Number(material.qty).toLocaleString("uz-UZ")} ${escapeHtml(material.unit)}</b></span>
            <div class="bar"><div style="width:${Math.max(12, Math.round((material.total || 0) / maxTotal * 100))}%"></div></div>
          </div>
        `).join("")}
        <button class="link-btn" onclick="openPage('market')">To‘liq hisob-kitobni ko‘rish</button>
      </div>

      <div class="info-card">
        <h3>3D model</h3>
        <div class="modelPreview">
          <div class="miniHouse">
            <span class="miniRoof"></span>
            <span class="miniBody"></span>
          </div>
        </div>
        <button class="purple-btn" onclick="openPage('ai3d')">3D/AR ochish</button>
      </div>
    </div>

    <div class="steps" id="projectSteps">
      <h3>Bosqichma-bosqich yo‘riqnoma</h3>
      <div class="step-list">
        ${steps.map((step, index) => `<span>${index + 1} ${escapeHtml(step)}</span>`).join("")}
      </div>
    </div>
  `;
}

function renderCostBreakdown(costs) {
  const box = byId("costBreakdown");
  if (!box) return;

  const rows = [
    ["Materiallar", costs.materialTotal],
    ["Ustalar ish haqi", costs.workCost],
    ["Texnika ijarasi", costs.rentCost],
    ["Transport", costs.transportCost],
    ["Risk/zaxira", costs.contingencyCost || 0]
  ];
  const max = Math.max(...rows.map(row => row[1]), 1);

  box.innerHTML = rows.map(([label, value]) => `
    <div class="bd">
      <div class="bdtop"><span>${label}</span><b>${money(value)}</b></div>
      <div class="bar"><i style="width:${Math.round(value / max * 100)}%"></i></div>
    </div>
  `).join("") + `
    ${renderEngineeringFactors(costs.engineeringFactors)}
    <div class="bd total">
      <div class="bdtop"><span>Jami</span><b>${money(costs.totalCost)}</b></div>
    </div>
  `;
}

function renderEngineeringFactors(factors = null) {
  if (!factors) return "";
  return `
    <div class="bd factorTrace">
      <div class="bdtop"><span>Engineering koeffitsientlar</span><b>${escapeHtml(factors.version || "")}</b></div>
      <small>
        Hudud ish haqi: ${escapeHtml(factors.regionLaborCoef)} ·
        Transport: ${Math.round(Number(factors.transportRate || 0) * 100)}% ·
        Qavat: ${escapeHtml(factors.floorComplexityCoef)} ·
        Seysmik: ${escapeHtml(factors.seismic?.label || "-")} ·
        Zaxira: ${Math.round(Number(factors.contingencyRate || 0) * 100)}%
      </small>
    </div>
  `;
}

function renderNeedsList(materials) {
  const box = byId("needsList");
  if (!box) return;

  box.innerHTML = materials.slice(0, 6).map(material => `
    <div class="need">
      <span class="nq">${material.qty.toLocaleString("uz-UZ")} ${escapeHtml(material.unit)}</span>
      <div>
        <b>${escapeHtml(material.name)}</b>
        <small>${escapeHtml(material.type)}</small>
        ${material.wastePercent ? `<small>Chiqindi: ${Math.round(material.wastePercent * 100)}% (${Number(material.baseQty || 0).toLocaleString("uz-UZ")} → ${Number(material.qty || 0).toLocaleString("uz-UZ")})</small>` : ""}
      </div>
      <b class="np">${money(material.total)}</b>
    </div>
  `).join("");
}

function renderMaterialsTable(materials, supplier) {
  const tableBody = byId("materialsBody");
  if (!tableBody) return;

  tableBody.innerHTML = materials.map((material, index) => {
    const stock = supplier?.stock?.[material.key] || 0;
    const hasEnoughStock = stock >= material.qty;

    return `
      <tr>
        <td><b>${escapeHtml(material.name)}</b></td>
        <td>${escapeHtml(material.type)}<br><small>${escapeHtml(material.basis || "")}</small></td>
        <td>${material.qty.toLocaleString("uz-UZ")} ${escapeHtml(material.unit)}${material.wastePercent ? `<br><small>base ${Number(material.baseQty || 0).toLocaleString("uz-UZ")} + ${Math.round(material.wastePercent * 100)}% waste</small>` : ""}</td>
        <td><b>${money(material.total)}</b></td>
        <td>${escapeHtml(supplier?.name || "-")}<br><small>Ombor: ${stock.toLocaleString("uz-UZ")}</small></td>
        <td><span class="status ${hasEnoughStock ? "ok" : "bad"}">${hasEnoughStock ? "Bor" : "Yetmaydi"}</span></td>
        <td><button class="ord" id="ord${index}" onclick="orderMaterial(${index})">Buyurtma</button></td>
      </tr>
    `;
  }).join("");
}

function renderSuppliers(suppliers) {
  const box = byId("supplierCards");
  if (!box) return;

  box.innerHTML = suppliers.slice(0, 3).map((supplier, index) => `
    <div class="itemCard">
      <h3>${escapeHtml(supplier.name)}</h3>
      <p>${escapeHtml(supplier.city)} · ${supplier.rating} reyting · ${escapeHtml(supplier.delivery)}</p>
      <p><b>Status:</b> ${escapeHtml(supplier.status)}</p>
      <p><b>Ombor mosligi:</b> ${supplier.inventoryFit}%</p>
      <span class="status ${statusClass(supplier.score)}">${statusText(supplier.score)} · ${supplier.score}%</span>
      <p>${escapeHtml(supplier.phone)}</p>
      <button class="ord wide" id="sup${index}" onclick="orderSupplier(${index})">Shu sotuvchidan buyurtma</button>
    </div>
  `).join("");
}

function renderTools(tools) {
  const box = byId("toolsCards");
  if (!box) return;

  box.innerHTML = tools.map((tool, index) => `
    <div class="itemCard">
      <h3>${escapeHtml(tool.name)}</h3>
      <p>${escapeHtml(tool.purpose)}</p>
      <p><b>Tur:</b> ${escapeHtml(tool.category)}</p>
      <p><b>Kerak:</b> ${tool.qty} ta · <b>Muddat:</b> taxminan ${tool.days} kun</p>
      <p><b>Ijara:</b> ${money(tool.pricePerDay)} / kun</p>
      <p><b>Manba:</b> ${escapeHtml(tool.rateSource || tool.missingReason || "Verified listing yo‘q")}</p>
      <p class="big">Jami: <b>${money(tool.total)}</b></p>
      <span class="status ${tool.priceMissing ? "warn" : "ok"}">${tool.priceMissing ? "Verified narx yo‘q" : "Band qilish mumkin"}</span>
      <button class="ord wide" id="eq${index}" onclick="bookEquipment(${index})">Band qilish</button>
    </div>
  `).join("");
}

function renderMasters(masters) {
  const box = byId("mastersCards");
  if (!box) return;

  box.innerHTML = masters.map((master, index) => `
    <div class="itemCard">
      <h3>${escapeHtml(master.role)}</h3>
      <p>${escapeHtml(master.city || "Verified provider kerak")} ${master.rating ? `· ${master.rating} reyting` : ""}</p>
      <p><b>Hajm:</b> ${escapeHtml(master.basis)}</p>
      <p><b>Narx:</b> ${money(master.rate)} / ${escapeHtml(master.unit)}</p>
      <p><b>Manba:</b> ${escapeHtml(master.rateSource || master.missingReason || "Verified listing yo‘q")}</p>
      <p class="big">Jami: <b>${money(master.total)}</b></p>
      <span class="status ${master.available ? "ok" : "warn"}">${master.available ? "Band qilish mumkin" : "Hozir band"}</span>
      <p>${escapeHtml(master.phone)}</p>
      <button class="ord wide" id="ms${index}" ${master.available ? "" : "disabled"} onclick="bookMaster(${index})">
        ${master.available ? "Ustani band qilish" : "Navbatga yozilish"}
      </button>
    </div>
  `).join("");
}

function renderStages(stages) {
  const box = byId("stages");
  if (!box) return;

  box.innerHTML = stages.map((stage, index) => `
    <div class="stage"><b>${index + 1}</b><span>${escapeHtml(stage)}</span></div>
  `).join("");
}

function backendFallback(value, fallback = "Ma’lumot backenddan kelmadi") {
  return value === null || value === undefined || value === "" ? fallback : value;
}

function reportMoney(value) {
  if (!value) return "Ma’lumot backenddan kelmadi";
  if (value.amount === null || value.amount === undefined) return "Hozircha yo‘q";
  const amount = Number(value.amount);
  if (value.isPartial && amount === 0) return "Hozircha yo‘q";
  if (!Number.isFinite(amount)) return "Ma’lumot backenddan kelmadi";
  const suffix = value.isPartial ? " (qisman)" : "";
  return `${amount.toLocaleString("uz-UZ")} ${escapeHtml(value.currency || "")}${suffix}`.trim();
}

function reportStageCost(stage) {
  return reportMoney(stage?.stageTotalCost);
}

function renderPriceCompleteness(priceCompleteness, totalEstimatedCost) {
  if (!priceCompleteness && !totalEstimatedCost?.isPartial) return "";

  const missingMaterials = priceCompleteness?.missingMaterialPrices || totalEstimatedCost?.missingMaterialPrices || [];
  const missingEquipment = priceCompleteness?.missingEquipmentPrices || totalEstimatedCost?.missingEquipmentPrices || [];
  const missingLabor = priceCompleteness?.missingLaborPrices || totalEstimatedCost?.missingLaborPrices || [];
  const missing = [...missingMaterials, ...missingEquipment, ...missingLabor];
  if (!totalEstimatedCost?.isPartial && !missing.length) {
    return `<div class="journeyPriceNotice ok">Barcha material, texnika va usta narxlari verified provider/database manbasidan olindi.</div>`;
  }

  return `
    <div class="journeyPriceNotice warn">
      <b>Smeta qisman hisoblangan.</b>
      <span>
        Material: ${Number(priceCompleteness?.missingMaterialCount || totalEstimatedCost?.missingMaterialCount || 0)} ta,
        texnika: ${Number(priceCompleteness?.missingEquipmentCount || totalEstimatedCost?.missingEquipmentCount || 0)} ta,
        usta: ${Number(priceCompleteness?.missingLaborCount || totalEstimatedCost?.missingLaborCount || 0)} ta verified narxsiz.
      </span>
      ${missing.length ? `
        <small>Yetishmayotgan narxlar: ${missing.map(item => escapeHtml(item.name || item.normKey || item.key)).join(", ")}</small>
      ` : ""}
    </div>
  `;
}

function reportMaterialRows(materials) {
  if (!Array.isArray(materials) || !materials.length) {
    return `<div class="journeyEmptyLine">Ma’lumot backenddan kelmadi</div>`;
  }

  return materials.map(material => `
    <div class="journeyMaterialRow">
      <span>
        <b>${escapeHtml(backendFallback(material.name))}</b>
        <small>${escapeHtml(material.priceMissing ? (material.missingReason || "Marketplace’da hozircha yo‘q") : backendFallback(material.supplierName || material.priceSource || material.supplierType || material.source))}</small>
      </span>
      <span>${escapeHtml(backendFallback(material.quantity, "Hisob-kitob qilinmoqda"))} ${escapeHtml(material.unit || "")}</span>
      <strong>${reportMoney({ amount: material.estimatedCost, currency: material.currency })}</strong>
    </div>
  `).join("");
}

function reportToolRows(tools) {
  if (!Array.isArray(tools) || !tools.length) return "";
  return `
    <div class="journeyTableHead">
      <span>Texnika / asbob</span>
      <span>Kun</span>
      <span>Xarajat</span>
    </div>
    <div class="journeyMaterials">
      ${tools.map(tool => `
        <div class="journeyMaterialRow">
          <span>
            <b>${escapeHtml(backendFallback(tool.name))}</b>
            <small>${escapeHtml(tool.priceMissing ? (tool.missingReason || "Marketplace’da hozircha yo‘q") : backendFallback(tool.purpose || tool.rateSource || tool.category))}</small>
          </span>
          <span>${escapeHtml(backendFallback(tool.quantity, "1"))} ta · ${escapeHtml(backendFallback(tool.days, "-"))} kun</span>
          <strong>${reportMoney({ amount: tool.estimatedCost, currency: tool.currency })}</strong>
        </div>
      `).join("")}
    </div>
  `;
}

function renderInteractiveConstructionReport(report, error = "") {
  const box = byId("constructionJourney");
  if (!box) return;

  destroyConstructionJourney();
  box.classList.remove("hidden");

  if (error) {
    box.innerHTML = `<div class="journeyState error">Interactive 3D report backenddan kelmadi: ${escapeHtml(error)}</div>`;
    return;
  }

  if (!report || !Array.isArray(report.stages) || !report.stages.length) {
    box.innerHTML = `<div class="journeyState">Backend response’da stage kelmadi.</div>`;
    return;
  }

  const stages = [...report.stages].sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const project = report.project || {};
  const summary = report.houseSummary || {};
  const accuracy = report.estimateAccuracy || summary.estimateAccuracy || null;

  box.innerHTML = `
    <div class="journeyHeader">
      <span class="badge">Interactive 3D Construction Report</span>
      <h2>AI hisob-kitobdan qurilish jarayoni</h2>
      <p>${escapeHtml(backendFallback(summary.text, "Backend report tayyorlandi."))}</p>
      <div class="journeyStats">
        <div><small>Jami</small><b>${reportMoney(report.totalEstimatedCost)}</b></div>
        <div><small>Muddat</small><b>${escapeHtml(backendFallback(report.durationEstimate?.value, "Hisob-kitob qilinmoqda"))} ${escapeHtml(report.durationEstimate?.unit || "")}</b></div>
        <div><small>Tayyorgarlik</small><b>${escapeHtml(backendFallback(summary.readinessScore, "Hisob-kitob qilinmoqda"))}%</b></div>
      </div>
      ${accuracy ? `
        <div class="journeyAccuracy">
          <div>
            <small>Smeta aniqligi</small>
            <b>${escapeHtml(accuracy.level)} · ${escapeHtml(accuracy.label)}</b>
            <span>${escapeHtml(accuracy.score)}% · ${escapeHtml(accuracy.geometrySource || "backend")}</span>
          </div>
          ${accuracy.missingInputs?.length ? `
            <details>
              <summary>Yetishmayotgan engineering inputlar</summary>
              <ul>${accuracy.missingInputs.slice(0, 8).map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
            </details>
          ` : ""}
          ${accuracy.lockedAssumptions?.length ? `
            <details>
              <summary>Hisobdagi taxminlar</summary>
              <ul>${accuracy.lockedAssumptions.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
            </details>
          ` : ""}
        </div>
      ` : ""}
      ${renderPriceCompleteness(report.priceCompleteness, report.totalEstimatedCost)}
      ${summary.readinessBreakdown?.length ? `
        <details class="journeyReadiness">
          <summary>Nega aynan ${escapeHtml(summary.readinessScore)}%?</summary>
          <div>
            ${summary.readinessBreakdown.map(item => `
              <span><b>${item.points > 0 ? "+" : ""}${escapeHtml(item.points)}</b>${escapeHtml(item.label)}<small>${escapeHtml(item.reason)}</small></span>
            `).join("")}
          </div>
          <p>${escapeHtml(summary.readinessFormula?.explanation || "")}</p>
        </details>
      ` : ""}
    </div>

    <div class="journeyShell">
      <div class="journeyModelPanel">
        <canvas id="journeyCanvas"></canvas>
        <div class="journeyMeta">
          <span>${escapeHtml(backendFallback(project.area))} m²</span>
          <span>${escapeHtml(backendFallback(project.floors))} qavat</span>
          <span>${escapeHtml(backendFallback(project.region))}</span>
          <span>${escapeHtml(backendFallback(project.style))}</span>
        </div>
        <div class="journeyPills">
          ${stages.map((stage, index) => `
            <button type="button" data-journey-step="${index}" class="${index === 0 ? "active" : ""}" title="${escapeHtml(stage.name || "")}"></button>
          `).join("")}
        </div>
      </div>

      <div class="journeyStages">
        ${stages.map((stage, index) => `
          <section class="journeyStage" data-journey-index="${index}" data-model-part="${escapeHtml(stage.modelPart || "")}">
            <article class="journeyCard ${index === 0 ? "active" : ""}">
              <div class="journeyCardTop">
                <span>Bosqich ${index + 1} / ${stages.length}</span>
                <strong>${reportStageCost(stage)}</strong>
              </div>
              <h3>${escapeHtml(backendFallback(stage.name))}</h3>
              <p>${escapeHtml(backendFallback(stage.description))}</p>
              <div class="journeyTableHead">
                <span>Material</span>
                <span>Obyom</span>
                <span>Xarajat</span>
              </div>
              <div class="journeyMaterials">${reportMaterialRows(stage.materials)}</div>
              ${reportToolRows(stage.tools)}
              <div class="journeyMiniGrid">
                <div><small>Manba</small><b>${escapeHtml(backendFallback(stage.supplier?.name || stage.supplier?.source))}</b></div>
                <div><small>Ish haqi</small><b>${reportMoney(stage.laborCost)}</b></div>
                <div><small>Texnika</small><b>${reportMoney(stage.equipmentCost)}</b></div>
              </div>
              ${stage.actionItems?.length ? `<div class="journeyActions"><b>Amallar</b>${stage.actionItems.map(item => `<p>${escapeHtml(item)}</p>`).join("")}</div>` : ""}
              ${stage.standards?.length ? `<div class="journeyActions standards"><b>Dataset tekshiruvlari</b>${stage.standards.map(item => `<p>${escapeHtml(item.label)}${item.sourceCode ? ` <small>${escapeHtml(item.sourceCode)}</small>` : ""}</p>`).join("")}</div>` : ""}
              ${stage.risks?.length ? `<div class="journeyNotes"><b>Risklar</b>${stage.risks.map(item => `<p>${escapeHtml(item)}</p>`).join("")}</div>` : ""}
              ${stage.recommendations?.length ? `<div class="journeyNotes"><b>Tavsiyalar</b>${stage.recommendations.map(item => `<p>${escapeHtml(item)}</p>`).join("")}</div>` : ""}
            </article>
          </section>
        `).join("")}
      </div>
    </div>
  `;

  requestAnimationFrame(() => initConstructionJourney3D(report));
}

function destroyConstructionJourney() {
  if (!constructionJourneyState) return;
  constructionJourneyState.observer?.disconnect();
  constructionJourneyState.resizeObserver?.disconnect();
  cancelAnimationFrame(constructionJourneyState.frame);
  constructionJourneyState.renderer?.dispose();
  constructionJourneyState = null;
}

function initConstructionJourney3D(report) {
  const canvas = byId("journeyCanvas");
  if (!canvas || typeof THREE === "undefined") return;
  const stages = [...(report?.stages || [])].sort((a, b) => Number(a.order || 0) - Number(b.order || 0));

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(7.8, 5.3, 9.6);
  camera.lookAt(0, 1.2, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.72));
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.7);
  keyLight.position.set(4, 8, 5);
  scene.add(keyLight);
  const glowLight = new THREE.PointLight(0xff7a00, 0.9, 12);
  glowLight.position.set(-4, 2.5, 3);
  scene.add(glowLight);

  const root = new THREE.Group();
  scene.add(root);

  const parts = createJourneyHouseParts(report);
  Object.values(parts).forEach(part => root.add(part.group));
  frameJourneyCamera(camera, root);

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(320, rect.width);
    const height = Math.max(320, rect.height);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };

  const setActive = index => {
    const stage = stages[index] || {};
    const partName = String(stage.modelPart || "").toLowerCase();
    const known = parts[partName];

    Object.entries(parts).forEach(([name, part]) => {
      part.group.traverse(child => {
        if (!child.isMesh || !child.material) return;
        const active = known && name === partName;
        const neutral = !known;
        child.material.transparent = true;
        child.material.opacity = neutral ? 0.5 : (active ? 0.98 : 0.055);
        child.material.depthWrite = active;
        child.material.color.set(child.userData.baseColor || child.material.color);
        child.material.emissive?.set(active ? 0xff7a00 : 0x000000);
        child.material.emissiveIntensity = active ? 0.28 : 0;
        child.visible = true;

        if (child.userData.edgeLine) {
          child.userData.edgeLine.visible = true;
          child.userData.edgeLine.material.opacity = active ? 0.92 : 0.34;
          child.userData.edgeLine.material.color.set(active ? 0xffffff : 0x8fa1b8);
        }
      });
    });

    document.querySelectorAll("[data-journey-step]").forEach((pill, pillIndex) => {
      pill.classList.toggle("active", pillIndex === index);
    });
    document.querySelectorAll(".journeyCard").forEach((card, cardIndex) => {
      card.classList.toggle("active", cardIndex === index);
    });

    constructionJourneyState.activeIndex = index;
  };

  const observer = new IntersectionObserver(entries => {
    const active = entries
      .filter(entry => entry.isIntersecting)
      .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (active) setActive(Number(active.target.dataset.journeyIndex || 0));
  }, { threshold: [0.35, 0.55, 0.75] });

  document.querySelectorAll(".journeyStage").forEach(section => observer.observe(section));
  document.querySelectorAll("[data-journey-step]").forEach(button => {
    button.addEventListener("click", () => {
      document.querySelector(`[data-journey-index="${button.dataset.journeyStep}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);

  constructionJourneyState = {
    renderer,
    scene,
    camera,
    root,
    observer,
    resizeObserver,
    activeIndex: 0,
    targetRotation: 0,
    maxRotation: Math.max(0.8, stages.length * 0.6),
    frame: null
  };

  resize();
  setActive(0);

  const animate = () => {
    if (!constructionJourneyState) return;
    const journey = byId("constructionJourney");
    if (journey) {
      const rect = journey.getBoundingClientRect();
      const scrollable = Math.max(1, rect.height - window.innerHeight);
      const progress = Math.min(1, Math.max(0, -rect.top / scrollable));
      constructionJourneyState.targetRotation = progress * constructionJourneyState.maxRotation;
    }
    root.rotation.y += (constructionJourneyState.targetRotation - root.rotation.y) * 0.075;
    root.position.y = Math.sin(Date.now() * 0.001) * 0.025;
    renderer.render(scene, camera);
    constructionJourneyState.frame = requestAnimationFrame(animate);
  };
  animate();
}

function journeyMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.05,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide
  });
}

function frameJourneyCamera(camera, object) {
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const maxDim = Math.max(size.x, size.y, size.z, 4);
  camera.position.set(center.x + maxDim * 1.55, center.y + maxDim * 0.95, center.z + maxDim * 1.95);
  camera.near = 0.1;
  camera.far = maxDim * 12;
  camera.lookAt(center.x, center.y + size.y * 0.06, center.z);
  camera.updateProjectionMatrix();
}

function journeyMesh(geometry, material, position, rotation) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  if (rotation) mesh.rotation.set(...rotation);
  mesh.userData.baseColor = material.color.clone();
  const edge = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, 22),
    new THREE.LineBasicMaterial({
      color: 0x8fa1b8,
      transparent: true,
      opacity: 0.34,
      depthTest: true
    })
  );
  mesh.userData.edgeLine = edge;
  mesh.add(edge);
  return mesh;
}

function createJourneyHouseParts(report) {
  const project = report?.project || {};
  const reportGeometry = project.geometry || report?.geometry || null;
  const plannerSnapshot = typeof window.getBuildAiPlannerSnapshot === "function"
    ? window.getBuildAiPlannerSnapshot()
    : null;
  const geometrySource = Array.isArray(reportGeometry?.rooms) && reportGeometry.rooms.length
    ? reportGeometry
    : plannerSnapshot;
  const rooms = Array.isArray(geometrySource?.rooms) && geometrySource.rooms.length
    ? geometrySource.rooms.map((room, index) => ({ id: room.id || `room-${index + 1}`, ...room }))
    : buildRoomsFromProject(project);
  const floors = Math.max(1, Math.min(5, Number(geometrySource?.floors || project.floors || 1)));
  const floorHeight = Math.max(2.6, Math.min(4, Number(geometrySource?.floorHeight || 3)));
  const wallType = geometrySource?.wallType || project.wallMaterial || "brick";
  const roofType = geometrySource?.roofType || project.roofMaterial || "metal";
  const b = roomBounds(rooms);
  const cx = (b.minX + b.maxX) / 2;
  const cz = (b.minY + b.maxY) / 2;
  const bw = Math.max(4, b.maxX - b.minX);
  const bd = Math.max(3, b.maxY - b.minY);
  const scale = 4.2 / Math.max(bw, bd);
  const X = x => (x - cx) * scale;
  const Z = y => (y - cz) * scale;
  const H = y => y * scale;
  const wallColorValue = { brick: 0xc46a4a, gazoblock: 0xd9d3c6, monolith: 0xb9bdc6 }[wallType] || 0xd9d3c6;
  const roofColorValue = { metal: 0x5b4542, metal_tile: 0x5b4542, soft: 0x4d4b50, flat: 0xc8c0b6 }[roofType] || 0x5b4542;
  const wallThickness = Math.max(0.06, Number(geometrySource?.wallThickness || 0.25) * scale);
  const interiorThickness = Math.max(0.045, Number(geometrySource?.interiorWallThickness || 0.12) * scale);
  const roomEdges = collectJourneyRoomEdges(rooms);
  const geometryOpenings = {
    doors: Array.isArray(geometrySource?.openings?.doors) ? geometrySource.openings.doors : [],
    windows: Array.isArray(geometrySource?.openings?.windows) ? geometrySource.openings.windows : []
  };
  const preciseOpenings = geometryOpenings.doors.length || geometryOpenings.windows.length
    ? geometryOpenings
    : buildPlannerOpenings(rooms);
  const parts = {
    foundation: { group: new THREE.Group(), material: journeyMaterial(0x36475b) },
    walls: { group: new THREE.Group(), material: journeyMaterial(wallColorValue) },
    roof: { group: new THREE.Group(), material: journeyMaterial(roofColorValue) },
    electrical: { group: new THREE.Group(), material: journeyMaterial(0x4f8cff) },
    plumbing: { group: new THREE.Group(), material: journeyMaterial(0x35b7c9) },
    finishing: { group: new THREE.Group(), material: journeyMaterial(0xf8efe6) }
  };

  const glassMaterial = journeyMaterial(0x8fd3ff);
  glassMaterial.opacity = 0.5;
  const doorMaterial = journeyMaterial(0x6f432b);
  const concreteMaterial = journeyMaterial(0x9aa3ad);
  concreteMaterial.opacity = 0.82;
  const beamMaterial = journeyMaterial(0x7e8792);
  beamMaterial.opacity = 0.84;
  const facadeMaterial = journeyMaterial(0xf4eadf);
  facadeMaterial.opacity = 0.34;
  const insulationMaterial = journeyMaterial(0xf5ce59);
  insulationMaterial.opacity = 0.24;
  const rafterMaterial = journeyMaterial(0x7b5536);
  rafterMaterial.opacity = 0.82;

  const addWallWithOpenings = (group, material, edge, baseY, height, thickness, cuts = []) => {
    const dx = edge.d - edge.a;
    const dz = edge.e - edge.c;
    const len = Math.hypot(dx, dz) * scale;
    if (len < 0.02) return;
    const angle = Math.atan2(dz, dx);
    const wallGroup = new THREE.Group();
    wallGroup.position.set(X(edge.a), baseY, Z(edge.c));
    wallGroup.rotation.y = -angle;

    const addBox = (sx, ex, yb, yt, mat, z = 0) => {
      const width = ex - sx;
      const wallH = yt - yb;
      if (width <= 0.004 || wallH <= 0.004) return;
      const mesh = journeyMesh(new THREE.BoxGeometry(width, wallH, thickness), mat, [sx + width / 2, yb + wallH / 2, z]);
      wallGroup.add(mesh);
    };

    let cursor = 0;
    cuts
      .slice()
      .sort((a, b) => a.center - b.center)
      .forEach(cut => {
        const half = cut.width * scale / 2;
        const start = Math.max(0, cut.center * scale - half);
        const end = Math.min(len, cut.center * scale + half);
        if (start > cursor) addBox(cursor, start, 0, height, material);
        addBox(start, end, 0, Math.max(0, cut.sill * scale), material);
        addBox(start, end, (cut.sill + cut.openH) * scale, height, material);
        const fillMat = cut.type === "window" ? glassMaterial : doorMaterial;
        const fillH = Math.max(0.16, cut.openH * scale - 0.03);
        const fillY = cut.type === "window"
          ? cut.sill * scale + fillH / 2
          : fillH / 2;
        addBox(start + 0.02, end - 0.02, fillY - fillH / 2, fillY + fillH / 2, fillMat, thickness * 0.08);
        cursor = end;
      });
    if (cursor < len) addBox(cursor, len, 0, height, material);
    group.add(wallGroup);
  };

  const addLinearBox = (group, edge, baseY, height, thickness, material, yOffset = 0, zOffset = 0) => {
    const dx = edge.d - edge.a;
    const dz = edge.e - edge.c;
    const len = Math.hypot(dx, dz) * scale;
    if (len < 0.02) return;
    const angle = Math.atan2(dz, dx);
    const mesh = journeyMesh(
      new THREE.BoxGeometry(len, height, thickness),
      material,
      [X((edge.a + edge.d) / 2), baseY + yOffset, Z((edge.c + edge.e) / 2)],
      [0, -angle, 0]
    );
    mesh.translateZ(zOffset);
    group.add(mesh);
  };

  const addColumn = (x, z, baseY, height) => {
    parts.walls.group.add(journeyMesh(
      new THREE.BoxGeometry(0.24 * scale, height, 0.24 * scale),
      concreteMaterial,
      [X(x), baseY + height / 2, Z(z)]
    ));
  };

  const structuralPoints = uniqueJourneyStructuralPoints(roomEdges)
    .filter((_, index) => index < 72);

  const openingsForEdge = (edge, floor, kind) => {
    const candidates = [
      ...preciseOpenings.windows.map(item => ({ ...item, kind: "window" })),
      ...preciseOpenings.doors
        .filter(item => item.source !== "planner_coordinate_entrance" || floor === 0)
        .map(item => ({ ...item, kind: item.kind || "door" }))
    ];
    return candidates
      .filter(item => kind === "external" ? !item.adjacentRoomId : Boolean(item.adjacentRoomId))
      .filter(item => journeyOpeningOnEdge(item, edge))
      .map(item => journeyOpeningCut(item, edge));
  };

  parts.foundation.group.add(journeyMesh(
    new THREE.BoxGeometry(bw * scale + 0.34, 0.22, bd * scale + 0.34),
    parts.foundation.material,
    [0, -0.22, 0]
  ));
  roomEdges.external.forEach(edge => {
    addLinearBox(parts.foundation.group, edge, -0.34, 0.2, 0.34 * scale, concreteMaterial, 0, 0);
  });

  rooms.forEach((room, roomIndex) => {
    for (let floor = 0; floor < floors; floor++) {
      const y = H(floor * floorHeight);
      const structureSlab = journeyMesh(
        new THREE.BoxGeometry(room.w * scale + 0.04, 0.11, room.l * scale + 0.04),
        concreteMaterial,
        [X(room.x + room.w / 2), y + 0.02, Z(room.y + room.l / 2)]
      );
      parts.foundation.group.add(structureSlab);
      const slab = journeyMesh(
        new THREE.BoxGeometry(room.w * scale, 0.08, room.l * scale),
        journeyMaterial(roomIndex % 2 ? 0xcbb9a4 : 0xd8c8b8),
        [X(room.x + room.w / 2), y + 0.09, Z(room.y + room.l / 2)]
      );
      parts.finishing.group.add(slab);
    }
  });

  for (let floor = 0; floor < floors; floor++) {
    const baseY = H(floor * floorHeight);
    const height = H(floorHeight);
    roomEdges.external.forEach(edge => {
      addWallWithOpenings(parts.walls.group, parts.walls.material, edge, baseY, height, wallThickness, openingsForEdge(edge, floor, "external"));
      addLinearBox(parts.finishing.group, edge, baseY, height * 0.96, Math.max(0.018, wallThickness * 0.42), insulationMaterial, height * 0.48, wallThickness * 0.72);
      addLinearBox(parts.finishing.group, edge, baseY, height * 0.94, Math.max(0.012, wallThickness * 0.22), facadeMaterial, height * 0.48, wallThickness);
      addLinearBox(parts.walls.group, edge, baseY, Math.max(0.06, 0.16 * scale), Math.max(0.08, wallThickness * 1.35), beamMaterial, height - Math.max(0.035, 0.08 * scale), 0);
    });
    roomEdges.interior.forEach(edge => {
      addWallWithOpenings(parts.walls.group, parts.walls.material, edge, baseY, height, interiorThickness, openingsForEdge(edge, floor, "interior"));
      addLinearBox(parts.walls.group, edge, baseY, Math.max(0.045, 0.12 * scale), Math.max(0.06, interiorThickness * 1.25), beamMaterial, height - Math.max(0.025, 0.06 * scale), 0);
    });
    structuralPoints.forEach(point => {
      if (journeyShouldPlaceColumn(point, b, wallType, rooms.length)) {
        addColumn(point.x, point.y, baseY, height);
      }
    });
  }

  const topY = H(floors * floorHeight);
  if (roofType === "flat") {
    rooms.forEach(room => {
      parts.roof.group.add(journeyMesh(
        new THREE.BoxGeometry(room.w * scale + 0.18, 0.18, room.l * scale + 0.18),
        parts.roof.material,
        [X(room.x + room.w / 2), topY + 0.1, Z(room.y + room.l / 2)]
      ));
      parts.finishing.group.add(journeyMesh(
        new THREE.BoxGeometry(room.w * scale + 0.22, 0.025, room.l * scale + 0.22),
        facadeMaterial,
        [X(room.x + room.w / 2), topY + 0.21, Z(room.y + room.l / 2)]
      ));
    });
  } else {
    rooms.forEach(room => {
      const alongX = room.w >= room.l;
      const span = (alongX ? room.l : room.w) * scale + 0.22;
      const ridge = (alongX ? room.w : room.l) * scale + 0.28;
      const roofH = Math.max(0.38, span * 0.28);
      const shape = new THREE.Shape();
      shape.moveTo(-span / 2, 0);
      shape.lineTo(span / 2, 0);
      shape.lineTo(0, roofH);
      shape.closePath();
      const roofGeo = new THREE.ExtrudeGeometry(shape, { depth: ridge, bevelEnabled: false });
      roofGeo.translate(0, 0, -ridge / 2);
      const roof = journeyMesh(
        roofGeo,
        parts.roof.material,
        [X(room.x + room.w / 2), topY, Z(room.y + room.l / 2)],
        [0, alongX ? Math.PI / 2 : 0, 0]
      );
      parts.roof.group.add(roof);
      addJourneyRoofFraming(parts.roof.group, room, alongX, topY, roofH, span, ridge, scale, X, Z, rafterMaterial);
    });
  }

  const houseHeight = topY + 0.8;
  parts.electrical.group.add(journeyMesh(new THREE.BoxGeometry(0.055, houseHeight * 0.7, 0.055), parts.electrical.material, [X(b.minX) - 0.12, houseHeight * 0.35, Z(cz)]));
  parts.electrical.group.add(journeyMesh(new THREE.BoxGeometry(bw * scale * 0.55, 0.055, 0.055), parts.electrical.material, [0, houseHeight * 0.58, Z(b.maxY) + 0.12]));
  parts.plumbing.group.add(journeyMesh(new THREE.CylinderGeometry(0.045, 0.045, houseHeight * 0.62, 18), parts.plumbing.material, [X(b.maxX) + 0.12, houseHeight * 0.31, Z(cz)]));
  parts.plumbing.group.add(journeyMesh(new THREE.CylinderGeometry(0.05, 0.05, bd * scale * 0.72, 18), parts.plumbing.material, [X(b.maxX) - 0.45, 0.08, 0], [Math.PI / 2, 0, 0]));

  return parts;
}

function buildRoomsFromProject(project) {
  const area = Math.max(36, Number(project?.area || 100));
  const ratio = 1.35;
  const width = Math.sqrt(area / ratio) / 3;
  const length = width * ratio;
  return [
    { id: "concept-living", name: "Mehmonxona", x: 0, y: 0, w: width * 0.55, l: length * 0.55 },
    { id: "concept-kitchen", name: "Oshxona", x: width * 0.55, y: 0, w: width * 0.45, l: length * 0.5 },
    { id: "concept-bedroom", name: "Yotoqxona", x: 0, y: length * 0.55, w: width * 0.5, l: length * 0.45 },
    { id: "concept-corridor", name: "Koridor", x: width * 0.5, y: length * 0.5, w: width * 0.5, l: length * 0.5 }
  ];
}

function roomBounds(rooms) {
  return rooms.reduce((acc, room) => ({
    minX: Math.min(acc.minX, Number(room.x) || 0),
    minY: Math.min(acc.minY, Number(room.y) || 0),
    maxX: Math.max(acc.maxX, (Number(room.x) || 0) + (Number(room.w) || 1)),
    maxY: Math.max(acc.maxY, (Number(room.y) || 0) + (Number(room.l) || 1))
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
}

function collectJourneyRoomEdges(rooms = []) {
  const grid = 0.25;
  const map = new Map();
  const addSegment = (x1, y1, x2, y2) => {
    const ax = Math.round(x1 / grid);
    const ay = Math.round(y1 / grid);
    const bx = Math.round(x2 / grid);
    const by = Math.round(y2 / grid);
    const forward = ax < bx || (ax === bx && ay <= by);
    const a = forward ? [ax, ay] : [bx, by];
    const b = forward ? [bx, by] : [ax, ay];
    const key = `${a[0]},${a[1]}|${b[0]},${b[1]}`;
    if (map.has(key)) map.get(key).count += 1;
    else map.set(key, { ax: a[0], ay: a[1], bx: b[0], by: b[1], count: 1 });
  };
  const splitEdge = (x1, y1, x2, y2) => {
    const steps = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / grid));
    for (let i = 0; i < steps; i++) {
      const a = i / steps;
      const b = (i + 1) / steps;
      addSegment(
        x1 + (x2 - x1) * a,
        y1 + (y2 - y1) * a,
        x1 + (x2 - x1) * b,
        y1 + (y2 - y1) * b
      );
    }
  };

  rooms.forEach(room => {
    const x = Number(room.x) || 0;
    const y = Number(room.y) || 0;
    const w = Number(room.w) || 1;
    const l = Number(room.l) || 1;
    splitEdge(x, y, x + w, y);
    splitEdge(x + w, y, x + w, y + l);
    splitEdge(x + w, y + l, x, y + l);
    splitEdge(x, y + l, x, y);
  });

  const groups = { external: new Map(), interior: new Map() };
  const push = (kind, fixed, start, end, horizontal) => {
    const key = `${horizontal ? "h" : "v"}|${fixed}|${kind}`;
    if (!groups[kind].has(key)) groups[kind].set(key, { fixed, horizontal, spans: [] });
    groups[kind].get(key).spans.push([start, end]);
  };
  map.forEach(item => {
    const kind = item.count > 1 ? "interior" : "external";
    if (item.ay === item.by) push(kind, item.ay, item.ax, item.bx, true);
    else push(kind, item.ax, item.ay, item.by, false);
  });

  const merge = source => {
    const out = [];
    source.forEach(group => {
      const spans = group.spans.sort((a, b) => a[0] - b[0]);
      let current = null;
      spans.forEach(span => {
        if (!current) current = span.slice();
        else if (span[0] <= current[1]) current[1] = Math.max(current[1], span[1]);
        else {
          out.push(journeyEdgeFromSpan(group, current, grid));
          current = span.slice();
        }
      });
      if (current) out.push(journeyEdgeFromSpan(group, current, grid));
    });
    return out;
  };

  return {
    external: merge(groups.external),
    interior: merge(groups.interior)
  };
}

function uniqueJourneyStructuralPoints(edges) {
  const seen = new Set();
  const points = [];
  [...(edges.external || []), ...(edges.interior || [])].forEach(edge => {
    [[edge.a, edge.c], [edge.d, edge.e]].forEach(([x, y]) => {
      const key = `${Number(x).toFixed(2)},${Number(y).toFixed(2)}`;
      if (seen.has(key)) return;
      seen.add(key);
      points.push({ x, y });
    });
  });
  return points;
}

function journeyShouldPlaceColumn(point, bounds, wallType, roomCount) {
  const exterior =
    Math.abs(point.x - bounds.minX) < 0.03 ||
    Math.abs(point.x - bounds.maxX) < 0.03 ||
    Math.abs(point.y - bounds.minY) < 0.03 ||
    Math.abs(point.y - bounds.maxY) < 0.03;
  return exterior || wallType === "monolith" || roomCount > 5;
}

function addJourneyRoofFraming(group, room, alongX, topY, roofH, span, ridge, scale, X, Z, material) {
  const count = Math.max(3, Math.min(10, Math.round(ridge / Math.max(0.35, scale))));
  const step = ridge / Math.max(1, count - 1);
  const pitch = Math.atan2(roofH, span / 2);
  for (let i = 0; i < count; i++) {
    const local = -ridge / 2 + i * step;
    const len = span / 2 + 0.16;
    const a = journeyMesh(new THREE.BoxGeometry(len, 0.045, 0.055), material, [0, topY + roofH / 2, 0]);
    const b = journeyMesh(new THREE.BoxGeometry(len, 0.045, 0.055), material, [0, topY + roofH / 2, 0]);
    if (alongX) {
      a.position.x = X(room.x + room.w / 2) + local;
      a.position.z = Z(room.y + room.l / 2) - span / 4;
      b.position.x = X(room.x + room.w / 2) + local;
      b.position.z = Z(room.y + room.l / 2) + span / 4;
      a.rotation.z = pitch;
      b.rotation.z = -pitch;
    } else {
      a.position.x = X(room.x + room.w / 2) - span / 4;
      a.position.z = Z(room.y + room.l / 2) + local;
      b.position.x = X(room.x + room.w / 2) + span / 4;
      b.position.z = Z(room.y + room.l / 2) + local;
      a.rotation.x = -pitch;
      b.rotation.x = pitch;
    }
    group.add(a, b);
  }
  const ridgeBeam = journeyMesh(
    new THREE.BoxGeometry(alongX ? ridge : 0.06, 0.06, alongX ? 0.06 : ridge),
    material,
    [X(room.x + room.w / 2), topY + roofH, Z(room.y + room.l / 2)]
  );
  group.add(ridgeBeam);
}

function journeyEdgeFromSpan(group, span, grid) {
  if (group.horizontal) {
    return { a: span[0] * grid, c: group.fixed * grid, d: span[1] * grid, e: group.fixed * grid };
  }
  return { a: group.fixed * grid, c: span[0] * grid, d: group.fixed * grid, e: span[1] * grid };
}

function journeyOpeningOnEdge(opening = {}, edge = {}) {
  const horizontal = Math.abs(edge.c - edge.e) < 0.01;
  if (horizontal && opening.orientation !== "h") return false;
  if (!horizontal && opening.orientation !== "v") return false;
  if (horizontal) {
    if (Math.abs(Number(opening.y) - edge.c) > 0.04) return false;
    const start = Math.min(edge.a, edge.d);
    const end = Math.max(edge.a, edge.d);
    return Number(opening.x) >= start - 0.04 && Number(opening.x) + Number(opening.width) <= end + 0.04;
  }
  if (Math.abs(Number(opening.x) - edge.a) > 0.04) return false;
  const start = Math.min(edge.c, edge.e);
  const end = Math.max(edge.c, edge.e);
  return Number(opening.y) >= start - 0.04 && Number(opening.y) + Number(opening.width) <= end + 0.04;
}

function journeyOpeningCut(opening = {}, edge = {}) {
  const horizontal = Math.abs(edge.c - edge.e) < 0.01;
  const edgeStart = horizontal ? Math.min(edge.a, edge.d) : Math.min(edge.c, edge.e);
  const openingStart = horizontal ? Number(opening.x) : Number(opening.y);
  const kind = opening.kind || opening.type || "door";
  return {
    type: kind === "window" ? "window" : "door",
    center: openingStart - edgeStart + Number(opening.width || 0.9) / 2,
    width: Number(opening.width || (kind === "window" ? 1.2 : 0.9)),
    sill: Number(opening.sill || (kind === "window" ? 0.9 : 0)),
    openH: Number(opening.height || (kind === "window" ? 1.4 : 2.1))
  };
}

function addJourneyWall(group, material, start, size) {
  const [x, y, z] = start;
  const [w, h, d] = size;
  const mesh = journeyMesh(new THREE.BoxGeometry(Math.abs(w), h, Math.abs(d)), material, [
    x + (w ? w / 2 : 0),
    y,
    z + (d ? d / 2 : 0)
  ]);
  group.add(mesh);
}

function showToast(message, ok = true) {
  let toast = byId("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    document.body.appendChild(toast);
  }

  toast.className = `toast ${ok ? "ok" : "bad"} show`;
  toast.textContent = message;
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => toast.classList.remove("show"), 3800);
}

async function postJson(url, body) {
  const response = await apiFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return response.json();
}

async function requestJson(url, options = {}) {
  const response = await apiFetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options
  });
  return response.json();
}

function setButtonBusy(id, label = "...") {
  const button = byId(id);
  if (!button) return null;

  button.disabled = true;
  button.textContent = label;
  return button;
}

function markButtonDone(button, label) {
  if (!button) return;
  button.textContent = label;
  button.classList.add("done");
}

async function orderMaterial(index) {
  const material = currentPlan?.materials?.[index];
  if (!material) return;

  const supplier = currentPlan.suppliers[0];
  const button = setButtonBusy(`ord${index}`);
  const result = await postJson("/api/order", {
    item: material.name,
    qty: `${material.qty} ${material.unit}`,
    supplier: supplier?.name,
    price: material.total,
    phone: supplier?.phone
  });

  if (result.error) {
    showToast(result.error, false);
    if (button) {
      button.disabled = false;
      button.textContent = "Buyurtma";
    }
    return;
  }

  showToast(`${material.name} buyurtma qilindi (${result.order.id})`);
  markButtonDone(button, "Buyurtma berildi");
}

async function orderSupplier(index) {
  const supplier = currentPlan?.suppliers?.[index];
  if (!supplier) return;

  const button = setButtonBusy(`sup${index}`);
  const result = await postJson("/api/order", {
    item: "Materiallar to‘plami",
    qty: "loyiha bo‘yicha",
    supplier: supplier.name,
    price: currentPlan.costs.materialTotal,
    phone: supplier.phone
  });

  if (result.error) {
    showToast(result.error, false);
    if (button) {
      button.disabled = false;
      button.textContent = "Shu sotuvchidan buyurtma";
    }
    return;
  }

  showToast(`${supplier.name}ga buyurtma yuborildi (${result.order.id})`);
  markButtonDone(button, "Yuborildi");
}

async function bookEquipment(index) {
  const tool = currentPlan?.tools?.[index];
  if (!tool) return;

  const button = setButtonBusy(`eq${index}`);
  const result = await postJson("/api/book", {
    kind: "equipment",
    target: tool.name,
    role: tool.category,
    days: tool.days,
    total: tool.total
  });

  if (result.error) {
    showToast(result.error, false);
    if (button) {
      button.disabled = false;
      button.textContent = "Band qilish";
    }
    return;
  }

  showToast(`${tool.name} band qilindi (${result.booking.id})`);
  markButtonDone(button, "Band qilindi");
}

async function bookMaster(index) {
  const master = currentPlan?.masters?.[index];
  if (!master) return;

  const button = setButtonBusy(`ms${index}`);
  const result = await postJson("/api/book", {
    kind: "master",
    target: master.role,
    role: master.role,
    total: master.total,
    phone: master.phone
  });

  if (result.error) {
    showToast(result.error, false);
    if (button) {
      button.disabled = false;
      button.textContent = "Ustani band qilish";
    }
    return;
  }

  showToast(`${master.role} band qilindi (${result.booking.id})`);
  markButtonDone(button, "Band qilindi");
}

function isOwnListing(item) {
  return Boolean(item.isOwn || (currentUser?.id && item.ownerId === currentUser.id));
}

function isFavoriteListing(id) {
  return favoriteListingIds.includes(id);
}

function toggleFavoriteListing(id) {
  if (isFavoriteListing(id)) {
    favoriteListingIds = favoriteListingIds.filter(itemId => itemId !== id);
    showToast("Yoqtirganlardan olib tashlandi.");
  } else {
    favoriteListingIds = [id, ...favoriteListingIds];
    showToast("Yoqtirganlarga saqlandi.");
  }

  localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(favoriteListingIds));
  renderListings();
  renderFavorites();
}

function listingCard(item, editable = false) {
  const canOrder = !editable && currentUser?.role !== "provider";
  const safeId = escapeHtml(item.id);
  const status = item.status || "Published";
  const liked = isFavoriteListing(item.id);
  return `
    <div class="itemCard">
      ${canOrder ? `<button class="favBtn ${liked ? "active" : ""}" onclick="toggleFavoriteListing('${safeId}')" title="Yoqtirganlarga saqlash">☆</button>` : ""}
      <h3>${escapeHtml(item.title)}</h3>
      <p>${escapeHtml(item.business)} · ${escapeHtml(item.city)}</p>
      <p><b>Tur:</b> ${escapeHtml(item.typeLabel)}</p>
      ${item.materialKey ? `<p><b>Dataset key:</b> ${escapeHtml(item.materialKey)}</p>` : ""}
      ${item.marketKey ? `<p><b>Pricing key:</b> ${escapeHtml(item.marketKey)}</p>` : ""}
      <p><b>Narx:</b> ${Number(item.price).toLocaleString("uz-UZ")} so‘m / ${escapeHtml(item.unit)}</p>
      <p><b>Ombor:</b> ${Number(item.stock).toLocaleString("uz-UZ")}</p>
      <p><b>Telefon:</b> ${escapeHtml(item.phone)}</p>
      <span class="status ${status === "Moderation" ? "warn" : "ok"}">${escapeHtml(status)}</span>
      ${status === "Moderation" ? `<p><small>Narx smetada faqat admin tasdiqlagandan keyin ishlaydi.</small></p>` : ""}
      ${editable ? `
        <div class="stockEditor">
          <input id="stockInput-${safeId}" type="number" min="0" value="${escapeHtml(item.stock)}">
          <button class="ord ghostAction" onclick="updateListingStock('${safeId}')">Stock saqlash</button>
        </div>
        <div class="listingActions">
          <button class="ord" onclick="editListing('${safeId}')">Edit</button>
          <button class="ord danger" onclick="deleteListing('${safeId}')">Delete</button>
        </div>
      ` : ""}
      ${canOrder ? `<button class="ord ghostAction wide" onclick="startListingConversation('${safeId}')">Chat</button>` : ""}
      ${canOrder ? `<button class="ord wide" id="listingOrder-${safeId}" onclick="orderListing('${safeId}')">Buyurtma berish</button>` : ""}
    </div>
  `;
}

async function loadMessagesInbox() {
  const root = byId("messagesRoot");
  if (!root) return;
  root.innerHTML = `<div class="sellerState">Chatlar yuklanmoqda...</div>`;
  try {
    const response = await apiFetch("/api/conversations");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Chatlar yuklanmadi");
    messageConversations = data.conversations || [];
    if (!activeMessageConversationId && messageConversations.length) {
      activeMessageConversationId = messageConversations[0].id;
    }
    renderMessagesInbox();
    if (activeMessageConversationId && messageConversationDetail?.id !== activeMessageConversationId) {
      await openMessageConversation(activeMessageConversationId, { silent: true });
    }
  } catch (error) {
    root.innerHTML = `<div class="emptyState"><h3>Chatlar ochilmadi</h3><p>${escapeHtml(error.message || "Backend xatolik")}</p></div>`;
  }
}

function renderMessagesInbox() {
  const root = byId("messagesRoot");
  if (!root) return;
  if (!messageConversations.length) {
    root.innerHTML = `<div class="emptyState"><h3>Hali chat yo‘q.</h3><p>Marketplace e’lonlaridan Chat tugmasi orqali sotuvchi bilan suhbat boshlang.</p><button class="btn" onclick="openPage('marketplace-all')">Marketplace ochish</button></div>`;
    return;
  }
  const activeSummary = messageConversations.find(item => item.id === activeMessageConversationId) || messageConversations[0];
  root.innerHTML = `
    <div class="messagesToolbar">
      <button class="btn ghost small" onclick="loadMessagesInbox()">Yangilash</button>
      <span>${messageConversations.length} ta suhbat</span>
    </div>
    <div class="sellerInbox customerInbox">
      <aside class="sellerInboxList">
        ${messageConversations.map(renderMessageConversationCard).join("")}
      </aside>
      <section class="sellerThread">
        ${messageConversationDetail?.id === activeSummary?.id ? renderMessageThread(messageConversationDetail) : renderMessageThreadShell(activeSummary)}
      </section>
    </div>
  `;
}

function renderMessageConversationCard(conversation) {
  const counterpart = conversationCounterpart(conversation);
  const unread = conversation.lastMessage && !conversation.lastMessage.readAt && conversation.lastMessage.senderId !== currentUser?.id;
  return `
    <div class="sellerMessage ${activeMessageConversationId === conversation.id ? "active" : ""}" onclick="openMessageConversation('${escapeHtml(conversation.id)}')">
      <b>${escapeHtml(counterpart?.name || "Suhbat")}</b>
      <span>${escapeHtml(conversation.lastMessage?.body || "Chat ochilgan")}</span>
      <small>${escapeHtml(conversationTitle(conversation))}</small>
      ${currentUser?.role === "admin" ? renderChatModerationBadges(conversation) : ""}
      ${unread ? `<em>Yangi</em>` : ""}
    </div>
  `;
}

function renderMessageThreadShell(summary) {
  if (!summary) return `<div class="sellerThreadEmpty">Chat tanlanmagan.</div>`;
  return `<div class="sellerThreadEmpty">Thread yuklanmoqda...</div>`;
}

function renderMessageThread(conversation) {
  const counterpart = conversationCounterpart(conversation);
  const messages = conversation.messages || [];
  return `
    <header class="sellerThreadHead">
      <div>
        <b>${escapeHtml(conversationTitle(conversation))}</b>
        <span>${escapeHtml(counterpart?.name || "Foydalanuvchi")} · ${escapeHtml(counterpart?.phone || "")}</span>
        ${currentUser?.role === "admin" ? renderChatModerationBadges(conversation) : ""}
      </div>
      <button onclick="markMessageConversationRead('${escapeHtml(conversation.id)}')">O‘qildi</button>
    </header>
    ${currentUser?.role === "admin" ? `<div class="chatModerationPanel">${renderAdminChatModerationControls(conversation, "thread")}</div>` : ""}
    ${conversation.blockedAt ? `<div class="sellerNotice">Bu chat admin tomonidan bloklangan. Yangi xabarlar to‘xtatilgan.</div>` : ""}
    <div class="sellerThreadMessages">
      ${messages.length ? messages.map(renderSellerThreadMessage).join("") : `<div class="sellerThreadEmpty">Hali xabar yo‘q.</div>`}
    </div>
    ${messageChatAttachments.length ? `<div class="sellerAttachmentPreview">${messageChatAttachments.map(item => `<span>${escapeHtml(item.name)} <button onclick="removeMessageAttachment('${escapeHtml(item.id)}')">×</button></span>`).join("")}</div>` : ""}
    <form class="sellerComposer" onsubmit="sendMessageConversationMessage(event, '${escapeHtml(conversation.id)}')">
      <input id="messageChatInput" placeholder="Xabar yozing...">
      <label title="Fayl yoki rasm biriktirish">＋<input type="file" multiple onchange="handleMessageAttachmentFiles(this.files)"></label>
      <button ${conversation.blockedAt ? "disabled" : ""}>Yuborish</button>
    </form>
  `;
}

function renderChatModerationBadges(conversation) {
  const flags = conversation.moderationFlags || [];
  return `
    <div class="chatRiskBadges">
      <span class="${chatRiskClass(conversation.riskScore)}">Risk ${escapeHtml(conversation.riskScore || 0)}</span>
      <span>${escapeHtml(conversation.moderationStatus || "CLEAR")}</span>
      <span>${escapeHtml(conversation.disputeStatus || "NONE")}</span>
      ${conversation.blockedAt ? `<span class="bad">BLOCKED</span>` : ""}
      ${flags.slice(0, 3).map(flag => `<span>${escapeHtml(chatFlagLabel(flag))}</span>`).join("")}
    </div>
  `;
}

function renderAdminChatModerationControls(conversation, scope) {
  const safeId = escapeHtml(conversation.id);
  const key = `${scope}-${safeId}`;
  return `
    <div class="chatModerationControls">
      <select id="${key}-mod">${agreementOptions([["CLEAR","Clear"],["FLAGGED","Flagged"],["ADMIN_INTERVENED","Admin aralashdi"],["BLOCKED","Blocked"]], conversation.moderationStatus || "CLEAR")}</select>
      <select id="${key}-dispute">${agreementOptions([["NONE","Dispute yo‘q"],["OPEN","Dispute open"],["REVIEWING","Reviewing"],["RESOLVED","Resolved"]], conversation.disputeStatus || "NONE")}</select>
      <input id="${key}-note" placeholder="Admin note" value="${escapeHtml(conversation.moderationNote || "")}">
      <button class="ord" onclick="updateAdminConversationModeration('${safeId}','${escapeHtml(scope)}')">Saqlash</button>
      <button class="ord ghostAction" onclick="updateAdminConversationModeration('${safeId}','${escapeHtml(scope)}','manual_flag')">Flag</button>
    </div>
  `;
}

function chatRiskClass(score = 0) {
  const value = Number(score || 0);
  if (value >= 70) return "high";
  if (value >= 35) return "medium";
  return "low";
}

function chatFlagLabel(flag = "") {
  return {
    external_contact: "Tashqi kontakt",
    phone_shared: "Telefon ulashildi",
    dispute_keywords: "Dispute so‘zlari",
    repeated_messages: "Takror spam",
    many_attachments: "Ko‘p fayl",
    risky_attachment_type: "Riskli fayl",
    large_attachment: "Katta fayl",
    manual_flag: "Admin flag"
  }[flag] || flag;
}

async function updateAdminConversationModeration(id, scope, flag = "") {
  const key = `${scope}-${id}`;
  const payload = {
    moderationStatus: inputValue(`${key}-mod`, "CLEAR"),
    disputeStatus: inputValue(`${key}-dispute`, "NONE"),
    note: inputValue(`${key}-note`, ""),
    ...(flag ? { flag } : {})
  };
  const response = await apiFetch(`/api/admin/conversations/${encodeURIComponent(id)}/moderation`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Chat moderation yangilanmadi", false);
    return;
  }
  messageConversations = messageConversations.map(item => item.id === id ? { ...item, ...data.conversation, messages: item.messages } : item);
  adminDashboardData.conversations = (adminDashboardData.conversations || []).map(item => item.id === id ? { ...item, ...data.conversation, messages: item.messages } : item);
  if (messageConversationDetail?.id === id) messageConversationDetail = data.conversation;
  adminDashboardLoaded = false;
  renderMessagesInbox();
  if (byId("adminDashboardPanel")) renderAdminModeration();
  showToast("Chat moderation saqlandi.");
}

function conversationTitle(conversation) {
  return conversation.lead?.title || conversation.listing?.title || "Umumiy suhbat";
}

function conversationCounterpart(conversation) {
  if (currentUser?.id === conversation.provider?.id) return conversation.buyer;
  if (currentUser?.id === conversation.buyer?.id) return conversation.provider;
  return conversation.buyer || conversation.provider;
}

async function openMessageConversation(id, options = {}) {
  activeMessageConversationId = id;
  messageChatAttachments = [];
  if (!options.silent) renderMessagesInbox();
  try {
    const response = await apiFetch(`/api/conversations/${encodeURIComponent(id)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Chat ochilmadi");
    messageConversationDetail = data.conversation;
    await apiFetch(`/api/conversations/${encodeURIComponent(id)}/read`, { method: "PATCH" }).catch(() => null);
    renderMessagesInbox();
  } catch (error) {
    showToast(error.message || "Chat ochilmadi", false);
  }
}

async function markMessageConversationRead(id) {
  const response = await apiFetch(`/api/conversations/${encodeURIComponent(id)}/read`, { method: "PATCH" });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Read status yangilanmadi", false);
    return;
  }
  messageConversationDetail = data.conversation;
  await loadMessagesInbox();
}

async function sendMessageConversationMessage(event, conversationId) {
  event.preventDefault();
  const input = byId("messageChatInput");
  const body = String(input?.value || "").trim();
  if (!body && !messageChatAttachments.length) return;
  const attachments = messageChatAttachments;
  input.value = "";
  messageChatAttachments = [];
  const response = await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body, metadata: attachments.length ? { attachments } : null })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Xabar yuborilmadi", false);
    return;
  }
  await openMessageConversation(conversationId, { silent: true });
  await loadMessagesInbox();
}

function handleMessageAttachmentFiles(files) {
  const selected = Array.from(files || []).slice(0, 4);
  Promise.all(selected.map(file => prepareChatAttachment(file))).then(items => {
    messageChatAttachments = [...messageChatAttachments, ...items].slice(0, 4);
    renderMessagesInbox();
  });
}

function removeMessageAttachment(id) {
  messageChatAttachments = messageChatAttachments.filter(item => item.id !== id);
  renderMessagesInbox();
}

async function startListingConversation(id) {
  const listing = currentListings.find(item => item.id === id);
  if (!listing) return;
  const response = await apiFetch("/api/conversations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ listingId: id, providerId: listing.ownerId || "" })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Chat ochishda xatolik", false);
    return;
  }
  activeMessageConversationId = data.conversation?.id || null;
  messageConversationDetail = data.conversation || null;
  showToast("Chat ochildi.");
  openPage("messages");
}

async function updateListingStock(id) {
  const stock = inputNumber(`stockInput-${id}`, 0);
  const response = await apiFetch(`/api/listings/${encodeURIComponent(id)}/stock`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stock })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Stock yangilashda xatolik", false);
    return;
  }
  currentListings = currentListings.map(item => item.id === id ? data.listing : item);
  sellerDashboard = null;
  renderListings();
  showToast("Ombor yangilandi.");
}

function renderListings() {
  const ownListings = currentListings.filter(isOwnListing);
  const materialListings = currentListings.filter(item => item.type === "material");
  const equipmentListings = currentListings.filter(item => item.type === "equipment" || item.type === "service");
  const search = inputValue("listingSearch").trim().toLowerCase();
  const typeFilter = inputValue("listingTypeFilter", "all");
  const cityFilter = inputValue("listingCityFilter", "all");
  const unitFilter = inputValue("listingUnitFilter", "all");
  const filteredListings = currentListings.filter(item => {
    const text = `${item.title} ${item.business} ${item.typeLabel} ${item.city} ${item.note}`.toLowerCase();
    return (!search || text.includes(search)) &&
      (typeFilter === "all" || item.type === typeFilter) &&
      (cityFilter === "all" || item.city === cityFilter) &&
      (unitFilter === "all" || item.unit === unitFilter);
  });

  renderListingUnitFilter();

  const providerBox = byId("listingCards");
  if (providerBox) {
    providerBox.innerHTML = ownListings.length
      ? ownListings.map(item => listingCard(item, true)).join("")
      : "<p>Sizda hali e’lon yo‘q.</p>";
  }

  const marketBox = byId("marketListings");
  if (marketBox) {
    marketBox.innerHTML = materialListings.length
      ? materialListings.map(item => listingCard(item)).join("")
      : "<p>Hali material e’loni yo‘q.</p>";
  }

  const equipmentBox = byId("equipmentListings");
  if (equipmentBox) {
    equipmentBox.innerHTML = equipmentListings.length
      ? equipmentListings.map(item => listingCard(item)).join("")
      : "<p>Hali texnika yoki usta e’loni yo‘q.</p>";
  }

  const allBox = byId("allListings");
  if (allBox) {
    allBox.innerHTML = filteredListings.length
      ? filteredListings.map(item => listingCard(item)).join("")
      : "<p>Filter bo‘yicha e’lon topilmadi.</p>";
  }

  setText(
    "listingStatus",
    ownListings.length
      ? "E’lonlaringiz yuklandi. Tahrirlash uchun karta ichidagi tugmani bosing."
      : "Hali e’lon qo‘shilmagan."
  );
  renderFavorites();
}

function renderListingUnitFilter() {
  const select = byId("listingUnitFilter");
  if (!select) return;
  const selected = select.value || "all";
  const units = [...new Set(currentListings.map(item => item.unit).filter(Boolean))].sort();
  select.innerHTML = [
    `<option value="all">Barcha birliklar</option>`,
    ...units.map(unit => `<option value="${escapeHtml(unit)}" ${unit === selected ? "selected" : ""}>${escapeHtml(unit)}</option>`)
  ].join("");
}

function renderFavorites() {
  const box = byId("favoriteListings");
  if (!box) return;

  const favoriteListings = currentListings.filter(item => isFavoriteListing(item.id));
  box.innerHTML = favoriteListings.length
    ? favoriteListings.map(item => listingCard(item)).join("")
    : `<div class="emptyState"><h3>Hali yoqtirilgan e’lon yo‘q.</h3><p>Marketplace bo‘limida ☆ belgisini bosib e’lonlarni shu yerga saqlang.</p><button class="btn" onclick="openPage('marketplace-all')">Marketplace ochish</button></div>`;
}

async function loadListings() {
  try {
    const url = currentUser?.role === "admin" ? "/api/listings?status=all" : "/api/listings";
    const response = await apiFetch(url);
    const data = await response.json();
    currentListings = data.listings || [];
    adminListingsLoaded = true;
    renderListings();
    renderAdminModeration();
    renderProviderOrders();
    if (sellerDashboard) renderSellerDashboard();
  } catch (error) {
    setText("listingStatus", "E’lonlarni yuklashda xatolik yuz berdi.");
  }
}

async function loadAdminModeration() {
  if (!currentUser || currentUser.role !== "admin") return;
  if (!adminDashboardLoaded) {
    const box = byId("adminListingTable");
    if (box) box.textContent = "Admin dashboard yuklanmoqda...";
    await loadAdminDashboardExtras(true);
  }
  renderAdminModeration();
}

async function loadAdminDashboardExtras(force = false) {
  if (!currentUser || currentUser.role !== "admin") return;
  if (adminDashboardLoaded && !force) return;
  const panel = byId("adminDashboardPanel");
  if (panel && !adminDashboardLoaded) {
    panel.innerHTML = `<div class="sellerState">Admin monitoring ma’lumotlari yuklanmoqda...</div>`;
  }
  try {
    const response = await apiFetch("/api/admin/dashboard");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Admin dashboard kelmadi");
    currentListings = data.listings || [];
    currentOrders = data.orders || [];
    adminDashboardData = {
      summary: data.summary || null,
      orders: data.orders || [],
      conversations: data.conversations || [],
      reports: data.reports || [],
      users: adminDashboardData.users || []
    };
    adminListingsLoaded = true;
    adminDashboardLoaded = true;
  } catch (error) {
    adminDashboardData = { summary: null, orders: [], conversations: [], reports: [], users: [] };
    adminListingsLoaded = false;
    adminDashboardLoaded = false;
    if (panel) panel.innerHTML = `<div class="sellerState bad">Admin dashboard ma’lumotlari yuklanmadi.</div>`;
  }
}

function renderAdminModeration() {
  if (!currentUser || currentUser.role !== "admin") return;
  const statsBox = byId("adminModerationStats");
  const tableBox = byId("adminListingTable");
  if (!statsBox || !tableBox) return;
  const permissionBox = byId("adminPermissionStrip");

  const statusFilter = inputValue("adminStatusFilter", "all");
  const typeFilter = inputValue("adminTypeFilter", "all");
  const riskFilter = inputValue("adminRiskFilter", "all");
  const verificationFilter = inputValue("adminSellerVerificationFilter", "all");
  const search = inputValue("adminSearchFilter", "").toLowerCase().trim();
  const permissions = currentUser?.adminPermissions || [];
  if (permissionBox) {
    permissionBox.innerHTML = `
      <b>Moderator permissions</b>
      <span>${permissions.length ? permissions.map(escapeHtml).join(" · ") : "permission yo‘q"}</span>
    `;
  }
  const listings = currentListings.filter(item =>
    (statusFilter === "all" || item.status === statusFilter) &&
    (typeFilter === "all" || item.type === typeFilter) &&
    (riskFilter === "all" || item.riskLevel === riskFilter) &&
    (verificationFilter === "all" || (item.owner?.sellerVerificationStatus || "UNVERIFIED") === verificationFilter) &&
    (!search || `${item.business} ${item.title} ${item.phone} ${item.city} ${item.materialKey} ${item.marketKey} ${item.owner?.name || ""}`.toLowerCase().includes(search))
  );
  const visibleIds = new Set(listings.map(item => item.id));
  adminSelectedListingIds = adminSelectedListingIds.filter(id => visibleIds.has(id));
  const counts = {
    moderation: currentListings.filter(item => item.status === "Moderation").length,
    verified: currentListings.filter(item => item.status === "Verified").length,
    rejected: currentListings.filter(item => item.status === "Rejected").length,
    archived: currentListings.filter(item => item.status === "Archived").length,
    flagged: currentListings.filter(item => (item.suspiciousFlags || []).length).length,
    highRisk: currentListings.filter(item => item.riskLevel === "high").length,
    suspendedSellers: currentListings.filter(item => item.owner?.sellerVerificationStatus === "SUSPENDED").length
  };

  statsBox.innerHTML = [
    sellerStat("Moderation", counts.moderation, "Tasdiq kutayotgan"),
    sellerStat("Verified", counts.verified, "Smetada ishlaydi"),
    sellerStat("Flag", counts.flagged, `${counts.highRisk} high risk`),
    sellerStat("Suspended", counts.suspendedSellers, "Seller risk"),
    sellerStat("Rejected", counts.rejected + counts.archived, "Rad yoki arxiv")
  ].join("");

  renderAdminDashboardPanel(listings, counts);

  const bulkBar = `
    <div class="adminBulkBar ${adminSelectedListingIds.length ? "active" : ""}">
      <div>
        <b>${adminSelectedListingIds.length} ta listing tanlandi</b>
        <span>Bulk action ham audit logga reason bilan yoziladi.</span>
      </div>
      <div>
        <button class="sellerGhost" onclick="clearAdminSelection()">Tozalash</button>
        <button class="ord" onclick="openAdminBulkModeration('VERIFIED')">Bulk approve</button>
        <button class="ord danger" onclick="openAdminBulkModeration('REJECTED')">Bulk reject</button>
        <button class="ord ghostAction" onclick="openAdminBulkModeration('ARCHIVED')">Bulk archive</button>
      </div>
    </div>
  `;

  if (adminPanelTab !== "moderation") {
    tableBox.innerHTML = renderAdminPanelTab(listings, counts);
    return;
  }

  if (!listings.length) {
    tableBox.innerHTML = `${bulkBar}${sellerEmpty("Filter bo‘yicha listing topilmadi.")}`;
    return;
  }

  tableBox.innerHTML = `
    ${bulkBar}
    <table class="sellerTable adminTable">
      <thead>
        <tr>
          <th><input type="checkbox" ${listings.length && listings.every(item => adminSelectedListingIds.includes(item.id)) ? "checked" : ""} onchange="toggleAdminAllListings(this.checked)"></th>
          <th>Seller / listing</th>
          <th>Tur / key</th>
          <th>Narx / region</th>
          <th>Risk / status</th>
          <th>Amal</th>
        </tr>
      </thead>
      <tbody>
        ${listings.map(item => adminListingRow(item)).join("")}
      </tbody>
    </table>
  `;
}

function renderAdminDashboardPanel(listings, counts) {
  const panel = byId("adminDashboardPanel");
  if (!panel) return;
  const summary = adminDashboardData.summary || {};
  const kpis = summary.kpis || {};
  const orders = adminDashboardData.orders || [];
  const conversations = adminDashboardData.conversations || [];
  const reports = adminDashboardData.reports || [];
  const sellers = adminSellerSummaries(currentListings);
  const completedRevenue = orders
    .filter(order => order.status === "COMPLETED")
    .reduce((sum, order) => sum + Number(order.price || 0), 0);
  const openOrders = orders.filter(order => ["CREATED", "ACCEPTED"].includes(order.status)).length;
  const unreadChats = conversations.filter(item => item.lastMessage && !item.lastMessage.readAt && item.lastMessage.senderId !== currentUser?.id).length;
  const partialReports = reports.filter(report => report.isPartial).length;
  const orderStatusText = adminStatusSummary(orders, ["CREATED", "ACCEPTED", "COMPLETED", "CANCELLED"]);

  panel.innerHTML = `
    <section class="adminOpsHero">
      <div>
        <span>Platform operations</span>
        <h3>Moderatsiya, sellerlar, chatlar, reportlar va order lifecycle</h3>
      </div>
      <button class="miniBtn" onclick="refreshAdminDashboard()">Dashboardni yangilash</button>
    </section>
    <div class="adminKpiGrid">
      ${adminKpi("Sellerlar", kpis.sellers ?? sellers.length, `${kpis.verifiedSellers ?? sellers.filter(item => item.verification === "VERIFIED").length} verified · ${kpis.suspendedSellers ?? sellers.filter(item => item.verification === "SUSPENDED").length} suspended`)}
      ${adminKpi("Listing risk", kpis.flaggedListings ?? counts.flagged, `${kpis.highRiskListings ?? counts.highRisk} high risk · ${listings.length} filtrda`)}
      ${adminKpi("Order lifecycle", kpis.orders ?? orders.length, `${kpis.openOrders ?? openOrders} ochiq · ${money(kpis.completedRevenueAmount ?? completedRevenue)} completed`)}
      ${adminKpi("Chat monitoring", kpis.conversations ?? conversations.length, `${kpis.unreadConversations ?? unreadChats} o‘qilmagan thread`)}
      ${adminKpi("Reportlar", kpis.reports ?? reports.length, `${kpis.partialReports ?? partialReports} partial · ${money(kpis.reportTotalAmount ?? adminReportTotalAmount(reports))}`)}
    </div>
    <div class="adminTabs">
      ${adminTabButton("overview", "Overview")}
      ${adminTabButton("users", "User monitoring")}
      ${adminTabButton("sellers", "Seller monitoring")}
      ${adminTabButton("orders", "Order lifecycle")}
      ${adminTabButton("chats", "Chat monitoring")}
      ${adminTabButton("reports", "Reportlar")}
      ${adminTabButton("moderation", "Moderation")}
    </div>
    <div class="adminOpsGrid">
      <article class="adminOpsCard">
        <div class="sellerSectionTitle"><h3>Order pipeline</h3><button onclick="openAdminPanelTab('orders')">Boshqarish</button></div>
        ${orderStatusText ? `<div class="adminStatusPills">${orderStatusText}</div>` : sellerEmpty("Orderlar hali yo‘q.")}
      </article>
      <article class="adminOpsCard">
        <div class="sellerSectionTitle"><h3>Risk navbati</h3><button onclick="openAdminPanelTab('moderation')">Moderatsiya</button></div>
        ${adminRiskQueue(currentListings)}
      </article>
      <article class="adminOpsCard">
        <div class="sellerSectionTitle"><h3>So‘nggi chatlar</h3><button onclick="openAdminPanelTab('chats')">Ko‘rish</button></div>
        ${conversations.length ? conversations.slice(0, 3).map(adminConversationMini).join("") : sellerEmpty("Chatlar hali yo‘q.")}
      </article>
    </div>
  `;
}

function renderAdminPanelTab(listings, counts) {
  if (!adminDashboardLoaded) {
    return `<div class="sellerState">Admin dashboard ma’lumotlari yuklanmoqda...</div>`;
  }
  if (adminPanelTab === "sellers") return renderAdminSellersPanel(currentListings);
  if (adminPanelTab === "users") return renderAdminUsersPanel();
  if (adminPanelTab === "orders") return renderAdminOrdersPanel(adminDashboardData.orders || []);
  if (adminPanelTab === "chats") return renderAdminChatsPanel(adminDashboardData.conversations || []);
  if (adminPanelTab === "reports") return renderAdminReportsPanel(adminDashboardData.reports || []);
  return renderAdminOverviewPanel(listings, counts);
}

function renderAdminOverviewPanel(listings, counts) {
  const orders = adminDashboardData.orders || [];
  const conversations = adminDashboardData.conversations || [];
  const reports = adminDashboardData.reports || [];
  const userMonitoring = adminDashboardData.summary?.userMonitoring || {};
  return `
    <div class="adminOverviewGrid">
      <section class="adminOpsCard">
        <div class="sellerSectionTitle"><h3>Bugungi nazorat ro‘yxati</h3></div>
        <div class="adminChecklist">
          ${adminChecklistItem(userMonitoring.phoneUnverified || 0, "Phone verification kutyapti")}
          ${adminChecklistItem(userMonitoring.byStatus?.SUSPENDED || 0, "Suspended account")}
          ${adminChecklistItem(counts.moderation, "Tasdiq kutayotgan listing")}
          ${adminChecklistItem(counts.highRisk, "High risk listing")}
          ${adminChecklistItem(adminSellerSummaries(currentListings).filter(item => item.verification === "PENDING").length, "Pending seller verification")}
          ${adminChecklistItem(orders.filter(order => order.status === "CREATED").length, "Yangi order so‘rovlari")}
          ${adminChecklistItem(conversations.filter(item => item.lastMessage && !item.lastMessage.readAt).length, "O‘qilmagan chat")}
          ${adminChecklistItem(reports.filter(report => report.isPartial).length, "Partial report")}
        </div>
      </section>
      <section class="adminOpsCard">
        <div class="sellerSectionTitle"><h3>So‘nggi reportlar</h3><button onclick="openAdminPanelTab('reports')">Barchasi</button></div>
        ${reports.length ? reports.slice(0, 4).map(adminReportMini).join("") : sellerEmpty("Hisobotlar hali yo‘q.")}
      </section>
    </div>
  `;
}

async function loadAdminUsers(force = false) {
  if (adminUsersLoaded && !force) return;
  const params = new URLSearchParams({
    role: adminUserFilters.role,
    status: adminUserFilters.status,
    phone: adminUserFilters.phone,
    q: adminUserFilters.query
  });
  const response = await apiFetch(`/api/admin/users?${params.toString()}`);
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "User monitoring yuklanmadi", false);
    return;
  }
  adminDashboardData.users = data.users || [];
  adminUsersLoaded = true;
}

function renderAdminUsersPanel() {
  const users = adminDashboardData.users || [];
  if (!adminUsersLoaded) {
    loadAdminUsers().then(renderAdminModeration);
    return `<div class="sellerState">User monitoring yuklanmoqda...</div>`;
  }
  return `
    <div class="adminUserToolbar">
      <input value="${escapeHtml(adminUserFilters.query)}" placeholder="Ism, telefon, shahar..." oninput="setAdminUserFilter('query', this.value)">
      <select onchange="setAdminUserFilter('role', this.value)">
        ${agreementOptions([["all","Barcha rollar"],["customer","Customer"],["provider","Seller"],["admin","Admin"]], adminUserFilters.role)}
      </select>
      <select onchange="setAdminUserFilter('status', this.value)">
        ${agreementOptions([["all","Barcha status"],["ACTIVE","Active"],["WATCHLIST","Watchlist"],["SUSPENDED","Suspended"]], adminUserFilters.status)}
      </select>
      <select onchange="setAdminUserFilter('phone', this.value)">
        ${agreementOptions([["all","Telefon: hammasi"],["verified","Verified"],["unverified","Unverified"]], adminUserFilters.phone)}
      </select>
      <button class="miniBtn" onclick="refreshAdminUsers()">Yangilash</button>
    </div>
    ${users.length ? `
      <table class="sellerTable adminTable">
        <thead><tr><th>User</th><th>Role / status</th><th>Login activity</th><th>Platform activity</th><th>Amal</th></tr></thead>
        <tbody>${users.map(renderAdminUserRow).join("")}</tbody>
      </table>
    ` : sellerEmpty("Filter bo‘yicha user topilmadi.")}
  `;
}

function renderAdminUserRow(user) {
  const safeId = escapeHtml(user.id);
  const lastSession = user.sessions?.[0] || null;
  return `
    <tr>
      <td>
        <b>${escapeHtml(user.name || "User")}</b>
        <small>${escapeHtml(user.phone || "telefon yo‘q")} · ${escapeHtml(user.city || "hudud yo‘q")}</small>
        <small>Ro‘yxatdan: ${escapeHtml(formatDate(user.createdAt))}</small>
      </td>
      <td>
        <span class="adminSellerBadge ${adminUserStatusClass(user.accountStatus)}">${escapeHtml(user.accountStatus || "ACTIVE")}</span>
        <span class="adminSellerBadge ${user.phoneVerified ? "verified" : "pending"}">${user.phoneVerified ? "PHONE VERIFIED" : "PHONE OPEN"}</span>
        <small>${escapeHtml(user.role || "customer")} · seller ${escapeHtml(user.sellerVerificationStatus || "UNVERIFIED")}</small>
        ${user.accountStatusNote ? `<small>${escapeHtml(user.accountStatusNote)}</small>` : ""}
      </td>
      <td>
        ${escapeHtml(user.lastLoginAt ? formatDate(user.lastLoginAt) : "Login yo‘q")}
        <small>${escapeHtml(user.activeSessions || 0)} active session</small>
        <small>${escapeHtml(lastSession?.userAgent || "User-agent yo‘q")}</small>
      </td>
      <td>
        <small>${escapeHtml(user.activity?.listings || 0)} listing · ${escapeHtml(user.activity?.orders || 0)} order</small>
        <small>${escapeHtml(user.activity?.projects || 0)} project · ${escapeHtml(user.activity?.conversations || 0)} chat</small>
      </td>
      <td>
        <div class="adminActions compact userActions">
          <button class="ord" onclick="updateAdminUser('${safeId}', { accountStatus: 'ACTIVE' })">Active</button>
          <button class="ord ghostAction" onclick="updateAdminUser('${safeId}', { accountStatus: 'WATCHLIST' })">Watch</button>
          <button class="ord danger" onclick="updateAdminUser('${safeId}', { accountStatus: 'SUSPENDED' })">Suspend</button>
          <button class="ord ghostAction" onclick="updateAdminUser('${safeId}', { phoneVerified: ${user.phoneVerified ? "false" : "true"} })">${user.phoneVerified ? "Unverify" : "Verify phone"}</button>
        </div>
      </td>
    </tr>
  `;
}

function adminUserStatusClass(status = "ACTIVE") {
  if (status === "ACTIVE") return "verified";
  if (status === "WATCHLIST") return "pending";
  if (status === "SUSPENDED") return "suspended";
  return "unverified";
}

function setAdminUserFilter(key, value) {
  adminUserFilters = { ...adminUserFilters, [key]: value };
  adminUsersLoaded = false;
  renderAdminModeration();
}

async function refreshAdminUsers() {
  adminUsersLoaded = false;
  await loadAdminUsers(true);
  renderAdminModeration();
}

async function updateAdminUser(id, patch) {
  const note = patch.accountStatus === "SUSPENDED"
    ? "Admin tomonidan vaqtincha bloklandi"
    : patch.accountStatus === "WATCHLIST"
      ? "Admin watchlistga oldi"
      : "";
  const response = await apiFetch(`/api/admin/users/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...patch, note })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "User status yangilanmadi", false);
    return;
  }
  adminDashboardData.users = (adminDashboardData.users || []).map(user => user.id === id ? data.user : user);
  adminDashboardLoaded = false;
  showToast("User monitoring yangilandi.");
  renderAdminModeration();
}

function renderAdminSellersPanel(listings) {
  const sellers = adminDashboardData.summary?.sellerHealth?.sellers || adminSellerSummaries(listings);
  if (!sellers.length) return sellerEmpty("Seller monitoring uchun listing ownerlari topilmadi.");
  return `
    <table class="sellerTable adminTable">
      <thead><tr><th>Seller</th><th>Status</th><th>Listinglar</th><th>Risk</th><th>Amal</th></tr></thead>
      <tbody>${sellers.map(seller => `
        <tr>
          <td><b>${escapeHtml(seller.name)}</b><small>${escapeHtml(seller.phone || "telefon yo‘q")} · ${escapeHtml(seller.city || "hudud yo‘q")}</small></td>
          <td><span class="adminSellerBadge ${adminVerificationClass(seller.verification)}">${escapeHtml(seller.verification)}</span></td>
          <td>${seller.total}<small>${seller.verified} verified · ${seller.moderation} moderation</small></td>
          <td><span class="adminRisk ${adminRiskClass(seller.highRisk ? "high" : seller.flagged ? "medium" : "low")}">${seller.highRisk} high · ${seller.flagged} flag</span></td>
          <td><div class="adminActions compact">
            <button class="ord" onclick="openSellerVerificationModal('${escapeHtml(seller.id)}','VERIFIED')">Verify</button>
            <button class="ord ghostAction" onclick="openSellerVerificationModal('${escapeHtml(seller.id)}','PENDING')">Pending</button>
            <button class="ord danger" onclick="openSellerVerificationModal('${escapeHtml(seller.id)}','SUSPENDED')">Suspend</button>
          </div></td>
        </tr>
      `).join("")}</tbody>
    </table>
  `;
}

function renderAdminOrdersPanel(orders) {
  if (!orders.length) return sellerEmpty("Payment/order lifecycle uchun orderlar hali yo‘q.");
  const summary = adminDashboardData.summary || {};
  const paymentLifecycle = summary.paymentLifecycle || [];
  const deliveryLifecycle = summary.deliveryLifecycle || [];
  const groups = ["CREATED", "ACCEPTED", "COMPLETED", "CANCELLED"].map(status => ({
    status,
    orders: orders.filter(order => order.status === status)
  }));
  return `
    <div class="adminLifecycleSummary">
      <section><b>Payment</b><div class="adminStatusPills">${paymentLifecycle.length ? paymentLifecycle.map(item => `<span>${escapeHtml(item.label)}: <b>${escapeHtml(item.count || 0)}</b></span>`).join("") : paymentStatusSummary(orders)}</div></section>
      <section><b>Delivery</b><div class="adminStatusPills">${deliveryLifecycle.length ? deliveryLifecycle.map(item => `<span>${escapeHtml(item.label)}: <b>${escapeHtml(item.count || 0)}</b></span>`).join("") : ""}</div></section>
    </div>
    <div class="adminLifecycle">${groups.map(group => `
      <section class="sellerColumn">
        <h4>${escapeHtml(adminOrderStatusLabel(group.status))} (${group.orders.length})</h4>
        ${group.orders.length ? group.orders.map(adminOrderCard).join("") : `<p>Yo‘q</p>`}
      </section>
    `).join("")}</div>
  `;
}

function renderAdminChatsPanel(conversations) {
  if (!conversations.length) return sellerEmpty("Monitoring uchun chatlar hali yo‘q.");
  return `<div class="adminMiniList">${conversations.map(conversation => `
    <article class="adminChatRow">
      <div>
        <b>${escapeHtml(conversationTitle(conversation))}</b>
        <span>${escapeHtml(conversation.buyer?.name || "Mijoz")} ↔ ${escapeHtml(conversation.provider?.name || "Seller")}</span>
        <small>${escapeHtml(conversation.lastMessage?.body || "Xabar yo‘q")} · ${formatDate(conversation.updatedAt)}</small>
        ${renderChatModerationBadges(conversation)}
      </div>
      <div class="adminChatActions">
        ${renderAdminChatModerationControls(conversation, "dashboard")}
        <button class="ord" onclick="openAdminConversation('${escapeHtml(conversation.id)}')">Thread</button>
      </div>
    </article>
  `).join("")}</div>`;
}

function renderAdminReportsPanel(reports) {
  if (!reports.length) return sellerEmpty("Report monitoring uchun saqlangan hisobotlar yo‘q.");
  const summary = adminDashboardData.summary?.reportQuality?.diagnostics || {};
  return `
  <div class="reportDiagnosticsSummary">
    ${adminKpi("Quality score", summary.averageScore || 0, `${summary.complete || 0} complete · ${summary.partial || 0} partial`)}
    ${adminKpi("Missing prices", summary.totalMissingPrices || 0, (summary.topMissingPrices || []).slice(0, 2).map(item => item.label).join(", ") || "gap yo‘q")}
    ${adminKpi("Fallback used", summary.totalFallbackUsed || 0, (summary.topFallbacks || []).slice(0, 2).map(item => item.label).join(", ") || "fallback yo‘q")}
    ${adminKpi("Provider traces", summary.totalProviderPrices || 0, "verified sample qatorlari")}
  </div>
  ${(summary.topBlockers || []).length ? `<div class="adminOpsCard reportBlockerStrip"><b>Top blockerlar</b><div class="adminStatusPills">${summary.topBlockers.map(item => `<span>${escapeHtml(item.label)}: <b>${escapeHtml(item.count)}</b></span>`).join("")}</div></div>` : ""}
  <table class="sellerTable adminTable">
    <thead><tr><th>Project</th><th>Parametrlar</th><th>Smeta</th><th>Quality</th><th>Amal</th></tr></thead>
    <tbody>${reports.map(report => `
      <tr>
        <td><b>${escapeHtml(report.title || "Construction report")}</b><small>${escapeHtml(formatDate(report.createdAt))}</small></td>
        <td>${escapeHtml(report.city || "-")}<small>${escapeHtml(report.area || "-")} m² · ${escapeHtml(report.floors || "-")} qavat · ${escapeHtml(report.wallType || "-")}</small></td>
        <td>${reportMoney({ amount: report.totalCostAmount, currency: report.totalCostCurrency })}<small>${escapeHtml(report.durationValue || "-")} ${escapeHtml(report.durationUnit || "")}</small></td>
        <td>${renderReportDiagnosticCell(report)}</td>
        <td><div class="adminActions compact">
          <button class="ord" onclick="openAdminSavedReport('${escapeHtml(report.id)}')">Ochish</button>
          <button class="ord ghostAction" onclick="toggleAdminReportDiagnostics('${escapeHtml(report.id)}')">Diagnostika</button>
          <button class="ord ghostAction" onclick="exportSavedReportPdf('${escapeHtml(report.id)}')">PDF</button>
          <button class="ord ghostAction" onclick="exportSavedReportArchive('${escapeHtml(report.id)}')">ZIP</button>
        </div></td>
      </tr>
      <tr id="reportDiag-${escapeHtml(report.id)}" class="hidden"><td colspan="5">${renderReportDiagnosticsPanel(report.diagnostics || {})}</td></tr>
    `).join("")}</tbody>
  </table>`;
}

function renderReportDiagnosticCell(report) {
  const diagnostics = report.diagnostics || {};
  return `
    <span class="${diagnostics.status === "PARTIAL" ? "tag red" : "tag green"}">${escapeHtml(diagnostics.status || (report.isPartial ? "PARTIAL" : "COMPLETE"))}</span>
    <small>Score ${escapeHtml(diagnostics.score ?? "-")} · ${escapeHtml(diagnostics.level || report.accuracyLevel || "L?")} ${report.accuracyScore ? `· ${escapeHtml(report.accuracyScore)}%` : ""}</small>
    <small>${escapeHtml((diagnostics.partialReasons || []).slice(0, 2).join(" · ") || "Diagnostic yo‘q")}</small>
  `;
}

function toggleAdminReportDiagnostics(id) {
  byId(`reportDiag-${id}`)?.classList.toggle("hidden");
}

function renderReportDiagnosticsPanel(diagnostics = {}) {
  return `
    <div class="reportDiagnosticsPanel">
      <section>
        <h4>Partial sabablari</h4>
        ${(diagnostics.partialReasons || []).map(item => `<p>${escapeHtml(item)}</p>`).join("") || `<p>Sabab topilmadi.</p>`}
      </section>
      <section>
        <h4>Blockerlar</h4>
        ${diagnosticBlockers(diagnostics.blockers || [])}
      </section>
      <section>
        <h4>Missing narxlar</h4>
        ${diagnosticRows(diagnostics.missingPrices || [], "Missing price yo‘q.")}
      </section>
      <section>
        <h4>Fallback ishlatilgan</h4>
        ${diagnosticRows(diagnostics.fallbackUsed || [], "Fallback ishlatilmagan.")}
      </section>
      <section>
        <h4>Provider narxlari</h4>
        ${diagnosticRows(diagnostics.providerPrices || [], "Provider trace yo‘q.")}
      </section>
      <section>
        <h4>Koeffitsient trace</h4>
        ${diagnosticFactors(diagnostics.coefficientTrace || [])}
      </section>
      <section>
        <h4>Admin actionlar</h4>
        ${diagnosticActions(diagnostics.adminActions || [])}
      </section>
    </div>
  `;
}

function diagnosticRows(rows, empty) {
  if (!rows.length) return `<p>${escapeHtml(empty)}</p>`;
  return `<div class="diagnosticRows">${rows.slice(0, 10).map(row => `
    <article>
      <b>${escapeHtml(row.name || row.key || "-")}</b>
      <span>${escapeHtml(row.kind || "-")} · ${escapeHtml(row.stage || "stage yo‘q")} · ${escapeHtml(row.sourceType || "-")}</span>
      <small>${escapeHtml(row.source || row.reason || "Manba yo‘q")}</small>
      ${row.provider ? `<small>Provider: ${escapeHtml(row.provider.name || row.provider.business || row.provider.phone || "provider")}</small>` : ""}
    </article>
  `).join("")}</div>`;
}

function diagnosticBlockers(blockers) {
  if (!blockers.length) return `<p>Blocker yo‘q.</p>`;
  return `<div class="diagnosticRows">${blockers.map(item => `
    <article>
      <b>${escapeHtml(item.label)}</b>
      <span>${escapeHtml(item.count)} ta · ${escapeHtml(item.code)}</span>
      <small>${escapeHtml(item.note || "")}</small>
    </article>
  `).join("")}</div>`;
}

function diagnosticFactors(items) {
  if (!items.length) return `<p>Koeffitsient trace yo‘q.</p>`;
  return `<div class="adminStatusPills">${items.map(item => `<span>${escapeHtml(item.label)}: <b>${escapeHtml(item.value)}</b></span>`).join("")}</div>`;
}

function diagnosticActions(actions) {
  if (!actions.length) return `<p>Action kerak emas.</p>`;
  return `<div class="adminStatusPills">${actions.map(item => `<span>${escapeHtml(item.label)}: <b>${escapeHtml(item.count)}</b></span>`).join("")}</div>`;
}

function adminSellerSummaries(listings) {
  const map = new Map();
  listings.forEach(item => {
    const ownerId = item.owner?.id || item.ownerId || "";
    if (!ownerId) return;
    if (!map.has(ownerId)) {
      map.set(ownerId, {
        id: ownerId,
        name: item.owner?.name || item.business || "Seller",
        phone: item.owner?.phone || item.phone || "",
        city: item.owner?.city || item.city || "",
        verification: item.owner?.sellerVerificationStatus || "UNVERIFIED",
        total: 0,
        verified: 0,
        moderation: 0,
        flagged: 0,
        highRisk: 0
      });
    }
    const seller = map.get(ownerId);
    seller.total += 1;
    if (item.status === "Verified") seller.verified += 1;
    if (item.status === "Moderation") seller.moderation += 1;
    if ((item.suspiciousFlags || []).length) seller.flagged += 1;
    if (item.riskLevel === "high") seller.highRisk += 1;
    if (item.owner?.sellerVerificationStatus) seller.verification = item.owner.sellerVerificationStatus;
  });
  return [...map.values()].sort((a, b) => b.highRisk - a.highRisk || b.total - a.total);
}

function adminKpi(label, value, note) {
  return `<div class="adminKpi"><small>${escapeHtml(label)}</small><b>${escapeHtml(value)}</b><span>${escapeHtml(note)}</span></div>`;
}

function adminTabButton(tab, label) {
  return `<button class="${adminPanelTab === tab ? "active" : ""}" onclick="openAdminPanelTab('${tab}')">${escapeHtml(label)}</button>`;
}

function openAdminPanelTab(tab) {
  adminPanelTab = tab || "overview";
  renderAdminModeration();
}

async function refreshAdminDashboard() {
  adminDashboardLoaded = false;
  adminListingsLoaded = false;
  await loadAdminModeration();
  showToast("Admin dashboard yangilandi.");
}

function adminStatusSummary(items, statuses) {
  return statuses.map(status => {
    const count = items.filter(item => item.status === status).length;
    return `<span>${escapeHtml(adminOrderStatusLabel(status))}: <b>${count}</b></span>`;
  }).join("");
}

function paymentStatusSummary(orders) {
  return paymentStatusOptions()
    .filter(([status]) => status)
    .map(([status, label]) => `<span>${escapeHtml(label)}: <b>${orders.filter(order => order.paymentStatus === status).length}</b></span>`)
    .join("");
}

function adminOrderStatusLabel(status) {
  return {
    CREATED: "Yangi",
    ACCEPTED: "Qabul qilingan",
    COMPLETED: "Yakunlangan",
    CANCELLED: "Bekor"
  }[status] || status;
}

function adminReportTotalText(reports) {
  const total = adminReportTotalAmount(reports);
  return total ? reportMoney({ amount: total, currency: reports[0]?.totalCostCurrency || "UZS" }) : "smeta yo‘q";
}

function adminReportTotalAmount(reports) {
  return reports.reduce((sum, report) => sum + Number(report.totalCostAmount || 0), 0);
}

function adminRiskQueue(listings) {
  const risky = listings
    .filter(item => item.riskLevel === "high" || (item.suspiciousFlags || []).length || item.status === "Moderation")
    .sort((a, b) => Number(b.riskScore || 0) - Number(a.riskScore || 0))
    .slice(0, 3);
  if (!risky.length) return sellerEmpty("Risk navbati toza.");
  return risky.map(item => `
    <div class="adminQueueItem">
      <b>${escapeHtml(item.title || item.business || "Listing")}</b>
      <span>${escapeHtml(item.business || "Seller")} · ${escapeHtml(item.status || "-")}</span>
      <small>${escapeHtml(item.riskLevel || "low")} risk · ${(item.suspiciousFlags || []).map(adminFlagLabel).slice(0, 2).map(escapeHtml).join(", ") || "flag yo‘q"}</small>
    </div>
  `).join("");
}

function adminConversationMini(conversation) {
  return `
    <div class="adminQueueItem">
      <b>${escapeHtml(conversationTitle(conversation))}</b>
      <span>${escapeHtml(conversation.buyer?.name || "Mijoz")} ↔ ${escapeHtml(conversation.provider?.name || "Seller")}</span>
      <small>${escapeHtml(conversation.lastMessage?.body || "Xabar yo‘q")}</small>
      ${renderChatModerationBadges(conversation)}
    </div>
  `;
}

function adminReportMini(report) {
  return `
    <div class="adminQueueItem">
      <b>${escapeHtml(report.title || "Construction report")}</b>
      <span>${escapeHtml(report.city || "-")} · ${reportMoney({ amount: report.totalCostAmount, currency: report.totalCostCurrency })}</span>
      <small>${escapeHtml(report.accuracyLevel || "L?")} ${report.isPartial ? "· Partial" : "· To‘liq"}</small>
    </div>
  `;
}

function adminChecklistItem(count, label) {
  return `<div class="${Number(count || 0) ? "warn" : "ok"}"><b>${escapeHtml(count || 0)}</b><span>${escapeHtml(label)}</span></div>`;
}

function adminOrderCard(order) {
  const safeId = escapeHtml(order.id);
  return `
    <div class="sellerOrder">
      <b>#${escapeHtml(String(order.id || "").slice(-6))}</b>
      <span>${escapeHtml(order.item || "Order")}</span>
      <small>${escapeHtml(order.user?.name || "Mijoz")} · ${escapeHtml(order.supplier || order.phone || "seller yo‘q")}</small>
      <small>${escapeHtml(order.qty || "loyiha bo‘yicha")} · ${money(order.price || 0)}</small>
      ${renderOrderAgreementPanel(order, "admin")}
      <div class="sellerOrderActions">
        ${order.status !== "ACCEPTED" && order.status !== "COMPLETED" ? `<button onclick="updateAdminOrderStatus('${safeId}','ACCEPTED')">Qabul</button>` : ""}
        ${order.status !== "COMPLETED" ? `<button onclick="updateAdminOrderStatus('${safeId}','COMPLETED')">Yakunla</button>` : ""}
        ${order.status !== "CANCELLED" && order.status !== "COMPLETED" ? `<button class="danger" onclick="updateAdminOrderStatus('${safeId}','CANCELLED')">Bekor</button>` : ""}
      </div>
    </div>
  `;
}

async function updateAdminOrderStatus(id, status) {
  const response = await apiFetch(`/api/orders/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Order status yangilanmadi", false);
    return;
  }
  adminDashboardData.orders = (adminDashboardData.orders || []).map(order => order.id === id ? data.order : order);
  renderAdminModeration();
  showToast("Order lifecycle yangilandi.");
}

function renderOrderAgreementPanel(order, scope = "order") {
  const safeId = escapeHtml(order.id);
  const key = `${scope}-${safeId}`;
  return `
    <div class="orderAgreement">
      <div class="orderAgreementBadges">
        <span>${escapeHtml(paymentStatusLabel(order.paymentStatus))}</span>
        <span>${escapeHtml(paymentMethodLabel(order.paymentMethod))}</span>
        <span>${escapeHtml(deliveryStatusLabel(order.deliveryStatus))}</span>
      </div>
      <div class="orderAgreementGrid">
        <select id="${key}-paymentStatus">${agreementOptions(paymentStatusOptions(), order.paymentStatus || "NOT_AGREED")}</select>
        <select id="${key}-paymentMethod">${agreementOptions(paymentMethodOptions(), order.paymentMethod || "")}</select>
        <select id="${key}-deliveryStatus">${agreementOptions(deliveryStatusOptions(), order.deliveryStatus || "NOT_STARTED")}</select>
        <input id="${key}-invoiceNumber" placeholder="Invoice #" value="${escapeHtml(order.invoiceNumber || "")}">
        <input id="${key}-paidAmount" type="number" min="0" step="1000" placeholder="To‘langan summa" value="${escapeHtml(order.paidAmount || 0)}">
        <input id="${key}-refundReason" placeholder="Refund / izoh" value="${escapeHtml(order.refundReason || order.invoiceNote || "")}">
      </div>
      <button class="agreementSave" onclick="updateOrderAgreementFromCard('${safeId}','${escapeHtml(scope)}')">Kelishuvni saqlash</button>
    </div>
  `;
}

function paymentStatusOptions() {
  return [
    ["NOT_AGREED", "Kelishilmagan"],
    ["INVOICED", "Invoice berildi"],
    ["PARTIAL", "Qisman to‘langan"],
    ["PAID", "To‘langan"],
    ["REFUND_REQUESTED", "Refund so‘ralgan"],
    ["REFUNDED", "Refund qilingan"]
  ];
}

function paymentMethodOptions() {
  return [
    ["", "Usul tanlanmagan"],
    ["CASH", "Naqd"],
    ["CARD", "Karta"],
    ["BANK_TRANSFER", "Bank o‘tkazmasi"],
    ["AGREED", "Kelishilgan"],
    ["OTHER", "Boshqa"]
  ];
}

function deliveryStatusOptions() {
  return [
    ["NOT_STARTED", "Boshlanmagan"],
    ["PREPARING", "Tayyorlanmoqda"],
    ["IN_TRANSIT", "Yo‘lda"],
    ["DELIVERED", "Yetkazildi"]
  ];
}

function agreementOptions(options, selected) {
  return options.map(([value, label]) => `<option value="${escapeHtml(value)}" ${String(value) === String(selected || "") ? "selected" : ""}>${escapeHtml(label)}</option>`).join("");
}

function paymentStatusLabel(status = "NOT_AGREED") {
  return Object.fromEntries(paymentStatusOptions())[status] || status || "Kelishilmagan";
}

function paymentMethodLabel(method = "") {
  return Object.fromEntries(paymentMethodOptions())[method || ""] || "Usul tanlanmagan";
}

function deliveryStatusLabel(status = "NOT_STARTED") {
  return Object.fromEntries(deliveryStatusOptions())[status] || status || "Boshlanmagan";
}

async function updateOrderAgreementFromCard(id, scope = "order") {
  const key = `${scope}-${id}`;
  const payload = {
    paymentStatus: inputValue(`${key}-paymentStatus`, "NOT_AGREED"),
    paymentMethod: inputValue(`${key}-paymentMethod`, ""),
    deliveryStatus: inputValue(`${key}-deliveryStatus`, "NOT_STARTED"),
    invoiceNumber: inputValue(`${key}-invoiceNumber`, ""),
    paidAmount: inputNumber(`${key}-paidAmount`, 0),
    refundReason: inputValue(`${key}-refundReason`, "")
  };
  const response = await apiFetch(`/api/orders/${encodeURIComponent(id)}/agreement`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Kelishuv yangilanmadi", false);
    return;
  }
  if (scope === "admin") {
    adminDashboardData.orders = (adminDashboardData.orders || []).map(order => order.id === id ? data.order : order);
    currentOrders = currentOrders.map(order => order.id === id ? data.order : order);
    adminDashboardLoaded = false;
    await loadAdminModeration();
  } else {
    sellerDashboard = null;
    await loadSellerDashboard();
    await loadOrders();
  }
  showToast("Order kelishuvi saqlandi.");
}

function openAdminConversation(id) {
  activeMessageConversationId = id;
  openPage("messages");
}

async function openAdminSavedReport(id) {
  reportHistory = adminDashboardData.reports || reportHistory;
  openPage("reports");
  await loadReportHistory(true);
  await openSavedReport(id);
}

function adminListingRow(item) {
  const id = escapeHtml(item.id);
  const selected = adminSelectedListingIds.includes(item.id);
  const owner = item.owner || {};
  const verification = owner.sellerVerificationStatus || "UNVERIFIED";
  const flags = item.suspiciousFlags || [];
  return `
    <tr>
      <td><input type="checkbox" ${selected ? "checked" : ""} onchange="toggleAdminListingSelection('${id}', this.checked)"></td>
      <td>
        <b>${escapeHtml(item.business)}</b>
        <small>${escapeHtml(item.title)} · ${escapeHtml(item.phone || "telefon yo‘q")}</small>
        <div class="adminSellerLine">
          <span class="adminSellerBadge ${adminVerificationClass(verification)}">${escapeHtml(verification)}</span>
          <button onclick="openSellerVerificationModal('${escapeHtml(owner.id || item.ownerId || "")}', 'VERIFIED')" ${owner.id || item.ownerId ? "" : "disabled"}>Verify seller</button>
          <button onclick="openSellerVerificationModal('${escapeHtml(owner.id || item.ownerId || "")}', 'PENDING')" ${owner.id || item.ownerId ? "" : "disabled"}>Pending</button>
          <button onclick="openSellerVerificationModal('${escapeHtml(owner.id || item.ownerId || "")}', 'UNVERIFIED')" ${owner.id || item.ownerId ? "" : "disabled"}>Unverify</button>
          <button onclick="openSellerVerificationModal('${escapeHtml(owner.id || item.ownerId || "")}', 'SUSPENDED')" ${owner.id || item.ownerId ? "" : "disabled"}>Suspend</button>
        </div>
      </td>
      <td>
        ${escapeHtml(item.typeLabel || item.type)}
        <small>${escapeHtml(item.materialKey || item.marketKey || "key yo‘q")}</small>
      </td>
      <td>
        ${money(item.price)} / ${escapeHtml(item.unit)}
        <small>${escapeHtml(item.city)} · stock ${Number(item.stock || 0).toLocaleString("uz-UZ")}</small>
      </td>
      <td>
        <span class="adminRisk ${adminRiskClass(item.riskLevel)}">${escapeHtml(item.riskLevel || "low")} · ${Number(item.riskScore || 0)}</span>
        <span class="status ${adminStatusClass(item.status)}">${escapeHtml(item.status)}</span>
        <small>Action: ${escapeHtml(adminRecommendationLabel(item.recommendedModerationAction || ""))}</small>
        <div class="adminFlagList">
          ${flags.length ? flags.map(flag => `<span class="${(item.criticalFlags || []).includes(flag) ? "critical" : ""}">${escapeHtml(adminFlagLabel(flag))}</span>`).join("") : `<span class="muted">flag yo‘q</span>`}
        </div>
      </td>
      <td>
        <div class="adminActions">
          <button class="ord" onclick="openAdminModerationModal('${id}', 'VERIFIED')">Tasdiqlash</button>
          <button class="ord danger" onclick="openAdminModerationModal('${id}', 'REJECTED')">Rad etish</button>
          <button class="ord ghostAction" onclick="openAdminModerationModal('${id}', 'ARCHIVED')">Arxiv</button>
          <button class="ord ghostAction" onclick="openAdminAuditLog('${id}')">Audit log</button>
        </div>
      </td>
    </tr>
  `;
}

function adminStatusClass(status) {
  if (status === "Verified") return "ok";
  if (status === "Rejected" || status === "Archived") return "bad";
  return "warn";
}

async function moderateListing(id, status) {
  openAdminModerationModal(id, status);
}

function adminRiskClass(riskLevel = "low") {
  if (riskLevel === "high") return "high";
  if (riskLevel === "medium") return "medium";
  return "low";
}

function adminVerificationClass(status = "UNVERIFIED") {
  if (status === "VERIFIED") return "verified";
  if (status === "SUSPENDED") return "suspended";
  if (status === "PENDING") return "pending";
  return "unverified";
}

function adminFlagLabel(flag = "") {
  return {
    owner_missing: "Owner yo‘q",
    phone_incomplete: "Telefon chala",
    phone_owner_mismatch: "Telefon owner bilan mos emas",
    seller_unverified: "Seller verified emas",
    seller_suspended: "Seller suspended",
    material_key_missing: "Material key yo‘q",
    market_key_missing: "Market key yo‘q",
    price_invalid: "Narx noto‘g‘ri",
    price_extreme_high: "Narx juda yuqori",
    price_extreme_low: "Narx juda past",
    unit_material_mismatch: "Unit materialga mos emas",
    equipment_unit_unusual: "Texnika unit g‘alati",
    service_unit_unusual: "Xizmat unit g‘alati",
    region_missing: "Region yo‘q",
    note_too_short: "Izoh juda qisqa",
    stock_invalid: "Stock noto‘g‘ri",
    stock_empty: "Stock 0",
    verified_with_missing_data: "Verified, lekin data yetishmaydi"
  }[flag] || flag;
}

function adminRecommendationLabel(value = "") {
  return {
    approve: "Approve mumkin",
    manual_review: "Qo‘lda tekshirish",
    verify_seller_first: "Avval sellerni verify qiling",
    reject_or_fix: "Reject yoki listingni tuzatish",
    archive: "Archive tavsiya"
  }[value] || value || "-";
}

function adminActionLabel(status = "") {
  return {
    VERIFIED: "Tasdiqlash",
    REJECTED: "Rad etish",
    ARCHIVED: "Arxivlash",
    MODERATION: "Moderationga qaytarish",
    SELLER_VERIFIED: "Seller verified",
    SELLER_SUSPENDED: "Seller suspended",
    SELLER_PENDING: "Seller pending",
    SELLER_UNVERIFIED: "Seller unverified"
  }[status] || status;
}

function toggleAdminListingSelection(id, checked) {
  if (checked && !adminSelectedListingIds.includes(id)) adminSelectedListingIds.push(id);
  if (!checked) adminSelectedListingIds = adminSelectedListingIds.filter(itemId => itemId !== id);
  renderAdminModeration();
}

function toggleAdminAllListings(checked) {
  const statusFilter = inputValue("adminStatusFilter", "all");
  const typeFilter = inputValue("adminTypeFilter", "all");
  const search = inputValue("adminSearchFilter", "").toLowerCase().trim();
  const visibleIds = currentListings
    .filter(item =>
    (statusFilter === "all" || item.status === statusFilter) &&
    (typeFilter === "all" || item.type === typeFilter) &&
      (inputValue("adminRiskFilter", "all") === "all" || item.riskLevel === inputValue("adminRiskFilter", "all")) &&
      (inputValue("adminSellerVerificationFilter", "all") === "all" || (item.owner?.sellerVerificationStatus || "UNVERIFIED") === inputValue("adminSellerVerificationFilter", "all")) &&
      (!search || `${item.business} ${item.title} ${item.phone} ${item.city} ${item.materialKey} ${item.marketKey} ${item.owner?.name || ""}`.toLowerCase().includes(search))
    )
    .map(item => item.id);
  adminSelectedListingIds = checked ? visibleIds : [];
  renderAdminModeration();
}

function clearAdminSelection() {
  adminSelectedListingIds = [];
  renderAdminModeration();
}

function ensureAdminModal() {
  let modal = byId("adminModerationModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "adminModerationModal";
    modal.className = "sellerModal hidden";
    document.body.appendChild(modal);
  }
  return modal;
}

function closeAdminModerationModal() {
  adminModerationAction = null;
  byId("adminModerationModal")?.classList.add("hidden");
}

function openAdminModerationModal(id, status) {
  const item = currentListings.find(listing => listing.id === id);
  if (!item) return;
  adminModerationAction = { type: "single", id, status };
  const modal = ensureAdminModal();
  modal.innerHTML = renderAdminDecisionModal({
    title: adminActionLabel(status),
    subtitle: item.title,
    count: 1,
    flags: item.suspiciousFlags || [],
    actionButton: "Qarorni saqlash",
    submit: "submitAdminModeration()"
  });
  modal.classList.remove("hidden");
  byId("adminDecisionReason")?.focus();
}

function openAdminBulkModeration(status) {
  if (!adminSelectedListingIds.length) {
    showToast("Avval listinglarni tanlang.", false);
    return;
  }
  adminModerationAction = { type: "bulk", ids: [...adminSelectedListingIds], status };
  const selected = currentListings.filter(item => adminSelectedListingIds.includes(item.id));
  const flags = [...new Set(selected.flatMap(item => item.suspiciousFlags || []))];
  const modal = ensureAdminModal();
  modal.innerHTML = renderAdminDecisionModal({
    title: `Bulk ${adminActionLabel(status)}`,
    subtitle: `${selected.length} ta listing`,
    count: selected.length,
    flags,
    actionButton: "Bulk qarorni saqlash",
    submit: "submitAdminModeration()"
  });
  modal.classList.remove("hidden");
  byId("adminDecisionReason")?.focus();
}

function renderAdminDecisionModal({ title, subtitle, count, flags, actionButton, submit }) {
  return `
    <div class="sellerModalBackdrop" onclick="closeAdminModerationModal()"></div>
    <section class="sellerModalPanel adminDecisionPanel">
      <header>
        <div><span>Admin moderation</span><h3>${escapeHtml(title)}</h3></div>
        <button onclick="closeAdminModerationModal()">×</button>
      </header>
      <div class="sellerModalBody">
        <div class="adminDecisionSummary">
          <b>${escapeHtml(subtitle)}</b>
          <span>${count} ta listing uchun audit yoziladi.</span>
        </div>
        <label>Qaror sababi</label>
        <textarea id="adminDecisionReason" placeholder="Masalan: provider telefon raqami tasdiqlandi, narx unit conversionga mos, stock yetarli."></textarea>
        <div class="adminReviewChecklist">
          <label><input type="checkbox" id="adminCheckPhone"> Telefon/aloqa tekshirildi</label>
          <label><input type="checkbox" id="adminCheckUnit"> Unit conversion va material key mos</label>
          <label><input type="checkbox" id="adminCheckStock"> Stock/availability mantiqli</label>
          <label><input type="checkbox" id="adminCheckSeller"> Seller profili ko‘rib chiqildi</label>
          <label><input type="checkbox" id="adminCheckDocs"> Hujjat/sertifikat note’da bor</label>
        </div>
        <div class="adminFlagList large">
          ${flags.length ? flags.map(flag => `<span>${escapeHtml(adminFlagLabel(flag))}</span>`).join("") : `<span class="muted">Suspicious flag yo‘q</span>`}
        </div>
      </div>
      <footer>
        <button class="sellerGhost" onclick="closeAdminModerationModal()">Bekor qilish</button>
        <button class="sellerPrimary" onclick="${submit}">${escapeHtml(actionButton)}</button>
      </footer>
    </section>
  `;
}

async function submitAdminModeration() {
  if (!adminModerationAction) return;
  const reason = inputValue("adminDecisionReason", "").trim();
  if (!reason) {
    showToast("Audit uchun sabab yozing.", false);
    return;
  }
  const action = adminModerationAction;
  const metadata = {
    reviewedBy: currentUser?.name || "Admin",
    reviewedAt: new Date().toISOString(),
    reviewChecklist: {
      phoneChecked: byId("adminCheckPhone")?.checked || false,
      unitChecked: byId("adminCheckUnit")?.checked || false,
      stockChecked: byId("adminCheckStock")?.checked || false,
      sellerChecked: byId("adminCheckSeller")?.checked || false,
      documentsChecked: byId("adminCheckDocs")?.checked || false
    }
  };
  let response;
  if (action.type === "bulk") {
    response = await apiFetch("/api/listings/bulk-status", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: action.ids, status: action.status, reason, metadata })
    });
  } else {
    response = await apiFetch(`/api/listings/${encodeURIComponent(action.id)}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: action.status, reason, metadata })
    });
  }

  const data = await response.json();
  if (data.error) {
    showToast(data.error, false);
    return;
  }

  closeAdminModerationModal();
  adminSelectedListingIds = action.type === "bulk" ? [] : adminSelectedListingIds.filter(id => id !== action.id);
  showToast(action.status === "VERIFIED" ? "Listing tasdiqlandi va narx aktivlashdi." : "Moderation qarori auditga yozildi.");
  adminListingsLoaded = false;
  adminDashboardLoaded = false;
  await loadAdminModeration();
}

function openAdminAuditLog(id) {
  const item = currentListings.find(listing => listing.id === id);
  if (!item) return;
  const audits = item.moderationAudits || [];
  const modal = ensureAdminModal();
  modal.innerHTML = `
    <div class="sellerModalBackdrop" onclick="closeAdminModerationModal()"></div>
    <section class="sellerModalPanel adminDecisionPanel">
      <header>
        <div><span>Audit log</span><h3>${escapeHtml(item.title)}</h3></div>
        <button onclick="closeAdminModerationModal()">×</button>
      </header>
      <div class="sellerModalBody">
        <div class="adminAuditList">
          ${audits.length ? audits.map(audit => `
            <article>
              <b>${escapeHtml(adminActionLabel(audit.action) || audit.action)}</b>
              <span>${escapeHtml(audit.admin?.name || "Admin")} · ${formatDate(audit.createdAt)}</span>
              <p>${escapeHtml(audit.reason || "Sabab yozilmagan")}</p>
              ${renderAdminAuditMetadata(audit.metadata)}
            </article>
          `).join("") : sellerEmpty("Bu listing uchun audit log hali yo‘q.")}
        </div>
      </div>
      <footer><button class="sellerPrimary" onclick="closeAdminModerationModal()">Yopish</button></footer>
    </section>
  `;
  modal.classList.remove("hidden");
}

function renderAdminAuditMetadata(metadata) {
  if (!metadata) return "";
  const flags = Array.isArray(metadata.flags) ? metadata.flags : [];
  const criticalFlags = Array.isArray(metadata.criticalFlags) ? metadata.criticalFlags : [];
  const checklist = metadata.reviewChecklist || metadata.checklist || {};
  const rows = [
    ["Old status", metadata.previousStatus],
    ["Seller status", metadata.sellerVerificationStatus || metadata.sellerStatus],
    ["Reviewer", metadata.reviewedBy],
    ["Bulk", metadata.bulk ? `${metadata.bulkCount || 0} listing` : ""]
  ].filter(([, value]) => value !== undefined && value !== null && value !== "");
  const checklistRows = [
    ["Telefon", checklist.phoneChecked ?? checklist.phoneMentioned],
    ["Unit", checklist.unitChecked],
    ["Stock", checklist.stockChecked],
    ["Seller", checklist.sellerChecked],
    ["Hujjat", checklist.documentsChecked ?? checklist.documentsMentioned]
  ].filter(([, value]) => value !== undefined);
  return `
    <div class="adminAuditMeta">
      ${rows.length ? `<div class="adminAuditMetaGrid">${rows.map(([label, value]) => `<span>${escapeHtml(label)}</span><b>${escapeHtml(String(value))}</b>`).join("")}</div>` : ""}
      ${flags.length ? `<div class="adminFlagList">${flags.map(flag => `<span class="${criticalFlags.includes(flag) ? "critical" : ""}">${escapeHtml(adminFlagLabel(flag))}</span>`).join("")}</div>` : ""}
      ${checklistRows.length ? `
        <div class="adminAuditChecklist">
          ${checklistRows.map(([label, value]) => `<span class="${value ? "ok" : "missing"}">${escapeHtml(label)}: ${value ? "ha" : "yo‘q"}</span>`).join("")}
        </div>
      ` : ""}
    </div>
  `;
}

function openSellerVerificationModal(ownerId, status) {
  if (!ownerId) {
    showToast("Seller userId topilmadi.", false);
    return;
  }
  adminModerationAction = { type: "seller", ownerId, status };
  const listing = currentListings.find(item => item.owner?.id === ownerId || item.ownerId === ownerId);
  const modal = ensureAdminModal();
  modal.innerHTML = `
    <div class="sellerModalBackdrop" onclick="closeAdminModerationModal()"></div>
    <section class="sellerModalPanel adminDecisionPanel">
      <header>
        <div><span>Seller verification</span><h3>${escapeHtml(adminActionLabel(`SELLER_${status}`) || status)}</h3></div>
        <button onclick="closeAdminModerationModal()">×</button>
      </header>
      <div class="sellerModalBody">
        <div class="adminDecisionSummary">
          <b>${escapeHtml(listing?.owner?.name || listing?.business || "Seller")}</b>
          <span>Status: ${escapeHtml(status)}</span>
        </div>
        <label>Verification note</label>
        <textarea id="adminDecisionReason" placeholder="Hujjat, telefon, biznes nomi yoki risk sababi haqida yozing."></textarea>
      </div>
      <footer>
        <button class="sellerGhost" onclick="closeAdminModerationModal()">Bekor qilish</button>
        <button class="sellerPrimary" onclick="submitSellerVerification()">Statusni saqlash</button>
      </footer>
    </section>
  `;
  modal.classList.remove("hidden");
  byId("adminDecisionReason")?.focus();
}

async function submitSellerVerification() {
  if (!adminModerationAction || adminModerationAction.type !== "seller") return;
  const note = inputValue("adminDecisionReason", "").trim();
  if (!note) {
    showToast("Seller verification uchun note yozing.", false);
    return;
  }
  const response = await apiFetch(`/api/admin/sellers/${encodeURIComponent(adminModerationAction.ownerId)}/verification`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status: adminModerationAction.status, note })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Seller status yangilanmadi", false);
    return;
  }
  closeAdminModerationModal();
  showToast("Seller verification statusi auditga yozildi.");
  adminListingsLoaded = false;
  adminDashboardLoaded = false;
  await loadAdminModeration();
}

async function loadMaterialOptions() {
  try {
    const response = await apiFetch("/api/material-options");
    const data = await response.json();
    materialOptions = data.materials || [];
    renderMaterialOptions();
    renderListingUnitOptions();
  } catch (error) {
    materialOptions = [];
  }
}

async function loadMarketKeyOptions() {
  try {
    const response = await apiFetch("/api/market-key-options");
    marketKeyOptions = await response.json();
    renderMarketKeyOptions();
    renderListingUnitOptions();
  } catch (error) {
    marketKeyOptions = { equipment: [], service: [] };
  }
}

function renderMaterialOptions(selectedKey = inputValue("listingMaterialKey", "")) {
  const select = byId("listingMaterialKey");
  if (!select) return;

  select.innerHTML = [
    `<option value="">Material tanlang</option>`,
    ...materialOptions.map(material => `
      <option value="${escapeHtml(material.key)}" ${material.key === selectedKey ? "selected" : ""}>
        ${escapeHtml(materialOptionLabel(material))}
      </option>
    `)
  ].join("");
}

function currentMaterialOption() {
  const key = inputValue("listingMaterialKey", "");
  return materialOptions.find(material => material.key === key) || null;
}

function materialOptionLabel(material = {}) {
  const unit = material.priceUnit || material.unit || "";
  const group = material.scope?.includes("electrical")
    ? "Elektr"
    : material.scope?.includes("plumbing")
      ? "Santexnika"
      : material.scope?.includes("roof")
        ? "Tom"
        : material.scope?.includes("wall")
          ? "Devor"
          : "";
  return `${group ? `${group}: ` : ""}${material.name || material.key}${unit ? ` · ${unit}` : ""}`;
}

function materialTechnicalPlaceholder(material = null) {
  const key = material?.key || "";
  if (key === "electrical_cable") return { label: "Kabel kesimi / markasi", placeholder: "Masalan: VVGng 3x2.5, 3x1.5, 5x6" };
  if (key === "electrical_socket") return { label: "Seriya / komplekt", placeholder: "Masalan: rozetka+kalit, avtomat 16A, Schneider/Legrand" };
  if (key === "electrical_fittings") return { label: "Sarf material turi", placeholder: "Masalan: gofra Ø20, kabel-kanal 25x16, klemmalar" };
  if (key === "plumbing_pipe") return { label: "Quvur turi / diametri", placeholder: "Masalan: PPR Ø25, PVC Ø50, PVC Ø110" };
  if (key === "plumbing_fittings") return { label: "Fitting turi / diametri", placeholder: "Masalan: mufta Ø25, ugolnik, kran, kollektor" };
  return null;
}

function syncListingTechnicalSpec(material = currentMaterialOption()) {
  const wrap = byId("listingTechnicalWrap");
  const input = byId("listingTechnicalSpec");
  const label = byId("listingTechnicalLabel");
  const spec = materialTechnicalPlaceholder(material);
  if (!wrap) return;
  wrap.classList.toggle("hidden", !spec);
  if (label && spec) label.textContent = spec.label;
  if (input && spec) input.placeholder = spec.placeholder;
  if (input && !spec) input.value = "";
}

function renderMarketKeyOptions(selectedKey = inputValue("listingMarketKey", "")) {
  const select = byId("listingMarketKey");
  if (!select) return;

  const type = inputValue("listingType");
  const options = marketKeyOptions[type] || [];
  select.innerHTML = [
    `<option value="">Kategoriya tanlang</option>`,
    ...options.map(option => `
      <option value="${escapeHtml(option.key)}" ${option.key === selectedKey ? "selected" : ""}>
        ${escapeHtml(option.label)} · ${escapeHtml(option.unit)}
      </option>
    `)
  ].join("");
}

function currentMarketKeyOption() {
  const type = inputValue("listingType");
  const key = inputValue("listingMarketKey", "");
  return (marketKeyOptions[type] || []).find(option => option.key === key) || null;
}

function handleListingTypeChange() {
  const type = inputValue("listingType");
  const isMaterial = type === "material";
  byId("listingMaterialKeyWrap")?.classList.toggle("hidden", !isMaterial);
  byId("listingMarketKeyWrap")?.classList.toggle("hidden", isMaterial);
  if (!isMaterial && byId("listingMaterialKey")) byId("listingMaterialKey").value = "";
  if (isMaterial && byId("listingMarketKey")) byId("listingMarketKey").value = "";
  renderMarketKeyOptions();
  renderListingUnitOptions();
  syncListingTechnicalSpec(isMaterial ? currentMaterialOption() : null);
}

function handleListingMaterialChange() {
  const material = currentMaterialOption();
  syncListingTechnicalSpec(material);
  if (!material) return;

  const title = byId("listingTitle");
  if (title && !title.value.trim()) title.value = material.name;
  renderListingUnitOptions();
}

function handleListingMarketKeyChange() {
  const option = currentMarketKeyOption();
  if (!option) return;

  const title = byId("listingTitle");
  if (title && !title.value.trim()) title.value = option.label;
  renderListingUnitOptions();
}

function renderListingUnitOptions(selectedUnit = inputValue("listingUnit", "")) {
  const select = byId("listingUnit");
  if (!select) return;

  const type = inputValue("listingType");
  let options = [];
  if (type === "material") {
    const material = currentMaterialOption();
    options = material?.allowedPriceUnits?.length
      ? material.allowedPriceUnits
      : material?.priceUnit
        ? [{ unit: material.priceUnit, label: material.priceUnit }]
        : [];
  } else {
    const option = currentMarketKeyOption();
    options = option?.unit ? [{ unit: option.unit, label: option.unit }] : [];
  }

  const nextUnit = selectedUnit && options.some(item => item.unit === selectedUnit)
    ? selectedUnit
    : options[0]?.unit || "";
  select.innerHTML = options.length
    ? options.map(item => `<option value="${escapeHtml(item.unit)}" ${item.unit === nextUnit ? "selected" : ""}>${escapeHtml(item.label || item.unit)}</option>`).join("")
    : `<option value="">Avval kategoriya tanlang</option>`;
}

async function loadOrders() {
  if (!currentUser) return;

  try {
    const response = await apiFetch("/api/orders");
    const data = await response.json();
    currentOrders = data.orders || [];
    renderProviderOrders();
  } catch (error) {
    currentOrders = [];
    renderProviderOrders();
  }
}

function renderProviderOrders() {
  const box = byId("providerOrders");
  const count = byId("orderCount");
  if (!box || !count) return;

  const ownListings = currentListings.filter(isOwnListing);
  const ownListingIds = new Set(ownListings.map(item => item.id));
  const providerOrders = currentOrders.filter(order =>
    order.providerPhone === currentUser?.phone ||
    order.phone === currentUser?.phone ||
    ownListingIds.has(order.listingId)
  );

  count.textContent = providerOrders.length;
  count.className = `status ${providerOrders.length ? "warn" : "ok"}`;

  if (!providerOrders.length) {
    box.innerHTML = "<p>Hali buyurtma yo‘q.</p>";
    return;
  }

  box.innerHTML = providerOrders.map(order => `
    <div class="itemCard orderNotice">
      <h3>${escapeHtml(order.item)}</h3>
      <p><b>Mijoz:</b> ${escapeHtml(order.user?.name || "Noma’lum")} · ${escapeHtml(order.user?.phone || "telefon yo‘q")}</p>
      <p><b>Miqdor:</b> ${escapeHtml(order.qty || "loyiha bo‘yicha")}</p>
      <p><b>Summa:</b> ${money(order.price || 0)}</p>
      <span class="status warn">${escapeHtml(order.status || "Qabul qilindi")}</span>
      <p>${new Date(order.createdAt).toLocaleString("uz-UZ")}</p>
    </div>
  `).join("");
}

async function loadSellerDashboard() {
  if (!currentUser || currentUser.role !== "provider") return;
  const root = byId("sellerDashboardRoot");
  if (root && !sellerDashboard) root.innerHTML = `<div class="sellerState">Seller dashboard yuklanmoqda...</div>`;

  try {
    const response = await apiFetch("/api/seller/dashboard");
    const data = await response.json();
    if (data.error) {
      if (root) root.innerHTML = `<div class="sellerState bad">${escapeHtml(data.error)}</div>`;
      return;
    }
    sellerDashboard = data;
    renderSellerDashboard();
  } catch (error) {
    if (root) root.innerHTML = `<div class="sellerState bad">Seller dashboard backenddan kelmadi.</div>`;
  }
}

function renderSellerDashboard() {
  const root = byId("sellerDashboardRoot");
  if (!root || !sellerDashboard) return;

  updateTopNavigationTitle("provider-home");

  root.innerHTML = `
    <main class="sellerMain">
      ${renderSellerDashboardTab()}
    </main>
  `;
}

function openSellerDashboardTab(tab) {
  sellerDashboardTab = tab || "dashboard";
  closeSidebarMenu();
  if (!byId("page-provider-home")?.classList.contains("active")) {
    openPage("provider-home");
    return;
  }
  renderSellerDashboard();
  updateSidebarActive("provider-home");
  updateTopNavigationTitle("provider-home");
}

function renderSellerDashboardTab() {
  const stats = sellerDashboard.stats || {};
  const ordersByStatus = sellerDashboard.ordersByStatus || [];
  const topProducts = sellerDashboard.topProducts || [];
  const priceMonitoring = sellerDashboard.priceMonitoring || [];
  const analytics = sellerDashboard.analytics || {};
  const leads = sellerDashboard.leads || [];
  const messages = sellerDashboard.messages || [];
  const ownListings = currentListings.filter(isOwnListing);
  const lowStockListings = ownListings.filter(item => Number(item.stock || 0) <= 10);

  if (sellerDashboardTab === "products") {
    const productView = sellerFilteredListings(ownListings);
    return `<div class="sellerContent single"><section class="sellerLeft">
      <div class="sellerCard">
        <div class="sellerSectionTitle"><h3>Mahsulotlar va xizmatlar</h3><button onclick="openSellerListingModal()">+ Yangi e’lon</button></div>
        ${renderSellerProductToolbar()}
        ${ownListings.length ? `
          <div class="sellerProductGrid">${productView.items.length ? productView.items.map(item => renderSellerListingCard(item)).join("") : sellerEmpty("Filter bo‘yicha listing topilmadi.")}</div>
          ${renderSellerPagination(productView)}
        ` : sellerEmpty("Hali listing yo‘q. + Yangi e’lon orqali real provider listing yarating.")}
      </div>
    </section></div>`;
  }

  if (sellerDashboardTab === "leads") {
    return `<div class="sellerContent single"><section class="sellerLeft"><div class="sellerCard">
      <div class="sellerSectionTitle"><h3>AI leadlar</h3></div>
      ${leads.length ? leads.map(renderSellerLead).join("") : sellerEmpty("Hozircha sizga mos real lead yo‘q. Leadlar DB’dan keladi.")}
    </div></section></div>`;
  }

  if (sellerDashboardTab === "orders") {
    const filteredGroups = filterSellerOrderGroups(ordersByStatus);
    return `<div class="sellerContent single"><section class="sellerLeft"><div class="sellerCard">
      <div class="sellerSectionTitle"><h3>Buyurtmalar holati</h3></div>
      ${renderSellerOrderToolbar()}
      <div class="sellerKanban">${filteredGroups.length ? filteredGroups.map(group => renderSellerOrderColumn(group)).join("") : sellerEmpty("Buyurtma yo‘q.")}</div>
    </div></section></div>`;
  }

  if (sellerDashboardTab === "prices") {
    return `<div class="sellerContent single"><section class="sellerLeft"><div class="sellerCard">
      <div class="sellerSectionTitle"><h3>Bozor narxi monitoringi</h3></div>
      ${priceMonitoring.length ? priceMonitoring.map(renderPriceMonitor).join("") : sellerEmpty("Verified material listinglar asosida narx monitoringi hali shakllanmadi.")}
    </div></section></div>`;
  }

  if (sellerDashboardTab === "warehouse") {
    return `<div class="sellerContent single"><section class="sellerLeft"><div class="sellerCard">
      <div class="sellerSectionTitle"><h3>Ombor</h3><button onclick="openSellerDashboardTab('products')">Mahsulotlarni ko‘rish</button></div>
      ${ownListings.length ? sellerWarehouseTable(ownListings) : sellerEmpty("Ombor uchun listinglar yo‘q.")}
      ${lowStockListings.length ? `<div class="sellerNotice">Kam qolgan: ${lowStockListings.map(item => escapeHtml(item.title)).join(", ")}</div>` : ""}
    </div></section></div>`;
  }

  if (sellerDashboardTab === "statistics") {
    return `<div class="sellerContent single"><section class="sellerLeft">
      <div class="sellerStats">
        ${sellerStat("Konversiya", `${stats.conversionRate || 0}%`, "COMPLETED / barcha order")}
        ${sellerStat("Qabul darajasi", `${stats.acceptanceRate || 0}%`, "ACCEPTED + COMPLETED")}
        ${sellerStat("Ombor qiymati", money(stats.inventoryValue || 0), "Listing stock * price")}
        ${sellerStat("Revenue", money(stats.totalRevenue || 0), "Completed orders")}
      </div>
      ${renderSellerAdvancedAnalytics(analytics)}
    </section></div>`;
  }

  if (sellerDashboardTab === "messages") {
    return `<div class="sellerContent single"><section class="sellerLeft"><div class="sellerCard">
      <div class="sellerSectionTitle"><h3>Xabarlar</h3></div>
      ${renderSellerInbox(messages)}
    </div></section></div>`;
  }

  if (sellerDashboardTab === "profile") {
    const user = sellerDashboard.user || currentUser || {};
    return `<div class="sellerContent single"><section class="sellerLeft"><div class="sellerCard sellerProfile">
      <div class="sellerSectionTitle"><h3>Profil</h3><button onclick="openPage('settings')">Sozlash</button></div>
      <p><b>Kompaniya:</b> ${escapeHtml(user.name || "Provider")}</p>
      <p><b>Hudud:</b> ${escapeHtml(user.city || "Hudud yo‘q")}</p>
      <p><b>Telefon:</b> ${escapeHtml(user.phone || "Telefon yo‘q")}</p>
      <p><b>Status:</b> ${Number(stats.activeListings || 0)} verified listing</p>
    </div></section></div>`;
  }

  return `<div class="sellerContent">
    <section class="sellerLeft">
      <div class="sellerStats">
        ${sellerStat("Bugungi buyurtmalar", stats.todayOrders || 0, "DB orderlari")}
        ${sellerStat("Yangi so‘rovlar", stats.newRequests || 0, "CREATED status")}
        ${sellerStat("Umumiy daromad", money(stats.totalRevenue || 0), "COMPLETED orderlar")}
        ${sellerStat("Kam qolgan mahsulotlar", stats.lowStock || 0, "Stock <= 10")}
      </div>
      <div class="sellerCard">
        <div class="sellerSectionTitle"><h3>Eng ko‘p sotilayotgan materiallar</h3><button onclick="openSellerDashboardTab('products')">Barchasi</button></div>
        ${topProducts.length ? sellerProductsTable(topProducts) : sellerEmpty("Hali sotuv/order yo‘q.")}
      </div>
      <div class="sellerGrid2">
        <div class="sellerCard"><div class="sellerSectionTitle"><h3>AI leadlar</h3><button onclick="openSellerDashboardTab('leads')">Barchasi</button></div>${leads.length ? leads.slice(0, 2).map(renderSellerLead).join("") : sellerEmpty("Hozircha sizga mos real lead yo‘q.")}</div>
        <div class="sellerCard"><div class="sellerSectionTitle"><h3>Bozor narxi monitoringi</h3><button onclick="openSellerDashboardTab('prices')">Barchasi</button></div>${priceMonitoring.length ? priceMonitoring.slice(0, 2).map(renderPriceMonitor).join("") : sellerEmpty("Verified material listinglar asosida monitoring hali yo‘q.")}</div>
      </div>
      <div class="sellerCard">
        <div class="sellerSectionTitle"><h3>Buyurtmalar holati</h3><button onclick="openSellerDashboardTab('orders')">Boshqarish</button></div>
        <div class="sellerKanban">${ordersByStatus.map(group => renderSellerOrderColumn(group)).join("")}</div>
      </div>
    </section>
    <aside class="sellerRight">
      <div class="sellerCard"><div class="sellerSectionTitle"><h3>Tezkor chatlar</h3><button onclick="openSellerDashboardTab('messages')">Barchasi</button></div>${messages.length ? messages.slice(0, 3).map(renderSellerMessage).join("") : sellerEmpty("Hozircha real chat yo‘q.")}</div>
      <button class="sellerPrimary" onclick="openSellerDashboardTab('products')">+ Mahsulot qo‘shish</button>
    </aside>
  </div>`;
}

function sellerStat(label, value, note) {
  return `
    <div class="sellerStat">
      <small>${escapeHtml(label)}</small>
      <b>${escapeHtml(value)}</b>
      <span>${escapeHtml(note)}</span>
    </div>
  `;
}

function sellerProductsTable(items) {
  return `
    <table class="sellerTable">
      <thead><tr><th>Mahsulot</th><th>Sotilgan</th><th>Daromad</th></tr></thead>
      <tbody>
        ${items.map(item => `
          <tr>
            <td><b>${escapeHtml(item.title)}</b></td>
            <td>${escapeHtml(item.soldText || "Hali sotuv yo‘q")}</td>
            <td>${money(item.revenue || 0)}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function renderSellerListingCard(item) {
  const safeId = escapeHtml(item.id);
  const stock = Number(item.stock || 0);
  const status = item.status || "Moderation";
  return `
    <div class="sellerProductCard">
      <div>
        <b>${escapeHtml(item.title || "Listing")}</b>
        <span>${escapeHtml(item.type || "material")} · ${escapeHtml(status)} · ${escapeHtml(item.city || "")}</span>
      </div>
      <p>${money(item.price)} / ${escapeHtml(item.unit || "-")}</p>
      <small>Ombor: ${stock.toLocaleString("uz-UZ")} ${escapeHtml(item.unit || "")}</small>
      <div class="stockEditor compact">
        <input id="sellerStock-${safeId}" type="number" min="0" value="${escapeHtml(stock)}">
        <button onclick="updateSellerListingStock('${safeId}')">Saqlash</button>
      </div>
      <div class="sellerOrderActions">
        <button onclick="openSellerListingModal('${safeId}')">Tahrirlash</button>
        <button class="danger" onclick="deleteListing('${safeId}')">O‘chirish</button>
      </div>
    </div>
  `;
}

function sellerFilteredListings(listings) {
  const search = sellerProductFilters.search.trim().toLowerCase();
  const filtered = listings.filter(item => {
    const haystack = [item.title, item.business, item.city, item.materialKey, item.marketKey, item.type, item.status].join(" ").toLowerCase();
    const typeOk = sellerProductFilters.type === "all" || item.type === sellerProductFilters.type;
    const statusOk = sellerProductFilters.status === "all" || String(item.status || "").toLowerCase() === sellerProductFilters.status.toLowerCase();
    return typeOk && statusOk && (!search || haystack.includes(search));
  }).sort((a, b) => {
    if (sellerProductFilters.sort === "priceAsc") return Number(a.price || 0) - Number(b.price || 0);
    if (sellerProductFilters.sort === "priceDesc") return Number(b.price || 0) - Number(a.price || 0);
    if (sellerProductFilters.sort === "stockAsc") return Number(a.stock || 0) - Number(b.stock || 0);
    if (sellerProductFilters.sort === "stockDesc") return Number(b.stock || 0) - Number(a.stock || 0);
    return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
  });
  const pageSize = Number(sellerProductFilters.pageSize) || 6;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  sellerProductFilters.page = Math.min(Math.max(1, Number(sellerProductFilters.page) || 1), pages);
  const start = (sellerProductFilters.page - 1) * pageSize;
  return { total: filtered.length, pages, page: sellerProductFilters.page, pageSize, items: filtered.slice(start, start + pageSize) };
}

function renderSellerProductToolbar() {
  return `
    <div class="sellerToolbar">
      <input value="${escapeHtml(sellerProductFilters.search)}" placeholder="Qidirish: sement, ekskavator..." oninput="setSellerProductFilter('search', this.value)">
      <select onchange="setSellerProductFilter('type', this.value)">
        ${sellerSelectOption("all", "Barcha turlar", sellerProductFilters.type)}
        ${sellerSelectOption("material", "Material", sellerProductFilters.type)}
        ${sellerSelectOption("equipment", "Texnika", sellerProductFilters.type)}
        ${sellerSelectOption("service", "Usta / xizmat", sellerProductFilters.type)}
      </select>
      <select onchange="setSellerProductFilter('status', this.value)">
        ${sellerSelectOption("all", "Barcha status", sellerProductFilters.status)}
        ${sellerSelectOption("Moderation", "Moderation", sellerProductFilters.status)}
        ${sellerSelectOption("Verified", "Verified", sellerProductFilters.status)}
        ${sellerSelectOption("Rejected", "Rejected", sellerProductFilters.status)}
      </select>
      <select onchange="setSellerProductFilter('sort', this.value)">
        ${sellerSelectOption("updated", "Oxirgi yangilangan", sellerProductFilters.sort)}
        ${sellerSelectOption("priceAsc", "Narx: arzon", sellerProductFilters.sort)}
        ${sellerSelectOption("priceDesc", "Narx: qimmat", sellerProductFilters.sort)}
        ${sellerSelectOption("stockAsc", "Stock: kam", sellerProductFilters.sort)}
        ${sellerSelectOption("stockDesc", "Stock: ko‘p", sellerProductFilters.sort)}
      </select>
    </div>
  `;
}

function renderSellerPagination(view) {
  return `<div class="sellerPagination">
    <span>${view.total} ta listing · ${view.page}/${view.pages}</span>
    <div>
      <button ${view.page <= 1 ? "disabled" : ""} onclick="setSellerProductPage(${view.page - 1})">Oldingi</button>
      <button ${view.page >= view.pages ? "disabled" : ""} onclick="setSellerProductPage(${view.page + 1})">Keyingi</button>
    </div>
  </div>`;
}

function sellerSelectOption(value, label, selected) {
  return `<option value="${escapeHtml(value)}" ${String(value) === String(selected) ? "selected" : ""}>${escapeHtml(label)}</option>`;
}

function setSellerProductFilter(key, value) {
  sellerProductFilters = { ...sellerProductFilters, [key]: value, page: 1 };
  renderSellerDashboard();
}

function setSellerProductPage(page) {
  sellerProductFilters.page = page;
  renderSellerDashboard();
}

function renderSellerOrderToolbar() {
  const statuses = ["all", "CREATED", "ACCEPTED", "COMPLETED", "CANCELLED"];
  return `<div class="sellerToolbar compact">
    <select onchange="setSellerOrderFilter(this.value)">
      ${statuses.map(status => sellerSelectOption(status, status === "all" ? "Barcha statuslar" : status, sellerOrderFilter)).join("")}
    </select>
  </div>`;
}

function setSellerOrderFilter(status) {
  sellerOrderFilter = status || "all";
  renderSellerDashboard();
}

function filterSellerOrderGroups(groups) {
  if (sellerOrderFilter === "all") return groups;
  return groups
    .map(group => ({ ...group, orders: (group.orders || []).filter(order => order.status === sellerOrderFilter) }))
    .filter(group => group.orders.length);
}

function sellerWarehouseTable(items) {
  return `
    <table class="sellerTable">
      <thead><tr><th>Mahsulot</th><th>Stock</th><th>Narx</th><th>Status</th></tr></thead>
      <tbody>
        ${items.map(item => {
          const stock = Number(item.stock || 0);
          const stockStatus = stock <= 0 ? "Tugagan" : stock <= 10 ? "Kam qolgan" : "Yetarli";
          return `<tr>
            <td><b>${escapeHtml(item.title || "-")}</b><br><small>${escapeHtml(item.type || "")}</small></td>
            <td>${stock.toLocaleString("uz-UZ")} ${escapeHtml(item.unit || "")}</td>
            <td>${money(item.price)}</td>
            <td><span class="status ${stock <= 0 ? "bad" : stock <= 10 ? "warn" : "ok"}">${stockStatus}</span></td>
          </tr>`;
        }).join("")}
      </tbody>
    </table>
  `;
}

async function updateSellerListingStock(id) {
  const stock = inputNumber(`sellerStock-${id}`, 0);
  const response = await apiFetch(`/api/listings/${encodeURIComponent(id)}/stock`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stock })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Stock yangilashda xatolik", false);
    return;
  }
  currentListings = currentListings.map(item => item.id === id ? data.listing : item);
  sellerDashboard = null;
  await loadSellerDashboard();
  showToast("Ombor yangilandi.");
}

function renderPriceMonitor(item) {
  const average = item.marketAverage === null || item.marketAverage === undefined ? "Verified bozor narxi yo‘q" : money(item.marketAverage);
  const range = item.competitorRange ? `${money(item.competitorRange.min)} - ${money(item.competitorRange.max)}` : "Ma’lumot yo‘q";
  return `
    <div class="sellerPriceItem">
      <b>${escapeHtml(item.title)}</b>
      <span>Sizning narx: ${money(item.sellerPrice)} / ${escapeHtml(item.unit)}</span>
      <span>Canonical: ${money(item.canonicalSellerPrice)} / ${escapeHtml(item.canonicalUnit || item.unit)}</span>
      <span>Bozor o‘rtacha: ${average} / ${escapeHtml(item.canonicalUnit || item.unit)}</span>
      <span>Raqobatchilar: ${range}</span>
      <p>${escapeHtml(item.advice)}</p>
    </div>
  `;
}

function renderSellerAnalytics(analytics) {
  const mix = analytics.listingMix || {};
  const stock = analytics.stockHealth || {};
  const days = analytics.last7Days || [];
  const maxRevenue = Math.max(...days.map(day => day.revenue || 0), 1);
  return `
    <div class="sellerAnalyticsGrid">
      <div><small>Listing mix</small><b>M:${mix.material || 0} · T:${mix.equipment || 0} · X:${mix.service || 0}</b><span>Verified ${mix.verified || 0}, moderation ${mix.moderation || 0}</span></div>
      <div><small>Stock health</small><b>${stock.healthy || 0} healthy</b><span>${stock.low || 0} low, ${stock.empty || 0} empty</span></div>
      <div class="sellerTrend"><small>7 kunlik revenue</small>${days.map(day => `<span title="${escapeHtml(day.date)}"><i style="height:${Math.max(6, Math.round((day.revenue || 0) / maxRevenue * 54))}px"></i></span>`).join("")}</div>
    </div>
  `;
}

function renderSellerAdvancedAnalytics(analytics = {}) {
  return `
    <div class="sellerAnalyticsPro">
      <div class="sellerCard">
        <div class="sellerSectionTitle"><h3>Revenue trend</h3></div>
        ${renderSellerAnalytics(analytics)}
      </div>
      <div class="sellerGrid2">
        <div class="sellerCard">
          <div class="sellerSectionTitle"><h3>Conversion funnel</h3></div>
          ${renderSellerFunnel(analytics.conversionFunnel || [])}
        </div>
        <div class="sellerCard">
          <div class="sellerSectionTitle"><h3>Repeat customers</h3></div>
          ${renderRepeatCustomers(analytics.repeatCustomers || {})}
        </div>
      </div>
      <div class="sellerGrid2">
        <div class="sellerCard">
          <div class="sellerSectionTitle"><h3>Lead source</h3></div>
          ${renderDistributionBars(analytics.leadSources || [], "Lead source hali yo‘q.")}
        </div>
        <div class="sellerCard">
          <div class="sellerSectionTitle"><h3>Region heatmap</h3></div>
          ${renderRegionHeatmap(analytics.regionHeatmap || [])}
        </div>
      </div>
      <div class="sellerCard">
        <div class="sellerSectionTitle"><h3>Product-level profit</h3><button title="Purchase cost schema qo‘shilganda aniq profit bo‘ladi">Estimated</button></div>
        ${renderProductProfitTable(analytics.productProfit || [])}
      </div>
    </div>
  `;
}

function renderSellerFunnel(items) {
  if (!items.length) return sellerEmpty("Funnel uchun lead/order data hali yo‘q.");
  const max = Math.max(...items.map(item => item.count || 0), 1);
  return `<div class="sellerFunnel">${items.map((item, index) => `
    <div class="sellerFunnelStep">
      <div><b>${escapeHtml(item.count || 0)}</b><span>${escapeHtml(item.label || item.key)}</span></div>
      <i><em style="width:${Math.max(5, Math.round((item.count || 0) / max * 100))}%"></em></i>
      ${index < items.length - 1 ? `<small>${funnelDrop(items[index], items[index + 1])}</small>` : ""}
    </div>
  `).join("")}</div>`;
}

function funnelDrop(current, next) {
  const currentCount = Number(current?.count || 0);
  const nextCount = Number(next?.count || 0);
  if (!currentCount) return "0% next";
  return `${Math.round((nextCount / currentCount) * 100)}% next`;
}

function renderRepeatCustomers(data) {
  const rate = Number(data.repeatRate || 0);
  return `<div class="sellerRepeat">
    <div class="sellerDonut" style="--value:${Math.min(100, Math.max(0, rate))}"><b>${rate}%</b></div>
    <div>
      <p><b>${escapeHtml(data.repeatCustomers || 0)}</b> qayta mijoz</p>
      <p><b>${escapeHtml(data.totalCustomers || 0)}</b> jami mijoz</p>
      <p><b>${money(data.averageOrderValue || 0)}</b> average order value</p>
    </div>
  </div>`;
}

function renderDistributionBars(items, emptyText) {
  if (!items.length) return sellerEmpty(emptyText);
  const max = Math.max(...items.map(item => item.count || 0), 1);
  return `<div class="sellerBars">${items.map(item => `
    <div>
      <span>${escapeHtml(item.label || item.key)}</span>
      <b>${escapeHtml(item.count || 0)}</b>
      <i><em style="width:${Math.max(4, Math.round((item.count || 0) / max * 100))}%"></em></i>
    </div>
  `).join("")}</div>`;
}

function renderRegionHeatmap(items) {
  if (!items.length) return sellerEmpty("Region bo‘yicha order/revenue hali yo‘q.");
  const maxRevenue = Math.max(...items.map(item => item.revenue || 0), 1);
  return `<div class="sellerRegionGrid">${items.map(item => `
    <div style="--heat:${Math.max(.12, (item.revenue || 0) / maxRevenue)}">
      <b>${escapeHtml(item.region)}</b>
      <span>${escapeHtml(item.orders || 0)} order</span>
      <small>${money(item.revenue || 0)}</small>
    </div>
  `).join("")}</div>`;
}

function renderProductProfitTable(items) {
  if (!items.length) return sellerEmpty("Profit table uchun completed/order data hali yo‘q.");
  return `<table class="sellerTable">
    <thead><tr><th>Mahsulot</th><th>Order</th><th>Revenue</th><th>Estimated cost</th><th>Estimated profit</th><th>Margin</th></tr></thead>
    <tbody>${items.map(item => `<tr>
      <td><b>${escapeHtml(item.title)}</b><br><small>${escapeHtml(item.profitSource || "estimated")}</small></td>
      <td>${escapeHtml(item.orders || 0)}</td>
      <td>${money(item.revenue || 0)}</td>
      <td>${money(item.estimatedCost || 0)}</td>
      <td><b>${money(item.estimatedProfit || 0)}</b></td>
      <td>${escapeHtml(item.marginPercent || 0)}%</td>
    </tr>`).join("")}</tbody>
  </table>`;
}

function renderSellerOrderColumn(group) {
  const orders = group.orders || [];
  return `
    <div class="sellerColumn">
      <h4>${escapeHtml(group.label)} (${orders.length})</h4>
      ${orders.length ? orders.map(order => `
        <div class="sellerOrder">
          <b>#${escapeHtml(order.id.slice(-6))}</b>
          <span>${escapeHtml(order.item)}</span>
          <small>${escapeHtml(order.qty || "loyiha bo‘yicha")} · ${escapeHtml(order.customer?.city || "hudud yo‘q")}</small>
          ${renderOrderAgreementPanel(order, "seller")}
          <div class="sellerOrderActions">
            ${order.status === "CREATED" ? `<button onclick="updateSellerOrderStatus('${escapeHtml(order.id)}','ACCEPTED')">Qabul</button>` : ""}
            ${["CREATED", "ACCEPTED"].includes(order.status) ? `<button onclick="updateSellerOrderStatus('${escapeHtml(order.id)}','COMPLETED')">Yakunla</button>` : ""}
            ${["CREATED", "ACCEPTED"].includes(order.status) ? `<button class="danger" onclick="updateSellerOrderStatus('${escapeHtml(order.id)}','CANCELLED')">Bekor</button>` : ""}
          </div>
        </div>
      `).join("") : `<p>Yo‘q</p>`}
    </div>
  `;
}

async function updateSellerOrderStatus(id, status) {
  const response = await apiFetch(`/api/orders/${encodeURIComponent(id)}/status`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ status })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Order status yangilashda xatolik", false);
    return;
  }
  sellerDashboard = null;
  await loadSellerDashboard();
  await loadOrders();
  showToast("Buyurtma statusi yangilandi.");
}

function renderSellerLead(lead) {
  return `
    <div class="sellerLead">
      <b>${escapeHtml(lead.title || lead.customerName || "Lead")}</b>
      <p>${escapeHtml(lead.description || "Backend lead ma’lumoti")}</p>
      <small>${escapeHtml(lead.region || "")} ${lead.matchScore ? `· ${escapeHtml(lead.matchScore)}% moslik` : ""}</small>
      <div class="sellerOrderActions">
        <button onclick="sendLeadOffer('${escapeHtml(lead.id)}')">Taklif yuborish</button>
        <button onclick="openLeadConversation('${escapeHtml(lead.id)}')">Chat</button>
      </div>
    </div>
  `;
}

function renderSellerMessage(message) {
  const unread = message.lastMessage && !message.lastMessage.readAt && message.lastMessage.senderId !== currentUser?.id;
  return `
    <div class="sellerMessage ${activeSellerConversationId === message.id ? "active" : ""}" onclick="openSellerConversation('${escapeHtml(message.id)}')">
      <b>${escapeHtml(message.buyer?.name || message.provider?.name || "Mijoz")}</b>
      <span>${escapeHtml(message.lastMessage?.body || message.text || "Chat ochilgan")}</span>
      <small>${escapeHtml(message.lead?.title || message.listing?.title || "")}</small>
      ${unread ? `<em>Yangi</em>` : ""}
    </div>
  `;
}

function renderSellerInbox(conversations = []) {
  if (!conversations.length) return sellerEmpty("Hozircha real chat yo‘q. Mijoz lead/order orqali yozsa shu yerda chiqadi.");
  if (!activeSellerConversationId) activeSellerConversationId = conversations[0]?.id || null;
  const activeSummary = conversations.find(item => item.id === activeSellerConversationId) || conversations[0];
  return `
    <div class="sellerInbox">
      <aside class="sellerInboxList">
        ${conversations.map(renderSellerMessage).join("")}
      </aside>
      <section class="sellerThread">
        ${sellerConversationDetail?.id === activeSummary?.id ? renderSellerThread(sellerConversationDetail) : renderSellerThreadShell(activeSummary)}
      </section>
    </div>
  `;
}

function renderSellerThreadShell(summary) {
  if (!summary) return sellerEmpty("Chat tanlanmagan.");
  setTimeout(() => openSellerConversation(summary.id), 0);
  return `<div class="sellerThreadEmpty">Thread yuklanmoqda...</div>`;
}

function renderSellerThread(conversation) {
  const title = conversation.lead?.title || conversation.listing?.title || "Conversation";
  const counterpart = currentUser?.id === conversation.provider?.id ? conversation.buyer : conversation.provider;
  const messages = conversation.messages || [];
  return `
    <header class="sellerThreadHead">
      <div>
        <b>${escapeHtml(title)}</b>
        <span>${escapeHtml(counterpart?.name || "Mijoz")} · ${escapeHtml(counterpart?.phone || "")}</span>
      </div>
      <button onclick="markSellerConversationRead('${escapeHtml(conversation.id)}')">O‘qildi</button>
    </header>
    <div class="sellerThreadMessages">
      ${messages.length ? messages.map(renderSellerThreadMessage).join("") : `<div class="sellerThreadEmpty">Hali xabar yo‘q.</div>`}
    </div>
    ${sellerChatAttachments.length ? `<div class="sellerAttachmentPreview">${sellerChatAttachments.map(item => `<span>${escapeHtml(item.name)} <button onclick="removeSellerAttachment('${escapeHtml(item.id)}')">×</button></span>`).join("")}</div>` : ""}
    <form class="sellerComposer" onsubmit="sendSellerConversationMessage(event, '${escapeHtml(conversation.id)}')">
      <input id="sellerChatInput" placeholder="Xabar yozing...">
      <label title="Fayl yoki rasm biriktirish">＋<input type="file" multiple onchange="handleSellerAttachmentFiles(this.files)"></label>
      <button>Yuborish</button>
    </form>
  `;
}

function renderSellerThreadMessage(message) {
  const mine = message.senderId === currentUser?.id;
  const attachments = Array.isArray(message.metadata?.attachments) ? message.metadata.attachments : [];
  return `<div class="sellerBubble ${mine ? "mine" : ""}">
    <p>${escapeHtml(message.body || "").replace(/\n/g, "<br>")}</p>
    ${attachments.length ? `<div class="sellerBubbleFiles">${attachments.map(renderSellerAttachment).join("")}</div>` : ""}
    <small>${escapeHtml(message.sender?.name || "")} · ${new Date(message.createdAt).toLocaleString("uz-UZ")}${message.readAt ? " · o‘qildi" : ""}</small>
  </div>`;
}

function renderSellerAttachment(file) {
  if (String(file.type || "").startsWith("image/") && file.dataUrl) {
    return `<a href="${escapeHtml(file.dataUrl)}" target="_blank"><img src="${escapeHtml(file.dataUrl)}" alt="${escapeHtml(file.name || "attachment")}"></a>`;
  }
  return `<a href="${escapeHtml(file.dataUrl || "#")}" target="_blank">${escapeHtml(file.name || "attachment")}</a>`;
}

async function openSellerConversation(id) {
  activeSellerConversationId = id;
  sellerChatAttachments = [];
  renderSellerDashboard();
  try {
    const response = await apiFetch(`/api/conversations/${encodeURIComponent(id)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Chat ochilmadi");
    sellerConversationDetail = data.conversation;
    await apiFetch(`/api/conversations/${encodeURIComponent(id)}/read`, { method: "PATCH" }).catch(() => null);
    renderSellerDashboard();
  } catch (error) {
    showToast(error.message || "Chat ochilmadi", false);
  }
}

async function markSellerConversationRead(id) {
  const response = await apiFetch(`/api/conversations/${encodeURIComponent(id)}/read`, { method: "PATCH" });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Read status yangilanmadi", false);
    return;
  }
  sellerConversationDetail = data.conversation;
  sellerDashboard = null;
  await loadSellerDashboard();
}

async function sendSellerConversationMessage(event, conversationId) {
  event.preventDefault();
  const input = byId("sellerChatInput");
  const body = String(input?.value || "").trim();
  if (!body && !sellerChatAttachments.length) return;
  const attachments = sellerChatAttachments;
  input.value = "";
  sellerChatAttachments = [];
  const response = await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body, metadata: attachments.length ? { attachments } : null })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Xabar yuborilmadi", false);
    return;
  }
  await openSellerConversation(conversationId);
  sellerDashboard = null;
  await loadSellerDashboard();
}

function handleSellerAttachmentFiles(files) {
  const selected = Array.from(files || []).slice(0, 4);
  Promise.all(selected.map(file => prepareChatAttachment(file))).then(items => {
    sellerChatAttachments = [...sellerChatAttachments, ...items].slice(0, 4);
    renderSellerDashboard();
  });
}

function prepareChatAttachment(file) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name: file.name,
      type: file.type,
      size: file.size,
      dataUrl: reader.result
    });
    reader.readAsDataURL(file);
  });
}

function removeSellerAttachment(id) {
  sellerChatAttachments = sellerChatAttachments.filter(item => item.id !== id);
  renderSellerDashboard();
}

async function sendLeadOffer(leadId) {
  const priceAmount = Number(prompt("Taklif narxi (so‘m):", "0")) || null;
  const message = prompt("Qisqa xabar:", "Taklif yuborishga tayyorman.") || "";
  const response = await apiFetch(`/api/leads/${encodeURIComponent(leadId)}/offers`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ priceAmount, message })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Offer yuborishda xatolik", false);
    return;
  }
  sellerDashboard = null;
  await loadSellerDashboard();
  showToast("Leadga taklif yuborildi.");
}

async function openLeadConversation(leadId) {
  const response = await apiFetch("/api/conversations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ leadId })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Chat ochishda xatolik", false);
    return;
  }
  activeSellerConversationId = data.conversation?.id || null;
  sellerConversationDetail = data.conversation || null;
  sellerDashboardTab = "messages";
  sellerDashboard = null;
  await loadSellerDashboard();
  if (activeSellerConversationId) await openSellerConversation(activeSellerConversationId);
  showToast("Chat ochildi.");
}

async function openConversationPrompt(conversationId) {
  const body = prompt("Xabar yozing:", "");
  if (!body) return;
  const response = await apiFetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body })
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Xabar yuborishda xatolik", false);
    return;
  }
  sellerDashboard = null;
  await loadSellerDashboard();
  showToast("Xabar yuborildi.");
}

function sellerEmpty(text) {
  return `<div class="sellerEmpty"><b>Ma’lumot yo‘q</b><span>${escapeHtml(text)}</span></div>`;
}

function openSellerListingModal(id = null) {
  sellerModalListingId = id;
  const item = id ? currentListings.find(listing => listing.id === id) : null;
  const modal = ensureSellerModal();
  modal.innerHTML = renderSellerListingModal(item);
  modal.classList.remove("hidden");
  syncSellerModalType();
}

function closeSellerListingModal() {
  sellerModalListingId = null;
  byId("sellerListingModal")?.classList.add("hidden");
}

function ensureSellerModal() {
  let modal = byId("sellerListingModal");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "sellerListingModal";
    modal.className = "sellerModal hidden";
    document.body.appendChild(modal);
  }
  return modal;
}

function renderSellerListingModal(item = null) {
  const type = item?.type || "material";
  const technicalSpec = extractTechnicalSpec(item?.note || "");
  return `
    <div class="sellerModalBackdrop" onclick="closeSellerListingModal()"></div>
    <section class="sellerModalPanel">
      <header>
        <div><span>${item ? "Listing edit" : "Yangi listing"}</span><h3>${item ? "E’lonni tahrirlash" : "Mahsulot yoki xizmat qo‘shish"}</h3></div>
        <button onclick="closeSellerListingModal()">×</button>
      </header>
      <div class="sellerModalBody">
        <label>Biznes nomi</label><input id="sellerModalBusiness" value="${escapeHtml(item?.business || currentUser?.name || "")}" placeholder="Masalan: Stroy Material LLC">
        <div class="grid2">
          <div><label>Tur</label><select id="sellerModalType" onchange="syncSellerModalType()">
            ${sellerSelectOption("material", "Material sotuvchi", type)}
            ${sellerSelectOption("equipment", "Texnika ijara", type)}
            ${sellerSelectOption("service", "Usta / brigada", type)}
          </select></div>
          <div><label>Nomi</label><input id="sellerModalTitle" value="${escapeHtml(item?.title || "")}" placeholder="Sement M400, ekskavator, suvoqchi"></div>
        </div>
        <div id="sellerModalMaterialWrap"><label>Dataset materiali</label><select id="sellerModalMaterialKey" onchange="syncSellerModalUnitFromCategory()">${sellerMaterialOptionsHtml(item?.materialKey || "")}</select></div>
        <div id="sellerModalTechnicalWrap" class="hidden"><label id="sellerModalTechnicalLabel">Texnik parametr</label><input id="sellerModalTechnicalSpec" value="${escapeHtml(technicalSpec)}" placeholder="Masalan: VVGng 3x2.5 yoki PPR Ø25"></div>
        <div id="sellerModalMarketWrap" class="hidden"><label>Narx kategoriyasi</label><select id="sellerModalMarketKey" onchange="syncSellerModalUnitFromCategory()">${sellerMarketOptionsHtml(type, item?.marketKey || "")}</select></div>
        <div class="grid2">
          <div><label>Narx</label><input id="sellerModalPrice" type="number" value="${escapeHtml(item?.price || "")}" placeholder="0"></div>
          <div><label>Birlik</label><select id="sellerModalUnit">${sellerUnitOptionsHtml(item || { type })}</select></div>
        </div>
        <div class="grid2">
          <div><label>Ombor / quvvat</label><input id="sellerModalStock" type="number" value="${escapeHtml(item?.stock ?? 0)}"></div>
          <div><label>Telefon</label><input id="sellerModalPhone" value="${escapeHtml(item?.phone || currentUser?.phone || "")}" placeholder="+998 90 123 45 67"></div>
        </div>
        <label>Izoh</label><textarea id="sellerModalNote" placeholder="Yetkazib berish, kafolat, hudud yoki ish tajribasi">${escapeHtml(item?.note || "")}</textarea>
      </div>
      <footer>
        <button class="sellerGhost" onclick="closeSellerListingModal()">Bekor qilish</button>
        <button class="sellerPrimary" onclick="saveSellerListingModal()">${item ? "Saqlash" : "Joylash"}</button>
      </footer>
    </section>
  `;
}

function sellerMaterialOptionsHtml(selectedKey = "") {
  return [
    `<option value="">Material tanlang</option>`,
    ...materialOptions.map(material => `<option value="${escapeHtml(material.key)}" ${material.key === selectedKey ? "selected" : ""}>${escapeHtml(materialOptionLabel(material))}</option>`)
  ].join("");
}

function sellerMarketOptionsHtml(type = "equipment", selectedKey = "") {
  const options = marketKeyOptions[type] || [];
  return [
    `<option value="">Kategoriya tanlang</option>`,
    ...options.map(option => `<option value="${escapeHtml(option.key)}" ${option.key === selectedKey ? "selected" : ""}>${escapeHtml(option.label)} · ${escapeHtml(option.unit)}</option>`)
  ].join("");
}

function sellerUnitOptionsHtml(item = {}) {
  const type = item.type || "material";
  let options = [];
  if (type === "material") {
    const material = item.materialKey ? materialOptions.find(option => option.key === item.materialKey) : null;
    options = material?.allowedPriceUnits?.length ? material.allowedPriceUnits : material?.priceUnit ? [{ unit: material.priceUnit, label: material.priceUnit }] : [];
  } else {
    const key = item.marketKey || (marketKeyOptions[type] || [])[0]?.key;
    const option = (marketKeyOptions[type] || []).find(entry => entry.key === key);
    options = option?.unit ? [{ unit: option.unit, label: option.unit }] : [];
  }
  const selected = item.unit || options[0]?.unit || "";
  return options.length
    ? options.map(option => `<option value="${escapeHtml(option.unit)}" ${option.unit === selected ? "selected" : ""}>${escapeHtml(option.label || option.unit)}</option>`).join("")
    : `<option value="">Avval kategoriya tanlang</option>`;
}

function syncSellerModalType() {
  const type = inputValue("sellerModalType", "material");
  byId("sellerModalMaterialWrap")?.classList.toggle("hidden", type !== "material");
  byId("sellerModalMarketWrap")?.classList.toggle("hidden", type === "material");
  const market = byId("sellerModalMarketKey");
  if (market) market.innerHTML = sellerMarketOptionsHtml(type, market.value || "");
  syncSellerModalUnitFromCategory();
}

function syncSellerModalUnitFromCategory() {
  const type = inputValue("sellerModalType", "material");
  const title = byId("sellerModalTitle");
  const unit = byId("sellerModalUnit");
  if (type === "material") {
    const material = materialOptions.find(option => option.key === inputValue("sellerModalMaterialKey", ""));
    syncSellerModalTechnicalSpec(material);
    if (material && title && !title.value.trim()) title.value = material.name;
    if (unit) unit.innerHTML = sellerUnitOptionsHtml({ type, materialKey: material?.key || "", unit: unit.value });
    return;
  }
  syncSellerModalTechnicalSpec(null);
  const option = (marketKeyOptions[type] || []).find(entry => entry.key === inputValue("sellerModalMarketKey", ""));
  if (option && title && !title.value.trim()) title.value = option.label;
  if (unit) unit.innerHTML = sellerUnitOptionsHtml({ type, marketKey: option?.key || "", unit: unit.value });
}

function syncSellerModalTechnicalSpec(material = null) {
  const wrap = byId("sellerModalTechnicalWrap");
  const input = byId("sellerModalTechnicalSpec");
  const label = byId("sellerModalTechnicalLabel");
  const spec = materialTechnicalPlaceholder(material);
  if (!wrap) return;
  wrap.classList.toggle("hidden", !spec);
  if (label && spec) label.textContent = spec.label;
  if (input && spec) input.placeholder = spec.placeholder;
  if (input && !spec) input.value = "";
}

function sellerModalPayload() {
  const type = inputValue("sellerModalType", "material");
  const material = type === "material" ? materialOptions.find(option => option.key === inputValue("sellerModalMaterialKey", "")) : null;
  const note = listingNoteWithTechnicalSpec(inputValue("sellerModalNote").trim(), material, inputValue("sellerModalTechnicalSpec").trim());
  return {
    business: inputValue("sellerModalBusiness").trim() || currentUser?.name,
    type,
    title: inputValue("sellerModalTitle").trim(),
    materialKey: type === "material" ? inputValue("sellerModalMaterialKey") : "",
    marketKey: type === "material" ? "" : inputValue("sellerModalMarketKey"),
    price: inputNumber("sellerModalPrice"),
    unit: inputValue("sellerModalUnit").trim(),
    stock: inputNumber("sellerModalStock"),
    phone: inputValue("sellerModalPhone").trim() || currentUser?.phone,
    city: currentUser?.city || "Toshkent",
    note
  };
}

async function saveSellerListingModal() {
  const payload = sellerModalPayload();
  if (!payload.title || !payload.price || !payload.unit) {
    showToast("Nomi, narxi va birligini to‘ldiring.", false);
    return;
  }
  const editingId = sellerModalListingId;
  const url = editingId ? `/api/listings/${encodeURIComponent(editingId)}` : "/api/listings";
  const method = editingId ? "PUT" : "POST";
  const response = await apiFetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (!response.ok) {
    showToast(data.error || "Listing saqlanmadi", false);
    return;
  }
  closeSellerListingModal();
  await loadListings();
  sellerDashboard = null;
  await loadSellerDashboard();
  showToast(editingId ? "Listing yangilandi." : "Listing moderationga yuborildi.");
}

function listingPayloadFromForm() {
  const type = inputValue("listingType");
  const material = type === "material" ? currentMaterialOption() : null;
  const note = listingNoteWithTechnicalSpec(inputValue("listingNote").trim(), material, inputValue("listingTechnicalSpec").trim());
  return {
    business: inputValue("listingBusiness").trim() || currentUser?.name,
    type,
    title: inputValue("listingTitle").trim(),
    materialKey: type === "material" ? inputValue("listingMaterialKey") : "",
    marketKey: type === "material" ? "" : inputValue("listingMarketKey"),
    price: inputNumber("listingPrice"),
    unit: inputValue("listingUnit").trim(),
    stock: inputNumber("listingStock"),
    phone: inputValue("listingPhone").trim() || currentUser?.phone,
    city: currentUser?.city || "Toshkent",
    note
  };
}

function listingNoteWithTechnicalSpec(note = "", material = null, technicalSpec = "") {
  const spec = String(technicalSpec || "").trim();
  if (!material || !spec || !materialTechnicalPlaceholder(material)) return note;
  const prefix = `Texnik parametr: ${spec}`;
  if (note.includes(prefix)) return note;
  return [prefix, note].filter(Boolean).join("\n");
}

function fillListingForm(item) {
  byId("listingBusiness").value = item.business || "";
  byId("listingType").value = item.type || "material";
  byId("listingTitle").value = item.title || "";
  renderMaterialOptions(item.materialKey || "");
  if (byId("listingMaterialKey")) byId("listingMaterialKey").value = item.materialKey || "";
  renderMarketKeyOptions(item.marketKey || "");
  if (byId("listingMarketKey")) byId("listingMarketKey").value = item.marketKey || "";
  handleListingTypeChange();
  renderListingUnitOptions(item.unit || "");
  syncListingTechnicalSpec(currentMaterialOption());
  const technical = extractTechnicalSpec(item.note || "");
  if (byId("listingTechnicalSpec")) byId("listingTechnicalSpec").value = technical;
  byId("listingPrice").value = item.price || 0;
  byId("listingStock").value = item.stock || 0;
  byId("listingPhone").value = item.phone || currentUser?.phone || "";
  byId("listingNote").value = item.note || "";
}

function resetListingForm() {
  editingListingId = null;

  const submit = byId("listingSubmit");
  if (submit) submit.textContent = "E’lonni joylash";

  ["listingTitle", "listingNote"].forEach(id => {
    const input = byId(id);
    if (input) input.value = "";
  });
  if (byId("listingMaterialKey")) byId("listingMaterialKey").value = "";
  if (byId("listingMarketKey")) byId("listingMarketKey").value = "";
  if (byId("listingTechnicalSpec")) byId("listingTechnicalSpec").value = "";
  handleListingTypeChange();
  renderListingUnitOptions();
}

function extractTechnicalSpec(note = "") {
  const match = String(note || "").match(/Texnik parametr:\s*([^\n]+)/i);
  return match?.[1]?.trim() || "";
}

function editListing(id) {
  const item = currentListings.find(listing => listing.id === id);
  if (!item) return;

  editingListingId = id;
  fillListingForm(item);

  const submit = byId("listingSubmit");
  if (submit) submit.textContent = "E’lonni saqlash";

  setText("listingStatus", "E’lon tahrirlash rejimida.");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function createListing() {
  const url = editingListingId ? `/api/listings/${editingListingId}` : "/api/listings";
  const method = editingListingId ? "PUT" : "POST";

  setText("listingStatus", editingListingId ? "E’lon saqlanmoqda..." : "E’lon yuborilmoqda...");

  const response = await apiFetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(listingPayloadFromForm())
  });
  const data = await response.json();

  if (data.error) {
    setText("listingStatus", data.error);
    return;
  }

  setText("listingStatus", editingListingId ? "E’lon yangilandi." : "E’lon qabul qilindi.");
  resetListingForm();
  await loadListings();
}

async function deleteListing(id) {
  const item = currentListings.find(listing => listing.id === id);
  if (!item) return;
  if (!confirm(`${item.title} e’lonini o‘chirasizmi?`)) return;

  const data = await requestJson(`/api/listings/${id}`, { method: "DELETE" });

  if (data.error) {
    setText("listingStatus", data.error);
    return;
  }

  showToast("E’lon o‘chirildi.");
  await loadListings();
}

async function orderListing(id) {
  const item = currentListings.find(listing => listing.id === id);
  if (!item) return;

  const button = setButtonBusy(`listingOrder-${id}`);
  const result = await postJson("/api/order", {
    listingId: item.id,
    item: item.title,
    qty: `1 ${item.unit || "dona"}`,
    supplier: item.business,
    price: Number(item.price) || 0,
    phone: item.phone,
    providerPhone: item.ownerPhone || item.phone
  });

  if (result.error) {
    showToast(result.error, false);
    if (button) {
      button.disabled = false;
      button.textContent = "Buyurtma berish";
    }
    return;
  }

  showToast("Buyurtma sotuvchiga yuborildi.");
  if (button) markButtonDone(button, "Yuborildi");
  await loadOrders();
}

function fillSettingsForm() {
  if (!currentUser) return;
  const name = byId("setName");
  const phone = byId("setPhone");
  const city = byId("setCity");
  if (name) name.value = currentUser.name || "";
  if (phone) phone.value = currentUser.phone || "";
  if (city) city.value = currentUser.city || "Toshkent";
}

async function saveSettings() {
  const name = inputValue("setName").trim();
  const phone = inputValue("setPhone").trim();
  const city = inputValue("setCity", "Toshkent");

  if (!name || !phone) {
    showToast("Ism va telefon raqamini kiriting.", false);
    return;
  }

  try {
    const response = await apiFetch("/api/auth/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, city })
    });
    const data = await response.json();
    if (data.error) {
      showToast(data.error, false);
      return;
    }
    currentUser = data.user;
    localStorage.setItem(STORAGE_USER_KEY, JSON.stringify(currentUser));
    localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(currentSession));
    setText("userMini", currentUserLabel());
    showToast("Profil ma’lumotlari saqlandi.");
    await loadListings();
    await loadOrders();
    await loadSellerDashboard();
  } catch (error) {
    showToast("Profil saqlashda server xatoligi.", false);
  }
}

init();
