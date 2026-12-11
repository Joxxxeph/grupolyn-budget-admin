# Manual de uso

Cómo usar el menú **Admin**, el **Reporte Comparativo Mensual** y el **correo para el cliente**. No hace falta saber programar.

## 1. Desbloquear

1. Pulsa **Admin › Unlock admin access…**, escribe el código de acceso (se entrega por separado) y pulsa **Aceptar**.
2. El menú cambia y muestra **Generate Monthly Comparison Report**, **Create client email draft…** y **Lock admin access**.

![Menú desbloqueado](images/manual-admin-menu.png)

- La primera vez, Google pide permiso y puede avisar de que *"no ha verificado esta aplicación"*. Es normal: pulsa **Configuración avanzada › Ir a … › Permitir**.
- El desbloqueo es **personal** y dura **30 minutos**.
- Tras **5 códigos incorrectos** seguidos, hay que esperar 15 minutos.

## 2. Generar el reporte

1. En la pestaña **Monthly Budget**, elige arriba el **mes** y el **año**.
2. Pulsa **Admin › Generate Monthly Comparison Report**.
3. Se abre la pestaña **Monthly Comparison Report**.

Puedes generarlo las veces que quieras: la pestaña se reemplaza, nunca se duplica. Tus datos no se modifican.

## 3. Leer el reporte

![Reporte](images/manual-report.png)

- **Una fila por categoría:** lo real (*Actual*), lo planificado (*Planned*) y la diferencia en dinero y en %.
- **Status:**
  - *Over* o *Under budget*: la desviación es del 15 % o más.
  - *Within threshold*: la desviación es menor del 15 %.
- **Explicación:** debajo de cada desviación importante aparece una frase y los gastos que la causaron, en negrita.
- **Colores:** rojo es mala noticia para el cliente y verde es buena. Ahorro y deuda van sin color.
- **Bloques:** gastos, ingresos y ahorro van por separado, cada uno con su total.

## 4. Crear el correo para el cliente

1. Pulsa **Admin › Create client email draft…**
2. Escribe el correo del cliente y pulsa **Aceptar**. La hoja lo recuerda: la próxima vez basta con dejarlo en blanco.
3. Abre **Gmail › Borradores**: ahí está el correo con el resumen del mes, listo para revisar y enviar.

![Borrador en Gmail](images/manual-email-draft.png)

- El correo **no se envía solo**: lo envías tú desde Gmail cuando lo hayas revisado.
- La primera vez, Google pide permiso para usar Gmail: marca la casilla de Gmail (o "Seleccionar todo"), pulsa **Continuar** y vuelve a pulsar la opción del menú. Solo se usa para crear el borrador.
- Si el aviso final menciona *warnings*, revisa la pestaña del reporte antes de enviar.

## 5. Al terminar

Pulsa **Admin › Lock admin access**. Si no lo haces, la sesión se cierra sola a los 30 minutos.

## 6. Si algo falla

| Mensaje | Qué hacer |
|---|---|
| *Invalid code.* | Revisa el código; distingue mayúsculas y minúsculas |
| *Too many failed attempts…* | Espera los minutos que indica |
| *Admin session required…* | Vuelve a desbloquear |
| *"…" is not a valid email address.* | Escribe un solo correo válido |
| *Sheet "Monthly Budget" not found…* | Devuelve a la pestaña el nombre `Monthly Budget` |
| *A sheet named "Monthly Comparison Report" exists…* | Cambia el nombre de esa pestaña; el reporte no la sobrescribe |

## 7. Hoja nueva o código perdido: crear el código

Solo hace falta en una hoja que todavía no tiene código, por ejemplo la copia de un cliente nuevo. Lo hace la persona dueña de la hoja.

1. Pulsa **Admin › Set up admin code…** (esta opción solo aparece si la hoja no tiene código).
2. Escribe un código de **6 caracteres o más**, pulsa **Aceptar** y repítelo para confirmarlo.

![Crear el código](images/manual-setup-code.png)

Guarda el código en un lugar seguro: **no se puede recuperar**.

**¿Se perdió el código?**
1. Abre **Extensiones › Apps Script › Configuración del proyecto** (icono de engranaje).
2. Borra `ADMIN_HASH` y `ADMIN_SALT` y guarda.
3. Recarga la hoja y crea un código nuevo con los pasos de arriba.
