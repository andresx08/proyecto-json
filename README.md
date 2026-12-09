# SENA Académico

Aplicación web de gestión académica diseñada para el **Servicio Nacional de Aprendizaje (SENA)**, construida con HTML, CSS y JavaScript modular sobre un servidor Node.js (`@tinyhttp/app` + `json-server` + `lowdb`) con persistencia en `db.json`.

---

## Características principales

- **Interfaz 100 % orientada al usuario:** diseño institucional SENA limpio, sin elementos técnicos ni referencias a código o JSON en pantalla.
- **Totalmente responsiva (celular, tablet y computador):**
  - **En móvil:** tarjetas modernas por registro con estado/nota destacada, **barra de navegación fija inferior** (*Inicio*, *Aprendices*, *Instructores*, *Cursos*, *Secciones*) y panel deslizable inferior para cambiar de módulo sin volver arriba.
  - **En computador:** barra superior fija con efecto vidrio, menú lateral plegable (con preferencia guardada), resumen simétrico y tablas legibles sin desbordamiento horizontal.
- **Resumen general compacto:** métricas clave (*Aprendices activos*, *Programas*, *Promedio de notas*), tarjetas de acceso rápido a las 6 secciones, acciones rápidas y actividad reciente (con pestañas compactas en celular).
- **Seis módulos académicos integrados:**
  1. **Programas:** nombre, código, nivel de formación, duración en meses y estado.
  2. **Aprendices:** tipo de documento (`CC` / `TI`), documento único, nombres, apellidos, correo, teléfono colombiano, fecha de nacimiento (edad mínima 14 años), departamento y municipio de Colombia, y estado con cambio rápido (`Activar` / `Desactivar`).
  3. **Instructores:** tipo de documento (`CC` / `TI`), documento, nombres, apellidos, correo, especialidad y estado.
  4. **Cursos:** nombre, descripción, intensidad horaria, instructor asignado y estado.
  5. **Matrículas:** relación aprendiz–curso, fecha de matrícula y estado.
  6. **Calificaciones:** matrícula asociada, nota (`0.0` a `5.0`, resaltada en rojo si es menor a `3.0`), fecha y observación.
- **División político-administrativa de Colombia:** selector encadenado **Departamento → Municipio** con los **33 departamentos** (32 + Bogotá D.C.) y **1.104 municipios** en `public/colombia-geo.js`.
- **Soft delete y recuperación:**
  - En la interfaz web, eliminar un registro lo mueve a la **Papelera** de la sesión con botón inmediato **Deshacer** y opción **Restaurar**, y al recargar la página los datos originales vuelven a aparecer.
  - En el servidor REST, `DELETE /:coleccion/:id` realiza borrado lógico marcando `deletedAt` y `POST /:coleccion/:id/restore` permite restaurar registros validando duplicados y relaciones.
- **Validaciones sincronizadas cliente/servidor y modal estable:**
  - Encabezado y botones **Cancelar / Guardar** fijos en el modal (sin desplazamientos al mostrar errores).
  - Bloqueo inmediato de letras en campos numéricos y verificación de coherencia entre edad y tipo de documento (14–17 años: `TI`; 18+ años: `CC`).

---

## Requisitos previos

- **Git** (`git --version`)
- **Node.js 22.12 o superior** (`node -v`, incluye `npm`)

---

## Instalación y ejecución

### Opción 1: Clonar con Git (recomendado)

```bash
git clone https://github.com/andresx08/proyecto-json.git
cd proyecto-json
npm ci
npm start
```

### Opción 2: Descargar como ZIP desde GitHub

1. En GitHub haz clic en **Code → Download ZIP** y descomprime la carpeta.
2. Abre una terminal dentro del proyecto y ejecuta:

```bash
npm ci
npm start
```

3. Abre en tu navegador:

```text
http://127.0.0.1:3000/
```

> Usa `npm run dev` si deseas recarga automática del servidor mientras editas archivos.

---

## Reglas de validación

| Campo | Regla aplicada (cliente y servidor) |
| --- | --- |
| **Tipo de documento** | `CC` (Cédula de Ciudadanía) o `TI` (Tarjeta de Identidad). En aprendices: `TI` para 14–17 años y `CC` para 18+ años. |
| **Documento** | Obligatorio, solo dígitos (`3` a `11`). Único entre aprendices activos. |
| **Nombres y apellidos** | Obligatorios, sin números, en una sola línea, máximo `25` caracteres por campo. |
| **Correo electrónico** | Formato válido, máximo `50` caracteres. |
| **Teléfono** | Teléfono colombiano de `10` dígitos (`+57` opcional). |
| **Fecha de nacimiento** | Válida, no futura y **edad mínima de 14 años** para aprendices. |
| **Departamento y Municipio** | Departamento válido de Colombia y municipio perteneciente al departamento seleccionado. |
| **Programas y cursos** | Nombre y código de hasta `100` caracteres; duración `1–72` meses; horas `1–3000`. |
| **Calificaciones** | Nota de `0.0` a `5.0` con máximo un decimal (`< 3.0` se muestra en rojo). |

---

## Pruebas automatizadas

Ejecuta la suite de pruebas de integración (corre sobre una copia temporal de `db.json` en un puerto libre sin modificar tus datos):

```bash
npm test
```

Las pruebas verifican:
- Carga de la página, `/api/health` y las 6 colecciones.
- Rechazo de datos inválidos, edad menor a 14 años, tipo de documento incompatible con la edad, combinaciones inválidas de departamento/municipio y documentos duplicados.
- Registro válido de aprendices menores de edad con `TI` e instructores con `CC`/`TI`.
- Persistencia de alta, cambio de estado (`PATCH`), soft delete (`DELETE`), restauración (`POST /:coleccion/:id/restore`) y bloqueo de referencias eliminadas.

---

## Estructura del proyecto

```text
├── db.json                    # Base de datos JSON con las 6 colecciones
├── server.js                  # Servidor HTTP (json-server + validaciones + soft delete/restore)
├── package.json               # Scripts (start, dev, test) y dependencias
├── package-lock.json          # Versiones exactas de paquetes
├── tests/
│   └── academic-api.test.js   # Pruebas de integración de API y persistencia
├── docs/evidencia/            # Capturas de evidencia de ejecución
└── public/
    ├── index.html             # Interfaz web + barra de navegación móvil y panel de secciones
    ├── styles.css             # Estilos responsivos (móvil, tablet y escritorio)
    ├── app.js                 # Lógica de interfaz, modales, filtros y soft delete en sesión
    ├── api.js                 # Cliente fetch para la API REST
    ├── record-validation.js   # Esquemas y validaciones compartidas cliente/servidor
    ├── colombia-geo.js        # 33 departamentos y 1.104 municipios de Colombia
    └── sena-logo.png          # Logo institucional SENA
```

---

## Endpoints REST

### Colecciones (`programas`, `aprendices`, `instructores`, `cursos`, `matriculas`, `calificaciones`)

- `GET /:coleccion` — Lista registros activos (`?includeDeleted=true` incluye papelera; `?deleted=only` solo papelera).
- `GET /:coleccion/:id` — Consulta un registro activo por ID.
- `POST /:coleccion` — Crea un registro validado.
- `PUT /:coleccion/:id` — Actualiza un registro completo.
- `PATCH /:coleccion/:id` — Actualiza campos parciales (por ejemplo, cambio de estado).
- `DELETE /:coleccion/:id` — Borrado lógico (marca `deletedAt` y conserva el registro en `db.json`).
- `POST /:coleccion/:id/restore` — Restaura un registro desde la papelera.

### Utilidades del servidor

- `GET /api/health` — Estado del servidor y conteo de registros activos por colección.
- `GET /api/json` — Instantánea JSON de colecciones (`?includeDeleted=true` para incluir eliminados).
- `POST /api/json/merge` — Fusiona registros JSON en `db.json`.
- `PUT /api/json` — Reemplaza el contenido de `db.json`.

---

## Variables de entorno opcionales

- `HOST` (por defecto `127.0.0.1`)
- `PORT` (por defecto `3000`)
- `DB_FILE` (por defecto `db.json`)

---

## Evidencia de ejecución

![Prueba en navegador y salida de consola](docs/evidencia/navegador-y-consola.png)

![Fila de aprendiz con estado Inactivo y botón Activar](docs/evidencia/aprendiz-inactivo.png)
