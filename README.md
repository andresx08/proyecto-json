# Gestor Académico JSON

Aplicación web y servidor REST con `json-server` para consultar y alimentar `message.json` desde `http://127.0.0.1:3000/`.

## Requisitos

- Node.js 22+ (probado con Node v26)

## Instalación y ejecución

```bash
npm install
npm run dev
```

O en modo normal:

```bash
npm start
```

Abrir en el navegador: `http://127.0.0.1:3000/`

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
- `POST /api/json/merge` — Alimenta o actualiza registros desde un objeto JSON sin borrar el resto
- `PUT /api/json` — Reemplaza la base completa en `message.json`
