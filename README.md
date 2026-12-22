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
- `Database:AutoMigrate`: `true` por defecto. El proyecto aún no incluye migraciones EF; dejarlo en `false` en una base vacía hará que falten las tablas.
- `ConnectionStrings:Default`: cadena de conexión en runtime (en Supabase, **Session pooler** puerto `5432` para redes IPv4 o **Transaction pooler** puerto `6543`, con `SSL Mode=Require;Command Timeout=60`).
- `ConnectionStrings:Migrations`: cadena opcional separada para migraciones/inicialización (útil para usar **Direct connection** o **Session mode** en `5432` mientras `Default` usa Transaction mode en `6543`).
- `Cors:Origins`: lista de orígenes permitidos para CORS (en `appsettings.Development.json` incluye `http://localhost:5173`; en producción viene vacío por defecto).
- `RateLimiting:CreatePermitLimit`, `WritePermitLimit` y `ReadPermitLimit`: máximo de solicitudes por ventana por IP en creación, escritura y lectura (por defecto `15`, `60` y `120`, respectivamente).
- `RateLimiting:WriteWindowMinutes`: duración de la ventana para los límites anteriores (por defecto `1` minuto).
- `ForwardedHeaders:KnownProxies`: lista opcional de IPs exactas de proxies de confianza. Solo se aceptan sus cabeceras `X-Forwarded-For`/`X-Forwarded-Proto`; el límite de proxies es uno (`ForwardLimit = 1`).
- `ForwardedHeaders:TrustPrivateNetworks`: `false` por defecto. Cuando es `true` (como en `render.yaml`), confía además en redes privadas RFC1918/ULA (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`) para el balanceador interno dinámico de Render sin aceptar cabeceras desde IPs públicas arbitrarias.
- `Security:EnableHttpsRedirection`: activa redirección HTTPS cuando está en `true` (por defecto `false`, útil detrás de reverse proxy).

### Conectar Supabase en local con `dotnet user-secrets` (sin subir contraseñas a Git)

```bash
dotnet user-secrets set "Database:Provider" "Postgres" --project backend/src/InDivizia.Api
dotnet user-secrets set "ConnectionStrings:Default" "Host=aws-0-<region>.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.<project-ref>;Password=<TU_PASSWORD>;SSL Mode=Require;Command Timeout=60" --project backend/src/InDivizia.Api
# Opcional si usas Transaction mode (6543) en Default y quieres migraciones por Direct/Session (5432):
dotnet user-secrets set "ConnectionStrings:Migrations" "Host=db.<project-ref>.supabase.co;Port=5432;Database=postgres;Username=postgres;Password=<TU_PASSWORD>;SSL Mode=Require;Command Timeout=60" --project backend/src/InDivizia.Api
```

## Preparar despliegue de producción

### Render + Supabase (configuración de este repositorio)

El archivo `render.yaml` define un único servicio Docker llamado `indivizanrm`, que construye el frontend y lo sirve junto con la API. Render asignará un dominio `onrender.com` si el nombre está disponible; también puedes añadir un dominio propio desde el panel. Al compartir frontend y API el mismo origen, no hace falta configurar CORS.

1. En Render, crea un **Blueprint** desde este repositorio y confirma el servicio `indivizanrm`.
2. Al crear/sincronizar el Blueprint, Render solicitará `ConnectionStrings__Default` porque está marcado `sync: false`. Pega la cadena de conexión PostgreSQL de Supabase en ese campo; no la añadas a Git ni a `render.yaml`.
3. Usa el **Session pooler** de Supabase en el puerto `5432` (o el pooler que corresponda a tu región), con `SSL Mode=Require`. No uses la contraseña de base de datos en la URL o el repositorio.
4. En Supabase, conserva habilitado el acceso de red requerido para Render. En el primer despliegue deja una instancia API; el inicializador prepara el esquema automáticamente.
5. Espera a que Render marque el servicio como healthy en `/health`. Conecta un dominio personalizado si lo deseas; si continúa en este mismo servicio, CORS sigue sin requerir cambios.

La URL de Supabase de `render.yaml` coincide con la que ya estaba en `appsettings.json`. Si el proyecto de producción cambia, edita `Supabase__Url` en Render para que coincida con ese proyecto.

En `render.yaml` se habilita `ForwardedHeaders__TrustPrivateNetworks=true` con `ForwardLimit = 1` para leer el salto más reciente agregado por el balanceador interno de Render sin confiar en `X-Forwarded-For` desde IPs públicas ni en saltos anteriores falsificados. Si despliegas detrás de otro proveedor con IP fija, deja `TrustPrivateNetworks=false` y configura `ForwardedHeaders__KnownProxies__0`.

### Docker con SQLite persistente

Ambos Dockerfiles usan `/data/indivizia.db` y declaran `/data` como volumen. En Docker local, crea y monta un volumen con nombre para que los datos sobrevivan al reemplazo del contenedor:

```bash
docker volume create indivizia-data
docker run -d --name indivizia \
  -p 8080:8080 \
  --mount source=indivizia-data,target=/data \
  --restart unless-stopped \
  indivizia
```

En un proveedor de contenedores, confirma que `/data` tenga almacenamiento persistente. Si el proveedor no ofrece volúmenes persistentes, usa PostgreSQL gestionado en vez de SQLite.

### PostgreSQL/Supabase en el proveedor

Configura estas variables en el panel de secretos/configuración del proveedor (no en el repositorio):

- `Database__Provider=Postgres`
- `ConnectionStrings__Default`: connection string PostgreSQL con SSL habilitado.
- `Supabase__Url`: URL pública del proyecto Supabase, necesaria para validar JWT de Supabase Auth.
- `Cors__Origins__0`: origen HTTPS exacto del frontend si este vive en otro dominio (puede haber más orígenes con índices `__1`, `__2`, etc.).
- `Swagger__Enabled=false`
- `Security__EnableHttpsRedirection=false` cuando el proveedor termina TLS en su proxy HTTPS.

Mantén `Database__AutoMigrate=true` para el esquema inicial. No lo desactives en producción hasta incorporar migraciones EF aplicables desde CI/CD; actualmente no hay migraciones en el repositorio. Para evitar carreras en la creación inicial del esquema, despliega una sola instancia API durante el primer arranque. Configura backups y retención en el proveedor de base de datos.

No uses valores de desarrollo ni credenciales de ejemplo como secretos de producción. El endpoint `/health` también comprueba conectividad con la base de datos; configúralo como health check/readiness probe del proveedor.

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
docker volume create indivizia-data
docker run --rm -p 8080:8080 \
  --mount source=indivizia-data,target=/data \
  indivizia
```
