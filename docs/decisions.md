# Decisiones tomadas sin consultar

Lo que decidí por mi cuenta desde el 2026-12-22, para que puedas cambiarlo. Lo pendiente de cada plan va al final de su sección.

## Plan 3: perfil

- Mientras se guarda un cambio del perfil, todos sus botones esperan. Así no se pierde ningún favorito al marcar varios seguidos.
- Un usuario inexistente muestra "no encontrado" con código HTTP 200, igual que las fichas de anime.
- **Pendiente:** borrar la columna `is_favorite` en una migración posterior al despliegue. Quien pulse +1 varias veces y cierre la pestaña al instante puede perder algún toque.

## Plan 4: seguir, actividad y compatibilidad

- **La actividad es la última novedad de cada serie**, no un historial. "X completó Frieren — 9,5" sustituye a "X está viendo Frieren". Se guarda como una fecha en la lista (`status_changed_at`), sin tabla aparte: si cambias la nota o quitas la serie, la actividad se corrige sola.
- Importar no genera actividad: cientos de series de golpe taparían todo lo demás.
- Seguir es inmediato, sin aprobación. Solo se puede empezar a seguir perfiles públicos. Si alguien se hace privado, su actividad desaparece, y lo puedes dejar de seguir.
- El anime adulto no sale nunca en la actividad ni en la comparación.
- **Compatibilidad:** correlación de notas llevada a 0–100 %, con 5 series puntuadas en común como mínimo. Si uno de los dos pone siempre la misma nota, la correlación no existe; entonces se usa lo parecidas que son las notas.
- Se añade un buscador de personas por nombre de usuario; los perfiles privados no aparecen.
