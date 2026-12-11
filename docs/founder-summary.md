# Menú Admin y Reporte Mensual: resumen

**Para:** Fundador de GrupoLyN · **De:** Joseph · 11 de diciembre de 2026

> **En una frase:** con un clic, el consultor obtiene el informe del mes que muestra dónde se desvió el cliente de su presupuesto y por qué; con otro, el correo para el cliente queda redactado en Gmail. Y esta mejora se puede instalar en todas las hojas de los clientes a la vez.

## Pruébalo en 1 minuto

1. Abre la hoja y pulsa **Admin › Unlock admin access…**
2. Escribe el código de acceso (se entrega por separado).
3. Pulsa **Admin › Generate Monthly Comparison Report** y mira la pestaña nueva.
4. Pulsa **Admin › Create client email draft…**, escribe tu propio correo y abre **Gmail › Borradores**.

## El problema

- Revisar cada mes, a mano, el presupuesto de cada cliente lleva tiempo y es fácil pasar algo por alto.
- Explicarle al cliente **por qué** se desvió obliga a buscar línea por línea.
- Con muchos clientes, cualquier mejora hay que copiarla hoja por hoja.

## La solución, en 3 piezas

**1. Menú "Admin" con contraseña.** Las herramientas de administración solo aparecen después de escribir el código. Cada persona desbloquea su propia sesión, que se cierra sola a los 30 minutos.

**2. Reporte comparativo mensual, en un clic.** Crea una pestaña que muestra, para cada categoría (vivienda, comida, transporte…), lo real frente a lo planificado. Si una categoría se desvía un 15 % o más, añade una explicación corta y señala el gasto concreto que la causó:

```text
Food & Supplies is over budget by 21.5%.
  - Grocery: $3,345.45 (Actual) vs $2,300 (Planned)
```

Los colores indican si es buena o mala noticia para el cliente: rojo si gastó de más y verde si gastó de menos.

**Y el correo para el cliente, en otro clic.** El sistema redacta en Gmail un **borrador** con el resumen del mes, las desviaciones y los gastos responsables resaltados. No se envía solo: el consultor lo revisa, lo ajusta si quiere y lo envía.

**3. Instalación en todas las hojas de clientes (bonus).** Una hoja de control donde se pega la lista de enlaces de los clientes.
- Comprueba cada enlace, conecta cada hoja a la biblioteca central y le añade el menú Admin.
- Primero hace una **simulación** ("esto es lo que haría") y solo después aplica los cambios.
- Lleva un registro de lo ya instalado, así que se puede repetir sin duplicar nada.

## Cómo ayuda al negocio

- **Ahorra tiempo:** el análisis del mes pasa de ser manual a un clic.
- **Mejora la conversación con el cliente:** el informe ya dice qué pasó y qué gasto lo causó, y el correo ya está redactado.
- **Aplica el mismo criterio a todos:** las reglas son iguales en todas las hojas.
- **Escala:** una mejora futura llega a todos los clientes desde un solo lugar.

## Decisiones clave

| Decisión | Por qué |
|---|---|
| El informe sale en una pestaña y también en un borrador de Gmail | La pestaña es para el consultor, junto a los datos. El borrador es para el cliente y nunca se envía solo, para que una persona lo revise siempre |
| Umbral del 15 % | El enunciado dice 15–20 %. Elegí el más estricto para no dejar pasar nada. Se cambia en un solo lugar |
| Solo se señalan los gastos que explican la desviación | Si "Comida" se pasó, no se culpa a la línea en la que el cliente ahorró. Como máximo 3 gastos por categoría |
| Ingresos y ahorro van en bloques aparte | Un ingreso extra es buena noticia y un gasto extra no lo es. Mezclarlos confundiría |
| No se modifican los datos del cliente | El informe solo lee los datos y escribe en su propia pestaña |
| Sustituí la versión anterior que traía la plantilla | Tenía la contraseña escrita dentro del código y las categorías fijas |

## Supuestos

- La moneda es el dólar, como en el ejemplo del enunciado.
- "Desviación significativa" es un 15 % o más, por encima o por debajo de lo planificado.
- Si hubo gasto en una categoría sin nada planificado, se marca como "no planificado".
- El informe analiza el mes elegido arriba en la pestaña *Monthly Budget*.
- El correo se redacta en inglés, como la plantilla, y va a la dirección que escribe el consultor (la hoja recuerda la última).
- No tengo acceso a la "Biblioteca Maestra" de GrupoLyN, así que preparé una equivalente. Usar la vuestra solo requiere cambiar un dato.

## Límites

- **La contraseña es un control práctico, no una caja fuerte.** Quien puede **editar** el archivo podría llegar al código interno. La protección real es decidir en Google Drive quién puede editar.
- **Permiso de Gmail.** La primera vez, Google pide permiso para usar Gmail. Solo se usa para crear el borrador.
- **La instalación masiva no se ha usado todavía en hojas reales.** Está construida y probada con simulaciones. Para usarla de verdad hace falta configurar un proyecto de Google Cloud y hacer una prueba piloto en una hoja.

## Próximos pasos que propongo

1. **Programar** el informe y los borradores para que se preparen solos a fin de mes.
2. Tomar el correo de cada cliente de la propia hoja, para no tener que escribirlo.
3. **Piloto** de la instalación masiva en 2 o 3 hojas de clientes reales.

---

**Enlaces:** [Manual de uso](user-manual.md) · [Código en GitHub](https://github.com/Joxxxeph/grupolyn-budget-admin)
