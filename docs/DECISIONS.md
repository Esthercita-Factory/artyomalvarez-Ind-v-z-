# Decisiones técnicas — Ejecución 1A

## Alcance de esta iteración
Se agregó persistencia (EF Core + SQLite/Postgres), endpoints REST bajo `/api/v1/events`, `ProblemDetails` con campo `code` estable, tokens de evento (`ReadToken` / `EditToken`), normalización de nombres (`NameNormalizer`) y rate limiting en escritura.

Se mantuvo intacto:
- Algoritmo de `SplitService` (incluyendo minimización exacta con bitmask DP hasta 16 saldos no nulos y reparto exacto de centavos).
- Frontend en `frontend/` (compatible con `POST /api/split` y con lectura de `ProblemDetails.detail`).
- `Dockerfile` endurecido con `USER $APP_UID` y `HEALTHCHECK` contra `/health`.

## Endpoints
- `POST   /api/v1/events`                            → crea evento, devuelve tokens (`readToken`, `editToken`)
- `GET    /api/v1/events/{id}`                       → requiere `readToken` o `editToken`
- `PATCH  /api/v1/events/{id}`                       → requiere `editToken` (`name`/`type`/`estimatedPeople`/`aliases`)
- `DELETE /api/v1/events/{id}`                       → requiere `editToken`
- `POST   /api/v1/events/{id}/expenses`              → requiere `editToken`
- `PUT    /api/v1/events/{id}/expenses/{expenseId}`  → requiere `editToken`
- `DELETE /api/v1/events/{id}/expenses/{expenseId}`  → requiere `editToken`
- `POST   /api/v1/events/{id}/expenses/batch`        → requiere `editToken` (`names[]` y/o `count`)
- `GET    /api/v1/events/{id}/settlement`            → requiere `readToken` o `editToken`
- `POST   /api/split`                                → compatibilidad stateless sin auth (errores en formato `ProblemDetails`)
- `GET    /health`                                   → healthcheck

## Aliases
Los aliases se actualizan vía `PATCH /api/v1/events/{id}` con `aliases` (`[{ personKey, alias }]`). Si un alias llega vacío, se omite/borra. `PersonKey` se normaliza con `NameNormalizer.Normalize`.

## Normalización de nombres
`NameNormalizer.Normalize`:
- Colapsa espacios.
- Quita acentos (`FormD` + elimina `NonSpacingMark` + `FormC`).
- Convierte a minúsculas (`ToLowerInvariant`).

Se usa en 1A para deduplicación en batch, `PersonAlias.PersonKey` y conteo de personas distintas por evento.

## Límites
- `MaxPeoplePerEvent = 500` personas distintas por nombre normalizado.
- `MaxExpensesPerEvent = 2000` gastos por evento.
- `MaxNameLength = 60`, `MaxDescriptionLength = 200`, `MaxAmount = 1_000_000_000m`.

## Generación de "Invitado N"
`Event.GuestCounter` lleva un contador monotónico por evento: renombrar `"Invitado 1"` no libera el número `1`, evitando etiquetas duplicadas.

## Tokens
256 bits (`RandomNumberGenerator.Fill`) codificados en hexadecimal (64 caracteres). Validación en tiempo constante (`CryptographicOperations.FixedTimeEquals`) mediante el header `X-Event-Token`.

## Rate limiting, Body y CORS
- Fixed window por IP en política `"write"` (`RateLimiting:WritePermitLimit = 100`, `RateLimiting:WriteWindowMinutes = 1`).
- `MaxRequestBodySize = 1_000_000` bytes (1 MB).
- CORS (`Cors:Origins`) vacío por defecto en producción y habilitado para `http://localhost:5173` en Development.

## ProblemDetails
Códigos estables devueltos en `extensions["code"]`:
`MODEL_VALIDATION`, `TOKEN_MISSING`, `TOKEN_INVALID`, `EVENT_NOT_FOUND`, `EXPENSE_NOT_FOUND`, `EVENT_NAME_REQUIRED`, `NAME_TOO_LONG`, `DESCRIPTION_TOO_LONG`, `EVENT_TYPE_INVALID`, `ESTIMATED_PEOPLE_INVALID`, `CATEGORY_INVALID`, `AMOUNT_NEGATIVE`, `AMOUNT_INVALID_DECIMALS`, `AMOUNT_TOO_LARGE`, `TOO_MANY_PEOPLE`, `TOO_MANY_EXPENSES`, `EXPENSE_LIST_EMPTY`, `EXPENSE_PAID_BY_REQUIRED`, `BATCH_EMPTY`, `BATCH_INVALID_COUNT`, `SPLIT_VALIDATION_ERROR`, `RATE_LIMIT_EXCEEDED`, `HTTP_xxx`, `INTERNAL_ERROR`.

## Base de datos, Supabase y separación Runtime vs Migraciones
- **`Database:Provider`:** `"Sqlite"` (por defecto local) o `"Postgres"` / `"PostgreSQL"` (Supabase o cualquier Postgres estándar).
- **`ConnectionStrings:Default`:** cadena de runtime usada por `AppDbContext` en las peticiones HTTP. Para Supabase se recomienda **Session Pooler** (`puerto 5432` en `*.pooler.supabase.com` si la red es solo IPv4) o **Transaction Pooler** (`puerto 6543`) con `SSL Mode=Require;Command Timeout=60`.
- **`ConnectionStrings:Migrations` (opcional):** cadena dedicada para inicializar esquema/migraciones al arrancar (`Program.cs`). Permite usar **Direct connection** (`db.<ref>.supabase.co:5432`, IPv6) o **Session mode** para migraciones mientras la app en runtime usa Transaction mode (`6543`). Si está vacía, usa `ConnectionStrings:Default`.
- **`Database:AutoMigrate`:** `true` por defecto (ejecuta `MigrateAsync()` si hay migraciones o `EnsureCreatedAsync()` si aún no hay migraciones). En despliegues con migraciones en CI se puede poner en `false`.
- **Seguridad y secretos:** `InDivizia.Api` tiene `dotnet user-secrets` inicializado (`UserSecretsId`) para no guardar contraseñas en `appsettings*.json`. Al conectar con el usuario `postgres` de Supabase, Row Level Security (RLS) queda omitida por privilegios de superusuario, por lo que el control de acceso descansa en los tokens `X-Event-Token` validados por `EventService`.

