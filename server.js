import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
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

const HOST = process.env.HOST ?? "127.0.0.1";
const PORT = Number.parseInt(process.env.PORT ?? "3000", 10);
const DB_FILE = resolve(process.cwd(), process.env.DB_FILE ?? "message.json");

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

function normalizeCollectionItems(items) {
  return items.map((item) => {
    if (!isPlainObject(item)) return item;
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
  const normalized = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key === "$schema") continue;
    if (Array.isArray(value)) {
      normalized[key] = normalizeCollectionItems(value);
    } else if (isPlainObject(value)) {
      normalized[key] = { ...value };
    } else {
      throw new Error(`La clave "${key}" debe ser un arreglo o un objeto JSON.`);
    }
  }
  return normalized;
}

const server = new App();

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
      Array.isArray(val) ? val.length : 1,
    ])
  );
  res.json({
    ok: true,
    host: HOST,
    port: PORT,
    file: "message.json",
    collections,
  });
});

// Receive full JSON snapshot from message.json
server.get("/api/json", async (_req, res) => {
  await db.read();
  res.json(db.data);
});

// Feed / replace full JSON in message.json
server.put("/api/json", async (req, res) => {
  try {
    const normalized = normalizeDatabasePayload(req.body);
    db.data = normalized;
    await db.write();
    res.json({
      ok: true,
      message: "Archivo message.json reemplazado correctamente.",
      data: db.data,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Feed / merge partial JSON into existing collections in message.json
server.post("/api/json/merge", async (req, res) => {
  try {
    const incoming = normalizeDatabasePayload(req.body);
    let inserted = 0;
    let updated = 0;

    for (const [collection, value] of Object.entries(incoming)) {
      if (Array.isArray(value)) {
        if (!Array.isArray(db.data[collection])) {
          db.data[collection] = [];
        }
        const existing = db.data[collection];
        for (const item of value) {
          if (!isPlainObject(item)) continue;
          const idx = existing.findIndex((row) => String(row.id) === String(item.id));
          if (idx >= 0) {
            existing[idx] = { ...existing[idx], ...item, id: existing[idx].id };
            updated += 1;
          } else {
            existing.push(item);
            inserted += 1;
          }
        }
      } else if (isPlainObject(value)) {
        db.data[collection] = isPlainObject(db.data[collection])
          ? { ...db.data[collection], ...value }
          : value;
        updated += 1;
      }
    }

    await db.write();
    res.status(201).json({
      ok: true,
      inserted,
      updated,
      message: `JSON alimentado correctamente (${inserted} nuevos, ${updated} actualizados).`,
      data: db.data,
    });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Mount json-server app (serves ./public static files + full REST API for message.json)
const jsonServerApp = createApp(db);
server.use(jsonServerApp);

// Watch message.json for external edits
let writing = false;
observer.onWriteStart = () => {
  writing = true;
};
observer.onWriteEnd = () => {
  writing = false;
};

watch(DB_FILE).on("change", () => {
  if (!writing) {
    db.read().catch((err) => {
      console.error("Error recargando message.json:", err.message);
    });
  }
});

server.listen(
  PORT,
  () => {
    console.log(`Servidor ejecutándose en http://${HOST}:${PORT}/`);
    console.log(`Base JSON: ${DB_FILE}`);
    console.log("Endpoints disponibles:", Object.keys(db.data).map((k) => `/${k}`).join(", "));
  },
  HOST
);
