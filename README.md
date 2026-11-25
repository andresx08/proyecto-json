# Gestor Académico JSON

Aplicación web y servidor REST construido con Node.js y `json-server` para consultar, gestionar y alimentar los datos de `message.json` desde `http://127.0.0.1:3000/`.

## Requisitos previos

Antes de descargar y ejecutar el proyecto, asegúrate de tener instalado:

- **Git** (`git --version`)
- **Node.js 22 o superior** (`node -v`) — incluye `npm`

---

## Cómo descargar e instalar el proyecto

### Opción 1: Clonar con Git (recomendado)

1. Clona el repositorio desde GitHub (reemplaza `NOMBRE_REPO` por el nombre real del repositorio):

   ```bash
   git clone https://github.com/andresx08/NOMBRE_REPO.git
   ```

2. Entra a la carpeta del proyecto:

   ```bash
   cd NOMBRE_REPO
   ```

3. Instala las dependencias (`node_modules/` no está en el repositorio porque se excluye en `.gitignore`):

   ```bash
   npm install
   ```

4. Inicia el servidor:

   ```bash
   npm run dev
   ```

   *(También puedes usar `npm start` si no necesitas recarga automática al editar `server.js`.)*

5. Abre el aplicativo web en tu navegador:

   ```text
   http://127.0.0.1:3000/
   ```

### Opción 2: Descargar como ZIP desde GitHub

1. En la página del repositorio en GitHub, haz clic en **Code** → **Download ZIP**.
2. Descomprime el archivo en tu computador y abre una terminal dentro de esa carpeta.
3. Ejecuta:

   ```bash
   npm install
   npm run dev
   ```

4. Abre `http://127.0.0.1:3000/` en tu navegador.

---

## Cómo usar el aplicativo

- **Resumen**: muestra el conteo general de cada colección, promedio de calificaciones, últimas matrículas/notas y accesos rápidos.
- **Colecciones (`Programas`, `Aprendices`, `Instructores`, `Cursos`, `Matrículas`, `Calificaciones`)**: permite buscar, filtrar por estado, crear, editar, eliminar registros y ver cada objeto JSON individual. Todo cambio se guarda directamente en `message.json`.
- **Centro JSON**:
  - **Recibir datos del JSON**: consulta en vivo toda la base (`/api/json`) o una colección/filtro específico, copia al portapapeles o descarga `message.json`.
  - **Alimentar el servidor con JSON**: pega JSON o carga un archivo `.json` desde tu equipo para agregar/fusionar registros (`POST /api/json/merge`) o reemplazar la base completa (`PUT /api/json`).
  - **Bitácora HTTP**: muestra las peticiones `GET`, `POST`, `PUT`, `PATCH` y `DELETE` enviadas al servidor.

---

## Estructura del proyecto

```text
├── message.json          # Base de datos JSON (colecciones académicas)
├── server.js             # Servidor HTTP en 127.0.0.1:3000 (json-server + rutas /api/*)
├── package.json          # Scripts (dev, start) y dependencias
├── package-lock.json     # Versiones exactas de paquetes
├── .gitignore            # Excluye node_modules/ y archivos temporales
└── public/
    ├── index.html        # Interfaz web
    ├── styles.css        # Estilos del aplicativo
    └── app.js            # Lógica cliente y consumo de la API JSON
```

---

## Endpoints disponibles

### Colecciones REST (`message.json`)

- `GET /programas`, `POST /programas`, `PUT /programas/:id`, `PATCH /programas/:id`, `DELETE /programas/:id`
- `GET /aprendices`, `POST /aprendices`, `PUT /aprendices/:id`, `PATCH /aprendices/:id`, `DELETE /aprendices/:id`
- `GET /instructores`, `POST /instructores`, `PUT /instructores/:id`, `PATCH /instructores/:id`, `DELETE /instructores/:id`
- `GET /cursos`, `POST /cursos`, `PUT /cursos/:id`, `PATCH /cursos/:id`, `DELETE /cursos/:id`
- `GET /matriculas`, `POST /matriculas`, `PUT /matriculas/:id`, `PATCH /matriculas/:id`, `DELETE /matriculas/:id`
- `GET /calificaciones`, `POST /calificaciones`, `PUT /calificaciones/:id`, `PATCH /calificaciones/:id`, `DELETE /calificaciones/:id`

### Intercambio JSON completo / parcial

- `GET /api/health` — Estado del servidor y conteo por colección
- `GET /api/json` — Recibe todo el contenido actual de `message.json`
- `POST /api/json/merge` — Alimenta o actualiza registros desde un objeto JSON sin borrar los existentes
- `PUT /api/json` — Reemplaza toda la base en `message.json`

---

## Subir cambios al repositorio

```bash
git add .
git commit -m "actualiza proyecto"
git push
```

## Variables de entorno opcionales

Si necesitas cambiar el host, puerto o archivo JSON:

- `HOST` (por defecto `127.0.0.1`)
- `PORT` (por defecto `3000`)
- `DB_FILE` (por defecto `message.json`)
