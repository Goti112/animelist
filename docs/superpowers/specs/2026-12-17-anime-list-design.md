# Anime list — diseño (v1)

Fecha: 2026-12-17 · Estado: aprobado por el usuario (enfoque y producto). Nombre del producto: pendiente.

## Por qué

- Proyecto de portfolio **con vida**: usuarios reales, cuentas, base de datos, actividad. No una demo técnica estática.
- El autor la usa a diario para llevar y puntuar su anime.
- En entrevistas demuestra que sabe sacar y mantener un producto completo (auth, datos, integraciones, despliegue, tests).

**Éxito:** el autor la usa en lugar de MAL; hay usuarios externos que se registran e importan su lista; el repo y la web se pueden enseñar en una entrevista.

## Competencia y diferenciación

MyAnimeList (pesado, anticuado) y AniList (moderno, ya muy usado). La razón para cambiarse:
1. Migrar no cuesta nada (importación en un clic).
2. Actualizar la lista es más rápido que en ningún otro sitio.
3. Puntuaciones con más matiz y estadísticas/perfil que apetece compartir.
4. Compatibilidad con amigos.

## Objetivos (v1)

1. **Registro e importación**
   - Cuenta con email o Google.
   - Importar desde **AniList** por nombre de usuario (API pública GraphQL, listas públicas).
   - Importar desde **MyAnimeList**: por nombre de usuario (API oficial de MAL v2 con client ID, listas públicas) y, como alternativa, subiendo el XML de exportación de MAL.
   - Se importan: estado, episodios vistos, nota, fechas si existen. Una reimportación actualiza sin duplicar.
2. **Lista rápida**
   - Estados: Viendo, Completado, Pendiente, En pausa, Abandonado.
   - +1 episodio, cambio de estado y nota con un toque, sin formularios ni recargas (actualización optimista).
   - Al llegar al último episodio se marca Completado automáticamente.
3. **Notas con matiz**
   - Nota global 1–10 con decimales (paso 0,5).
   - Opcional: notas por categoría (historia, animación, música, personajes). La global **no** se calcula a partir de ellas; son independientes. *(Decisión mía: la nota importada siempre es la global.)*
4. **Perfil público**
   - URL `/u/<usuario>`: lista filtrable, favoritos (hasta 10), estadísticas (horas vistas, reparto de notas, géneros y estudios principales, nota media).
   - Perfil público por defecto, con opción de hacerlo privado.
5. **Social ligero**
   - Seguir a otros usuarios (unidireccional).
   - Feed de actividad de la gente que sigues ("X completó Frieren — 9,5").
   - Comparar con otro usuario: % de compatibilidad (correlación de notas en los animes que ambos han puntuado, mínimo 5 en común) y "lo vio y puntuó alto, tú no lo has visto".
6. **Temporada**
   - Calendario semanal de emisión de la temporada actual; las series que estás viendo, resaltadas.
7. **Ficha de anime**: datos básicos, portada, episodios, emisión, nota media de los usuarios de la web, botón para añadir a la lista.
8. **Búsqueda** de anime por título (romaji, inglés, nativo).

## Fuera de la v1 (no-objetivos)

Foros, reseñas largas, noticias, manga, comentarios, mensajes privados, app móvil nativa, recomendaciones con ML.

## Lo que haría que fracase aunque funcione (anti-objetivos)

- Que sea lento o pesado como MAL: cada acción de la lista debe sentirse instantánea.
- Que importar falle o duplique entradas: es la puerta de entrada.
- Depender en caliente de AniList en cada página: si su API cae o limita peticiones, la web tiene que seguir funcionando.
- Que no sea fácil de enseñar: sin tests, sin README o sin demo pública.

## Restricciones

- Catálogo procedente de la **API de AniList**, copiado a nuestra base de datos (sincronización periódica + carga bajo demanda cuando se pide un anime que no tenemos). Respetar su límite de peticiones (~90/min). Cada anime guarda `anilist_id` y `mal_id` para poder mapear importaciones de MAL.
- Coste de hosting cero o casi cero al inicio (planes gratuitos).
- Proyecto en solitario: alcance acotado a lo anterior.

## Enfoques considerados

| Enfoque | Ventaja | Pega |
|---|---|---|
| **A. Next.js full-stack + Postgres propio (Neon) + Better Auth** — elegido | Un solo repo y un solo despliegue; SSR bueno para perfiles públicos compartibles; Postgres relacional encaja con listas, follows y estadísticas; auth y permisos en código propio, visibles y testeables; plan gratuito | Login, recuperación de contraseña y autorización hay que montarlos (Better Auth cubre casi todo) |
| A'. Igual pero con Supabase (DB + Auth + RLS) | Auth y permisos ya hechos | Se aprovecharía poco (no hay realtime ni storage); el plan gratuito pausa el proyecto tras una semana sin uso; menos código propio que enseñar |
| B. Frontend SPA + API separada (p. ej. React + Node/Fastify) | Separación muy "de manual", bonita en entrevista | Doble despliegue y más trabajo para un proyecto en solitario; peor SEO para perfiles |
| C. Firebase/NoSQL | Muy rápido de arrancar | Estadísticas, compatibilidad y feed son consultas relacionales; queda peor técnicamente |

Elegido A (con Neon + Better Auth, decidido por el usuario) porque minimiza trabajo de infraestructura y deja el esfuerzo en el producto, con una base relacional seria y la autenticación bajo control propio.

## Cómo se hace (decisiones mías, corregibles)

- **Stack (decidido por el usuario: Neon + Better Auth):** Next.js (App Router) + TypeScript, Tailwind. Postgres en Neon (rama de base de datos por entorno/preview). Better Auth (email + contraseña y Google), con sus tablas en nuestra propia base de datos. Drizzle ORM para esquema y migraciones versionadas en el repo. Despliegue en Vercel.
- **Idioma (decidido por el usuario):** interfaz en inglés.
- **Tareas en segundo plano:** sincronización de la temporada y del catálogo con un cron (Vercel Cron); importaciones procesadas como trabajo con estado (pendiente / en curso / hecho / error) para que la UI muestre progreso.
- **Seguridad:** toda escritura pasa por el servidor, que comprueba la sesión de Better Auth y que el recurso pertenece al usuario; esa autorización se cubre con tests.
- **Tests:** Vitest para lógica (mapeo de importaciones, compatibilidad, estadísticas), Playwright para los flujos clave (registro → importar → +1 episodio → perfil público).
- **Modelo de datos (orientativo):** `user/session/account` (Better Auth), `profiles`, `anime`, `anime_genres/studios`, `list_entries` (usuario, anime, estado, episodios, nota global, notas por categoría, fechas, favorito), `follows`, `activity`, `import_jobs`.

## Lo que queda para quien construya

Diseño visual concreto, estructura exacta de tablas e índices, frecuencia del cron, textos de la interfaz y el nombre del producto.
