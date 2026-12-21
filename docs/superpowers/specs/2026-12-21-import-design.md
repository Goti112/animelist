# Importar listas — diseño (plan 2)

Fecha: 2026-12-21 · Estado: borrador para aprobación del usuario (revisado por un constructor; sus dos preguntas resueltas). Parte del diseño general `2026-12-17-anime-list-design.md` (objetivo 1, "Registro e importación").

## Por qué

La razón número uno para cambiarse a la app es que **migrar no cuesta nada**. El autor no lleva su lista en ningún sitio, así que el éxito depende de **usuarios externos**: alguien con años de lista en MyAnimeList o AniList tiene que traérsela entera, a la primera, en un clic, y quedarse. La importación es la puerta de entrada: si falla, pierde datos o duplica entradas, esa persona se va.

## Objetivos

1. Importar desde tres fuentes, en este orden de prioridad (de más a menos usuarios):
   1. **MyAnimeList por nombre de usuario** (API oficial v2; solo listas públicas).
   2. **XML de exportación de MyAnimeList** (sirve para listas privadas).
   3. **AniList por nombre de usuario** (API GraphQL pública; solo listas públicas).
2. Se importan: estado, episodios vistos, nota global y fechas de inicio y fin cuando existan.
3. **Todo** se importa, incluido el contenido adulto (sigue sin aparecer en la búsqueda; el perfil público del plan 3 decidirá si se muestra).
4. Reimportar actualiza sin duplicar y **gana lo más avanzado** (reglas abajo). Reimportar N veces da lo mismo que una.
5. La importación corre en el servidor: el usuario puede cerrar la página y, al volver, ve cómo va o cómo acabó.
6. Las entradas que no se puedan importar se saltan y se listan al final con su motivo; nunca hacen fallar toda la importación.
7. **Precarga del catálogo:** todo el catálogo de anime de AniList (incluido el adulto) se copia a nuestra base en segundo plano y se refresca cada semana, para que importar desde MAL y buscar casi nunca necesiten llamar a AniList.
8. **Turno compartido con AniList:** todas las tareas de fondo que hablan con AniList (precarga, sincronización diaria de temporada, importaciones) comparten un límite global para que la búsqueda y las fichas siempre tengan hueco.

## No objetivos

- Exportar ni sincronizar de vuelta hacia MAL o AniList.
- Iniciar sesión en MAL o AniList (OAuth) para leer listas privadas: para eso está el XML.
- Importar manga, notas por categoría, número de revisionados, etiquetas o notas de texto.
- Importaciones programadas o automáticas.

## Anti-objetivos (fallaría aunque funcione)

- Duplicar entradas o perder progreso que el usuario ya tenía aquí.
- Que una entrada rara (sin equivalente, datos raros) tumbe la importación entera.
- Que importar degrade la app para los demás (agotar el cupo de AniList que usan búsqueda y fichas).
- Que el usuario no sepa qué pasó: sin progreso, o sin decir qué se saltó y por qué.

## Restricciones

- **AniList permite ~30 peticiones/minuto para toda la app** (cifra anunciada hoy en sus cabeceras), compartidas entre búsquedas, fichas, sincronización de temporada e importaciones de todos los usuarios a la vez.
- **Paginación de AniList (comprobado el 2026-12-21):** una misma consulta solo llega a 100 páginas de 50 (5.000 resultados) y `pageInfo.total` siempre dice 5.000, así que no sirve para contar. No existe filtro por rango de id. Sí funciona filtrar por fecha de estreno (`startDate_greater` / `startDate_lesser`): un año con muchos estrenos (2023) tiene entre 750 y 950 animes. Los animes sin fecha de estreno (sobre todo anunciados sin estrenar) no aparecen al filtrar por fecha.
- **API de MAL v2** requiere un *client ID* (cabecera `X-MAL-CLIENT-ID`) que el usuario registra gratis en MAL (`myanimelist.net/apiconfig`). Variable de entorno nueva: `MAL_CLIENT_ID`. Sin ella, la opción "MAL por usuario" no se ofrece; el XML y AniList siguen funcionando.
- Vercel Hobby: cuerpos de petición de **4,5 MB** como máximo (afecta a la subida del XML; listas normales comprimidas ocupan muy poco); funciones de hasta 300 s; Workflow con límites de eventos y pasos por ejecución (consultar los vigentes en la documentación de precios de Workflow).
- Catálogo: cada anime guarda `anilist_id` (obligatorio) y `mal_id`. Las entradas de MAL solo traen id de MAL: hay que encontrarlas en nuestro catálogo o en AniList por ese id.
- Reglas de la lista del plan 1 (estados, nota en pasos de 0,5 guardada ×10, completar al llegar al último episodio, todo acotado por `userId`).

## Enfoques considerados

| Enfoque | Ventaja | Pega |
| --- | --- | --- |
| **A. Vercel Workflow** (elegido) | Pasos duraderos con reintentos; se pausa sin consumir recursos cuando AniList pide esperar; si algo cae a mitad, sigue donde iba. Encaja con varias importaciones compartiendo el cupo de AniList. | Dependencia nueva (`workflow`, versión 5) y algo más que aprender y probar. |
| B. Una función en segundo plano (`after()`, hasta 300 s) | Lo más simple; una lista de 500 cabe con margen. | Si se corta (despliegue, varias esperas de AniList), la importación queda a medias y en error; el usuario tiene que repetirla. |
| C. La página va pidiendo lotes | Sin infraestructura. | Descartado: si se cierra la página, se para. |

Elegido **A** por el usuario, porque que la importación falle es justo lo que el diseño quiere evitar.

Para el cupo compartido de AniList se consideró: (1) que las tareas de fondo solo esperen cuando AniList responda 429, lo más simple, pero una importación grande podría dejar sin cupo a la búsqueda de otros usuarios durante minutos; (2) reservar parte del cupo para la búsqueda y las fichas con un límite global para las tareas de fondo; (3) además, necesitar menos peticiones precargando el catálogo. Elegido por el usuario: **(2) + (3)**.

## Lo decidido

### Experiencia

- Página **`/import`**, enlazada desde la cabecera y desde la lista vacía (tras el registro). Requiere sesión y perfil.
- Tres opciones: MAL por usuario, archivo XML de MAL, AniList por usuario.
- Mientras corre: barra de progreso `procesadas / total` y la fase actual. Puede cerrarse la página.
- Al terminar: resumen `N añadidas · M actualizadas · K sin cambios · S saltadas`, con la lista de saltadas (título o id y motivo).
- Si hay una importación en curso para el usuario, la página muestra esa en vez de dejar empezar otra (una a la vez por usuario).
- Errores claros, sin tecnicismos: usuario no existe, lista privada (sugerir el XML en MAL), archivo no válido o demasiado grande, servicio externo caído (se puede reintentar).

Boceto:

```
Import your list
  ( MyAnimeList username )  ( MAL XML file )  ( AniList username )
  [ username: ________ ]                               [ Import ]

  Importing from MyAnimeList…  ████████░░  312 / 480
  Done: 471 added · 6 updated · 0 unchanged · 3 skipped  → show skipped
```

### Reglas de fusión ("gana lo más avanzado")

Para cada entrada importada ya resuelta a un anime del catálogo:

- **No está en la lista del usuario:** se crea con el estado, progreso, nota y fechas importados (progreso acotado al número de episodios si se conoce; si el estado es Completado y se conoce el total, progreso = total).
- **Ya está:** la importada **avanza** si su estado es Completado y la local no, o si su progreso es mayor que el local. Si avanza, se toman su progreso y su estado (llegar al último episodio marca Completado, como en el plan 1). Si no avanza, estado y progreso locales se quedan.
- **Nota:** se queda la local; solo se rellena con la importada si la local está vacía.
- **Fechas de inicio y fin:** solo se rellenan si la local está vacía.
- **La importación nunca inventa fechas** (decisión mía): a diferencia del +1 y del cambio de estado del plan 1, completar o empezar una entrada al importar **no** pone la fecha de hoy. Solo se usan las fechas que traiga la fuente, y solo para rellenar huecos. Motivo: si no, cientos de animes importados aparecerían terminados el día de la importación y estropearían estadísticas e historial (plan 3), sin forma de arreglarlo al reimportar. Por tanto, la fusión no puede reutilizar tal cual las funciones del plan 1 que ponen la fecha de hoy.
- Cada fusión se aplica de forma atómica por entrada, de modo que un +1 que el usuario haga durante la importación no se pierde.
- Resultado por entrada para el resumen: añadida, actualizada (cambió algo) o sin cambios.

### Conversión de datos (decisiones mías, marcadas para revisión)

| Fuente | Estados | Nota | Fechas |
| --- | --- | --- | --- |
| MAL (API y XML) | watching→Viendo, completed→Completado, on_hold→En pausa, dropped→Abandonado, plan_to_watch→Pendiente; *revisionando* → Completado | entero 1–10; 0 = sin nota | `0000-00-00` o incompletas → sin fecha |
| AniList | CURRENT→Viendo, COMPLETED→Completado, PAUSED→En pausa, DROPPED→Abandonado, PLANNING→Pendiente; REPEATING → Completado | pedida en formato decimal sobre 10 y redondeada al 0,5 más cercano (mínimo 1); 0 = sin nota | solo fechas completas (año, mes y día) |

- *Revisionando → Completado*: quien revisiona ya terminó la serie; su progreso de revisionado no debe hacer retroceder nada. Coste si es erróneo: bajo (no tenemos revisionados en v1).
- Redondeo de notas de AniList: alguien con 7,3 pasa a 7,5. Coste si es erróneo: diferencias de medio punto.

### Resolución de animes

- **AniList:** la lista ya trae los datos de cada anime; se guardan en el catálogo con la misma función del plan 1.
- **MAL:** primero se buscan los ids de MAL en nuestro catálogo (con la precarga, casi todos estarán); los que falten se piden a AniList **en lotes de 50 ids** por petición (incluyendo contenido adulto), pasando por el turno compartido, y se guardan.
- Sin equivalente en AniList → saltada con motivo "no está en AniList".

### Precarga del catálogo

- Un workflow recorre el catálogo de anime de AniList **año a año por fecha de estreno** (cada año cabe holgadamente en el límite de 5.000 por consulta), de 50 en 50, y guarda cada anime con la misma función de guardado del plan 1. Del orden de 20.000 animes y unas 500 peticiones la primera vez.
- Se refresca **cada semana** con una programación de Vercel (Schedules). Cómo de completo es cada refresco (todo el catálogo o solo los años recientes y lo que está en emisión) lo decide el constructor, sabiendo que el refresco no debe dejar sin cupo a lo demás.
- Los animes sin fecha de estreno no entran por esta vía; siguen llegando bajo demanda (búsqueda, ficha, importación de MAL), como en el plan 1.
- Lanzarla por primera vez en producción es un paso del despliegue.

### Turno compartido con AniList

- Un **límite global en la base de datos** (por ejemplo, un contador por minuto actualizado de forma atómica) que comparten todas las tareas de fondo, de todas las ejecuciones y usuarios: como máximo **unas 20 peticiones por minuto** entre todas. Las ~10 restantes quedan para búsqueda y fichas, que no pasan por el turno y mantienen su comportamiento del plan 1 (sin reintentos, datos locales si AniList no responde).
- Cuando no hay turno, la tarea espera con una pausa duradera de Workflow y lo vuelve a intentar.
- Ante un 429, la tarea espera lo que diga `Retry-After` y sigue.
- Un único sitio decide el límite (cifra configurable), para ajustarlo si AniList cambia su cupo.

### Fallos
- Errores definitivos (usuario inexistente, lista privada, archivo inválido) terminan la importación con estado *error* y mensaje; errores pasajeros (red, 5xx, 429) se reintentan.
- Un fallo inesperado en una entrada concreta la salta con motivo "error al importar" y la importación continúa.

### Estado de la importación

- Tabla nueva `import_jobs` (una fila por importación): usuario, fuente, nombre de usuario externo si aplica, estado (pendiente / en curso / hecho / error), totales y contadores, lista de saltadas con motivo, mensaje de error, fechas. La UI lee de aquí; no depende de la API de observabilidad de Workflow.

## Lo que queda al constructor

- Estructura exacta del workflow (pasos y tamaño de los lotes), respetando los límites de eventos y pasos por ejecución.
- Cómo llega el XML al workflow (por ejemplo, entradas ya parseadas guardadas con el job en vez de pasarlas como argumento) y qué parser usar, sin resolver entidades externas (XXE).
- Esquema exacto de `import_jobs` y su migración.
- Cómo se refresca el progreso en la página (por ejemplo, consulta periódica cada pocos segundos).
- Mecanismo concreto del turno compartido (contador por minuto, cubo de fichas…), siempre que sea correcto con varias ejecuciones a la vez.
- Alcance de cada refresco semanal del catálogo.
- Clientes de MAL y AniList inyectables con fixtures, como en el plan 1, para que tests y e2e no toquen la red.
- Paginación de la lista de MAL y de AniList (listas de miles de entradas).

## Tests (orientativo)

- Conversión de cada fuente a partir de **fixtures reales** (lista pública de MAL, XML exportado, lista pública de AniList).
- Reglas de fusión: cada caso de "gana lo más avanzado", nota y fechas que no se pisan, reimportar dos veces da lo mismo, +1 concurrente durante la fusión (Postgres real).
- Workflow: 429 con espera y continuación; error definitivo; entrada que falla y se salta.
- Turno compartido: varias tareas a la vez nunca pasan del límite por minuto (Postgres real).
- Precarga: recorre varios años y páginas con un cliente simulado; volver a ejecutarla no duplica.
- Importar no inventa fechas.
- E2E con fuentes simuladas: importar → ver progreso → resumen → la lista contiene las entradas; reimportar no duplica.
