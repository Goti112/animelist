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
- Puedes quitar a un seguidor desde Actividad. Quien ya te seguía sigue viendo tu nombre si te haces privado, así que hacía falta una salida.

## Plan 5: temporada

- La guía semanal usa la zona horaria del navegador. Empieza hoy, no el lunes. Lo que estás viendo o piensas ver va subrayado en amarillo.
- La sincronización diaria trae también todo lo que está en emisión, no solo la temporada actual. Antes, en diciembre desaparecían los finales de otoño, y las series largas como One Piece se quedaban con la fecha caducada.

## Plan 6: notas por categoría, ajustes y diseño

- **Diseño:** una guía de televisión impresa. Tinta sobre papel, titulares condensados y un único color, amarillo de subrayador, solo para lo tuyo y lo de ahora. Tema claro u oscuro según el sistema.
- Las notas por categoría van detrás de "More scores" y no cambian la nota general.
- Marcar "Completed" por error ya no pierde el episodio: al volver a otro estado se recupera por dónde ibas.
- El botón de Google se oculta mientras no esté configurado; en producción ahora mismo se ve y falla.
- Ajustes: cambiar nombre (el antiguo queda libre y sus enlaces dejan de funcionar), cambiar contraseña (cierra las demás sesiones), descargar la lista y borrar la cuenta.
- Con el teclado, los desplegables guardan al pulsar Enter o al salir, no en cada opción por la que pasas. Escape deshace.
- Al compartir el enlace de un perfil sale una imagen con sus favoritos y cifras, siempre como la vería un visitante. La de un perfil privado no dice nada de su dueño. Los perfiles no se incluyen en el mapa del sitio.
- Se puede explorar por género desde Buscar y desde cada ficha. Las fechas de inicio y fin se ven y se corrigen en la ficha.
- La ficha enseña cuándo sale el próximo episodio, qué piensa del anime la gente que sigues (solo perfiles públicos) y series parecidas por género, sin las que ya has empezado.
- Entrar o registrarse desde una página devuelve a ella. Cerrar la pestaña con cambios sin guardar avisa antes.
- Las series parecidas se buscan entre las 2.000 más conocidas y esa lista se guarda una hora en la caché compartida.
- Al importar, una fecha que dejaría el final antes del inicio no se guarda.
- Si sacas de "Completed" una serie terminada otro día y la devuelves sin tocar los episodios, recupera su fecha de fin.
- Recuperar la contraseña está construido y oculto hasta que se configuren `RESEND_API_KEY` y `EMAIL_FROM`. El enlace dura una hora, sirve una vez, cierra las demás sesiones y como mucho se mandan tres por hora a cada persona. Elegí Resend porque basta una clave; cambiarlo es tocar solo `src/server/mail.ts`.
- Borrar la cuenta exige la contraseña también en el servidor, no solo en el formulario. Quien solo usa Google necesita haber entrado hace menos de un día.
- Lo que alguien elija antes de que la página termine de cargar vuelve a su valor guardado, en vez de quedarse como si se hubiera guardado.
- Cada perfil tiene un resumen por año (`/u/nombre/year/2026`): lo terminado, las horas, lo mejor puntuado, el mes más activo y los géneros. Cuenta por la fecha de fin, así que lo importado sin fecha no sale. Sigue la privacidad del perfil.
- La web se puede instalar en el móvil o el ordenador como una aplicación. No funciona sin conexión: guardar cambios a ciegas y mezclarlos después daría más problemas que ventajas.
- La migración 0009 añade índices para buscar por título, por género y por serie. Activa la extensión `pg_trgm` de Postgres. Probado con 22.500 series y 513.000 entradas: el buscador y las fichas tardan la mitad o menos.
- Los intentos de entrar, registrarse y pedir contraseña se cuentan en la base de datos, para que el límite valga en todos los servidores.
- **Pendiente:** antes de invitar a mucha gente con el correo activado, conviene un tope diario de envíos (Resend ya trae el suyo en el plan gratuito).
- **Pendiente:** no se comprueba que el correo con el que alguien se registra sea suyo.

## Al publicar

1. Aplicar las migraciones 0003 a 0009 a producción **antes** de fusionar. Solo añaden columnas, tablas e índices. Van todas juntas, así que las listas y las fichas esperan unos segundos: mejor a una hora tranquila y sin importaciones en marcha.
2. Fusionar y esperar al despliegue.
3. Lanzar `sync-catalog-full`: hasta que termine, la búsqueda ordena mal porque falta la popularidad.
4. Recomendable: en el cortafuegos de Vercel, limitar las peticiones a rutas que contengan `/opengraph-image`. Cada una dibuja la imagen de nuevo, porque guardarla la dejaría visible después de hacer privado el perfil.
5. Buscar en los registros «Rate limiting could not determine a client IP». Si aparece, todos comparten el mismo límite de intentos: hay que fijar `advanced.ipAddress.ipAddressHeaders` en `src/server/auth/auth.ts`.

Si algo va mal, basta con volver al despliegue anterior en Vercel: la versión `a128c6f` pasa sus pruebas de navegador con las migraciones 0003 a 0009 ya aplicadas, así que la base de datos no se toca. Después de volver atrás, Vercel deja de publicar solo lo que llega a `main` hasta que se deshace la vuelta o se promociona un despliegue.

Al añadir después las claves de correo, Google o MyAnimeList en Vercel hay que volver a desplegar: parte de las páginas se prepara al compilar.
