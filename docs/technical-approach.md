# Enfoque técnico y suposiciones

## Punto de partida

La plantilla ya traía una solución anterior (`Code.gs`) con el código de administrador escrito en el propio código, un reporte con categorías fijas y un borrador de Gmail. Además, había quitado la llamada a `ProsprScript.onOpen()`, con lo que desaparecía el menú original de la plantilla. La reemplacé por una implementación modular, conservando intactos los envoltorios de la biblioteca `ProsprScript` y recuperando su menú. Antes de programar, audité la estructura real de la pestaña con un script de solo lectura (`docs/template-structure.md`).

## Arquitectura

```text
shell/  Menu · Auth · Entrypoints   → interfaz, código de acceso, sesión, bloqueo
core/   BudgetReader → VarianceEngine → ReportWriter | EmailDraft   (orquestado por Report)
Config.js                           → único lugar con umbrales, estructura y textos
```

- **BudgetReader:** lee `Monthly Budget` en una sola lectura en bloque y devuelve datos limpios.
- **VarianceEngine:** es puro (sin servicios de Google). Calcula estados, porcentajes, conceptos responsables y textos.
- **ReportWriter:** convierte el resultado en matrices de valores y estilos, y las escribe con un único `setValues`.
- **EmailDraft:** es puro. Convierte el mismo resultado en el correo para el cliente (asunto, texto y HTML); `Report` crea el borrador con `GmailApp.createDraft()`.
- `core/` no usa propiedades, bloqueos ni interfaz. Por eso puede convertirse en biblioteca compartida sin reescribirlo (bonus).

## Decisiones y suposiciones

| Tema | Decisión |
|---|---|
| Salida | Las dos opciones del enunciado: la pestaña `Monthly Comparison Report` y un **borrador de Gmail** para el cliente (opción de menú aparte). El borrador nunca se envía solo; pide el correo del cliente y recuerda el último de cada hoja. No incluye avisos internos |
| Umbral | ±15 % **inclusivo** (el enunciado dice "15–20 % o más"); configurable en `Config.js` |
| Categoría frente a concepto | Por columna: B = categoría y `Total …`, C = concepto. No dependo de colores ni de negritas |
| Totales | Suma de los conceptos. El subtotal de la plantilla solo se usa para **validar** (aviso si difiere). Se leen también las filas ocultas, igual que hacen las fórmulas de la plantilla |
| Variación | `Actual − Planned`. No reutilizo la columna *Variance* de la plantilla porque cambia de signo entre ingresos y gastos |
| Planned = 0 | Sin porcentaje (`—`). Si hay importe real, cuenta como *Unplanned* y como significativa |
| Conceptos responsables | Solo los que van en la misma dirección que la categoría, de mayor a menor, como máximo 3 o hasta explicar el 80 %. Si quedan por debajo del 50 %, se avisa de que la variación está repartida |
| Ingresos, ahorro y deuda | Bloques propios con su total, sin sumarse a los gastos. Colores según el significado (gastar de más es rojo; ingresar de más es verde). Ahorro y deuda, sin color |
| Período | El mes y el año seleccionados en `Monthly Budget` (F2/F3), tal como se muestran |
| Datos inválidos | La categoría se marca como *Data issue*, se excluye de los totales y se lista la celda exacta en *Data warnings* |
| Idempotencia | La pestaña del reporte lleva una marca (`DeveloperMetadata`): se reescribe si es nuestra y nunca se toca si la creó una persona |

## Control de acceso

- **Almacenamiento:** solo se guarda un hash SHA-256 con sal e iterado del código (Script Properties); el código nunca aparece en el código fuente ni en los logs.
- **Sesión:** la sesión (30 min), los intentos (5) y el bloqueo (15 min) son **por usuario** (User Properties).
- **Comprobación en servidor:** toda acción privilegiada pasa por `runAdminAction_()`, que vuelve a comprobar la sesión. Ocultar opciones del menú no se considera protección.
- **Límite asumido:** cualquier persona con permiso de edición puede abrir el editor de Apps Script. El código es un control funcional dentro de la hoja, no una barrera frente a los editores. Para un control fuerte hacen falta permisos de Drive o una lista de administradores en Workspace.

## Calidad

- **Tests automáticos:** 259 tests (Jest), con cerca del 96 % de cobertura. Usan el export real de la pestaña y dobles en memoria de los servicios de Google.
- **Reglas del proyecto:** también se verifican con tests: nombres globales únicos, núcleo sin interfaz, acciones privilegiadas protegidas y Gmail usado solo para crear borradores (nunca para enviar).
- **Pruebas manuales:** las principales se hicieron en la hoja real; las capturas del manual de uso son de esas pruebas.

## Bonus: despliegue masivo

No hay API para descubrir el script vinculado que ya tiene cada hoja, así que no se toca. Cada hoja recibe un proyecto vinculado **propio** (`projects.create` con `parentId`), que depende de la biblioteca en una versión fija.

- **Biblioteca:** contiene `core/` y su API pública `generateReport(ss, cfg)` y `createEmailDraft(ss, cfg, recipient)`.
- **Proyecto del cliente:** contiene el mismo `shell/`, de modo que el código de acceso, la sesión y el bloqueo quedan locales a cada cliente. Las propiedades de una biblioteca se comparten entre todos sus usuarios, así que no pueden ir ahí.
- **Consola de despliegue:** lee la lista de URLs, valida, comprueba el acceso y planifica. Guarda un registro hoja → proyecto y un log. Funciona en *dry run* por defecto y, en modo real, hace copia de seguridad, verificación, reintentos y reanudación.
- **Estado:** implementado y probado contra una API simulada. La ejecución real requiere un proyecto de GCP y validar el SPIKE-1 (`docs/deployment.md`).
