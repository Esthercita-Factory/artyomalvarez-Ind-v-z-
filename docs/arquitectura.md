# Arquitectura de InDivízia

El repositorio sigue una estructura monorepo separada en `backend/`, `frontend/` y `docs/`.

```text
backend/
  src/
    InDivizia.Domain/          Entidades y enums puros (sin dependencias externas)
    InDivizia.Application/     Puertos (interfaces) y casos de uso / reglas de negocio
    InDivizia.Infrastructure/  Adaptadores de salida e inyección de dependencias
    InDivizia.Api/             Adaptador de entrada HTTP (controllers, contratos DTO, middlewares)
  tests/
    InDivizia.Tests/           Pruebas unitarias de servicios y controladores
  InDivizia.slnx               Solución .NET
docs/
  arquitectura.md              Este documento
frontend/
  src/                         Módulos ES (utils, icons, storage, state, api, render, main)
  tests/                       Pruebas con node:test
```

## Reglas de dependencia (Clean / Hexagonal)

1. **`InDivizia.Domain`** no depende de ningún otro proyecto ni framework.
2. **`InDivizia.Application`** depende únicamente de `InDivizia.Domain`. Aquí viven los casos de uso (`SplitService`) y los puertos/interfaces (`ISplitService` y futuros repositorios).
3. **`InDivizia.Infrastructure`** depende de `InDivizia.Application` (y transitivamente de `Domain`). Implementa adaptadores externos (base de datos, caché, correo, etc.) y los registra en `DependencyInjection.AddInfrastructure()`.
4. **`InDivizia.Api`** es el punto de composición HTTP: referencia `Application` e `Infrastructure`, define sus propios DTOs en `Contracts/` y no expone entidades de `Domain` directamente hacia el cliente.

## Cómo agregar una nueva funcionalidad con persistencia

1. Define la entidad/value object en `backend/src/InDivizia.Domain/`.
2. Define el puerto (ej. `IEventRepository`) y el servicio/caso de uso en `backend/src/InDivizia.Application/`.
3. Implementa el adaptador en `backend/src/InDivizia.Infrastructure/` y regístralo en `AddInfrastructure()`.
4. Expón los DTOs y el endpoint en `backend/src/InDivizia.Api/`.
5. Añade pruebas en `backend/tests/InDivizia.Tests/`.
