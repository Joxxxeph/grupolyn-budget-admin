# Manual de uso — Menú Admin y Reporte Comparativo Mensual

Este manual explica cómo usar las dos funciones nuevas de la hoja de planificación financiera:

- el menú **Admin**, que se desbloquea con un código de administrador;
- el **Reporte Comparativo Mensual** (pestaña `Monthly Comparison Report`), que compara lo real con lo planificado en cada categoría de la pestaña `Monthly Budget`.

No hace falta saber programar ni abrir el editor de código.

---

## 1. Primer uso: crear el código de administrador

Solo se hace **una vez por hoja**, normalmente lo hace la persona propietaria.

1. Abre la hoja. En la barra de menús aparece **Admin** (junto a **\*\*PROSPR\*\***, el menú original de la plantilla).
2. Pulsa **Admin › Set up admin code…**
3. Escribe un código de **al menos 6 caracteres** y pulsa **Aceptar**.

   ![Elegir el código](test-evidence/setup-admin-code-1.png)

4. Escríbelo **otra vez** para confirmarlo y pulsa **Aceptar**. Verás el mensaje *Admin code saved*.

   ![Código guardado](test-evidence/setup-admin-code-2.png)

> **Guarda el código en un lugar seguro.** No se puede recuperar: la hoja solo guarda una versión cifrada. Si se pierde, ver la sección 7.
>
> La primera vez que uses el menú, Google puede mostrar *"Google no ha verificado esta aplicación"*. Es normal en scripts propios de una hoja: pulsa **Configuración avanzada › Ir a … (no seguro) › Permitir**.

Una vez creado el código, la opción *Set up admin code…* desaparece del menú y ya no se puede usar para sobrescribirlo.

## 2. Desbloquear el menú

1. Pulsa **Admin › Unlock admin access…**

   ![Menú bloqueado](test-evidence/MT-06-locked-menu.png)

2. Escribe el código y pulsa **Aceptar**. Abajo a la derecha aparece *Admin unlocked for 30 minutes.*

   ![Escribir el código](test-evidence/MT-02-unlock-prompt.png)

3. El menú **Admin** cambia y muestra:
   - **Generate Monthly Comparison Report**
   - **Lock admin access**

   ![Menú desbloqueado](test-evidence/MT-02-unlocked-menu.png)

Detalles:

- El desbloqueo es **personal**: si otra persona abre la hoja, ve el menú bloqueado y necesita el código.
- La sesión dura **30 minutos**. Después, el menú vuelve a pedir el código.
- Con un código incorrecto aparece *Invalid code.* y el menú no cambia. Tras **5 intentos fallidos** seguidos, el desbloqueo queda bloqueado **15 minutos** para esa persona.

  ![Código incorrecto](test-evidence/MT-03-invalid-code.png)

- Si pulsas **Cancelar**, no cambia nada y no cuenta como intento fallido.

## 3. Generar el reporte

1. En la pestaña `Monthly Budget`, comprueba el **año** y el **mes** seleccionados arriba (celdas *Year* y *Month*). El reporte usa siempre ese mes.
2. Pulsa **Admin › Generate Monthly Comparison Report**.
3. En unos segundos se abre la pestaña **Monthly Comparison Report**, justo después de `Monthly Budget`, y un aviso resume el resultado (*Report generated: 16 categories, 10 significant variances, 0 warnings.*).

Puedes generarlo todas las veces que quieras (por ejemplo, después de cambiar de mes): la pestaña se **reemplaza**, nunca se duplica.

La pestaña `Monthly Budget` **no se modifica nunca**: el reporte solo lee sus datos.

## 4. Cómo leer el reporte

![Reporte, parte 1](test-evidence/MT-10-regenerated-1.png)

**Cabecera**

- **Fila 2:** mes analizado, fecha y hora de generación y umbral usado (±15 %).
- **Fila 3:** resumen, por ejemplo *10 of 16 categories show a significant variance*.

**Tabla** (una fila por categoría principal: Shelter, Food & Supplies, Medical…)

| Columna | Significado |
|---|---|
| Actual | Total real del mes (suma de sus conceptos) |
| Planned | Total planificado (presupuesto) |
| Variance | Actual − Planned |
| Variance % | Variance sobre lo planificado. `—` si no había nada planificado |
| Status | Ver la tabla de abajo |

| Status | Significado |
|---|---|
| Over budget / Under budget | Gasto por encima / por debajo del plan en un **15 % o más** |
| Within threshold | Hay diferencia, pero menor del 15 % |
| On budget | Sin diferencia |
| Unplanned spend / Unplanned | Hay importe real sin nada planificado |
| Above plan / Below plan | Igual que Over/Under, para ingresos, ahorro y deuda |
| Data issue | Algún importe de la categoría no es un número válido (ver *Data warnings*) |

**Explicaciones.** Debajo de cada categoría con una desviación significativa aparecen unas líneas en cursiva con la frase resumen y los **conceptos responsables** (en negrita), con el mismo formato que pide el enunciado:

```text
Food & Supplies is over budget by 21.5%.
  - Grocery: $3,345.45 (Actual) vs $2,300 (Planned)
```

Se muestran como máximo 3 conceptos: los que más empujan en la misma dirección que la categoría, hasta explicar el 80 % de la diferencia. Un concepto que compensa (por ejemplo, gastó menos dentro de una categoría que se pasó) no se señala como responsable.

**Colores**

- En **gastos**: rojo = se gastó de más; verde = se gastó de menos.
- En **ingresos**: verde = se ingresó más de lo previsto; rojo = menos.
- En **ahorro y deuda**: sin color, porque más o menos no es necesariamente bueno ni malo.

**Bloques.** El reporte tiene tres bloques, cada uno con su total: **Expenses**, **Income** y **Savings & Debt Repayment**. Los ingresos y el ahorro no se suman a los gastos.

![Reporte, parte 2](test-evidence/MT-10-regenerated-2.png)

**Data warnings.** Si algún dato de `Monthly Budget` no es válido (por ejemplo, texto en una celda de importe), el reporte se genera igualmente, marca la categoría como *Data issue* y lista al final la celda exacta que hay que revisar.

## 5. Bloquear al terminar

Pulsa **Admin › Lock admin access**. El menú vuelve a mostrar solo *Unlock admin access…*. Si no lo haces, la sesión se cierra sola a los 30 minutos.

## 6. Mensajes y qué hacer

| Mensaje | Qué significa | Qué hacer |
|---|---|---|
| *Invalid code.* | El código no es correcto | Revisa mayúsculas y minúsculas y vuelve a intentarlo |
| *Too many failed attempts. Try again in N minutes.* | 5 intentos fallidos seguidos | Espera los minutos indicados |
| *Admin session required…* | La sesión caducó o se bloqueó | Vuelve a desbloquear con el código |
| *A report is already being generated…* | Otra persona está generando el reporte en ese momento | Espera unos segundos y repite |
| *Sheet "Monthly Budget" not found…* | La pestaña de origen se renombró o se borró | Restaura el nombre `Monthly Budget`. No se cambió nada |
| *A sheet named "Monthly Comparison Report" exists and was not created by this tool…* | Hay otra pestaña con ese nombre creada a mano | Renómbrala; el reporte nunca la sobrescribe |
| *No admin code is configured yet…* | Aún no se creó el código | Usa *Set up admin code…* (sección 1) |

## 7. Cambiar o recuperar el código (solo la persona propietaria)

1. **Extensiones › Apps Script** › **Configuración del proyecto** (icono de engranaje).
2. En **Propiedades de la secuencia de comandos**, borra `ADMIN_HASH` y `ADMIN_SALT`.
3. Recarga la hoja: el menú **Admin** vuelve a mostrar *Set up admin code…*. Crea el código nuevo como en la sección 1.

   ![Código nuevo](test-evidence/setup-admin-code-reset.png)

## 8. Preguntas frecuentes

**¿El código protege la hoja frente a cualquier persona?**
No del todo. Es un control para el uso diario dentro de la hoja. Quien tiene permiso de **edición** puede abrir el editor de Apps Script. Para restringir de verdad, limita quién puede editar el archivo en Google Drive.

**¿Se ve el código al escribirlo?**
Sí, el cuadro de diálogo estándar de Google no lo oculta. Escríbelo sin nadie mirando.

**¿El reporte cambia algo de mis datos?**
No. Solo lee `Monthly Budget` y escribe en su propia pestaña, `Monthly Comparison Report`.
