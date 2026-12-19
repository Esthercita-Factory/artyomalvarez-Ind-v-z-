# InDivízia

Aplicación para dividir gastos grupales ("la vaca") y calcular quién le transfiere a quién. No requiere base de datos: los eventos se guardan localmente en el navegador y pueden exportarse/importarse en formato JSON.

## Algoritmo de liquidación

- **Distribución de centavos:** cuando el total no es divisible exactamente entre los integrantes, los centavos sobrantes se reparten de a `0.01` para que la suma de cuotas coincida exactamente con el total.
- **Minimización de transferencias:**
  - Primero cancela pares opuestos exactos (`-x` contra `+x`), lo cual siempre es óptimo.
  - Si quedan hasta **16** cuentas con saldo distinto de cero, aplica **programación dinámica sobre subconjuntos** para encontrar el mínimo exacto de transferencias.
  - Para grupos más grandes (más de 16 saldos distintos de cero), usa un algoritmo voraz (*greedy*) de simplificación (mayor deudor contra mayor acreedor).

> **Modelo de reparto:** actualmente todos los gastos se dividen en partes iguales entre todos los integrantes del evento.

## Estructura del proyecto

```text
backend/
  src/
    InDivizia.Domain/          Entidades y enums (sin dependencias)
    InDivizia.Application/     Puertos y lógica de división (SplitService)
    InDivizia.Infrastructure/  Adaptadores externos e inyección de dependencias
    InDivizia.Api/             API ASP.NET Core (`POST /api/split`, `GET /health`)
  tests/
    InDivizia.Tests/           Pruebas unitarias de servicio y controlador
  InDivizia.slnx               Solución .NET
docs/
  arquitectura.md              Guía de capas y reglas de dependencia
frontend/
  src/                         Interfaz web modular con Vite (HTML, JS y CSS)
  tests/                       Pruebas del frontend (node:test)
```

## Requisitos

- .NET 10 SDK
- Node.js 20+ y `npm`

---

## Desarrollo con 2 terminales

### Terminal 1: Backend (puerto `5059`)

```bash
cd backend/src/InDivizia.Api
dotnet run
```

- **API:** `http://localhost:5059`
- **Healthcheck:** `http://localhost:5059/health`
- **Swagger UI (solo en Development):** `http://localhost:5059/swagger`

### Terminal 2: Frontend (puerto `5173`)

```bash
cd frontend
npm ci
npm run dev
```

- **Frontend web:** `http://localhost:5173`

*(Vite redirige automáticamente `/api` al backend en `http://localhost:5059`).*

---

## Configuración de la API y Base de Datos (SQLite / Supabase PostgreSQL)

En `backend/src/InDivizia.Api/appsettings.json` (o mediante `dotnet user-secrets` / variables de entorno con doble guion bajo `__`):

- `Database:Provider`: `"Sqlite"` (por defecto) o `"Postgres"` (para Supabase / PostgreSQL).
- `Database:AutoMigrate`: `true` por defecto (crea o migra el esquema al iniciar; pon `false` si aplicas migraciones desde CI).
- `ConnectionStrings:Default`: cadena de conexión en runtime (en Supabase, **Session pooler** puerto `5432` para redes IPv4 o **Transaction pooler** puerto `6543`, con `SSL Mode=Require;Command Timeout=60`).
- `ConnectionStrings:Migrations`: cadena opcional separada para migraciones/inicialización (útil para usar **Direct connection** o **Session mode** en `5432` mientras `Default` usa Transaction mode en `6543`).
- `Cors:Origins`: lista de orígenes permitidos para CORS (en `appsettings.Development.json` incluye `http://localhost:5173`; en producción viene vacío por defecto).
- `RateLimiting:WritePermitLimit`: máximo de solicitudes por ventana por IP en endpoints de escritura (por defecto `100`).
- `Security:EnableHttpsRedirection`: activa redirección HTTPS cuando está en `true` (por defecto `false`, útil detrás de reverse proxy).

### Conectar Supabase en local con `dotnet user-secrets` (sin subir contraseñas a Git)

```bash
dotnet user-secrets set "Database:Provider" "Postgres" --project backend/src/InDivizia.Api
dotnet user-secrets set "ConnectionStrings:Default" "Host=aws-0-<region>.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.<project-ref>;Password=<TU_PASSWORD>;SSL Mode=Require;Command Timeout=60" --project backend/src/InDivizia.Api
# Opcional si usas Transaction mode (6543) en Default y quieres migraciones por Direct/Session (5432):
dotnet user-secrets set "ConnectionStrings:Migrations" "Host=db.<project-ref>.supabase.co;Port=5432;Database=postgres;Username=postgres;Password=<TU_PASSWORD>;SSL Mode=Require;Command Timeout=60" --project backend/src/InDivizia.Api
```

---

## Todo en 1 sola terminal (API + Frontend en `5059`)

```bash
cd frontend
npm ci
npm run build
cp -r dist/* ../backend/src/InDivizia.Api/wwwroot/
cd ../backend/src/InDivizia.Api
dotnet run
```

*(Los archivos compilados copiados a `backend/src/InDivizia.Api/wwwroot/` están ignorados por Git; solo se conserva `.gitkeep`).*

---

## Pruebas

### Backend (.NET)

```bash
cd backend
dotnet test
```

### Frontend (`node:test`)

```bash
cd frontend
npm test
```

---

## Ejecutar con Docker

El contenedor se compila en múltiples etapas, se ejecuta con usuario no root (`$APP_UID`) e incluye `HEALTHCHECK` contra `/health`.

```bash
docker build -t indivizia .
docker run --rm -p 8080:8080 indivizia
```
