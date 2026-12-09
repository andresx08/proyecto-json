import { COLOMBIA_DEPARTAMENTOS, getMunicipiosByDepartamento } from "./colombia-geo.js";

const PERSON_NAME_MAX = 25;
const ACADEMIC_FIELD_MAX = 100;
// RFC 5321, §4.5.3.1: límite en octetos de la parte local del correo.
const EMAIL_LOCAL_MAX = 64;
const utf8 = new TextEncoder();

export const DUPLICATE_DOCUMENT_ERROR = "Ya existe un aprendiz con ese documento.";

export function normalizeDocument(document) {
  return String(document ?? "").trim().toUpperCase();
}

export function isDeletedRecord(row) {
  return Boolean(row && row.deletedAt);
}

export function hasDuplicateDocument(aprendices, document, exceptId = null) {
  const normalized = normalizeDocument(document);
  return aprendices.some((row) =>
    !isDeletedRecord(row) &&
    (exceptId === null || String(row.id) !== String(exceptId)) &&
    normalizeDocument(row.documento) === normalized
  );
}

export const DOCUMENT_TYPE_LABELS = {
  CC: "CC — Cédula de Ciudadanía",
  TI: "TI — Tarjeta de Identidad",
};

const PERSON_FIELDS = [
  { key: "documento", label: "Documento", type: "text", digitsOnly: true, minLength: 3, maxLength: 11, required: true },
  { key: "nombres", label: "Nombres", type: "text", maxLength: PERSON_NAME_MAX, personName: true, required: true },
  { key: "apellidos", label: "Apellidos", type: "text", maxLength: PERSON_NAME_MAX, personName: true, required: true },
  { key: "correo", label: "Correo electrónico", type: "email", maxLength: 50, required: true },
];

export const COLLECTIONS = {
  programas: {
    label: "Programas",
    singular: "Programa",
    description: "Programas de formación ofertados por el SENA",
    fields: [
      { key: "nombre", label: "Nombre del programa", type: "text", maxLength: ACADEMIC_FIELD_MAX, required: true, full: true },
      { key: "codigo", label: "Código", type: "text", maxLength: ACADEMIC_FIELD_MAX, required: true, placeholder: "Ej: ADSO" },
      {
        key: "nivel",
        label: "Nivel",
        type: "select",
        options: ["Tecnólogo", "Técnico", "Especialización", "Curso Corto"],
        required: true,
      },
      { key: "duracion", label: "Duración (meses)", type: "number", min: 1, max: 72, required: true },
      { key: "estado", label: "Programa activo", type: "boolean", required: true, default: true },
    ],
  },
  aprendices: {
    label: "Aprendices",
    singular: "Aprendiz",
    description: "Estudiantes registrados en la plataforma",
    fields: [
      {
        key: "tipoDocumento",
        label: "Tipo de documento",
        type: "select",
        options: Object.keys(DOCUMENT_TYPE_LABELS),
        optionLabels: DOCUMENT_TYPE_LABELS,
        required: true,
        hint: "Menores de edad: TI. Mayores de 18 años: CC.",
      },
      ...PERSON_FIELDS,
      { key: "telefono", label: "Teléfono", type: "tel", required: true, hint: "Colombia: 10 dígitos, con o sin +57." },
      { key: "fechaNacimiento", label: "Fecha de nacimiento", type: "date", min: "1900-01-01", noFuture: true, minAge: 14, required: true, hint: "Edad mínima: 14 años." },
      {
        key: "departamento",
        label: "Departamento",
        type: "select",
        options: COLOMBIA_DEPARTAMENTOS,
        required: true,
      },
      {
        key: "ciudad",
        label: "Municipio",
        type: "municipality",
        dependsOn: "departamento",
        required: true,
      },
      {
        key: "estado",
        label: "Estado",
        type: "select",
        options: ["Activo", "Inactivo", "Egresado", "Retirado"],
        required: true,
      },
    ],
  },
  instructores: {
    label: "Instructores",
    singular: "Instructor",
    description: "Docentes e instructores disponibles",
    fields: [
      {
        key: "tipoDocumento",
        label: "Tipo de documento",
        type: "select",
        options: Object.keys(DOCUMENT_TYPE_LABELS),
        optionLabels: DOCUMENT_TYPE_LABELS,
        required: true,
      },
      ...PERSON_FIELDS,
      { key: "especialidad", label: "Especialidad", type: "text", required: true, full: true },
      { key: "estado", label: "Instructor activo", type: "boolean", required: true, default: true },
    ],
  },
  cursos: {
    label: "Cursos",
    singular: "Curso",
    description: "Cursos ofertados y su instructor asignado",
    fields: [
      { key: "nombre", label: "Nombre del curso", type: "text", maxLength: ACADEMIC_FIELD_MAX, required: true, full: true },
      { key: "descripcion", label: "Descripción", type: "textarea", required: true, full: true },
      { key: "horas", label: "Horas", type: "number", min: 1, max: 3000, required: true },
      {
        key: "instructorId",
        label: "Instructor",
        type: "relation",
        target: "instructores",
        required: true,
      },
      {
        key: "estado",
        label: "Estado",
        type: "select",
        options: ["Disponible", "En curso", "Finalizado", "Inactivo"],
        required: true,
      },
    ],
  },
  matriculas: {
    label: "Matrículas",
    singular: "Matrícula",
    description: "Inscripciones de aprendices en cursos",
    fields: [
      {
        key: "aprendizId",
        label: "Aprendiz",
        type: "relation",
        target: "aprendices",
        required: true,
      },
      {
        key: "cursoId",
        label: "Curso",
        type: "relation",
        target: "cursos",
        required: true,
      },
      { key: "fechaMatricula", label: "Fecha de matrícula", type: "date", required: true },
      {
        key: "estado",
        label: "Estado",
        type: "select",
        options: ["Matriculado", "En curso", "Finalizado", "Retirado"],
        required: true,
      },
    ],
  },
  calificaciones: {
    label: "Calificaciones",
    singular: "Calificación",
    description: "Notas asociadas a cada matrícula",
    fields: [
      {
        key: "matriculaId",
        label: "Matrícula",
        type: "relation",
        target: "matriculas",
        required: true,
        full: true,
      },
      { key: "nota", label: "Nota", type: "number", min: 0, max: 5, step: 0.1, required: true },
      { key: "fecha", label: "Fecha", type: "date", required: true },
      { key: "observacion", label: "Observación", type: "textarea", required: true, full: true },
    ],
  },
};

function validateNumber(field, value) {
  if (!Number.isFinite(value)) return "Debe ser un número válido.";
  if (value < field.min) return `El mínimo es ${field.min}.`;
  if (value > field.max) return `El máximo es ${field.max}.`;
  if (field.step === undefined) {
    if (!Number.isSafeInteger(value)) return "Debe ser un número entero.";
  } else {
    const steps = (value - field.min) / field.step;
    if (Math.abs(steps - Math.round(steps)) > 1e-9) {
      return "Usa como máximo un decimal.";
    }
  }
}

function validateDate(field, value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) {
    return "Ingresa una fecha válida.";
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || !date.toISOString().startsWith(value)) {
    return "Ingresa una fecha válida.";
  }
  if (field.min && value < field.min) return `La fecha mínima es ${field.min}.`;
  if (field.noFuture && new Date(`${value}T00:00:00`) > new Date()) {
    return "La fecha de nacimiento no puede ser futura.";
  }
  if (field.minAge !== undefined) {
    const age = calculateAge(value);
    if (age !== null && age < field.minAge) {
      return `La edad mínima para registrarse es de ${field.minAge} años.`;
    }
  }
}

function validateEmail(value) {
  if (!/^[^\s@]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(value)) {
    return "Ingresa un correo válido, por ejemplo nombre@dominio.com.";
  }
  if (utf8.encode(value.slice(0, value.indexOf("@"))).length > EMAIL_LOCAL_MAX) {
    return `Antes del @ se permiten hasta ${EMAIL_LOCAL_MAX} bytes.`;
  }
}

function validatePhone(value) {
  const number = value.replace(/[ ().-]/g, "");
  if (!/^(?:\+57)?\d{10}$/.test(number)) {
    return "Ingresa 10 dígitos para un teléfono colombiano. El prefijo +57 es opcional.";
  }
}

export function validateField(field, value) {
  if (value == null || (typeof value === "string" && !value.trim())) {
    if (field.required) return "Este campo es obligatorio.";
    return;
  }

  switch (field.type) {
    case "boolean":
      if (typeof value !== "boolean") return "Debe ser verdadero o falso.";
      return;
    case "number":
      return validateNumber(field, value);
    case "select":
      if (!field.options.includes(value)) return "Selecciona una opción válida.";
      return;
    case "municipality":
      if (typeof value !== "string" || !value.trim()) return "Selecciona un municipio válido.";
      return;
    case "relation":
      if (typeof value !== "string" && !Number.isSafeInteger(value)) return "Selecciona un registro válido.";
      return;
  }

  if (typeof value !== "string") return "Debe ser un texto.";
  if (field.digitsOnly && !/^[0-9]+$/.test(value)) return "Ingresa únicamente dígitos del 0 al 9.";
  if (field.maxLength !== undefined) {
    const length = [...value.normalize("NFC")].length;
    const unit = field.digitsOnly ? "dígitos" : "caracteres";
    if (length < field.minLength) return `Escribe al menos ${field.minLength} ${unit}.`;
    if (length > field.maxLength) return `Escribe como máximo ${field.maxLength} ${unit}.`;
  }
  if (field.personName && (!/\p{L}/u.test(value) || /[\p{N}\r\n]/u.test(value))) {
    return "Escribe un nombre sin números y en una sola línea.";
  }
  if (field.type === "email") return validateEmail(value);
  if (field.type === "tel") return validatePhone(value);
  if (field.type === "date") return validateDate(field, value);
}

export function calculateAge(birthDate, now = new Date()) {
  if (typeof birthDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const [year, month, day] = birthDate.split("-").map(Number);
  let age = now.getFullYear() - year;
  const currentMonth = now.getMonth() + 1;
  if (currentMonth < month || (currentMonth === month && now.getDate() < day)) {
    age -= 1;
  }
  return age;
}

export function validateRecordCrossFields(collection, record, now = new Date()) {
  if (collection !== "aprendices" || !record) return;
  const age = calculateAge(record.fechaNacimiento, now);
  if (age !== null && record.tipoDocumento) {
    if (age < 18 && record.tipoDocumento === "CC") {
      return {
        field: "tipoDocumento",
        error: "Un aprendiz menor de edad no puede registrarse con Cédula de Ciudadanía (CC). Usa Tarjeta de Identidad (TI).",
      };
    }
    if (age >= 18 && record.tipoDocumento === "TI") {
      return {
        field: "tipoDocumento",
        error: "La Tarjeta de Identidad (TI) aplica únicamente para menores de 18 años.",
      };
    }
  }
  if (record.departamento && record.ciudad) {
    const municipios = getMunicipiosByDepartamento(record.departamento);
    if (!municipios.includes(record.ciudad)) {
      return {
        field: "ciudad",
        error: "Selecciona un municipio válido para el departamento elegido.",
      };
    }
  }
}
