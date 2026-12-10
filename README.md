# InDivízia

Aplicación para dividir gastos grupales ("la vaca") y calcular quién le transfiere a quién con el mínimo número de pagos. No requiere base de datos.

## Estructura del Proyecto

Todos los proyectos viven dentro de `src/`:

```text
src/
  InDivizia.Domain/              Entidades (gasto, cuota, transferencia)
  InDivizia.Application/         Lógica para calcular la división
  InDivizia.Application.Tests/   Pruebas unitarias del cálculo
  InDivizia.Api/                 API ASP.NET Core (`POST /api/split`)
  indivizia-frontend/            Interfaz web con Vite (HTML, JS y CSS)
```

La solución `InDivizia.slnx` se encuentra en la raíz.

## Requisitos

- .NET 10 SDK
- Node.js 20+ y `npm`

---

## Cómo encender el proyecto paso a paso (Desarrollo con 2 terminales)

Usa comandos cortos entrando a cada carpeta para evitar que la terminal corte las líneas al pegar.

### Terminal 1: Encender el Backend (API en el puerto `5059`)

1. Entra a la carpeta de la API:
   ```bash
   cd ~/RiderProjects/artyomalvarez-Ind-v-z-/src/InDivizia.Api
   ```

2. Ejecuta el servidor:
   ```bash
   dotnet run
   ```

- **API**: `http://localhost:5059`
- **Swagger UI**: `http://localhost:5059/swagger`

---

### Terminal 2: Encender el Frontend (Vite en el puerto `5173`)

Deja la Terminal 1 corriendo, abre una **segunda pestaña o ventana de terminal** y ejecuta:

1. Entra a la carpeta del frontend:
   ```bash
   cd ~/RiderProjects/artyomalvarez-Ind-v-z-/src/indivizia-frontend
   ```

2. Instala las dependencias (solo hace falta la primera vez):
   ```bash
   npm install
   ```

3. Levanta el servidor de desarrollo de Vite:
   ```bash
   npm run dev
   ```

4. Abre en tu navegador la URL que muestra Vite:
   - **Frontend Web**: `http://localhost:5173`

*(Vite redirige automáticamente las peticiones `/api` al backend en `http://localhost:5059`).*

---

## Opción Alternativa: Encender todo en 1 sola terminal (API + Frontend juntos en `5059`)

Si prefieres compilar el frontend dentro de `wwwroot` para que `dotnet run` sirva tanto la página web como la API en el mismo puerto (`http://localhost:5059`):

```bash
cd ~/RiderProjects/artyomalvarez-Ind-v-z-/src/indivizia-frontend
npm install
npm run build
cp -r dist/* ../InDivizia.Api/wwwroot/
cd ../InDivizia.Api
dotnet run
```

Con esto puedes abrir todo directamente en **`http://localhost:5059`**.

---

## Ejecutar pruebas unitarias

```bash
cd ~/RiderProjects/artyomalvarez-Ind-v-z-
dotnet test
```

## Ejecutar con Docker

```bash
cd ~/RiderProjects/artyomalvarez-Ind-v-z-
docker build -t indivizia .
docker run --rm -p 8080:8080 indivizia
```
