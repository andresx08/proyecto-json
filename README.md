# SENA Académico

Cliente de gestión académica en HTML, CSS y JavaScript. El servidor de pruebas usa `json-server` para consultar y guardar las seis colecciones en `db.json`.

## Requisitos previos

Antes de descargar y ejecutar el proyecto, asegúrate de tener instalado:

- **Git** (`git --version`)
- **Node.js 22.12 o superior** (`node -v`) — incluye `npm`

---

## Cómo descargar e instalar el proyecto

### Opción 1: Clonar con Git (recomendado)

1. Clona el repositorio desde GitHub.

   ```bash
   git clone https://github.com/andresx08/proyecto-json.git
   ```

2. Entra a la carpeta del proyecto.

   ```bash
   cd proyecto-json
   ```

3. Instala las dependencias con las versiones del archivo de bloqueo.

   ```bash
   npm ci
   ```

4. Inicia el servidor y deja abierta esa terminal para ver el método, la ruta y el código HTTP de cada solicitud.

   ```bash
   npm start
   ```

   Usa `npm run dev` si quieres recarga automática al editar el servidor. Para esta actividad ejecuta el script del proyecto, que monta `json-server` con las rutas, las validaciones y el registro de solicitudes necesarios.

5. Abre el aplicativo web en tu navegador:

   ```text
   http://127.0.0.1:3000/
   ```

### Opción 2: Descargar como ZIP desde GitHub

1. En la página del repositorio en GitHub, haz clic en **Code** → **Download ZIP**.
2. Descomprime el archivo en tu computador y abre una terminal dentro de esa carpeta.
3. Ejecuta:

   ```bash
   npm ci
   npm start
   ```

4. Abre `http://127.0.0.1:3000/` en tu navegador.

---

## Cómo usar el aplicativo

- **Aprendices** muestra documento, nombre, ciudad y estado. **Nuevo Aprendiz** consulta primero si el documento ya está registrado. **Activar** y **Desactivar** cambian el estado de la fila con `PATCH`. **Eliminar** pide confirmación.
- **Programas y Cursos** muestra la duración en meses y la intensidad horaria. El filtro de estado permite consultar los programas activos y los cursos disponibles.
- **Matrículas** carga las opciones del formulario a partir de los aprendices y cursos registrados.
- **Calificaciones** muestra las notas y las observaciones. Las notas inferiores a 3,0 se resaltan en rojo.
- **Probar error 404**, en **Aprendices**, consulta un registro inexistente y muestra un aviso. Los mensajes de consulta, actualización y creación incluyen el estado HTTP de la respuesta.
- **Descargar JSON** guarda una copia de los datos que están cargados en el cliente.

Los formularios muestran juntos los campos obligatorios que faltan. El documento acepta de 3 a 11 dígitos, los nombres y apellidos hasta 25 caracteres por campo, la ciudad hasta 30 y el correo hasta 50. El teléfono colombiano debe tener 10 dígitos y puede incluir `+57`.

## Evidencia de ejecución y persistencia

Las capturas muestran operaciones realizadas desde el navegador sobre una copia de prueba de `db.json`, con el servidor en primer plano en el puerto 3000. La imagen de ejecución reúne la captura del navegador y la salida real de la consola durante la misma prueba.

![Prueba 404 en el navegador y salida real de JSON Server con GET, POST, PATCH y DELETE](docs/evidencia/navegador-y-consola.png)

![Fila del aprendiz de prueba con estado Inactivo y el botón Activar](docs/evidencia/aprendiz-inactivo.png)

[Ver la captura completa de la prueba 404](docs/evidencia/prueba-404.png).

| Acción comprobada | Respuesta y efecto en el archivo |
| --- | --- |
| Intentar registrar un documento existente | El formulario mostró un aviso antes de enviar el POST. El archivo conservó sus registros. |
| Crear un aprendiz desde el formulario | `POST /aprendices` devolvió `201 Created`. El nuevo aprendiz apareció en `db.json`. |
| Desactivar y volver a activar al aprendiz | `PATCH /aprendices/:id` devolvió `200 OK` en ambos casos. El campo `estado` pasó a `Inactivo` y luego a `Activo` en el archivo. |
| Borrar al aprendiz | Al cancelar se conservó el registro. Al confirmar, `DELETE /aprendices/:id` devolvió `200 OK` y el registro desapareció del archivo. |
| Crear una matrícula | `POST /matriculas` devolvió `201 Created` y se guardó la relación entre el aprendiz y el curso. |
| Consultar una nota baja y probar un ID inexistente | La nota 2,7 apareció en rojo y se mostró la observación. La prueba recibió `404 Not Found` y la página siguió conectada. |

### Cómo repetir la verificación

Después de instalar las dependencias, ejecuta `npm test` desde la raíz. Las pruebas arrancan el servidor en un puerto libre con una copia temporal de `db.json`. En esa copia comprueban el alta, el cambio de estado, el borrado, los documentos duplicados, las referencias de matrícula y los errores HTTP.

Para repetir la prueba desde el navegador, puedes abrir una terminal de PowerShell en el proyecto y ejecutar lo siguiente. Si el puerto 3001 está ocupado, elige otro libre.

```powershell
$copia = Join-Path ([System.IO.Path]::GetTempPath()) ("sena-qa-" + [guid]::NewGuid() + ".json")
Copy-Item -LiteralPath db.json -Destination $copia
$env:DB_FILE = $copia
$env:PORT = '3001'
npm start
```

Abre `http://127.0.0.1:3001/`, crea un aprendiz de prueba con un documento nuevo y busca ese documento en el archivo que la consola identifica como **Base JSON**. Desactiva al aprendiz y comprueba que `estado` pasó a `Inactivo`. Elimínalo con confirmación y verifica que dejó de aparecer en la copia. En la consola verás las respuestas de `POST`, `PATCH` y `DELETE`.

### Si aparece «Sin conexión con el servidor»

- Si la consola muestra `EADDRINUSE`, cierra la instancia anterior desde su terminal con `Ctrl+C` y vuelve a ejecutar `npm start`.
- Si la página abre pero `/api/health` devuelve `404`, verifica que arrancaste el script del proyecto con `npm start`. Una instancia de `json-server` iniciada directamente puede servir la página sin las rutas del proyecto.

---

## Estructura del proyecto

```text
├── db.json               # Base de datos con las seis colecciones
├── server.js             # Servidor HTTP en 127.0.0.1:3000 (json-server + rutas /api/*)
├── package.json          # Scripts (dev, start, test) y dependencias
├── package-lock.json     # Versiones exactas de paquetes
├── .gitignore            # Excluye node_modules/ y archivos temporales
├── docs/evidencia/       # Capturas de la ejecución
├── tests/                # Pruebas de integración sobre una copia de la base
└── public/
    ├── index.html        # Interfaz web
    ├── styles.css        # Estilos del aplicativo
    ├── app.js            # Interfaz, eventos y avisos
    ├── api.js            # Peticiones fetch y respuestas HTTP
    └── record-validation.js # Reglas compartidas por cliente y servidor
```

---

## Endpoints disponibles

### Colecciones REST

- `GET /programas`, `POST /programas`, `PUT /programas/:id`, `PATCH /programas/:id`, `DELETE /programas/:id`
- `GET /aprendices`, `POST /aprendices`, `PUT /aprendices/:id`, `PATCH /aprendices/:id`, `DELETE /aprendices/:id`
- `GET /instructores`, `POST /instructores`, `PUT /instructores/:id`, `PATCH /instructores/:id`, `DELETE /instructores/:id`
- `GET /cursos`, `POST /cursos`, `PUT /cursos/:id`, `PATCH /cursos/:id`, `DELETE /cursos/:id`
- `GET /matriculas`, `POST /matriculas`, `PUT /matriculas/:id`, `PATCH /matriculas/:id`, `DELETE /matriculas/:id`
- `GET /calificaciones`, `POST /calificaciones`, `PUT /calificaciones/:id`, `PATCH /calificaciones/:id`, `DELETE /calificaciones/:id`

### Intercambio JSON completo / parcial

- `GET /api/health` — Estado del servidor y conteo por colección
- `GET /api/json` — Recibe todo el contenido actual de `db.json`
- `POST /api/json/merge` — Alimenta o actualiza registros desde un objeto JSON sin borrar los existentes
- `PUT /api/json` — Reemplaza toda la base en `db.json`

---

## Variables de entorno opcionales

Si necesitas cambiar el host, puerto o archivo JSON:

- `HOST` (por defecto `127.0.0.1`)
- `PORT` (por defecto `3000`)
- `DB_FILE` (por defecto `db.json`)
