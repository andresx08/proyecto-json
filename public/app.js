import { requestJson } from "./api.js";
import { COLLECTIONS, DUPLICATE_DOCUMENT_ERROR, hasDuplicateDocument, validateField } from "./record-validation.js";

const JSON_TEMPLATES = {
  aprendices: {
    aprendices: [
      {
        documento: "1004567890",
        nombres: "Sofía",
        apellidos: "Castro Vargas",
        correo: "sofia.castro@example.com",
        telefono: "3157778899",
        fechaNacimiento: "2004-03-22",
        ciudad: "Neiva",
        estado: "Activo",
      },
    ],
  },
  programas: {
    programas: [
      {
        nombre: "Gestión de Redes de Datos",
        codigo: "GRD",
        nivel: "Tecnólogo",
        duracion: 24,
        estado: true,
      },
    ],
  },
  cursos: {
    cursos: [
      {
        nombre: "Node.js y APIs REST",
        descripcion: "Construcción de servicios backend con JavaScript y JSON",
        horas: 40,
        instructorId: 1,
        estado: "Disponible",
      },
    ],
  },
  matriculas: {
    matriculas: [
      {
        aprendizId: 2,
        cursoId: 2,
        fechaMatricula: new Date().toISOString().slice(0, 10),
        estado: "Matriculado",
      },
    ],
  },
  calificaciones: {
    calificaciones: [
      {
        matriculaId: 1,
        nota: 4.8,
        observacion: "Excelente dominio técnico",
        fecha: new Date().toISOString().slice(0, 10),
      },
    ],
  },
};

const state = {
  view: "dashboard",
  db: {
    programas: [],
    aprendices: [],
    instructores: [],
    cursos: [],
    matriculas: [],
    calificaciones: [],
  },
  search: "",
  statusFilter: "ALL",
  jsonSource: "ALL",
  jsonQuery: "",
  jsonFeedTarget: "AUTO",
  jsonDraft: JSON.stringify(JSON_TEMPLATES.aprendices, null, 2),
  logs: [],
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
  exportTopBtn: document.getElementById("btn-export-top"),
  syncAllBtn: document.getElementById("btn-sync-all"),
  modal: document.getElementById("record-modal"),
  modalTitle: document.getElementById("modal-title"),
  modalSubtitle: document.getElementById("modal-subtitle"),
  modalForm: document.getElementById("record-form"),
  modalClose: document.getElementById("modal-close"),
  previewModal: document.getElementById("json-preview-modal"),
  previewTitle: document.getElementById("preview-title"),
  previewCode: document.getElementById("preview-code"),
  previewClose: document.getElementById("preview-close"),
  previewCopy: document.getElementById("preview-copy"),
  previewOk: document.getElementById("preview-ok"),
  toastContainer: document.getElementById("toast-container"),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(message, isError = false) {
  const toast = document.createElement("div");
  toast.className = `toast${isError ? " error" : ""}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

function logApi(method, path, status, detail = "") {
  state.logs.unshift({
    time: new Date().toLocaleTimeString(),
    method,
    path,
    status,
    detail,
  });
  if (state.logs.length > 30) {
    state.logs.length = 30;
  }
}

const HTTP_STATUS_TEXT = { 200: "OK", 201: "Created", 404: "Not Found" };

function showHttpResult(status, message, isError = false) {
  const label = HTTP_STATUS_TEXT[status];
  showToast(`HTTP ${status}${label ? ` ${label}` : ""} · ${message}`, isError);
}

function showRequestError(error, message) {
  if (error.status) showHttpResult(error.status, `${message}: ${error.message}`, true);
  else showToast(`${message}: ${error.message}`, true);
}

async function apiRequest(path, { method = "GET", body, detail = "", success } = {}) {
  try {
    const { data, status } = await requestJson(path, { method, body });
    logApi(method, path, status, detail);
    if (success) showHttpResult(status, success);
    return data;
  } catch (error) {
    if (error.status) logApi(method, path, error.status, detail);
    throw error;
  }
}

function setServerOnline(online) {
  els.serverStatus.classList.remove("online", "offline");
  els.serverStatus.classList.add(online ? "online" : "offline");
  els.serverStatus.querySelector(".status-text").textContent = online
    ? `Conectado · ${window.location.host}`
    : "Sin conexión con el servidor";
}

async function syncAllData(silent = false) {
  try {
    const snapshot = await apiRequest("/api/json", {
      detail: "Carga completa",
      success: silent ? "" : "Datos actualizados.",
    });
    state.db = {
      programas: Array.isArray(snapshot.programas) ? snapshot.programas : [],
      aprendices: Array.isArray(snapshot.aprendices) ? snapshot.aprendices : [],
      instructores: Array.isArray(snapshot.instructores) ? snapshot.instructores : [],
      cursos: Array.isArray(snapshot.cursos) ? snapshot.cursos : [],
      matriculas: Array.isArray(snapshot.matriculas) ? snapshot.matriculas : [],
      calificaciones: Array.isArray(snapshot.calificaciones) ? snapshot.calificaciones : [],
      ...snapshot,
    };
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
    const el = document.querySelector(`[data-count="${key}"]`);
    if (el) {
      const list = state.db[key];
      el.textContent = Array.isArray(list) ? list.length : 0;
    }
  }
}

function findById(collection, id) {
  const list = state.db[collection] ?? [];
  return list.find((item) => String(item.id) === String(id));
}

function formatRelationLabel(target, item) {
  if (!item) return "—";
  if (target === "instructores" || target === "aprendices") {
    return `${item.nombres ?? ""} ${item.apellidos ?? ""}`.trim() || `#${item.id}`;
  }
  if (target === "cursos") {
    return item.nombre ?? `#${item.id}`;
  }
  if (target === "matriculas") {
    const aprendiz = findById("aprendices", item.aprendizId);
    const curso = findById("cursos", item.cursoId);
    const aName = aprendiz ? `${aprendiz.nombres} ${aprendiz.apellidos}` : `Aprendiz #${item.aprendizId}`;
    const cName = curso ? curso.nombre : `Curso #${item.cursoId}`;
    return `#${item.id} · ${aName} — ${cName}`;
  }
  return item.nombre ?? `#${item.id}`;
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

function downloadJsonFile(data, filename = "db.json") {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function switchView(view) {
  state.view = view;
  state.search = "";
  state.statusFilter = "ALL";
  els.backToSummaryBtn.hidden = view === "dashboard";
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", !btn.hidden && btn.dataset.view === view);
  });
  render();
  if (Object.hasOwn(COLLECTIONS, view)) refreshCollection(view);
}

async function refreshCollection(collection) {
  try {
    const rows = await apiRequest(`/${collection}`, {
      detail: "Consulta de la colección",
      success: "Consulta completada.",
    });
    if (state.view !== collection) return;
    state.db[collection] = rows;
    updateNavCounts();
    renderCollectionView(collection);
  } catch (error) {
    if (state.view === collection) showRequestError(error, "No se pudo consultar la sección");
  }
}

function render() {
  if (state.view === "dashboard") {
    els.viewTitle.textContent = "Resumen general";
    els.viewSubtitle.innerHTML =
      `Conectado a <code>${escapeHtml(window.location.origin)}/</code> · Lee y alimenta <code>db.json</code> en tiempo real`;
    els.primaryBtn.textContent = "+ Nuevo Aprendiz";
    renderDashboard();
  } else if (COLLECTIONS[state.view]) {
    const cfg = COLLECTIONS[state.view];
    els.viewTitle.textContent = cfg.label;
    els.viewSubtitle.textContent = cfg.description;
    els.primaryBtn.textContent = `+ Nuevo ${cfg.singular}`;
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

  const recentCalificaciones = [...calificaciones].slice(-5).reverse();
  const recentMatriculas = [...matriculas].slice(-5).reverse();

  els.content.innerHTML = `
    <div class="sena-hero">
      <div class="sena-hero-copy">
        <div class="sena-hero-tag">
          <img src="./sena-logo.png" alt="SENA" />
          <span>Servicio Nacional de Aprendizaje · SENA</span>
        </div>
        <h3>Plataforma de Gestión Académica</h3>
        <p>
          Administra programas de formación, aprendices, instructores, cursos, matrículas y
          calificaciones en tiempo real desde <code>db.json</code>.
        </p>
        <div class="sena-hero-metrics">
          <span class="hero-chip">Aprendices activos: ${activos}</span>
          <span class="hero-chip">Programas: ${programas.length}</span>
          <span class="hero-chip">Promedio notas: ${avgNota}</span>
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
            <div class="stat-card" data-jump="${key}">
              <div class="stat-top">
                <div class="stat-label">${cfg.label}</div>
                <div class="stat-icon">${COLLECTION_ICONS[key] ?? ""}</div>
              </div>
              <div class="stat-value">${count}</div>
              <div class="stat-hint">Gestionar ${cfg.label.toLowerCase()} →</div>
            </div>
          `;
        })
        .join("")}
    </div>

    <div class="card">
      <div class="card-header">
        <h3>Acciones rápidas SENA</h3>
        <span class="badge badge-success">Promedio notas: ${avgNota} · Aprendices activos: ${activos}</span>
      </div>
      <div class="card-body quick-actions">
        <button class="btn btn-primary" data-quick-new="aprendices">+ Registrar Aprendiz</button>
        <button class="btn btn-secondary" data-quick-new="programas">+ Nuevo Programa</button>
        <button class="btn btn-secondary" data-quick-new="cursos">+ Crear Curso</button>
        <button class="btn btn-secondary" data-quick-new="matriculas">+ Nueva Matrícula</button>
        <button class="btn btn-secondary" data-quick-new="calificaciones">+ Registrar Calificación</button>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>Últimas matrículas</h3>
          <button class="btn btn-secondary btn-sm" data-jump="matriculas">Ver todas</button>
        </div>
        <div class="table-wrap">
          <table>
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
                            <td>${escapeHtml(formatRelationLabel("aprendices", aprendiz))}</td>
                            <td>${escapeHtml(formatRelationLabel("cursos", curso))}</td>
                            <td>${escapeHtml(m.fechaMatricula)}</td>
                            <td>${renderStatusBadge(m.estado)}</td>
                          </tr>
                        `;
                      })
                      .join("")
              }
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Últimas calificaciones</h3>
          <button class="btn btn-secondary btn-sm" data-jump="calificaciones">Ver todas</button>
        </div>
        <div class="table-wrap">
          <table>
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
                            <td>${escapeHtml(formatRelationLabel("matriculas", mat))}</td>
                            <td>${renderGradeBadge(c.nota)}</td>
                            <td>${escapeHtml(c.observacion)}</td>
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
  `;

  els.content.querySelectorAll("[data-jump]").forEach((el) => {
    el.addEventListener("click", () => switchView(el.dataset.jump));
  });
  els.content.querySelectorAll("[data-quick-new]").forEach((el) => {
    el.addEventListener("click", () => openRecordModal(el.dataset.quickNew));
  });
}

function getRowDisplayCells(collection, row) {
  switch (collection) {
    case "programas":
      return [
        `<code>${escapeHtml(row.id)}</code>`,
        `<strong>${escapeHtml(row.nombre)}</strong>`,
        `<code>${escapeHtml(row.codigo)}</code>`,
        escapeHtml(row.nivel),
        `${escapeHtml(row.duracion)} meses`,
        renderStatusBadge(row.estado),
      ];
    case "aprendices":
      return [
        `<code>${escapeHtml(row.id)}</code>`,
        escapeHtml(row.documento),
        `<strong>${escapeHtml(`${row.nombres ?? ""} ${row.apellidos ?? ""}`.trim())}</strong>`,
        escapeHtml(row.correo),
        escapeHtml(row.telefono),
        escapeHtml(row.ciudad),
        renderStatusBadge(row.estado),
      ];
    case "instructores":
      return [
        `<code>${escapeHtml(row.id)}</code>`,
        escapeHtml(row.documento),
        `<strong>${escapeHtml(`${row.nombres ?? ""} ${row.apellidos ?? ""}`.trim())}</strong>`,
        escapeHtml(row.correo),
        escapeHtml(row.especialidad),
        renderStatusBadge(row.estado),
      ];
    case "cursos": {
      const inst = findById("instructores", row.instructorId);
      return [
        `<code>${escapeHtml(row.id)}</code>`,
        `<strong>${escapeHtml(row.nombre)}</strong>`,
        `${escapeHtml(row.horas)} h`,
        escapeHtml(formatRelationLabel("instructores", inst)),
        renderStatusBadge(row.estado),
      ];
    }
    case "matriculas": {
      const ap = findById("aprendices", row.aprendizId);
      const cu = findById("cursos", row.cursoId);
      return [
        `<code>${escapeHtml(row.id)}</code>`,
        `<strong>${escapeHtml(formatRelationLabel("aprendices", ap))}</strong>`,
        escapeHtml(formatRelationLabel("cursos", cu)),
        escapeHtml(row.fechaMatricula),
        renderStatusBadge(row.estado),
      ];
    }
    case "calificaciones": {
      const mat = findById("matriculas", row.matriculaId);
      return [
        `<code>${escapeHtml(row.id)}</code>`,
        escapeHtml(formatRelationLabel("matriculas", mat)),
        renderGradeBadge(row.nota),
        escapeHtml(row.observacion),
        escapeHtml(row.fecha),
      ];
    }
    default:
      return [`<code>${escapeHtml(row.id)}</code>`, escapeHtml(JSON.stringify(row))];
  }
}

function getTableHeaders(collection) {
  switch (collection) {
    case "programas":
      return ["ID", "Nombre", "Código", "Nivel", "Duración", "Estado"];
    case "aprendices":
      return ["ID", "Documento", "Nombre completo", "Correo", "Teléfono", "Ciudad", "Estado"];
    case "instructores":
      return ["ID", "Documento", "Nombre completo", "Correo", "Especialidad", "Estado"];
    case "cursos":
      return ["ID", "Curso", "Intensidad horaria", "Instructor", "Estado"];
    case "matriculas":
      return ["ID", "Aprendiz", "Curso", "Fecha", "Estado"];
    case "calificaciones":
      return ["ID", "Matrícula", "Nota", "Observación", "Fecha"];
    default:
      return ["ID", "Datos"];
  }
}

function renderCollectionView(collection) {
  const rows = Array.isArray(state.db[collection]) ? state.db[collection] : [];
  const headers = getTableHeaders(collection);
  const query = state.search.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    const matchesStatus =
      state.statusFilter === "ALL" ||
      String(row.estado) === state.statusFilter;
    if (!matchesStatus) return false;
    if (!query) return true;
    return JSON.stringify(row).toLowerCase().includes(query);
  });

  const statusValues = Array.from(new Set(rows.map((r) => r.estado).filter((v) => v !== undefined)));

  els.content.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-group">
          <input
            type="search"
            class="input"
            id="table-search"
            placeholder="Buscar en ${COLLECTIONS[collection].label.toLowerCase()}..."
            value="${escapeHtml(state.search)}"
          />
          ${
            statusValues.length > 0
              ? `
              <select class="select" id="table-status-filter">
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
        <div class="toolbar-group">
          <span class="muted-small">${filtered.length} de ${rows.length} registros</span>
          <button class="btn btn-secondary btn-sm" id="btn-endpoint-json">
            Ver GET /${collection}
          </button>
          ${collection === "aprendices"
            ? '<button type="button" class="btn btn-secondary btn-sm" id="btn-test-not-found">Probar error 404</button>'
            : ""}
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              ${headers.map((h) => `<th>${h}</th>`).join("")}
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="${headers.length + 1}" class="empty-state">No hay registros que coincidan.</td></tr>`
                : filtered
                    .map(
                      (row) => `
                        <tr>
                          ${getRowDisplayCells(collection, row).map((cell) => `<td>${cell}</td>`).join("")}
                          <td>
                            <div class="row-actions">
                              <button class="btn btn-secondary btn-sm" data-json-id="${escapeHtml(row.id)}">JSON</button>
                              <button class="btn btn-secondary btn-sm" data-edit-id="${escapeHtml(row.id)}">Editar</button>
                              ${collection === "aprendices"
                                ? `<button type="button" class="btn btn-secondary btn-sm" data-toggle-status-id="${escapeHtml(row.id)}">${row.estado === "Activo" ? "Desactivar" : "Activar"}</button>`
                                : ""}
                              <button class="btn btn-danger btn-sm" data-delete-id="${escapeHtml(row.id)}">Eliminar</button>
                            </div>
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

  document.getElementById("btn-endpoint-json").addEventListener("click", async () => {
    try {
      const liveData = await apiRequest(`/${collection}`, {
        detail: `Consulta /${collection}`,
        success: "Consulta completada.",
      });
      openJsonPreview(`GET /${collection}`, liveData);
    } catch (err) {
      showRequestError(err, "No se pudo consultar la colección");
    }
  });

  els.content.querySelectorAll("[data-json-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const row = findById(collection, btn.dataset.jsonId);
      if (row) openJsonPreview(`/${collection}/${row.id}`, row);
    });
  });

  els.content.querySelectorAll("[data-edit-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const row = findById(collection, btn.dataset.editId);
      if (row) openRecordModal(collection, row);
    });
  });

  els.content.querySelectorAll("[data-delete-id]").forEach((btn) => {
    btn.addEventListener("click", () => deleteRecord(collection, btn.dataset.deleteId));
  });

  document.getElementById("btn-test-not-found")?.addEventListener("click", testNotFound);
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

async function testNotFound() {
  let testingMissingRecord = false;
  try {
    const students = await apiRequest("/aprendices");
    let missingId = "prueba-404";
    while (students.some((row) => String(row.id) === missingId)) missingId += "-";
    testingMissingRecord = true;
    await apiRequest(`/aprendices/${missingId}`, { detail: "Prueba de recurso inexistente" });
    showToast("La prueba no recibió el 404 esperado.", true);
  } catch (error) {
    if (testingMissingRecord && error.status === 404) {
      showHttpResult(404, "El aprendiz de la prueba no existe. Puedes seguir usando la página.", true);
      return;
    }
    showRequestError(error, "No se pudo completar la prueba");
  }
}

async function toggleStudentStatus(id) {
  const student = findById("aprendices", id);
  if (!student) return;
  const estado = student.estado === "Activo" ? "Inactivo" : "Activo";
  try {
    await apiRequest(`/aprendices/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: { estado },
      detail: "Cambio de estado",
      success: `Estado actualizado a ${estado}.`,
    });
    await syncAllData(true);
  } catch (error) {
    showRequestError(error, "No se pudo cambiar el estado");
  }
}

async function deleteRecord(collection, id) {
  if (!confirm(`¿Eliminar el registro #${id} de ${COLLECTIONS[collection].label}?`)) {
    return;
  }
  try {
    await apiRequest(`/${collection}/${encodeURIComponent(id)}`, {
      method: "DELETE",
      detail: `Eliminado #${id}`,
      success: "Registro eliminado.",
    });
    await syncAllData(true);
  } catch (err) {
    showRequestError(err, "No se pudo eliminar el registro");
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
    ? `Editar ${cfg.singular} #${existing.id}`
    : `Nuevo ${cfg.singular}`;
  els.modalSubtitle.textContent = existing
    ? `PUT /${collection}/${existing.id}`
    : `POST /${collection}`;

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
            <select class="select" id="f-${f.key}" name="${f.key}" ${requiredAttr}>
              <option value="">Selecciona una opción</option>
              ${f.options
                .map(
                  (opt) =>
                    `<option value="${escapeHtml(opt)}" ${
                      String(val) === String(opt) ? "selected" : ""
                    }>${escapeHtml(opt)}</option>`
                )
                .join("")}
            </select>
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
            ${f.max !== undefined ? `max="${f.max}"` : ""}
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
    <p class="form-validation-summary" id="form-validation-summary" role="alert"></p>
    <div class="form-grid">${fieldsHtml}</div>
    <div class="modal-actions">
      <button type="button" class="btn btn-secondary" id="modal-cancel">Cancelar</button>
      <button type="submit" class="btn btn-primary">${existing ? "Guardar cambios" : "Enviar al servidor"}</button>
    </div>
  `;

  document.getElementById("modal-cancel").addEventListener("click", closeRecordModal);
  els.modal.classList.remove("hidden");
}

function closeRecordModal() {
  els.modal.classList.add("hidden");
  state.editing = null;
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

els.modalForm.addEventListener("input", (e) => {
  const control = e.target;
  if (!state.editing || flagNumericLetters(control, control.value) ||
      control.getAttribute("aria-invalid") !== "true") return;
  const field = COLLECTIONS[state.editing.collection].fields.find((item) => item.key === control.name);
  const value = readRecordValue(field, control);
  setFormFieldError(control, getFormFieldError(field, control, value));
  updateFormValidationSummary();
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
  updateFormValidationSummary();
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  submit.disabled = true;
  try {
    if (collection === "aprendices") {
      const students = await apiRequest("/aprendices", { detail: "Validación de documento" });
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
        detail: `Actualizado #${id}`,
        success: `${cfg.singular} actualizado en db.json.`,
      });
    } else {
      await apiRequest(`/${collection}`, {
        method: "POST",
        body: payload,
        detail: `Creado en /${collection}`,
        success: `${cfg.singular} guardado en db.json.`,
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

function openJsonPreview(title, data) {
  els.previewTitle.textContent = title;
  els.previewCode.textContent = JSON.stringify(data, null, 2);
  els.previewModal.classList.remove("hidden");
}

function closeJsonPreview() {
  els.previewModal.classList.add("hidden");
}

async function fetchJsonViewData() {
  const path =
    state.jsonSource === "ALL"
      ? "/api/json"
      : `/${state.jsonSource}${state.jsonQuery ? `?${state.jsonQuery.replace(/^\?/, "")}` : ""}`;
  return apiRequest(path, { detail: "Lectura JSON" });
}

function renderJsonCenter() {
  const selectedData =
    state.jsonSource === "ALL" ? state.db : state.db[state.jsonSource] ?? [];

  els.content.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3>Recibir datos del JSON</h3>
          <div class="toolbar-group">
            <button class="btn btn-secondary btn-sm" id="btn-copy-live-json">Copiar</button>
            <button class="btn btn-secondary btn-sm" id="btn-download-live-json">Descargar</button>
          </div>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px;">
          <div class="toolbar-group">
            <select class="select" id="json-source-select">
              <option value="ALL" ${state.jsonSource === "ALL" ? "selected" : ""}>Base completa (/api/json)</option>
              ${Object.entries(COLLECTIONS)
                .map(
                  ([key, cfg]) =>
                    `<option value="${key}" ${state.jsonSource === key ? "selected" : ""}>/${key} (${cfg.label})</option>`
                )
                .join("")}
            </select>
            <input
              type="text"
              class="input"
              id="json-query-input"
              placeholder="Filtro opcional ej: estado=Activo"
              value="${escapeHtml(state.jsonQuery)}"
              ${state.jsonSource === "ALL" ? "disabled" : ""}
            />
            <button class="btn btn-primary btn-sm" id="btn-fetch-endpoint">Consultar</button>
          </div>
          <pre class="code-box" id="live-json-box">${escapeHtml(
            JSON.stringify(selectedData, null, 2)
          )}</pre>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3>Alimentar el servidor con JSON</h3>
          <div class="toolbar-group">
            <label class="btn btn-secondary btn-sm" for="json-file-input" style="cursor:pointer;">
              Cargar .json
            </label>
            <input type="file" id="json-file-input" accept=".json,application/json" style="display:none;" />
          </div>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px;">
          <div class="toolbar-group">
            <select class="select" id="json-feed-target">
              <option value="AUTO" ${state.jsonFeedTarget === "AUTO" ? "selected" : ""}>
                Objeto raíz completo (ej: {"aprendices":[...]})
              </option>
              ${Object.entries(COLLECTIONS)
                .map(
                  ([key, cfg]) =>
                    `<option value="${key}" ${
                      state.jsonFeedTarget === key ? "selected" : ""
                    }>Alimentar colección: ${cfg.label}</option>`
                )
                .join("")}
            </select>
            <button class="btn btn-secondary btn-sm" id="btn-load-current-db">Cargar DB actual</button>
            <button class="btn btn-secondary btn-sm" id="btn-format-json">Formatear</button>
          </div>

          <div class="quick-actions">
            ${Object.keys(JSON_TEMPLATES)
              .map(
                (key) =>
                  `<button class="btn btn-secondary btn-sm" data-template="${key}">Plantilla ${key}</button>`
              )
              .join("")}
          </div>

          <textarea class="json-editor" id="json-feed-editor" spellcheck="false">${escapeHtml(
            state.jsonDraft
          )}</textarea>

          <div class="toolbar-group" style="justify-content:space-between;">
            <button class="btn btn-primary" id="btn-merge-json">
              Alimentar / Fusionar (POST /api/json/merge)
            </button>
            <button class="btn btn-danger" id="btn-replace-json">
              Reemplazar todo (PUT /api/json)
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3>Bitácora de intercambio JSON con el servidor</h3>
        <span class="muted-small">Últimas peticiones HTTP</span>
      </div>
      <div class="card-body">
        <div class="log-list">
          ${
            state.logs.length === 0
              ? '<p class="muted-small">Aún no hay peticiones registradas.</p>'
              : state.logs
                  .map(
                    (item) => `
                      <div class="log-row">
                        <div>
                          <span class="badge ${item.status < 400 ? "badge-success" : "badge-danger"}">${escapeHtml(
                            item.method
                          )} ${item.status}</span>
                          <code>${escapeHtml(item.path)}</code>
                          <span class="muted-small">${escapeHtml(item.detail)}</span>
                        </div>
                        <span class="muted-small">${escapeHtml(item.time)}</span>
                      </div>
                    `
                  )
                  .join("")
          }
        </div>
      </div>
    </div>
  `;

  const sourceSelect = document.getElementById("json-source-select");
  const queryInput = document.getElementById("json-query-input");
  const liveBox = document.getElementById("live-json-box");
  const editor = document.getElementById("json-feed-editor");
  const targetSelect = document.getElementById("json-feed-target");

  sourceSelect.addEventListener("change", async (e) => {
    state.jsonSource = e.target.value;
    queryInput.disabled = state.jsonSource === "ALL";
    if (state.jsonSource === "ALL") state.jsonQuery = "";
    try {
      const data = await fetchJsonViewData();
      liveBox.textContent = JSON.stringify(data, null, 2);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  queryInput.addEventListener("input", (e) => {
    state.jsonQuery = e.target.value;
  });

  document.getElementById("btn-fetch-endpoint").addEventListener("click", async () => {
    try {
      const data = await fetchJsonViewData();
      liveBox.textContent = JSON.stringify(data, null, 2);
      showToast("JSON consultado desde el servidor");
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById("btn-copy-live-json").addEventListener("click", async () => {
    await navigator.clipboard.writeText(liveBox.textContent);
    showToast("JSON copiado al portapapeles");
  });

  document.getElementById("btn-download-live-json").addEventListener("click", () => {
    try {
      downloadJsonFile(
        JSON.parse(liveBox.textContent),
        state.jsonSource === "ALL" ? "db.json" : `${state.jsonSource}.json`
      );
    } catch {
      downloadJsonFile(state.db, "db.json");
    }
  });

  targetSelect.addEventListener("change", (e) => {
    state.jsonFeedTarget = e.target.value;
  });

  editor.addEventListener("input", (e) => {
    state.jsonDraft = e.target.value;
  });

  document.querySelectorAll("[data-template]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tpl = JSON_TEMPLATES[btn.dataset.template];
      state.jsonDraft = JSON.stringify(tpl, null, 2);
      state.jsonFeedTarget = "AUTO";
      targetSelect.value = "AUTO";
      editor.value = state.jsonDraft;
    });
  });

  document.getElementById("btn-load-current-db").addEventListener("click", () => {
    state.jsonDraft = JSON.stringify(state.db, null, 2);
    state.jsonFeedTarget = "AUTO";
    targetSelect.value = "AUTO";
    editor.value = state.jsonDraft;
  });

  document.getElementById("btn-format-json").addEventListener("click", () => {
    try {
      const parsed = JSON.parse(editor.value);
      state.jsonDraft = JSON.stringify(parsed, null, 2);
      editor.value = state.jsonDraft;
      showToast("JSON válido y formateado");
    } catch (err) {
      showToast(`JSON inválido: ${err.message}`, true);
    }
  });

  document.getElementById("json-file-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    state.jsonDraft = text;
    editor.value = text;
    showToast(`Archivo ${file.name} cargado en el editor`);
  });

  function buildFeedPayload() {
    const parsed = JSON.parse(editor.value);
    if (state.jsonFeedTarget !== "AUTO") {
      if (Array.isArray(parsed)) {
        return { [state.jsonFeedTarget]: parsed };
      }
      if (parsed && typeof parsed === "object" && Array.isArray(parsed[state.jsonFeedTarget])) {
        return parsed;
      }
      return { [state.jsonFeedTarget]: [parsed] };
    }
    return parsed;
  }

  document.getElementById("btn-merge-json").addEventListener("click", async () => {
    try {
      const payload = buildFeedPayload();
      const result = await apiRequest("/api/json/merge", {
        method: "POST",
        body: payload,
        detail: "Alimentación JSON (merge)",
      });
      showToast(result.message ?? "JSON alimentado al servidor");
      await syncAllData(true);
    } catch (err) {
      showToast(`No se pudo alimentar JSON: ${err.message}`, true);
    }
  });

  document.getElementById("btn-replace-json").addEventListener("click", async () => {
    if (
      !confirm(
        "¿Reemplazar todo el contenido de db.json con el JSON del editor? Esta acción sobrescribe los registros actuales."
      )
    ) {
      return;
    }
    try {
      const parsed = JSON.parse(editor.value);
      const result = await apiRequest("/api/json", {
        method: "PUT",
        body: parsed,
        detail: "Reemplazo total db.json",
      });
      showToast(result.message ?? "Base JSON reemplazada");
      await syncAllData(true);
    } catch (err) {
      showToast(`Error reemplazando JSON: ${err.message}`, true);
    }
  });
}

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

// Navigation and global buttons
els.sidebarToggle.addEventListener("click", () => {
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

els.primaryBtn.addEventListener("click", () => {
  if (state.view === "dashboard") {
    openRecordModal("aprendices");
  } else if (COLLECTIONS[state.view]) {
    openRecordModal(state.view);
  }
});

els.exportTopBtn.addEventListener("click", () => {
  downloadJsonFile(state.db, "db.json");
  showToast("Descargando copia de db.json");
});

els.syncAllBtn.addEventListener("click", () => syncAllData(false));
els.modalClose.addEventListener("click", closeRecordModal);
els.previewClose.addEventListener("click", closeJsonPreview);
els.previewOk.addEventListener("click", closeJsonPreview);
els.previewCopy.addEventListener("click", async () => {
  await navigator.clipboard.writeText(els.previewCode.textContent);
  showToast("JSON copiado al portapapeles");
});

els.modal.addEventListener("click", (e) => {
  if (e.target === els.modal) closeRecordModal();
});
els.previewModal.addEventListener("click", (e) => {
  if (e.target === els.previewModal) closeJsonPreview();
});

syncAllData(true);
