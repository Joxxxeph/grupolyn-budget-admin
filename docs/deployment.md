# Bonus: despliegue masivo a las hojas de los clientes

Objetivo del enunciado: a partir de una lista de URLs de hojas de clientes, **vincular cada una a la biblioteca maestra** e **inyectar el menú Admin** con todo lo necesario, de forma programática.

## La restricción que define el diseño

No existe ninguna API para averiguar el proyecto de Apps Script vinculado a una hoja a partir del ID de la hoja: ni la Apps Script API ni la Drive API lo exponen. Por eso **no se toca el proyecto que ya tiene cada cliente**. Para cada hoja se crea un proyecto vinculado **propio y gestionado** (`projects.create` con `parentId`), y la relación hoja → proyecto se guarda en un registro.

```text
LyN Budget Core (biblioteca, versión fija)
        ▲  dependencia en el manifiesto (versión fijada, nunca HEAD)
        │
Hoja cliente ── proyecto vinculado original del cliente (menú **PROSPR**) ← intacto
             └─ "LyN Admin (managed)" ← creado por el deployer
                   Config · shell/Menu · shell/Auth · shell/Entrypoints · LibraryBridge · ClientOverrides
```

## Qué va en la biblioteca y qué en cada cliente

| Biblioteca `LynBudgetCore` | Proyecto gestionado de cada cliente |
|---|---|
| `core/` (lector, motor y escritura del reporte) y `Config` por defecto | Menú `Admin`, código de acceso, sesión, intentos y bloqueo |
| API pública: `generateReport(ss, cfg)`, `createEmailDraft(ss, cfg, recipient)` y `getDefaultConfig()` | `LibraryBridge`: `generateReport_` → `LynBudgetCore.generateReport` y `createReportDraft_` → `LynBudgetCore.createEmailDraft` |
| Sin `PropertiesService`, `CacheService` ni `LockService` | `ClientOverrides`: ajustes de ese cliente (p. ej. umbral 20 %) |

**Por qué la autenticación no va en la biblioteca:**
- Las propiedades, la caché y los bloqueos de una biblioteca son **una sola instancia compartida por todos los scripts que la usan**.
- Si el código de acceso viviera ahí, todos los clientes compartirían el mismo código y la misma sesión.

El código del cliente es **el mismo** que `src/shell`. `deploy/build.js` lo empaqueta desde `src/`, así que no hay copias que mantener a mano.

## Componentes (`deploy/`)

| Archivo | Qué hace |
|---|---|
| `build.js` | `npm run build:deploy`. Genera la biblioteca (`library/build/`) y el paquete de archivos del cliente (`deployer/src/ShellBundle.js`), ambos desde `src/` |
| `library/Api.js` | API pública de la biblioteca |
| `client-shell/` | Puente con la biblioteca y manifiesto con permisos mínimos (la hoja, sus diálogos y Gmail para el borrador al cliente) |
| `deployer/src/` | La consola de despliegue: un proyecto de Apps Script vinculado a una hoja "LyN Deployment Console" |

La consola tiene tres pestañas:
- **Targets:** URL o ID de cada hoja y, opcionalmente, un umbral propio.
- **Registry:** hoja → proyecto, versión de la biblioteca, hash del contenido y estado.
- **Log:** cada acción de cada ejecución.

## Qué hace cada ejecución

1. **Lee Targets.** Extrae el ID de cada URL, rechaza las URLs inválidas, los duplicados y los umbrales no válidos (con el número de fila).
2. **Comprueba en Drive** que el archivo existe, que es una hoja de cálculo y que quien ejecuta el despliegue puede editarlo.
3. **Calcula los archivos exactos** de ese cliente (paquete + dependencia de la biblioteca + ajustes propios) y su **hash**.
4. **Decide** la acción de cada hoja:
   - `CREATE` si no está en el registro;
   - `SKIP` si el hash coincide;
   - `UPDATE` si cambió algo o la ejecución anterior no terminó;
   - `ERROR` si no hay acceso.
5. **Simulación (dry run, por defecto):** solo escribe en el Log lo que *haría*. No llama a la Apps Script API.
6. **Modo real** (requiere confirmación). Hace lo siguiente en cada hoja:
   - `CREATE`: crea el proyecto, lo apunta **antes** en el registro, sube los archivos y verifica.
   - `UPDATE`: comprueba que el proyecto sigue vinculado a **esa** hoja, guarda una **copia de seguridad** en Drive, sube los archivos y verifica.
   - **Verificar** = releer el contenido y confirmar la dependencia de la biblioteca.

### Garantías

- **Aislamiento:** un cliente que falla no detiene a los demás.
- **Reintentos:** solo ante 429 y 5xx, con espera exponencial (1 s, 2 s, 4 s).
- **Límite de tiempo:** la ejecución para antes de los 6 minutos de Apps Script. Al volver a ejecutar continúa, porque lo ya hecho sale como `SKIP`.
- **Sin duplicados:** nunca se crea un segundo proyecto para la misma hoja. Si una subida falla, el proyecto ya está registrado y la siguiente ejecución lo actualiza.
- **Vuelta atrás:** se pone la versión anterior de la biblioteca en `LIBRARY.version` y se vuelve a ejecutar.

## Puesta en marcha

1. **Generar:** `npm run build:deploy`.
2. **Biblioteca:**
   - En `deploy/library/`, ejecuta:
     ```bash
     npx clasp create-script --type standalone --title "LyN Budget Core" --rootDir build
     npx clasp push
     npx clasp create-version "v1"
     ```
   - Comparte el proyecto **en modo lectura** con todos los usuarios de las hojas (dominio o grupo).
   - Copia su Script ID.
3. **Consola:**
   - En `deploy/deployer/`, ejecuta `npx clasp create-script --type sheets --title "LyN Deployment Console" --rootDir src`.
   - Pega el Script ID de la biblioteca en `LIBRARY.libraryId` de `DeployConfig.js`.
   - Ejecuta `npx clasp push`.
4. **Google Cloud:**
   - Asocia la consola a un **proyecto estándar de GCP** (*Configuración del proyecto › Proyecto de Google Cloud*), con la **Apps Script API** habilitada y la pantalla de consentimiento configurada.
   - La persona que ejecuta el despliegue necesita además el interruptor de la Apps Script API activado en https://script.google.com/home/usersettings.
5. **Primera simulación:**
   - En la consola, pulsa **LyN Deployment › Set up console sheets** y pega las URLs en `Targets`.
   - Pulsa **Dry run** y revisa `Log`.
6. **Validación y despliegue:**
   - Haz el **SPIKE-1** (abajo) en una hoja de prueba.
   - Si sale bien, pon `WRITE_ENABLED: true` y usa **Deploy to clients…**

## Estado: implementado frente a pendiente

| Parte | Estado |
|---|---|
| Build de la biblioteca y del paquete del cliente desde `src/` | ✅ Implementado y probado |
| Lectura y validación de Targets, comprobación en Drive, plan, registro, Log y dry run | ✅ Implementado y probado (URL inválida, sin acceso, no es hoja, inexistente y correcta) |
| Cliente REST de la Apps Script API con reintentos | ✅ Implementado y probado contra una API simulada |
| CREATE/UPDATE con registro previo, comprobación de `parentId`, copia de seguridad, verificación y `SKIP` en la segunda ejecución | ✅ Implementado y probado contra una API simulada |
| El código del cliente funcionando con la biblioteca (sesión local, umbral del cliente aplicado) | ✅ Probado ejecutando el paquete en un contexto aislado |
| Ejecución real contra Google | ⏳ Requiere el proyecto de GCP y el **SPIKE-1**. Hasta entonces `WRITE_ENABLED: false` |

**SPIKE-1** (validación previa). Se hace en una hoja de prueba que ya tenga su propio script con menú:
- Crear el proyecto gestionado.
- Comprobar que aparecen **los dos** menús y que el script original sigue intacto.
- Comprobar quién queda como propietario y qué ve un editor que no es propietario.

Si fallara, la **alternativa B**:
- El cliente crea el proyecto vinculado desde *Extensiones › Apps Script* y pega su Script ID en `Targets`.
- El deployer lo actualiza con la misma copia de seguridad, verificación y dry run.

## Límites

- **Autorización:** cada proyecto gestionado se autoriza aparte. Cada usuario verá el aviso de permisos de Google la primera vez que use el menú `Admin` en esa hoja.
- **Acceso de lectura:** todos los usuarios finales necesitan acceso de lectura a la biblioteca.
- **Comprobación de edición:** se hace con `getAccess` sobre el usuario. Si el permiso de edición llega solo por un grupo, la hoja se reporta como "sin acceso" (falla del lado seguro).
- **Cuotas:** las de la Apps Script API limitan cuántos proyectos se crean al día. La ejecución por tandas y reanudable lo absorbe.
- **Permisos amplios de la consola:** necesita `drive` (comprobar acceso y guardar copias), `script.projects` y `script.external_request`. Es una herramienta interna de administración. Las hojas de los clientes solo piden acceso a la propia hoja, a sus diálogos y a Gmail (solo para crear el borrador).
- **Biblioteca maestra de GrupoLyN:** si GrupoLyN prefiere usar su biblioteca maestra existente, se le añaden las funciones de `core/` y se cambia `LIBRARY` en `DeployConfig.js`. El resto del proceso no cambia.
