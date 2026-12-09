import { requestJson } from "./api.js";
import { getMunicipiosByDepartamento } from "./colombia-geo.js";
import {
  COLLECTIONS, DUPLICATE_DOCUMENT_ERROR, hasDuplicateDocument, isDeletedRecord, validateField, validateRecordCrossFields,
} from "./record-validation.js";

function emptyCollections() {
  return {
    programas: [],
    aprendices: [],
    instructores: [],
    cursos: [],
    matriculas: [],
    calificaciones: [],
  };
}

function emptyTrashMap() {
  return {
    programas: new Map(),
    aprendices: new Map(),
    instructores: new Map(),
    cursos: new Map(),
    matriculas: new Map(),
    calificaciones: new Map(),
  };
}

const state = {
  view: "dashboard",
  db: emptyCollections(),
  deletedDb: emptyCollections(),
  allDb: emptyCollections(),
  sessionDeleted: emptyTrashMap(),
  search: "",
  statusFilter: "ALL",
  showTrash: false,
  dashboardTab: "matriculas",
  editing: null,
};

const els = {
  content: document.getElementById("app-content"),
  sidebar: document.getElementById("sidebar"),
  sidebarToggle: document.getElementById("btn-toggle-sidebar"),
  backToSummaryBtn: document.getElementById("btn-back-to-summary"),
  viewTitle: document.getElementById("view-title"),
  viewSubtitle: document.getElementById("view-subtitle"),
  serverStatus: document.getElementById("server-status"),
  lastSync: document.getElementById("last-sync"),
  primaryBtn: document.getElementById("btn-primary-action"),
  syncAllBtn: document.getElementById("btn-sync-all"),
  mobileBottomNav: document.getElementById("mobile-bottom-nav"),
  mobileMoreBtn: document.getElementById("btn-mobile-more"),
  mobileSheet: document.getElementById("mobile-sheet"),
  mobileSheetClose: document.getElementById("mobile-sheet-close"),
  mobileSyncBtn: document.getElementById("btn-mobile-sync"),
  modal: document.getElementById("record-modal"),
  modalTitle: document.getElementById("modal-title"),
  modalSubtitle: document.getElementById("modal-subtitle"),
  modalForm: document.getElementById("record-form"),
  modalClose: document.getElementById("modal-close"),
  toastContainer: document.getElementById("toast-container"),
};

const BOTTOM_DIRECT_VIEWS = new Set(["dashboard", "aprendices", "instructores", "cursos"]);
const MOBILE_MEDIA = window.matchMedia("(max-width: 960px)");

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(message, isError = false, action = null) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " error" : ""}`;
  const text = document.createElement("span");
  text.textContent = message;
  toast.appendChild(text);
  if (action) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "toast-action";
    btn.textContent = action.label;
    btn.addEventListener("click", () => {
      toast.remove();
      action.onClick();
    });
    toast.appendChild(btn);
  }
  els.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), action ? 6000 : 3500);
}

function showRequestError(error, message) {
  const detail = error?.message && !/^Error HTTP \d+/.test(error.message) ? `: ${error.message}` : ".";
  showToast(`${message}${detail}`, true);
}

async function apiRequest(path, { method = "GET", body, success } = {}) {
  const { data } = await requestJson(path, { method, body });
  if (success) showToast(success);
  return data;
}

function setServerOnline(online) {
  els.serverStatus.classList.remove("online", "offline");
  els.serverStatus.classList.add(online ? "online" : "offline");
  els.serverStatus.querySelector(".status-text").textContent = online
    ? "En línea"
    : "Sin conexión";
}

function applyCollectionData(collection, rows) {
  const sessionMap = state.sessionDeleted[collection] ?? new Map();
  const list = (Array.isArray(rows) ? rows : []).map((row) => {
    const deletedAt = sessionMap.get(String(row.id));
    if (deletedAt && !isDeletedRecord(row)) {
      return { ...row, deletedAt };
    }
    return row;
  });
  state.allDb[collection] = list;
  state.db[collection] = list.filter((row) => !isDeletedRecord(row));
  state.deletedDb[collection] = list.filter((row) => isDeletedRecord(row));
}

async function syncAllData(silent = false) {
  try {
    const snapshot = await apiRequest("/api/json?includeDeleted=true", {
      success: silent ? "" : "Datos actualizados.",
    });
    for (const key of Object.keys(COLLECTIONS)) {
      applyCollectionData(key, snapshot[key]);
    }
    setServerOnline(true);
    els.lastSync.textContent = `Actualizado ${new Date().toLocaleTimeString()}`;
    updateNavCounts();
    render();
  } catch (err) {
    setServerOnline(false);
    showRequestError(err, "No se pudieron cargar los datos");
  }
}

function updateNavCounts() {
  for (const key of Object.keys(COLLECTIONS)) {
    const list = state.db[key];
    const count = Array.isArray(list) ? list.length : 0;
    document.querySelectorAll(`[data-count="${key}"]`).forEach((el) => {
      el.textContent = count;
    });
  }
}

function findById(collection, id, includeDeleted = true) {
  const source = includeDeleted ? state.allDb[collection] : state.db[collection];
  const list = source ?? [];
  return list.find((item) => String(item.id) === String(id));
}

function formatRelationLabel(target, item) {
  if (!item) return "—";
  const suffix = isDeletedRecord(item) ? " (en papelera)" : "";
  if (target === "instructores" || target === "aprendices") {
    const name = `${item.nombres ?? ""} ${item.apellidos ?? ""}`.trim() || "Sin nombre";
    return `${name}${suffix}`;
  }
  if (target === "cursos") {
    return `${item.nombre ?? "Sin nombre"}${suffix}`;
  }
  if (target === "matriculas") {
    const aprendiz = findById("aprendices", item.aprendizId);
    const curso = findById("cursos", item.cursoId);
    const aName = aprendiz ? `${aprendiz.nombres} ${aprendiz.apellidos}` : "Aprendiz";
    const cName = curso ? curso.nombre : "Curso";
    return `${aName} — ${cName}${suffix}`;
  }
  return `${item.nombre ?? "Sin nombre"}${suffix}`;
}

function formatDeletedAt(isoDate) {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("es-CO", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getRecordDisplayName(collection, row) {
  if (!row) return "este registro";
  if (collection === "aprendices" || collection === "instructores") {
    return `${row.nombres ?? ""} ${row.apellidos ?? ""}`.trim() || "este registro";
  }
  if (collection === "programas" || collection === "cursos") {
    return row.nombre || "este registro";
  }
  if (collection === "matriculas") {
    return formatRelationLabel("matriculas", row);
  }
  if (collection === "calificaciones") {
    const mat = findById("matriculas", row.matriculaId);
    return mat ? `la calificación de ${formatRelationLabel("matriculas", mat)}` : "esta calificación";
  }
  return "este registro";
}

function renderStatusBadge(value) {
  if (typeof value === "boolean") {
    return value
      ? '<span class="badge badge-success">Activo</span>'
      : '<span class="badge badge-neutral">Inactivo</span>';
  }
  const str = String(value ?? "");
  if (["Activo", "Disponible", "Finalizado", "Matriculado"].includes(str)) {
    return `<span class="badge badge-success">${escapeHtml(str)}</span>`;
  }
  if (["En curso"].includes(str)) {
    return `<span class="badge badge-info">${escapeHtml(str)}</span>`;
  }
  if (["Inactivo", "Retirado"].includes(str)) {
    return `<span class="badge badge-danger">${escapeHtml(str)}</span>`;
  }
  return `<span class="badge badge-neutral">${escapeHtml(str)}</span>`;
}

function renderGradeBadge(nota) {
  const num = Number(nota);
  if (Number.isNaN(num)) return escapeHtml(nota);
  let cls = "badge-danger";
  if (num >= 3.5) cls = "badge-success";
  else if (num >= 3.0) cls = "badge-warning";
  return `<span class="badge ${cls}">${num.toFixed(1)}</span>`;
}

function openMobileSheet() {
  els.mobileSheet.classList.remove("hidden");
  els.mobileMoreBtn.setAttribute("aria-expanded", "true");
  document.body.classList.add("sheet-open");
}

function closeMobileSheet() {
  els.mobileSheet.classList.add("hidden");
  els.mobileMoreBtn.setAttribute("aria-expanded", "false");
  document.body.classList.remove("sheet-open");
}

function updateActiveNav(view) {
  els.backToSummaryBtn.hidden = view === "dashboard";
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", !btn.hidden && btn.dataset.view === view);
  });
  document.querySelectorAll(".bottom-nav-item[data-view]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === view);
  });
  els.mobileMoreBtn.classList.toggle("active", !BOTTOM_DIRECT_VIEWS.has(view));
  document.querySelectorAll(".sheet-tile[data-sheet-view]").forEach((tile) => {
    tile.classList.toggle("active", tile.dataset.sheetView === view);
  });
}

function switchView(view, { scrollTop = false } = {}) {
  state.view = view;
  state.search = "";
  state.statusFilter = "ALL";
  state.showTrash = false;
  closeMobileSheet();
  updateActiveNav(view);
  render();
  if (scrollTop || MOBILE_MEDIA.matches) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  if (Object.hasOwn(COLLECTIONS, view)) refreshCollection(view);
}

async function refreshCollection(collection) {
  try {
    const rows = await apiRequest(`/${collection}?includeDeleted=true`);
    if (state.view !== collection) return;
    applyCollectionData(collection, rows);
    updateNavCounts();
    renderCollectionView(collection);
  } catch (error) {
    if (state.view === collection) showRequestError(error, "No se pudo consultar la sección");
  }
}

const FEMININE_COLLECTIONS = new Set(["matriculas", "calificaciones"]);

function newRecordButtonLabel(collection) {
  const cfg = COLLECTIONS[collection];
  const prefix = FEMININE_COLLECTIONS.has(collection) ? "Nueva" : "Nuevo";
  return `+ ${prefix} ${cfg.singular}`;
}

function render() {
  if (state.view === "dashboard") {
    els.viewTitle.textContent = "Resumen general";
    els.viewSubtitle.textContent = "Consulta y administra la información académica del SENA";
    els.primaryBtn.textContent = "+ Nuevo Aprendiz";
    renderDashboard();
  } else if (COLLECTIONS[state.view]) {
    const cfg = COLLECTIONS[state.view];
    els.viewTitle.textContent = cfg.label;
    els.viewSubtitle.textContent = cfg.description;
    els.primaryBtn.textContent = newRecordButtonLabel(state.view);
    renderCollectionView(state.view);
  }
}

const COLLECTION_ICONS = {
  programas:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>',
  aprendices:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  instructores:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  cursos:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>',
  matriculas:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
  calificaciones:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
};

function renderDashboard() {
  const { programas, aprendices, instructores, cursos, matriculas, calificaciones } = state.db;
  const avgNota =
    calificaciones.length > 0
      ? (
          calificaciones.reduce((acc, row) => acc + (Number(row.nota) || 0), 0) /
          calificaciones.length
        ).toFixed(2)
      : "—";
  const activos = aprendices.filter((a) => a.estado === "Activo").length;

  const recentCalificaciones = [...calificaciones].slice(-4).reverse();
  const recentMatriculas = [...matriculas].slice(-4).reverse();
  const activeTab = state.dashboardTab === "calificaciones" ? "calificaciones" : "matriculas";

  els.content.innerHTML = `
    <div class="sena-hero">
      <div class="sena-hero-copy">
        <div class="sena-hero-tag">
          <img src="./sena-logo.png" alt="SENA" />
          <span>Servicio Nacional de Aprendizaje · SENA</span>
        </div>
        <h3>Plataforma de Gestión Académica</h3>
        <p class="sena-hero-desc">
          Administra programas de formación, aprendices, instructores, cursos, matrículas y
          calificaciones desde un solo lugar.
        </p>
        <div class="sena-hero-metrics">
          <span class="hero-chip"><span class="chip-label">Activos</span><strong>${activos}</strong></span>
          <span class="hero-chip"><span class="chip-label">Programas</span><strong>${programas.length}</strong></span>
          <span class="hero-chip"><span class="chip-label">Promedio</span><strong>${avgNota}</strong></span>
        </div>
      </div>

      <div class="sena-hero-art" aria-hidden="true">
        <svg viewBox="0 0 320 190" fill="none" xmlns="http://www.w3.org/2000/svg">
          <rect x="14" y="18" width="292" height="154" rx="18" fill="rgba(255,255,255,0.12)" stroke="rgba(255,255,255,0.28)" />
          <rect x="30" y="34" width="128" height="72" rx="12" fill="#FFFFFF" />
          <image href="./sena-logo.png" x="38" y="42" width="52" height="56" preserveAspectRatio="xMidYMid meet" />
          <rect x="96" y="48" width="48" height="8" rx="4" fill="#00324D" />
          <rect x="96" y="63" width="40" height="6" rx="3" fill="#94A3B8" />
          <rect x="96" y="75" width="44" height="6" rx="3" fill="#CBD5E1" />

          <rect x="174" y="34" width="116" height="54" rx="12" fill="#002338" stroke="rgba(255,255,255,0.2)" />
          <text x="190" y="57" fill="#86EFAC" font-family="Segoe UI, Arial, sans-serif" font-size="11" font-weight="700">FORMACIÓN</text>
          <text x="190" y="75" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700">${cursos.length} Cursos</text>

          <rect x="174" y="98" width="116" height="54" rx="12" fill="#002338" stroke="rgba(255,255,255,0.2)" />
          <text x="190" y="121" fill="#FDE68A" font-family="Segoe UI, Arial, sans-serif" font-size="11" font-weight="700">INSTRUCTORES</text>
          <text x="190" y="139" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="700">${instructores.length} Activos</text>

          <rect x="30" y="118" width="128" height="34" rx="10" fill="#FF6C00" />
          <text x="94" y="139" text-anchor="middle" fill="#FFFFFF" font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="700">SENA · ${matriculas.length} Matrículas</text>
        </svg>
      </div>
    </div>

    <div class="stats-grid">
      ${Object.entries(COLLECTIONS)
        .map(([key, cfg]) => {
          const count = Array.isArray(state.db[key]) ? state.db[key].length : 0;
          return `
            <button type="button" class="stat-card" data-jump="${key}">
              <div class="stat-top">
                <div class="stat-label">${cfg.label}</div>
                <div class="stat-icon">${COLLECTION_ICONS[key] ?? ""}</div>
              </div>
              <div class="stat-value">${count}</div>
              <div class="stat-hint">Ver ${cfg.label.toLowerCase()} →</div>
            </button>
          `;
        })
        .join("")}
    </div>

    <div class="card quick-actions-card">
      <div class="card-header">
        <h3>Acciones rápidas</h3>
        <span class="badge badge-success quick-actions-summary">Promedio: ${avgNota} · Activos: ${activos}</span>
      </div>
      <div class="card-body quick-actions">
        <button class="btn btn-primary" data-quick-new="aprendices">+ Aprendiz</button>
        <button class="btn btn-secondary" data-quick-new="programas">+ Programa</button>
        <button class="btn btn-secondary" data-quick-new="cursos">+ Curso</button>
        <button class="btn btn-secondary" data-quick-new="matriculas">+ Matrícula</button>
        <button class="btn btn-secondary" data-quick-new="calificaciones">+ Calificación</button>
      </div>
    </div>

    <div class="recent-section">
      <div class="recent-tabs" role="tablist" aria-label="Actividad reciente">
        <button
          type="button"
          role="tab"
          class="recent-tab${activeTab === "matriculas" ? " active" : ""}"
          aria-selected="${activeTab === "matriculas"}"
          data-recent-tab="matriculas"
        >
          Matrículas (${recentMatriculas.length})
        </button>
        <button
          type="button"
          role="tab"
          class="recent-tab${activeTab === "calificaciones" ? " active" : ""}"
          aria-selected="${activeTab === "calificaciones"}"
          data-recent-tab="calificaciones"
        >
          Calificaciones (${recentCalificaciones.length})
        </button>
      </div>

      <div class="grid-2 recent-grid">
        <div class="card recent-panel${activeTab === "matriculas" ? " is-active" : ""}" data-recent-panel="matriculas">
          <div class="card-header">
            <h3>Últimas matrículas</h3>
            <button class="btn btn-secondary btn-sm" data-jump="matriculas">Ver todas</button>
          </div>
          <div class="table-wrap">
            <table class="responsive-table recent-table">
              <thead>
                <tr>
                  <th>Aprendiz</th>
                  <th>Curso</th>
                  <th>Fecha</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                ${
                  recentMatriculas.length === 0
                    ? '<tr><td colspan="4" class="empty-state">Sin matrículas registradas</td></tr>'
                    : recentMatriculas
                        .map((m) => {
                          const aprendiz = findById("aprendices", m.aprendizId);
                          const curso = findById("cursos", m.cursoId);
                          return `
                            <tr>
                              <td class="cell-primary" data-label="Aprendiz"><strong>${escapeHtml(formatRelationLabel("aprendices", aprendiz))}</strong></td>
                              <td class="cell-wide" data-label="Curso">${escapeHtml(formatRelationLabel("cursos", curso))}</td>
                              <td class="cell-meta" data-label="Fecha">${escapeHtml(m.fechaMatricula)}</td>
                              <td class="cell-status" data-label="Estado">${renderStatusBadge(m.estado)}</td>
                            </tr>
                          `;
                        })
                        .join("")
                }
              </tbody>
            </table>
          </div>
        </div>

        <div class="card recent-panel${activeTab === "calificaciones" ? " is-active" : ""}" data-recent-panel="calificaciones">
          <div class="card-header">
            <h3>Últimas calificaciones</h3>
            <button class="btn btn-secondary btn-sm" data-jump="calificaciones">Ver todas</button>
          </div>
          <div class="table-wrap">
            <table class="responsive-table recent-table">
              <thead>
                <tr>
                  <th>Matrícula</th>
                  <th>Nota</th>
                  <th>Observación</th>
                </tr>
              </thead>
              <tbody>
                ${
                  recentCalificaciones.length === 0
                    ? '<tr><td colspan="3" class="empty-state">Sin calificaciones registradas</td></tr>'
                    : recentCalificaciones
                        .map((c) => {
                          const mat = findById("matriculas", c.matriculaId);
                          return `
                            <tr>
                              <td class="cell-primary" data-label="Matrícula"><strong>${escapeHtml(formatRelationLabel("matriculas", mat))}</strong></td>
                              <td class="cell-status" data-label="Nota">${renderGradeBadge(c.nota)}</td>
                              <td class="cell-wide" data-label="Observación">${escapeHtml(c.observacion)}</td>
                            </tr>
                          `;
                        })
                        .join("")
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  `;

  els.content.querySelectorAll("[data-jump]").forEach((el) => {
    el.addEventListener("click", () => switchView(el.dataset.jump, { scrollTop: true }));
  });
  els.content.querySelectorAll("[data-quick-new]").forEach((el) => {
    el.addEventListener("click", () => openRecordModal(el.dataset.quickNew));
  });
  els.content.querySelectorAll("[data-recent-tab]").forEach((tab) => {
    tab.addEventListener("click", () => {
      state.dashboardTab = tab.dataset.recentTab;
      els.content.querySelectorAll("[data-recent-tab]").forEach((btn) => {
        const active = btn.dataset.recentTab === state.dashboardTab;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-selected", String(active));
      });
      els.content.querySelectorAll("[data-recent-panel]").forEach((panel) => {
        panel.classList.toggle("is-active", panel.dataset.recentPanel === state.dashboardTab);
      });
    });
  });
}

function getRowDisplayCells(collection, row) {
  switch (collection) {
    case "programas":
      return [
        { role: "cell-primary", html: `<strong>${escapeHtml(row.nombre)}</strong>` },
        { role: "cell-meta", html: `<span class="tag-pill">${escapeHtml(row.codigo)}</span>` },
        { role: "cell-meta", html: escapeHtml(row.nivel) },
        { role: "cell-meta", html: `${escapeHtml(row.duracion)} meses` },
        { role: "cell-status", html: renderStatusBadge(row.estado) },
      ];
    case "aprendices": {
      const docPrefix = row.tipoDocumento
        ? `<span class="doc-type">${escapeHtml(row.tipoDocumento)}</span> `
        : "";
      const ubicacion = row.departamento ? `${row.ciudad}, ${row.departamento}` : row.ciudad;
      return [
        { role: "cell-meta", html: `<span class="doc-cell">${docPrefix}<span>${escapeHtml(row.documento)}</span></span>` },
        { role: "cell-primary", html: `<strong>${escapeHtml(`${row.nombres ?? ""} ${row.apellidos ?? ""}`.trim())}</strong>` },
        { role: "cell-wide", html: escapeHtml(row.correo) },
        { role: "cell-meta", html: escapeHtml(row.telefono) },
        { role: "cell-meta", html: escapeHtml(ubicacion) },
        { role: "cell-status", html: renderStatusBadge(row.estado) },
      ];
    }
    case "instructores": {
      const docPrefix = row.tipoDocumento
        ? `<span class="doc-type">${escapeHtml(row.tipoDocumento)}</span> `
        : "";
      return [
        { role: "cell-meta", html: `<span class="doc-cell">${docPrefix}<span>${escapeHtml(row.documento)}</span></span>` },
        { role: "cell-primary", html: `<strong>${escapeHtml(`${row.nombres ?? ""} ${row.apellidos ?? ""}`.trim())}</strong>` },
        { role: "cell-wide", html: escapeHtml(row.correo) },
        { role: "cell-wide", html: escapeHtml(row.especialidad) },
        { role: "cell-status", html: renderStatusBadge(row.estado) },
      ];
    }
    case "cursos": {
      const inst = findById("instructores", row.instructorId);
      return [
        { role: "cell-primary", html: `<strong>${escapeHtml(row.nombre)}</strong>` },
        { role: "cell-meta", html: `${escapeHtml(row.horas)} horas` },
        { role: "cell-meta", html: escapeHtml(formatRelationLabel("instructores", inst)) },
        { role: "cell-status", html: renderStatusBadge(row.estado) },
      ];
    }
    case "matriculas": {
      const ap = findById("aprendices", row.aprendizId);
      const cu = findById("cursos", row.cursoId);
      return [
        { role: "cell-primary", html: `<strong>${escapeHtml(formatRelationLabel("aprendices", ap))}</strong>` },
        { role: "cell-wide", html: escapeHtml(formatRelationLabel("cursos", cu)) },
        { role: "cell-meta", html: escapeHtml(row.fechaMatricula) },
        { role: "cell-status", html: renderStatusBadge(row.estado) },
      ];
    }
    case "calificaciones": {
      const mat = findById("matriculas", row.matriculaId);
      return [
        { role: "cell-primary", html: `<strong>${escapeHtml(formatRelationLabel("matriculas", mat))}</strong>` },
        { role: "cell-status", html: renderGradeBadge(row.nota) },
        { role: "cell-wide", html: escapeHtml(row.observacion) },
        { role: "cell-meta", html: escapeHtml(row.fecha) },
      ];
    }
    default:
      return [{ role: "cell-wide", html: escapeHtml(String(row.nombre ?? "")) }];
  }
}

function getTableHeaders(collection) {
  switch (collection) {
    case "programas":
      return ["Nombre", "Código", "Nivel", "Duración", "Estado"];
    case "aprendices":
      return ["Documento", "Nombre completo", "Correo", "Teléfono", "Municipio", "Estado"];
    case "instructores":
      return ["Documento", "Nombre completo", "Correo", "Especialidad", "Estado"];
    case "cursos":
      return ["Curso", "Intensidad horaria", "Instructor", "Estado"];
    case "matriculas":
      return ["Aprendiz", "Curso", "Fecha", "Estado"];
    case "calificaciones":
      return ["Matrícula", "Nota", "Observación", "Fecha"];
    default:
      return ["Información"];
  }
}

function getSearchableText(collection, row) {
  const parts = Object.entries(row)
    .filter(([key]) => key !== "id")
    .map(([, value]) => String(value ?? ""));
  if (collection === "cursos") {
    parts.push(formatRelationLabel("instructores", findById("instructores", row.instructorId)));
  } else if (collection === "matriculas") {
    parts.push(formatRelationLabel("aprendices", findById("aprendices", row.aprendizId)));
    parts.push(formatRelationLabel("cursos", findById("cursos", row.cursoId)));
  } else if (collection === "calificaciones") {
    parts.push(formatRelationLabel("matriculas", findById("matriculas", row.matriculaId)));
  }
  return parts.join(" ").toLowerCase();
}

function renderCollectionView(collection) {
  const activeRows = Array.isArray(state.db[collection]) ? state.db[collection] : [];
  const deletedRows = Array.isArray(state.deletedDb[collection]) ? state.deletedDb[collection] : [];
  const rows = state.showTrash ? deletedRows : activeRows;
  const headers = getTableHeaders(collection);
  const query = state.search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    const matchesStatus =
      state.showTrash ||
      state.statusFilter === "ALL" ||
      String(row.estado) === state.statusFilter;
    if (!matchesStatus) return false;
    if (!query) return true;
    return getSearchableText(collection, row).includes(query);
  });

  const statusValues = Array.from(new Set(activeRows.map((r) => r.estado).filter((v) => v !== undefined)));
  const emptyMessage = state.showTrash
    ? (query
        ? "No hay registros en la papelera que coincidan."
        : `La papelera de ${COLLECTIONS[collection].label.toLowerCase()} está vacía.`)
    : "No hay registros que coincidan.";

  els.content.innerHTML = `
    <div class="card collection-card${state.showTrash ? " is-trash-view" : ""}">
      <div class="toolbar">
        <div class="toolbar-group toolbar-mode">
          <div class="trash-toggle" role="tablist" aria-label="Vista de registros">
            <button
              type="button"
              role="tab"
              class="trash-tab${!state.showTrash ? " active" : ""}"
              aria-selected="${!state.showTrash}"
              data-trash-mode="active"
            >
              Activos (${activeRows.length})
            </button>
            <button
              type="button"
              role="tab"
              class="trash-tab${state.showTrash ? " active" : ""}"
              aria-selected="${state.showTrash}"
              data-trash-mode="trash"
            >
              Papelera (${deletedRows.length})
            </button>
          </div>
        </div>
        <div class="toolbar-group toolbar-filters">
          <input
            type="search"
            class="input"
            id="table-search"
            placeholder="Buscar en ${state.showTrash ? "papelera" : COLLECTIONS[collection].label.toLowerCase()}..."
            value="${escapeHtml(state.search)}"
          />
          ${
            !state.showTrash && statusValues.length > 0
              ? `
              <select class="select" id="table-status-filter" aria-label="Filtrar por estado">
                <option value="ALL">Todos los estados</option>
                ${statusValues
                  .map(
                    (v) =>
                      `<option value="${escapeHtml(v)}" ${
                        String(v) === state.statusFilter ? "selected" : ""
                      }>${typeof v === "boolean" ? (v ? "Activo" : "Inactivo") : escapeHtml(v)}</option>`
                  )
                  .join("")}
              </select>
            `
              : ""
          }
        </div>
        <div class="toolbar-group toolbar-meta">
          <span class="record-counter">${filtered.length} de ${rows.length} ${rows.length === 1 ? "registro" : "registros"}</span>
        </div>
      </div>

      <div class="table-wrap">
        <table class="responsive-table">
          <thead>
            <tr>
              ${headers.map((h) => `<th>${h}</th>`).join("")}
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="${headers.length + 1}" class="empty-state">${emptyMessage}</td></tr>`
                : filtered
                    .map(
                      (row) => `
                        <tr class="${state.showTrash ? "row-deleted" : ""}">
                          ${getRowDisplayCells(collection, row)
                            .map((cell, idx) => `<td class="${cell.role}" data-label="${escapeHtml(headers[idx] ?? "")}">${cell.html}</td>`)
                            .join("")}
                          <td class="cell-actions" data-label="Acciones">
                            ${
                              state.showTrash
                                ? `
                                  <div class="trash-row-actions">
                                    <span class="deleted-meta">Eliminado ${escapeHtml(formatDeletedAt(row.deletedAt))}</span>
                                    <button type="button" class="btn btn-primary btn-sm" data-restore-id="${escapeHtml(row.id)}">Restaurar</button>
                                  </div>
                                `
                                : `
                                  <div class="row-actions">
                                    <button class="btn btn-secondary btn-sm" data-edit-id="${escapeHtml(row.id)}">Editar</button>
                                    ${collection === "aprendices"
                                      ? `<button type="button" class="btn btn-soft btn-sm" data-toggle-status-id="${escapeHtml(row.id)}">${row.estado === "Activo" ? "Desactivar" : "Activar"}</button>`
                                      : ""}
                                    <button class="btn btn-danger-soft btn-sm" data-delete-id="${escapeHtml(row.id)}">Eliminar</button>
                                  </div>
                                `
                            }
                          </td>
                        </tr>
                      `
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  els.content.querySelectorAll("[data-trash-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTrash = btn.dataset.trashMode === "trash";
      if (state.showTrash === nextTrash) return;
      state.showTrash = nextTrash;
      state.search = "";
      state.statusFilter = "ALL";
      renderCollectionView(collection);
    });
  });

  const searchInput = document.getElementById("table-search");
  searchInput.addEventListener("input", (e) => {
    state.search = e.target.value;
    renderCollectionView(collection);
    const nextInput = document.getElementById("table-search");
    nextInput.focus();
    nextInput.setSelectionRange(state.search.length, state.search.length);
  });

  const statusSel = document.getElementById("table-status-filter");
  if (statusSel) {
    statusSel.addEventListener("change", (e) => {
      state.statusFilter = e.target.value;
      renderCollectionView(collection);
    });
  }

  els.content.querySelectorAll("[data-edit-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const row = findById(collection, btn.dataset.editId, false);
      if (row) openRecordModal(collection, row);
    });
  });

  els.content.querySelectorAll("[data-delete-id]").forEach((btn) => {
    btn.addEventListener("click", () => deleteRecord(collection, btn.dataset.deleteId));
  });

  els.content.querySelectorAll("[data-restore-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await restoreRecord(collection, btn.dataset.restoreId);
      } finally {
        btn.disabled = false;
      }
    });
  });

  els.content.querySelectorAll("[data-toggle-status-id]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      try {
        await toggleStudentStatus(btn.dataset.toggleStatusId);
      } finally {
        btn.disabled = false;
      }
    });
  });
}

async function toggleStudentStatus(id) {
  const student = findById("aprendices", id, false);
  if (!student) return;
  const estado = student.estado === "Activo" ? "Inactivo" : "Activo";
  try {
    await apiRequest(`/aprendices/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: { estado },
      success: `Estado actualizado a ${estado}.`,
    });
    await syncAllData(true);
  } catch (error) {
    showRequestError(error, "No se pudo cambiar el estado");
  }
}

async function deleteRecord(collection, id) {
  const row = findById(collection, id, false);
  const label = getRecordDisplayName(collection, row);
  if (!confirm(`¿Eliminar temporalmente a ${label} de ${COLLECTIONS[collection].label}? Al recargar la página volverá a aparecer.`)) {
    return;
  }
  state.sessionDeleted[collection].set(String(id), new Date().toISOString());
  applyCollectionData(collection, state.allDb[collection]);
  updateNavCounts();
  render();
  showToast("Registro ocultado. Al recargar la página volverá a aparecer.", false, {
    label: "Deshacer",
    onClick: () => restoreRecord(collection, id),
  });
}

async function restoreRecord(collection, id) {
  const key = String(id);
  if (state.sessionDeleted[collection]?.has(key)) {
    state.sessionDeleted[collection].delete(key);
    const cleaned = state.allDb[collection].map((row) => {
      if (String(row.id) !== key) return row;
      const { deletedAt: _removed, ...restored } = row;
      return restored;
    });
    applyCollectionData(collection, cleaned);
    updateNavCounts();
    render();
    showToast("Registro restaurado.");
    return;
  }
  try {
    await apiRequest(`/${collection}/${encodeURIComponent(id)}/restore`, {
      method: "POST",
      success: "Registro restaurado correctamente.",
    });
    await syncAllData(true);
  } catch (err) {
    showRequestError(err, "No se pudo restaurar el registro");
  }
}

function getFieldHint(field) {
  if (field.hint) return field.hint;
  if (field.type === "number") return `De ${field.min} a ${field.max}.`;
  if (field.minLength !== undefined) {
    return `De ${field.minLength} a ${field.maxLength} ${field.digitsOnly ? "dígitos" : "caracteres"}.`;
  }
  if (field.maxLength !== undefined) return `Máximo ${field.maxLength} caracteres.`;
  return "";
}

function openRecordModal(collection, existing = null) {
  const cfg = COLLECTIONS[collection];
  state.editing = { collection, id: existing?.id ?? null };
  els.modalTitle.textContent = existing
    ? `Editar ${cfg.singular}`
    : `Nuevo ${cfg.singular}`;
  els.modalSubtitle.textContent = existing
    ? "Actualiza la información del registro"
    : "Completa los datos para registrar";

  const fieldsHtml = cfg.fields
    .map((f) => {
      const val = existing ? existing[f.key] : f.default ?? "";
      const fullClass = f.full ? " full" : "";
      const requiredAttr = f.required ? "required" : "";
      const hint = getFieldHint(f);
      const hintId = `f-${f.key}-hint`;
      const hintAttr = hint ? `aria-describedby="${hintId}"` : "";
      const hintHtml = hint ? `<p class="muted-small" id="${hintId}">${hint}</p>` : "";
      const errorHtml = `<p class="field-error" id="f-${f.key}-error" hidden></p>`;

      if (f.type === "boolean") {
        const checked = existing ? Boolean(existing[f.key]) : Boolean(f.default);
        return `
          <div class="field${fullClass}">
            <label>${f.label}</label>
            <label class="checkbox-row">
              <input type="checkbox" id="f-${f.key}" name="${f.key}" ${checked ? "checked" : ""} />
              <span>Habilitado</span>
            </label>
            ${errorHtml}
          </div>
        `;
      }

      if (f.type === "select") {
        return `
          <div class="field${fullClass}">
            <label for="f-${f.key}">${f.label}</label>
            <select class="select" id="f-${f.key}" name="${f.key}" ${requiredAttr} ${hintAttr}>
              <option value="">Selecciona una opción</option>
              ${f.options
                .map(
                  (opt) =>
                    `<option value="${escapeHtml(opt)}" ${
                      String(val) === String(opt) ? "selected" : ""
                    }>${escapeHtml(f.optionLabels?.[opt] ?? opt)}</option>`
                )
                .join("")}
            </select>
            ${hintHtml}
            ${errorHtml}
          </div>
        `;
      }

      if (f.type === "municipality") {
        const depVal = existing ? existing[f.dependsOn] ?? "" : "";
        const municipios = getMunicipiosByDepartamento(depVal);
        const placeholder = municipios.length === 0
          ? "Primero selecciona un departamento"
          : "Selecciona un municipio";
        return `
          <div class="field${fullClass}">
            <label for="f-${f.key}">${f.label}</label>
            <select
              class="select"
              id="f-${f.key}"
              name="${f.key}"
              data-depends-on="${escapeHtml(f.dependsOn)}"
              ${municipios.length === 0 ? "disabled" : ""}
              ${requiredAttr}
              ${hintAttr}
            >
              <option value="">${placeholder}</option>
              ${municipios
                .map(
                  (mun) =>
                    `<option value="${escapeHtml(mun)}" ${
                      String(val) === String(mun) ? "selected" : ""
                    }>${escapeHtml(mun)}</option>`
                )
                .join("")}
            </select>
            ${hintHtml}
            ${errorHtml}
          </div>
        `;
      }

      if (f.type === "relation") {
        const relatedList = state.db[f.target] ?? [];
        return `
          <div class="field${fullClass}">
            <label for="f-${f.key}">${f.label}</label>
            <select class="select" id="f-${f.key}" name="${f.key}" ${requiredAttr}>
              <option value="">Seleccione...</option>
              ${relatedList
                .map((item) => {
                  const selected = String(val) === String(item.id) ? "selected" : "";
                  return `<option value="${escapeHtml(item.id)}" ${selected}>${escapeHtml(
                    formatRelationLabel(f.target, item)
                  )}</option>`;
                })
                .join("")}
            </select>
            ${errorHtml}
          </div>
        `;
      }

      if (f.type === "textarea") {
        return `
          <div class="field${fullClass}">
            <label for="f-${f.key}">${f.label}</label>
            <textarea class="textarea" id="f-${f.key}" name="${f.key}" rows="3" ${requiredAttr} ${hintAttr}>${escapeHtml(
          val
        )}</textarea>
            ${hintHtml}
            ${errorHtml}
          </div>
        `;
      }

      const dateMax = f.type === "date" && f.minAge !== undefined
        ? (() => {
            const limit = new Date();
            limit.setFullYear(limit.getFullYear() - f.minAge);
            return `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, "0")}-${String(limit.getDate()).padStart(2, "0")}`;
          })()
        : f.max;

      return `
        <div class="field${fullClass}">
          <label for="f-${f.key}">${f.label}</label>
          <input
            class="input"
            id="f-${f.key}"
            name="${f.key}"
            type="${f.type}"
            ${f.digitsOnly ? 'inputmode="numeric" pattern="[0-9]+"' : ""}
            value="${escapeHtml(val)}"
            ${f.min !== undefined ? `min="${f.min}"` : ""}
            ${dateMax !== undefined ? `max="${dateMax}"` : ""}
            ${f.step !== undefined ? `step="${f.step}"` : ""}
            ${f.placeholder ? `placeholder="${escapeHtml(f.placeholder)}"` : ""}
            ${requiredAttr}
            ${hintAttr}
          />
          ${hintHtml}
          ${errorHtml}
        </div>
      `;
    })
    .join("");

  els.modalForm.innerHTML = `
    <div class="modal-scroll-area">
      <p class="form-validation-summary" id="form-validation-summary" role="alert"></p>
      <div class="form-grid">${fieldsHtml}</div>
    </div>
    <div class="modal-actions">
      <button type="button" class="btn btn-secondary" id="modal-cancel">Cancelar</button>
      <button type="submit" class="btn btn-primary">${existing ? "Guardar cambios" : "Guardar"}</button>
    </div>
  `;

  document.getElementById("modal-cancel").addEventListener("click", closeRecordModal);
  els.modal.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function closeRecordModal() {
  els.modal.classList.add("hidden");
  document.body.classList.remove("modal-open");
  state.editing = null;
}

function syncMunicipalityControl(depControl) {
  const munControl = els.modalForm.querySelector(`select[data-depends-on="${depControl.name}"]`);
  if (!munControl) return;
  const municipios = getMunicipiosByDepartamento(depControl.value);
  const previous = munControl.value;
  if (municipios.length === 0) {
    munControl.innerHTML = '<option value="">Primero selecciona un departamento</option>';
    munControl.value = "";
    munControl.disabled = true;
  } else {
    munControl.innerHTML = [
      '<option value="">Selecciona un municipio</option>',
      ...municipios.map((mun) => `<option value="${escapeHtml(mun)}">${escapeHtml(mun)}</option>`),
    ].join("");
    munControl.disabled = false;
    if (municipios.includes(previous)) {
      munControl.value = previous;
    } else if (municipios.length === 1) {
      munControl.value = municipios[0];
    } else {
      munControl.value = "";
    }
  }
  if (munControl.getAttribute("aria-invalid") === "true") {
    const field = COLLECTIONS[state.editing.collection].fields.find((item) => item.key === munControl.name);
    setFormFieldError(munControl, getFormFieldError(field, munControl, readRecordValue(field, munControl)));
    updateFormValidationSummary();
  }
}

function readRecordValue(field, control) {
  if (field.type === "boolean") return control.checked;
  if (field.type === "number") return control.value === "" ? null : control.valueAsNumber;
  const value = control.value.trim();
  if (field.type === "relation") return findById(field.target, value)?.id ?? value;
  return value;
}

function getFormFieldError(field, control, value) {
  if (control.validity.badInput) {
    return field.type === "date" ? "Ingresa una fecha válida." : "Ingresa un número válido.";
  }
  if (field.type === "number" && /e/i.test(control.value)) {
    return "Escribe el número sin usar letras.";
  }
  return validateField(field, value) ??
    (control.validity.typeMismatch ? "Ingresa un correo electrónico válido." : "");
}

function setFormFieldError(control, message) {
  const error = document.getElementById(`${control.id}-error`);
  error.textContent = message;
  error.hidden = !message;
  control.setCustomValidity(message);
  const descriptions = [document.getElementById(`${control.id}-hint`)?.id, message && error.id]
    .filter(Boolean);
  if (descriptions.length) control.setAttribute("aria-describedby", descriptions.join(" "));
  else control.removeAttribute("aria-describedby");
  if (message) control.setAttribute("aria-invalid", "true");
  else control.removeAttribute("aria-invalid");
}

function updateFormValidationSummary() {
  const count = els.modalForm.querySelectorAll('[aria-invalid="true"]').length;
  const summary = document.getElementById("form-validation-summary");
  const message = count === 0 ? ""
    : count === 1 ? "Revisa el campo marcado." : `Revisa los ${count} campos marcados.`;
  if (summary.textContent !== message) summary.textContent = message;
}

function flagNumericLetters(control, text) {
  const numeric = control.matches('input[type="number"], input[type="tel"], input[inputmode="numeric"]');
  if (!numeric || !/\p{L}/u.test(text)) return false;
  setFormFieldError(control, "Escribe el número sin usar letras.");
  updateFormValidationSummary();
  return true;
}

els.modalForm.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing || !/^\p{L}$/u.test(e.key)) return;
  if (flagNumericLetters(e.target, e.key)) e.preventDefault();
});

els.modalForm.addEventListener("paste", (e) => {
  if (flagNumericLetters(e.target, e.clipboardData?.getData("text/plain") ?? "")) {
    e.preventDefault();
  }
});

function revalidateStudentDocumentType() {
  if (!state.editing || state.editing.collection !== "aprendices") return;
  const docTypeCtrl = els.modalForm.elements.namedItem("tipoDocumento");
  const birthCtrl = els.modalForm.elements.namedItem("fechaNacimiento");
  if (!docTypeCtrl || !birthCtrl) return;
  const docTypeField = COLLECTIONS.aprendices.fields.find((item) => item.key === "tipoDocumento");
  const birthField = COLLECTIONS.aprendices.fields.find((item) => item.key === "fechaNacimiento");
  const docTypeVal = readRecordValue(docTypeField, docTypeCtrl);
  const birthVal = readRecordValue(birthField, birthCtrl);
  const baseErr = getFormFieldError(docTypeField, docTypeCtrl, docTypeVal);
  const crossIssue = !baseErr && !getFormFieldError(birthField, birthCtrl, birthVal)
    ? validateRecordCrossFields("aprendices", { tipoDocumento: docTypeVal, fechaNacimiento: birthVal })
    : null;
  setFormFieldError(docTypeCtrl, baseErr || crossIssue?.error || "");
  updateFormValidationSummary();
}

els.modalForm.addEventListener("input", (e) => {
  const control = e.target;
  if (!state.editing || flagNumericLetters(control, control.value)) return;
  if (state.editing.collection === "aprendices" && (control.name === "tipoDocumento" || control.name === "fechaNacimiento")) {
    const field = COLLECTIONS.aprendices.fields.find((item) => item.key === control.name);
    if (control.getAttribute("aria-invalid") === "true") {
      setFormFieldError(control, getFormFieldError(field, control, readRecordValue(field, control)));
    }
    revalidateStudentDocumentType();
    return;
  }
  if (control.getAttribute("aria-invalid") !== "true") return;
  const field = COLLECTIONS[state.editing.collection].fields.find((item) => item.key === control.name);
  const value = readRecordValue(field, control);
  setFormFieldError(control, getFormFieldError(field, control, value));
  updateFormValidationSummary();
});

els.modalForm.addEventListener("change", (e) => {
  const control = e.target;
  if (!state.editing) return;
  if (control.name === "departamento") {
    syncMunicipalityControl(control);
  }
  if (control.getAttribute("aria-invalid") === "true" || control.name === "fechaNacimiento") {
    const field = COLLECTIONS[state.editing.collection].fields.find((item) => item.key === control.name);
    if (field) {
      setFormFieldError(control, getFormFieldError(field, control, readRecordValue(field, control)));
      updateFormValidationSummary();
    }
  }
  if (state.editing.collection === "aprendices" && (control.name === "tipoDocumento" || control.name === "fechaNacimiento")) {
    revalidateStudentDocumentType();
  }
});

els.modalForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const editing = state.editing;
  if (!editing) return;
  const submit = els.modalForm.querySelector('[type="submit"]');
  if (submit.disabled) return;
  const { collection, id } = editing;
  const cfg = COLLECTIONS[collection];
  const payload = {};
  let firstInvalid = null;
  for (const field of cfg.fields) {
    const control = els.modalForm.elements.namedItem(field.key);
    const value = readRecordValue(field, control);
    payload[field.key] = value;
    const error = getFormFieldError(field, control, value);
    setFormFieldError(control, error);
    if (error) firstInvalid ??= control;
  }
  if (!firstInvalid) {
    const crossIssue = validateRecordCrossFields(collection, payload);
    if (crossIssue) {
      const control = els.modalForm.elements.namedItem(crossIssue.field);
      if (control) {
        setFormFieldError(control, crossIssue.error);
        firstInvalid = control;
      }
    }
  }
  updateFormValidationSummary();
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  submit.disabled = true;
  try {
    if (collection === "aprendices") {
      const students = await apiRequest("/aprendices");
      if (state.editing !== editing) return;
      if (hasDuplicateDocument(students, payload.documento, id)) {
        const control = els.modalForm.elements.namedItem("documento");
        setFormFieldError(control, DUPLICATE_DOCUMENT_ERROR);
        updateFormValidationSummary();
        control.focus();
        return;
      }
    }
    if (id !== null) {
      await apiRequest(`/${collection}/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: payload,
        success: `${cfg.singular} actualizado correctamente.`,
      });
    } else {
      await apiRequest(`/${collection}`, {
        method: "POST",
        body: payload,
        success: `${cfg.singular} registrado correctamente.`,
      });
    }
    if (state.editing === editing) closeRecordModal();
    await syncAllData(true);
  } catch (err) {
    const control = state.editing === editing && err.field
      ? els.modalForm.elements.namedItem(err.field) : null;
    if (control) {
      setFormFieldError(control, err.message);
      updateFormValidationSummary();
      control.focus();
    } else {
      showRequestError(err, "No se pudo guardar el registro");
    }
  } finally {
    submit.disabled = false;
  }
});

const sidebarPreferenceKey = "sena.sidebarHidden";

function setSidebarHidden(hidden) {
  const label = hidden ? "Mostrar menú" : "Ocultar menú";
  els.sidebar.hidden = hidden;
  els.sidebarToggle.setAttribute("aria-expanded", String(!hidden));
  els.sidebarToggle.setAttribute("aria-label", label);
  els.sidebarToggle.title = label;
}

try {
  setSidebarHidden(localStorage.getItem(sidebarPreferenceKey) === "true");
} catch {
  // El menú arranca abierto si el navegador no permite leer la preferencia.
}

els.sidebarToggle.addEventListener("click", () => {
  if (MOBILE_MEDIA.matches) {
    if (els.mobileSheet.classList.contains("hidden")) openMobileSheet();
    else closeMobileSheet();
    return;
  }
  const hidden = !els.sidebar.hidden;
  setSidebarHidden(hidden);
  try {
    localStorage.setItem(sidebarPreferenceKey, String(hidden));
  } catch {
    // El menú sigue funcionando durante la visita sin almacenamiento local.
  }
});

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchView(btn.dataset.view);
    if (btn === els.backToSummaryBtn) els.viewTitle.focus();
  });
});

document.querySelectorAll(".bottom-nav-item[data-view]").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view, { scrollTop: true }));
});

els.mobileMoreBtn.addEventListener("click", () => {
  if (els.mobileSheet.classList.contains("hidden")) openMobileSheet();
  else closeMobileSheet();
});

els.mobileSheetClose.addEventListener("click", closeMobileSheet);

els.mobileSheet.addEventListener("click", (e) => {
  if (e.target === els.mobileSheet) closeMobileSheet();
});

document.querySelectorAll(".sheet-tile[data-sheet-view]").forEach((tile) => {
  tile.addEventListener("click", () => switchView(tile.dataset.sheetView, { scrollTop: true }));
});

els.mobileSyncBtn.addEventListener("click", async () => {
  closeMobileSheet();
  await syncAllData(false);
});

els.primaryBtn.addEventListener("click", () => {
  if (state.view === "dashboard") {
    openRecordModal("aprendices");
  } else if (COLLECTIONS[state.view]) {
    openRecordModal(state.view);
  }
});

els.syncAllBtn.addEventListener("click", () => syncAllData(false));
els.modalClose.addEventListener("click", closeRecordModal);

els.modal.addEventListener("click", (e) => {
  if (e.target === els.modal) closeRecordModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!els.mobileSheet.classList.contains("hidden")) closeMobileSheet();
    if (!els.modal.classList.contains("hidden")) closeRecordModal();
  }
});

syncAllData(true);
