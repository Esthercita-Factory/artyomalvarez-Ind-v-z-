# Guía rápida: Backend independiente + Supabase + Android Studio

## 1. Conectar tu backend con Supabase (`indivizia-db`)
No guardes contraseñas en archivos del repositorio. Usa `dotnet user-secrets` en tu máquina local (desde la raíz del repositorio):

1. Si necesitas revisar o cambiar la contraseña de tu base en Supabase, entra aquí:
   https://supabase.com/dashboard/project/rdktnkofdzcbcntticim/database/settings

2. Configura el proveedor y la cadena de conexión (Session pooler, compatible con redes IPv4):
   ```bash
   dotnet user-secrets set "Database:Provider" "Postgres" --project backend/src/InDivizia.Api
   dotnet user-secrets set "ConnectionStrings:Default" "Host=aws-0-us-east-2.pooler.supabase.com;Port=5432;Database=postgres;Username=postgres.rdktnkofdzcbcntticim;Password=TU_CONTRASEÑA_AQUI;SSL Mode=Require;Command Timeout=60" --project backend/src/InDivizia.Api
   ```

3. Arranca el backend solo (sin depender del frontend web):
   ```bash
   Hosting__ServeStaticWeb=false dotnet run --project backend/src/InDivizia.Api
   ```
   Al iniciar, creará automáticamente las tablas `events`, `expenses` y `person_aliases` en Supabase.

4. Verifica la salud de la API y abre la documentación Swagger (para ver todos los endpoints que consumirá Android Studio):
   - Salud + conexión real a Supabase: `http://localhost:5059/health`
   - Swagger / OpenAPI JSON: `http://localhost:5059/swagger/v1/swagger.json`

## 2. Activar Realtime y Storage (fotos de recibos) en Supabase
Una vez que el backend arrancó al menos una vez (para que existan las 3 tablas), abre el **SQL Editor** de Supabase y ejecuta el contenido completo de:
- `supabase/setup-realtime-and-storage.sql`

Eso deja listo:
- **Realtime:** cambios en vivo en `events`, `expenses` y `person_aliases`.
- **Storage:** bucket privado `receipts` (máximo 5 MB por foto, JPEG/PNG/WebP) donde cada usuario autenticado guarda las fotos de facturas en su propia carpeta `<auth.uid()>/...` y guarda la ruta en el campo `receiptPath` del gasto.

## 3. Cómo conectarlo desde Android Studio (Kotlin)
- **URL del backend en emulador Android:** `http://10.0.2.2:5059/` (o la URL pública HTTPS cuando despliegues usando `Dockerfile.api`).
- **Autenticación con Supabase Auth (SDK `supabase-kt`):**
  - El usuario inicia sesión en la app Android con Supabase Auth (`https://rdktnkofdzcbcntticim.supabase.co` + clave pública `sb_publishable_mShtdb0RCrcWV4eukFlJqg_fwyKutfd`).
  - Envías ese `accessToken` en el header `Authorization: Bearer <accessToken>` al backend .NET para crear vacas propias o consultar `GET /api/v1/events`.
- **Modo invitado / link compartido:**
  - Si alguien abre una vaca compartida sin cuenta, tu app Android solo envía el header `X-Event-Token: <readToken o editToken>`.
- **Generación de modelos/cliente HTTP:**
  - Puedes importar `http://localhost:5059/swagger/v1/swagger.json` con OpenAPI Generator o mapear los DTOs con Retrofit + Kotlinx Serialization / Moshi.
