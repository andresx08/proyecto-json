import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { App } from "@tinyhttp/app";
import { cors } from "@tinyhttp/cors";
import { watch } from "chokidar";
import { Low } from "lowdb";
import { JSONFile } from "lowdb/node";
import { json } from "milliparsec";
import { NormalizedAdapter } from "json-server/lib/adapters/normalized-adapter.js";
import { Observer } from "json-server/lib/adapters/observer.js";
import { createApp } from "json-server/lib/app.js";
import { randomId } from "json-server/lib/random-id.js";
import { Service } from "json-server/lib/service.js";
import {
  COLLECTIONS, DUPLICATE_DOCUMENT_ERROR, hasDuplicateDocument, isDeletedRecord, normalizeDocument, validateField, validateRecordCrossFields,
} from "./public/record-validation.js";

const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number.parseInt(process.env.PORT ?? "3000", 10);
const DB_FILE = resolve(process.cwd(), process.env.DB_FILE ?? "db.json");

if (!existsSync(DB_FILE)) {
  writeFileSync(DB_FILE, "{}\n", "utf-8");
} else if (readFileSync(DB_FILE, "utf-8").trim() === "") {
  writeFileSync(DB_FILE, "{}\n", "utf-8");
}

const adapter = new JSONFile(DB_FILE);
const observer = new Observer(new NormalizedAdapter(adapter));
const db = new Low(observer, {});
await db.read();

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getActiveItems(collectionData) {
  return Array.isArray(collectionData) ? collectionData.filter((row) => !isDeletedRecord(row)) : [];
}

function getRecordError(collection, item, database, partial = false, existing = null) {
  if (!isPlainObject(item)) return { error: "Cada registro debe ser un objeto JSON." };
  if (!Object.hasOwn(COLLECTIONS, collection)) return;

  for (const field of COLLECTIONS[collection].fields) {
    if (partial && !Object.hasOwn(item, field.key)) continue;
    const value = item[field.key];
    const error = validateField(field, value);
    if (error) return { error: `${field.label}: ${error}`, field: field.key };
    if (field.type === "relation") {
      const related = getActiveItems(database[field.target]);
      if (!related.some((row) => String(row?.id) === String(value))) {
        return { error: `${field.label}: el registro seleccionado no existe.`, field: field.key };
      }
    }
  }

  const combined = partial && isPlainObject(existing) ? { ...existing, ...item } : item;
  const crossIssue = validateRecordCrossFields(collection, combined);
  if (crossIssue) return crossIssue;
}

function requireValidRecord(collection, item, database, partial = false) {
  if (isDeletedRecord(item)) return;
  const issue = getRecordError(collection, item, database, partial);
  if (issue) {
    throw Object.assign(new Error(`${collection}: ${issue.error}`), { field: issue.field });
  }
}

function requireUniqueStudentDocuments(students) {
  const documents = new Set();
  for (const row of students) {
    if (isDeletedRecord(row)) continue;
    const document = normalizeDocument(row.documento);
    if (!document) continue;
    if (documents.has(document)) {
      throw Object.assign(new Error(DUPLICATE_DOCUMENT_ERROR), { status: 409, field: "documento" });
    }
    documents.add(document);
  }
}

function stripSoftDeleteMeta(body) {
  if (!isPlainObject(body)) return body;
  const { deletedAt: _ignored, ...clean } = body;
  return clean;
}

function filterCollectionByDeletion(rows, query = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (query.deleted === "only") return list.filter((row) => isDeletedRecord(row));
  if (query.includeDeleted === "true") return list;
  return list.filter((row) => !isDeletedRecord(row));
}

function filterByQueryParams(rows, query = {}) {
  const entries = Object.entries(query).filter(
    ([key, val]) => !["includeDeleted", "deleted"].includes(key) && val !== undefined && val !== ""
  );
  if (entries.length === 0) return rows;
  return rows.filter((row) =>
    entries.every(([key, val]) => String(row?.[key] ?? "") === String(val))
  );
}

function normalizeCollectionItems(collection, items) {
  return items.map((item) => {
    if (!isPlainObject(item)) {
      throw new Error(`${collection}: cada registro debe ser un objeto JSON.`);
    }
    const copy = { ...item };
    if (typeof copy.id === "number") {
      copy.id = copy.id.toString();
    } else if (copy.id === undefined || copy.id === "") {
      copy.id = randomId();
    }
    return copy;
  });
}

function normalizeDatabasePayload(payload) {
  if (!isPlainObject(payload)) {
    throw new Error("El JSON debe ser un objeto con colecciones.");
  }
  const normalized = Object.create(null);
  for (const [key, value] of Object.entries(payload)) {
    if (key === "$schema") continue;
    if (Array.isArray(value)) {
      normalized[key] = normalizeCollectionItems(key, value);
    } else if (Object.hasOwn(COLLECTIONS, key)) {
      throw new Error(`La colección "${key}" debe ser un arreglo de registros.`);
    } else if (isPlainObject(value)) {
      normalized[key] = { ...value };
    } else {
      throw new Error(`La clave "${key}" debe ser un arreglo o un objeto JSON.`);
    }
  }
  return normalized;
}

const server = new App();

server.use((req, res, next) => {
  const { method, url } = req;
  res.once("finish", () => {
    console.log(`${method} ${url.split("?")[0]} → ${res.statusCode} ${res.statusMessage}`);
  });
  next();
});

// CORS for /api/* custom routes
server.use(
  "/api",
  cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Accept"],
  })
);
server.options("/api/*", cors());
server.use("/api", json());

// Health & metadata endpoint
server.get("/api/health", (_req, res) => {
  const collections = Object.fromEntries(
    Object.entries(db.data).map(([key, val]) => [
      key,
      Array.isArray(val) ? getActiveItems(val).length : 1,
    ])
  );
  res.json({
    ok: true,
    host: HOST,
    port: listener.address().port,
    file: basename(DB_FILE),
    collections,
  });
});

// Receive full JSON snapshot from db.json
server.get("/api/json", async (req, res) => {
  await db.read();
  if (req.query?.includeDeleted === "true") {
    return res.json(db.data);
  }
  const activeSnapshot = Object.fromEntries(
    Object.entries(db.data).map(([key, val]) => [
      key,
      Array.isArray(val) ? getActiveItems(val) : val,
    ])
  );
  res.json(activeSnapshot);
});

// Feed / replace full JSON in db.json
server.put("/api/json", async (req, res) => {
  try {
    const normalized = normalizeDatabasePayload(req.body);
    for (const [collection, items] of Object.entries(normalized)) {
      if (!Array.isArray(items)) continue;
      for (const item of items) requireValidRecord(collection, item, normalized);
    }
    if (normalized.aprendices) requireUniqueStudentDocuments(normalized.aprendices);
    db.data = normalized;
    await db.write();
    res.json({
      ok: true,
      message: "Archivo db.json reemplazado correctamente.",
      data: db.data,
    });
  } catch (err) {
    res.status(err.status ?? 400).json({ error: err.message, field: err.field });
  }
});

// Feed / merge partial JSON into existing collections in db.json
server.post("/api/json/merge", async (req, res) => {
  try {
    const incoming = normalizeDatabasePayload(req.body);
    const merged = { ...db.data };
    const changes = [];
    let inserted = 0;
    let updated = 0;

    for (const [collection, value] of Object.entries(incoming)) {
      if (Array.isArray(value)) {
        const existing = Array.isArray(merged[collection]) ? [...merged[collection]] : [];
        for (const item of value) {
          const idx = existing.findIndex((row) => String(row?.id) === String(item.id));
          changes.push({ collection, item, partial: idx >= 0 });
          if (idx >= 0) {
            existing[idx] = { ...existing[idx], ...item, id: existing[idx].id };
            updated += 1;
          } else {
            existing.push(item);
            inserted += 1;
          }
        }
        merged[collection] = existing;
      } else if (isPlainObject(value)) {
        merged[collection] = isPlainObject(merged[collection])
          ? { ...merged[collection], ...value }
          : value;
        updated += 1;
      }
    }

    for (const { collection, item, partial } of changes) {
      requireValidRecord(collection, item, merged, partial);
    }
    if (incoming.aprendices) requireUniqueStudentDocuments(merged.aprendices);
    db.data = merged;
    await db.write();
    res.status(201).json({
      ok: true,
      inserted,
      updated,
      message: `JSON alimentado correctamente (${inserted} nuevos, ${updated} actualizados).`,
      data: db.data,
    });
  } catch (err) {
    res.status(err.status ?? 400).json({ error: err.message, field: err.field });
  }
});

const records = new Service(db);
const parseRecordJson = json();
const recordCors = cors();

function saveRecord(collection, action) {
  return async (req, res) => {
    const creating = action === "create";
    const body = stripSoftDeleteMeta(req.body);
    let current = null;
    if (!creating) {
      const list = Array.isArray(db.data[collection]) ? db.data[collection] : [];
      current = list.find((row) => String(row?.id) === String(req.params.id));
      if (!current || isDeletedRecord(current)) {
        return res.status(404).json({ error: "Registro no encontrado." });
      }
    }
    const issue = getRecordError(collection, body, db.data, action === "patchById", current);
    if (issue) return res.status(400).json(issue);
    if (collection === "aprendices" && Object.hasOwn(body, "documento") &&
        hasDuplicateDocument(db.data.aprendices ?? [], body.documento, creating ? null : req.params.id)) {
      return res.status(409).json({ error: DUPLICATE_DOCUMENT_ERROR, field: "documento" });
    }
    const saved = creating
      ? await records.create(collection, body)
      : await records[action](collection, req.params.id, body);
    if (!saved) return res.status(404).json({ error: "Registro no encontrado." });
    return res.status(creating ? 201 : 200).json(saved);
  };
}

function softDeleteRecord(collection) {
  return async (req, res) => {
    const list = Array.isArray(db.data[collection]) ? db.data[collection] : [];
    const idx = list.findIndex((row) => String(row?.id) === String(req.params.id));
    if (idx < 0 || isDeletedRecord(list[idx])) {
      return res.status(404).json({ error: "Registro no encontrado." });
    }
    list[idx] = { ...list[idx], deletedAt: new Date().toISOString() };
    await db.write();
    return res.status(200).json(list[idx]);
  };
}

function restoreRecord(collection) {
  return async (req, res) => {
    const list = Array.isArray(db.data[collection]) ? db.data[collection] : [];
    const idx = list.findIndex((row) => String(row?.id) === String(req.params.id));
    if (idx < 0 || !isDeletedRecord(list[idx])) {
      return res.status(404).json({ error: "El registro no está en la papelera." });
    }
    const { deletedAt: _removed, ...restored } = list[idx];
    const issue = getRecordError(collection, restored, db.data, false);
    if (issue) {
      return res.status(400).json({
        error: `No se puede restaurar: ${issue.error}`,
        field: issue.field,
      });
    }
    if (collection === "aprendices" && hasDuplicateDocument(db.data.aprendices ?? [], restored.documento, restored.id)) {
      return res.status(409).json({
        error: "Ya existe un aprendiz activo con ese documento.",
        field: "documento",
      });
    }
    list[idx] = restored;
    await db.write();
    return res.status(200).json(restored);
  };
}

for (const collection of Object.keys(COLLECTIONS)) {
  const path = `/${collection}`;
  server.get(path, recordCors, (req, res) => {
    const filtered = filterCollectionByDeletion(db.data[collection], req.query);
    res.json(filterByQueryParams(filtered, req.query));
  });
  server.get(`${path}/:id`, recordCors, (req, res) => {
    const list = Array.isArray(db.data[collection]) ? db.data[collection] : [];
    const row = list.find((item) => String(item?.id) === String(req.params.id));
    if (!row || (isDeletedRecord(row) && req.query?.includeDeleted !== "true")) {
      return res.status(404).json({ error: "Registro no encontrado." });
    }
    return res.json(row);
  });
  server.post(path, recordCors, parseRecordJson, saveRecord(collection, "create"));
  server.put(`${path}/:id`, recordCors, parseRecordJson, saveRecord(collection, "updateById"));
  server.patch(`${path}/:id`, recordCors, parseRecordJson, saveRecord(collection, "patchById"));
  server.delete(`${path}/:id`, recordCors, softDeleteRecord(collection));
  server.post(`${path}/:id/restore`, recordCors, restoreRecord(collection));
}

// Mount json-server app (serves ./public static files + full REST API for db.json)
const jsonServerApp = createApp(db);
server.use(jsonServerApp);

// Watch db.json for external edits
let writing = false;
let lastWriteAt = 0;
observer.onWriteStart = () => {
  writing = true;
};
observer.onWriteEnd = () => {
  writing = false;
  lastWriteAt = Date.now();
};

watch(DB_FILE).on("change", () => {
  if (!writing && Date.now() - lastWriteAt > 300) {
    db.read().catch((err) => {
      console.error("Error recargando db.json:", err.message);
    });
  }
});

const listener = server.listen(
  PORT,
  () => {
    console.log(`Servidor ejecutándose en http://${HOST}:${listener.address().port}/`);
    console.log(`Base JSON: ${DB_FILE}`);
    console.log("Endpoints disponibles:", Object.keys(db.data).map((k) => `/${k}`).join(", "));
  },
  HOST
);
