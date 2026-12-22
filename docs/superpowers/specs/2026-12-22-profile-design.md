# Perfil, favoritos y estadísticas: diseño (plan 3)

Fecha: 2026-12-22 · Estado: aprobado por el usuario (2026-12-22). Desarrolla el objetivo 4 ("Perfil público") de `2026-12-17-anime-list-design.md`.

## Por qué

Un perfil que apetezca compartir es una de las razones para cambiarse a la app. Quien abre el enlace de un amigo debe ver de un vistazo qué le gusta y cuánto ha visto.

## Objetivos

1. Perfil en `/u/<usuario>`: nombre, favoritos, estadísticas y lista filtrable por estado.
2. Perfil público por defecto, que su dueño puede hacer privado.
3. Hasta 10 favoritos, ordenados por el dueño.
4. Estadísticas siempre al día.

## No objetivos

- Diseño visual: se hará al final, con todas las pantallas juntas. Aquí solo una página sin diseño para comprobar los datos.
- Avatar, biografía, seguir usuarios, actividad, compatibilidad, historial de lo visto por meses.
- Perfiles visibles solo para amigos.

## Quién ve qué

| | Dueño | Visitante (con o sin cuenta) |
| --- | --- | --- |
| Perfil público | todo | todo menos el anime adulto |
| Perfil privado | todo | solo el nombre y el aviso "This profile is private" |
| Usuario inexistente | 404 | 404 |

- El anime adulto se excluye para visitantes de la lista, los favoritos y **todas** las estadísticas (decidido por el usuario). Los números del dueño y del visitante pueden no coincidir; la página del dueño se lo indica si tiene alguno.
- Estas reglas se aplican en el servidor, en un único sitio. Los datos ocultos nunca llegan al navegador.
- El perfil nunca expone el email ni el identificador interno del usuario.
- El nombre se busca sin distinguir mayúsculas.
- Un usuario inexistente muestra la página de "no encontrado", pero con código HTTP 200, como ya hacen las fichas de anime: la página empieza a enviarse antes de consultar la base.

## Favoritos

- Solo series que estén en la lista del usuario, en cualquier estado. Máximo 10.
- Una sola operación: guardar la lista completa de favoritos en orden. Sirve para añadir, quitar y reordenar.
- Se rechaza entera, sin cambiar nada, si hay más de 10, repetidos o alguna serie que no está en la lista.
- Quitar una serie de la lista la quita de favoritos. Importar no toca los favoritos.
- Si dos pestañas guardan a la vez, queda completa la última, nunca una mezcla.

## Estadísticas

| Dato | Cómo se calcula |
| --- | --- |
| Series por estado | los cinco estados, con 0 si no hay |
| Episodios vistos | suma del progreso de todas las series |
| Tiempo visto | progreso × duración del episodio; las series sin duración conocida no suman |
| Nota media | de las series con nota global, con un decimal; "sin nota" si no hay ninguna |
| Reparto de notas | cuántas series tiene cada nota, de 1 a 10 en pasos de 0,5 |
| Géneros y estudios | los 5 con más series, sin contar las pendientes; los empates, por nombre |

Una serie con varios géneros o estudios cuenta en cada uno. Los revisionados no cuentan: no los guardamos.

## Lista del perfil

Filtrable por estado, primero lo actualizado más recientemente, en páginas de 50. Cada serie muestra portada, título, estado, progreso y nota.

## Enfoques considerados

| Enfoque | Ventaja | Pega |
| --- | --- | --- |
| **A. Calcular al abrir el perfil** (elegido) | Siempre al día; nada que mantener | Repite el cálculo en cada visita |
| B. Guardar totales y actualizarlos con cada cambio | Lectura inmediata | Se pueden descuadrar; hay que tocar lista e importación; hacen falta dos versiones por el anime adulto |
| C. Calcular y guardar unos minutos | Alivia perfiles muy visitados | Datos atrasados, y un perfil recién hecho privado podría seguir viéndose |

A basta para listas de miles de series. Se comprobará con una lista de 5.000: el perfil completo debe calcularse en menos de 200 ms con el Postgres local.

## Decisiones técnicas

- Nueva columna `favorite_position` (1–10 o vacía) en `list_entries`, única por usuario: la propia base impide pasar de 10.
- La columna `is_favorite`, que nadie usa, se borra en una migración **posterior** al despliegue. Borrarla antes rompería la versión que esté en marcha.
- `profiles.is_public` ya existe. Hacer privado el perfil tiene efecto en la siguiente visita: el perfil no se guarda en caché.
- Toda escritura toma el usuario de la sesión, nunca de los datos enviados.
- La página sin diseño incluye el interruptor público/privado y los filtros. Los favoritos se editan desde ella con controles básicos.

## Pruebas

- Servicios: cada fila de "Quién ve qué", con anime adulto en la lista, los favoritos y cada estadística; lista vacía; series sin duración ni nota; empates.
- Favoritos: límite, repetidos, series ajenas, orden, borrado de la lista y dos guardados a la vez contra un Postgres real.
- Navegador: perfil público visto sin cuenta, hacerlo privado y comprobar que el visitante solo ve el aviso.
