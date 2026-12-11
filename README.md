# GrupoLyN · Monthly Budget Admin

Mejora de la plantilla de planificación financiera de GrupoLyN (Google Sheets + Apps Script):

1. **Menú `Admin` con control de acceso:** se desbloquea con un código de administrador.
2. **Reporte Comparativo Mensual:** compara lo real con lo planificado en cada categoría de `Monthly Budget`. Explica las desviaciones de ±15 % o más y resalta los conceptos responsables.
3. **Bonus (despliegue masivo):** una consola que vincula muchas hojas de clientes a una biblioteca maestra e inyecta el menú Admin ([detalle](docs/deployment.md)).

| Documento | Para qué |
|---|---|
| [Manual de uso](docs/user-manual.md) | Cómo usar el menú y leer el reporte, paso a paso |
| [Enfoque técnico](docs/technical-approach.md) | Arquitectura, decisiones y suposiciones (1 página) |
| [Despliegue masivo (bonus)](docs/deployment.md) | Biblioteca maestra, consola de despliegue, puesta en marcha y estado |
| [Estructura de la plantilla](docs/template-structure.md) | Auditoría de la pestaña `Monthly Budget` en la que se basa el lector |
| [Evidencia de pruebas](docs/test-evidence/) | Capturas de las pruebas manuales en la hoja real |

## Ejemplo de salida

```text
Food & Supplies is over budget by 21.5%.
  - Grocery: $3,345.45 (Actual) vs $2,300 (Planned)
```

![Reporte generado](docs/test-evidence/MT-10-regenerated-1.png)

## Estructura del repositorio

```text
src/                    ← lo que se sube a Apps Script (clasp, rootDir)
├── Config.js           ← umbrales, estructura de la hoja, moneda y textos
├── shell/              ← Menu.js · Auth.js · Entrypoints.js (interfaz y acceso)
├── core/               ← BudgetReader → VarianceEngine (puro) → ReportWriter, orquestado por Report.js
├── prospr/             ← envoltorios originales de la biblioteca ProsprScript (sin cambios)
└── tools/              ← Audit.js y Diagnostics.js (solo lectura, se ejecutan desde el editor)
deploy/                 ← bonus: build de la biblioteca y del cliente + consola de despliegue
tests/                  ← Jest: unitarios, integración con el CSV real, reglas de arquitectura y deploy/
docs/                   ← manual, enfoque técnico, despliegue, auditoría y evidencia
```

## Instalación

Requisitos: Node.js 18 o superior, una copia de la hoja en formato Google Sheets y la [Apps Script API activada](https://script.google.com/home/usersettings) en tu cuenta.

```bash
npm install
npx clasp login                 # con la cuenta propietaria de la hoja
npm test                        # 232 tests
npx clasp push                  # sube src/ al proyecto vinculado
```

- `.clasp.json` apunta al proyecto vinculado de la copia de entrega. Para otra copia, cambia `scriptId` por el de *Extensiones › Apps Script › Configuración del proyecto*.
- `clasp push` **reemplaza todo** el código del proyecto remoto con el contenido de `src/`.

## Configuración

### Código de administrador

- Se crea desde la propia hoja: **Admin › Set up admin code…**, con un mínimo de 6 caracteres ([manual §1](docs/user-manual.md#1-primer-uso-crear-el-código-de-administrador)).
- Para cambiarlo o recuperarlo, borra `ADMIN_HASH` y `ADMIN_SALT` en *Configuración del proyecto › Propiedades de la secuencia de comandos* y vuelve a crearlo.
- El código **no está en este repositorio**. Para la evaluación se entrega por otro canal.

### Parámetros (`src/Config.js`)

| Parámetro | Valor | Efecto |
|---|---|---|
| `THRESHOLD` / `THRESHOLD_INCLUSIVE` | `0.15` / `true` | Una categoría es significativa si \|variación\| ≥ 15 % |
| `MAX_DRIVERS` / `DRIVER_COVERAGE` | `3` / `0.8` | Conceptos responsables: como máximo 3, hasta explicar el 80 % |
| `SESSION_MINUTES` | `30` | Duración de la sesión de administrador |
| `MAX_FAILED_ATTEMPTS` / `LOCKOUT_MINUTES` | `5` / `15` | Bloqueo tras intentos fallidos |
| `SOURCE_LAYOUT` | columnas A/B/C/D/F | Dónde están las secciones, categorías, conceptos, Budget y Actual |
| `CALL_TEMPLATE_ON_OPEN` | `true` | Ejecutar también el `onOpen` de ProsprScript (menú **\*\*PROSPR\*\***) |

## Cómo se calcula

- **Categorías y conceptos:**
  - La columna B contiene la categoría y su fila `Total …`; la columna C contiene los conceptos.
  - El total de una categoría es la **suma de sus conceptos**. El subtotal de la plantilla solo se usa para comprobar (aviso si difiere más de 0.01).
- **Variación:** `Actual − Planned`, y el porcentaje se calcula sobre lo planificado.
  - Con `Planned = 0`, no hay porcentaje. Si además hay importe real, la categoría se marca como *Unplanned* y cuenta como significativa.
- **Conceptos responsables:**
  - Solo cuentan los que van en la misma dirección que la categoría; los que compensan nunca se señalan.
  - Se eligen de mayor a menor diferencia.
- **Ingresos, ahorro y deuda:** van en bloques propios con su total, sin mezclarse con los gastos.
- **Datos inválidos:** texto o errores como `#REF!` en un importe marcan la categoría como *Data issue*, la excluyen de los totales y listan la celda exacta.

Detalle y justificación de cada punto en [technical-approach.md](docs/technical-approach.md).

## Pruebas

**Tests automáticos:** `npm test` ejecuta 232 tests en 14 archivos:
- motor de cálculo (casos U-01..U-22);
- lector contra el export real de la pestaña;
- escritura del reporte;
- control de acceso y menú, simulando la interfaz de Google;
- reglas de arquitectura;
- despliegue masivo (60 tests).

**Pruebas manuales** en la hoja real ([evidencia](docs/test-evidence/)):
- Probado en la hoja: creación del código, desbloqueo (MT-02), código incorrecto (MT-03), cancelar (MT-04), bloquear (MT-06), generar (MT-09) y regenerar sin duplicar (MT-10).
- Cubiertos por tests automáticos: el bloqueo tras 5 fallos, la sesión caducada, la ejecución desde el editor, la pestaña de origen inexistente, la pestaña ajena con el mismo nombre y las sesiones por usuario.

## Seguridad y límites

- **Qué se guarda:** solo un hash SHA-256 con sal e iterado (Script Properties). La sesión, los intentos y el bloqueo son por usuario (User Properties). Toda acción privilegiada vuelve a comprobar la sesión en el servidor.
- **Editores:** quien puede **editar** el archivo puede abrir el editor de Apps Script y sus propiedades. El código es un control funcional dentro de la hoja, no una barrera frente a los editores. Para restringir de verdad: permisos de Drive o una lista de administradores en Google Workspace.
- **Código visible:** el cuadro de diálogo de Google (`ui.prompt`) muestra el código mientras se escribe.
- **Permisos de Google:** la primera ejecución muestra *"Google no ha verificado esta aplicación"*, lo normal en scripts propios (*Configuración avanzada › Ir a … › Permitir*). Este código solo usa la hoja y sus diálogos. Si aparecen otros permisos, los pide la biblioteca ProsprScript de la plantilla.
- **Estructura de la plantilla:** el lector depende de la estructura auditada. Si la plantilla cambia de columnas, hay que actualizar `SOURCE_LAYOUT`.

## Bonus: despliegue masivo

No hay API para encontrar el script que ya tiene cada hoja, así que no se toca: cada hoja recibe un proyecto vinculado **propio y gestionado**. Detalle completo en [docs/deployment.md](docs/deployment.md).

- **Biblioteca `LynBudgetCore`:** `core/` + `Config`, en versión fija, con la API pública `generateReport(ss, cfg)`.
- **Proyecto de cada cliente:** el mismo `shell/` (menú, código, sesión), con los permisos mínimos y ajustes propios del cliente. Se empaqueta desde `src/` con `npm run build:deploy`.
- **Consola de despliegue:** se le pasa una lista de URLs. Valida, comprueba el acceso en Drive, planifica (`CREATE`/`UPDATE`/`SKIP`/`ERROR`) y deja un registro y un log. Funciona en *dry run* por defecto; el modo real crea o actualiza con la Apps Script API, con copia de seguridad, verificación, reintentos y reanudación.

**Estado:** implementado y probado con 60 tests contra una API simulada. Falta la ejecución real contra Google, que requiere un proyecto de GCP y la prueba SPIKE-1; mientras tanto la escritura está desactivada (`WRITE_ENABLED: false`).
