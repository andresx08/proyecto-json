import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const project = new URL("../", import.meta.url);
const limit = 30_000;

async function startTestServer(t) {
  const directory = await mkdtemp(join(tmpdir(), "sena-qa-"));
  const file = join(directory, "db.json");
  let server;
  let closed;
  t.after(async () => {
    if (server) {
      if (server.exitCode === null && server.signalCode === null) server.kill();
      await closed;
    }
    await rm(file, { force: true, maxRetries: 3, retryDelay: 100 });
    await rmdir(directory);
  });
  await copyFile(new URL("db.json", project), file);

  server = spawn(process.execPath, ["server.js"], {
    cwd: project,
    env: { ...process.env, HOST: "127.0.0.1", PORT: "0", DB_FILE: file },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  closed = new Promise((resolve) => server.once("close", resolve));

  let output = "";
  server.stderr.setEncoding("utf8").on("data", (chunk) => { output += chunk; });
  const origin = await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("exit", (code) => reject(new Error(`El servidor se cerró con código ${code}.\n${output}`)));
    server.stdout.setEncoding("utf8").on("data", (chunk) => {
      output += chunk;
      const url = output.match(/Servidor ejecutándose en (http:\/\/127\.0\.0\.1:\d+\/)/)?.[1];
      if (url) resolve(url);
    });
  });
  return { origin, file };
}

test("API académica y persistencia en una copia de db.json", { timeout: limit }, async (t) => {
  const { origin, file } = await startTestServer(t);
  const readDatabase = async () => JSON.parse(await readFile(file, "utf8"));

  async function request(path, status, method = "GET", payload) {
    const response = await fetch(new URL(path, origin), {
      method,
      signal: AbortSignal.timeout(5000),
      ...(payload === undefined ? {} : {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    });
    const data = await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }

  await t.test("sirve la página y las seis colecciones", async () => {
    const html = await fetch(origin, { signal: AbortSignal.timeout(5000) });
    assert.equal(html.status, 200);
    assert.match(await html.text(), /SENA Académico/);
    const health = await request("api/health", 200);
    assert.equal(health.port, Number(new URL(origin).port));
    assert.equal(health.file, "db.json");
    const data = await request("api/json", 200);
    assert.deepEqual(Object.keys(data).sort(), [
      "aprendices", "calificaciones", "cursos", "instructores", "matriculas", "programas",
    ]);
    for (const collection of Object.keys(data)) assert(Array.isArray(data[collection]));
  });

  await t.test("rechaza datos inválidos y documentos duplicados", async () => {
    const { aprendices } = await readDatabase();
    const sample = aprendices[0];
    const invalidDocType = await request("aprendices", 400, "POST", { ...sample, tipoDocumento: "CE", documento: "00000999981" });
    assert.equal(invalidDocType.field, "tipoDocumento");
    const minorWithCC = await request("aprendices", 400, "POST", {
      ...sample, tipoDocumento: "CC", documento: "00000999982", fechaNacimiento: "2012-05-10",
    });
    assert.equal(minorWithCC.field, "tipoDocumento");
    const adultWithTI = await request("aprendices", 400, "POST", {
      ...sample, tipoDocumento: "TI", documento: "00000999983", fechaNacimiento: "2000-05-10",
    });
    assert.equal(adultWithTI.field, "tipoDocumento");
    const underMinAge = await request("aprendices", 400, "POST", {
      ...sample, tipoDocumento: "TI", documento: "00000999986", fechaNacimiento: "2015-05-10",
    });
    assert.equal(underMinAge.field, "fechaNacimiento");
    const invalidDocument = await request("aprendices", 400, "POST", { ...sample, documento: "12A3" });
    assert.equal(invalidDocument.field, "documento");
    const invalidDept = await request("aprendices", 400, "POST", {
      ...sample, documento: "00000999984", departamento: "Departamento Inventado",
    });
    assert.equal(invalidDept.field, "departamento");
    const invalidMunicipio = await request("aprendices", 400, "POST", {
      ...sample, documento: "00000999985", departamento: "Huila", ciudad: "Medellín",
    });
    assert.equal(invalidMunicipio.field, "ciudad");
    const duplicate = await request("aprendices", 409, "POST", sample);
    assert.equal(duplicate.field, "documento");
    assert.deepEqual((await readDatabase()).aprendices, aprendices);
  });

  await t.test("permite registrar un aprendiz menor de edad con TI y municipio colombiano", async () => {
    const minor = {
      tipoDocumento: "TI", documento: "00000999989", nombres: "Sofía", apellidos: "Menor",
      correo: "sofia.menor@example.org", telefono: "3000000199",
      fechaNacimiento: "2011-08-15", departamento: "Antioquia", ciudad: "Medellín", estado: "Activo",
    };
    const created = await request("aprendices", 201, "POST", minor);
    assert.equal(created.tipoDocumento, "TI");
    assert.equal(created.departamento, "Antioquia");
    assert.equal(created.ciudad, "Medellín");
    await request(`aprendices/${encodeURIComponent(created.id)}`, 200, "DELETE");
  });

  await t.test("valida tipo de documento (solo CC y TI) en instructores", async () => {
    const baseInstructor = {
      documento: "00000999977", nombres: "Carlos", apellidos: "Docente",
      correo: "carlos.docente@example.org", especialidad: "Bases de datos", estado: true,
    };
    const rejectedCE = await request("instructores", 400, "POST", { ...baseInstructor, tipoDocumento: "CE" });
    assert.equal(rejectedCE.field, "tipoDocumento");
    const created = await request("instructores", 201, "POST", { ...baseInstructor, tipoDocumento: "CC" });
    assert.equal(created.tipoDocumento, "CC");
    await request(`instructores/${encodeURIComponent(created.id)}`, 200, "DELETE");
  });

  await t.test("persiste el alta, el cambio de estado, el soft delete y la restauración", async () => {
    const activeCount = (await request("aprendices", 200)).length;
    const student = {
      tipoDocumento: "CC", documento: "00000999991", nombres: "Lina", apellidos: "Prueba",
      correo: "lina.qa@example.org", telefono: "+57 300 000 0110",
      fechaNacimiento: "2004-02-29", departamento: "Huila", ciudad: "Neiva", estado: "Activo",
    };
    const created = await request("aprendices", 201, "POST", student);
    const path = `aprendices/${encodeURIComponent(created.id)}`;
    assert((await readDatabase()).aprendices.some((row) => row.id === created.id));
    const changed = await request(path, 200, "PATCH", { estado: "Inactivo" });
    assert.equal(changed.estado, "Inactivo");
    assert.equal((await readDatabase()).aprendices.find((row) => row.id === created.id).estado, "Inactivo");

    // Soft delete: oculta el registro de las consultas activas pero lo conserva en db.json con deletedAt
    const deleted = await request(path, 200, "DELETE");
    assert.equal(typeof deleted.deletedAt, "string");
    await request(path, 404);
    await request(path, 404, "PATCH", { estado: "Activo" });
    await request(path, 404, "DELETE");

    const activeList = await request("aprendices", 200);
    assert(!activeList.some((row) => row.id === created.id));
    const trashList = await request("aprendices?deleted=only", 200);
    assert(trashList.some((row) => row.id === created.id && row.deletedAt));
    const persisted = (await readDatabase()).aprendices.find((row) => row.id === created.id);
    assert(persisted && typeof persisted.deletedAt === "string");

    // No se puede crear una matrícula referenciando un aprendiz en papelera
    const { cursos } = await readDatabase();
    const deletedRef = await request("matriculas", 400, "POST", {
      aprendizId: created.id,
      cursoId: cursos[0].id,
      fechaMatricula: "2026-11-10",
      estado: "Matriculado",
    });
    assert.equal(deletedRef.field, "aprendizId");

    // Restaurar devuelve el registro a activos y elimina deletedAt en db.json
    const restored = await request(`${path}/restore`, 200, "POST");
    assert.equal(restored.deletedAt, undefined);
    assert.equal((await request(path, 200)).id, created.id);
    const persistedRestored = (await readDatabase()).aprendices.find((row) => row.id === created.id);
    assert(persistedRestored && !("deletedAt" in persistedRestored));

    // Re-eliminar y validar bloqueo de restauración si otro aprendiz activo tomó el documento
    await request(path, 200, "DELETE");
    const replacement = await request("aprendices", 201, "POST", { ...student, nombres: "Lina Nueva" });
    const conflict = await request(`${path}/restore`, 409, "POST");
    assert.equal(conflict.field, "documento");
    await request(`aprendices/${encodeURIComponent(replacement.id)}`, 200, "DELETE");
    assert.equal((await request("aprendices", 200)).length, activeCount);
  });

  await t.test("valida las referencias de matrícula y el rango de una nota", async () => {
    const data = await readDatabase();
    const enrollment = {
      aprendizId: data.aprendices[0].id,
      cursoId: data.cursos[0].id,
      fechaMatricula: "2026-11-10",
      estado: "Matriculado",
    };
    const invalidCourse = await request("matriculas", 400, "POST", { ...enrollment, cursoId: "qa-inexistente" });
    assert.equal(invalidCourse.field, "cursoId");
    const created = await request("matriculas", 201, "POST", enrollment);
    const grade = { matriculaId: created.id, fecha: "2026-11-11", observacion: "Registro de QA." };
    const invalidGrade = await request("calificaciones", 400, "POST", { ...grade, nota: 5.1 });
    assert.equal(invalidGrade.field, "nota");
    const saved = await request("calificaciones", 201, "POST", { ...grade, nota: 2.7 });
    assert((await readDatabase()).calificaciones.some((row) => row.id === saved.id && row.nota === 2.7));
  });
});
