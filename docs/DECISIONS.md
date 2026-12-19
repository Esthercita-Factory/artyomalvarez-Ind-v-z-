# Decisiones técnicas — Backend independiente y listo para móvil

## Arquitectura por capas (Clean / Hexagonal)
- **`InDivizia.Domain`:** entidades puras (`Event`, `Expense`, `PersonAlias`, `SplitResult`, `Transfer`, `PersonSummary`, `Category`) sin dependencias externas. Incluye `OwnerUserId`, `Mode` y `UpdatedAt` en `Event`, y `ReceiptPath` + `CreatedAt` (UTC) en `Expense`.
- **`InDivizia.Application`:** casos de uso (`EventService`, `SplitService`), puertos (`IEventService`, `ISplitService`, `IEventRepository`, `IDatabaseInitializer`, `IDatabaseHealthProbe`), modelos de comando (`EventModels.cs`) y validaciones/códigos (`ErrorCodes`, `ValidationRules`, `NameNormalizer`, `TokenGenerator`).
- **`InDivizia.Infrastructure`:** `AppDbContext` (con conversión UTC consistente para PostgreSQL/SQLite), `EventRepository` (orden determinista de gastos/aliases y listado por dueño), `DatabaseInitializer`, `DatabaseHealthProbe` y `AppDbContextFactory` (`IDesignTimeDbContextFactory` para correr `dotnet ef` sin depender de `Api`).
- **`InDivizia.Api`:** capa HTTP REST desacoplada de Entity Framework Core. Solo depende de interfaces de `Application` (`IEventService`, `ISplitService`, `IDatabaseInitializer`, `IDatabaseHealthProbe`).

## Endpoints (`/api/v1/events`)
- `GET    /api/v1/events`                            → requiere JWT de Supabase Auth (`Bearer`), lista las vacas del usuario (`EventSummaryResponse`)
- `POST   /api/v1/events`                            → crea vaca (`readToken`, `editToken`; si hay JWT asocia `OwnerUserId`)
- `GET    /api/v1/events/{id}`                       → acepta `X-Event-Token` (`read`/`edit`) o JWT del dueño
- `PATCH  /api/v1/events/{id}`                       → requiere `editToken` o JWT del dueño (`name`/`type`/`mode`/`estimatedPeople`/`aliases`)
- `DELETE /api/v1/events/{id}`                       → requiere `editToken` o JWT del dueño
- `POST   /api/v1/events/{id}/expenses`              → requiere `editToken` o JWT del dueño (soporta `receiptPath`)
- `PUT    /api/v1/events/{id}/expenses/{expenseId}`  → requiere `editToken` o JWT del dueño
- `DELETE /api/v1/events/{id}/expenses/{expenseId}`  → requiere `editToken` o JWT del dueño
- `POST   /api/v1/events/{id}/expenses/batch`        → requiere `editToken` o JWT del dueño (`names[]` y/o `count`)
- `GET    /api/v1/events/{id}/settlement`            → acepta `readToken`, `editToken` o JWT del dueño
- `POST   /api/split`                                → compatibilidad stateless sin auth
- `GET    /health`                                   → healthcheck real (verifica conectividad con DB vía `IDatabaseHealthProbe`)

## Autenticación híbrida (Supabase Auth + Tokens compartidos)
- **Usuarios logueados (Android Studio):** JWT Bearer emitido por Supabase Auth (`Supabase:Url`), validado mediante OIDC/JWKS (`{Supabase:Url}/auth/v1`).
- **Invitados sin cuenta (Web / compartir por WhatsApp):** `X-Event-Token` (`ReadToken` / `EditToken` de 256 bits comparados con `FixedTimeEquals`).

## Despliegue independiente para app móvil
- `Hosting:ServeStaticWeb`: `true` por defecto si existe `wwwroot` (compatible con `Dockerfile` combinado); `false` en `Dockerfile.api` para ejecutar el backend 100 % independiente como API pura sin frontend web.
- `UseForwardedHeaders`: habilitado antes de `UseRateLimiter` para identificar la IP real de clientes móviles detrás de proxies/balanceadores en la nube.
- Swagger/OpenAPI: incluye esquemas de seguridad `Bearer` y `EventToken`, habilitado en desarrollo o con `Swagger:Enabled=true`.

## ProblemDetails
Códigos estables devueltos en `extensions["code"]`:
`MODEL_VALIDATION`, `INVALID_JSON`, `TOKEN_MISSING`, `TOKEN_INVALID`, `UNAUTHORIZED_USER`, `EVENT_NOT_FOUND`, `EXPENSE_NOT_FOUND`, `EVENT_NAME_REQUIRED`, `NAME_TOO_LONG`, `DESCRIPTION_TOO_LONG`, `RECEIPT_PATH_TOO_LONG`, `EVENT_TYPE_INVALID`, `EVENT_MODE_INVALID`, `ESTIMATED_PEOPLE_INVALID`, `CATEGORY_INVALID`, `AMOUNT_NEGATIVE`, `AMOUNT_INVALID_DECIMALS`, `AMOUNT_TOO_LARGE`, `TOO_MANY_PEOPLE`, `TOO_MANY_EXPENSES`, `EXPENSE_LIST_EMPTY`, `EXPENSE_PAID_BY_REQUIRED`, `BATCH_EMPTY`, `BATCH_INVALID_COUNT`, `SPLIT_VALIDATION_ERROR`, `RATE_LIMIT_EXCEEDED`, `DATABASE_UNAVAILABLE`, `HTTP_xxx`, `INTERNAL_ERROR`.

## Base de datos, Supabase, Realtime y Storage
- **`Database:Provider`:** `"Sqlite"` (local/tests) o `"Postgres"` (Supabase).
- **`ConnectionStrings:Default` / `ConnectionStrings:Migrations`:** permite separar Session/Transaction pooler en runtime de conexión directa/Session para migraciones.
- **`supabase/setup-realtime-and-storage.sql`:** script SQL idempotente para activar RLS de lectura, publicación `supabase_realtime` (`events`, `expenses`, `person_aliases`) y bucket privado `receipts` para comprobantes desde Android Studio.
