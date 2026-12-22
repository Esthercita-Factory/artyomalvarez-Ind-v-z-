# ETAPA 1: Construcción del frontend
FROM node:22-alpine AS frontend-build
WORKDIR /src

COPY ["frontend/package.json", "frontend/package-lock.json", "./"]
RUN npm ci

COPY frontend/ .
RUN npm run build

# ETAPA 2: Construcción del backend
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY ["backend/src/InDivizia.Api/InDivizia.Api.csproj", "InDivizia.Api/"]
COPY ["backend/src/InDivizia.Application/InDivizia.Application.csproj", "InDivizia.Application/"]
COPY ["backend/src/InDivizia.Domain/InDivizia.Domain.csproj", "InDivizia.Domain/"]
COPY ["backend/src/InDivizia.Infrastructure/InDivizia.Infrastructure.csproj", "InDivizia.Infrastructure/"]

RUN dotnet restore "InDivizia.Api/InDivizia.Api.csproj"

COPY backend/src/ .
COPY --from=frontend-build /src/dist /src/InDivizia.Api/wwwroot
WORKDIR "/src/InDivizia.Api"
RUN dotnet publish "InDivizia.Api.csproj" -c Release -o /app/publish /p:UseAppHost=false

# ETAPA 3: Ejecución
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
EXPOSE 8080
ENV ConnectionStrings__Default="Data Source=/data/indivizia.db" \
    DOTNET_EnableWriteXorExecute=0 \
    DOTNET_GCHeapHardLimit=0x14000000 \
    DOTNET_GCServer=0
VOLUME ["/data"]

COPY --from=build --chown=$APP_UID:$APP_UID /app/publish .
RUN mkdir -p /data && chown $APP_UID:$APP_UID /app /data
USER $APP_UID

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["/bin/bash", "-c", "PORT_VAL=${PORT:-8080}; exec 3<>/dev/tcp/127.0.0.1/$PORT_VAL && printf 'GET /health HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n' >&3 && head -n 1 <&3 | grep -q '200'"]

ENTRYPOINT ["/bin/sh", "-c", "export ASPNETCORE_URLS=\"http://+:${PORT:-8080}\"; exec dotnet InDivizia.Api.dll"]
