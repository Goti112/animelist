# Animelist

**Tu lista de anime, a un toque por episodio.**

![Al pulsar +1 se llena la barra de episodios; después, la guía semanal, una comparación de gustos y el resumen del año](docs/images/demo.webp)

Apunta lo que ves, puntúalo con más matiz que del 1 al 10 y mira cuánto coinciden tus gustos con los de tus amigos. Trae tu lista de MyAnimeList o AniList y sigue donde estabas. Parece una guía de televisión impresa: tinta, papel y un subrayador amarillo para lo tuyo.

### [▶ Abrir Animelist](https://animelist-smoky.vercel.app)

[![CI](https://github.com/Goti112/animelist/actions/workflows/ci.yml/badge.svg)](https://github.com/Goti112/animelist/actions/workflows/ci.yml) · [English](README.md)

## Por dentro

<table>
<tr>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/season-dark.webp"><img src="docs/images/season-light.webp" alt="Los episodios de la semana en columnas por día"></picture><br><b>Esta semana.</b> Lo que se emite cada día, en tu zona horaria.</td>
<td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/compare-dark.webp"><img src="docs/images/compare-light.webp" alt="Un 73 % de coincidencia con otro usuario y las series que le encantaron"></picture><br><b>Tú y otra persona.</b> Cuánto coincidís y qué le encantó que aún no has visto.</td>
</tr>
<tr>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/profile-dark.webp"><img src="docs/images/profile-light.webp" alt="Un perfil con diez favoritos y estadísticas"></picture><br><b>Tu perfil.</b> Favoritos y estadísticas, público o privado.</td>
<td><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/year-dark.webp"><img src="docs/images/year-light.webp" alt="Resumen del año con series terminadas, episodios y mejores notas"></picture><br><b>Tu año.</b> Lo que terminaste, cuánto tardaste y lo que más te gustó.</td>
</tr>
</table>

*Cuentas inventadas, series reales. Las capturas siguen tu tema claro u oscuro, igual que la web.*

## Qué puedes hacer

- **Actualizar con un toque:** +1, estado y nota cambian al instante, y se deshacen con un aviso si no se pueden guardar. El último episodio marca la serie como completada.
- **Mudarte sin perder nada:** importa desde AniList con tu nombre de usuario o desde MyAnimeList con su archivo de exportación. Gana el progreso más avanzado, y tus notas y fechas no se sustituyen nunca.
- **Puntuar con matiz:** del 1 al 10 de medio en medio punto y, si quieres, historia, animación, música y personajes por separado.
- **Seguir a gente:** mira qué empieza, termina o abandona, comparad gustos y encuentra a más gente entre sus seguidores.
- **Encontrar qué ver:** la guía semanal, todas las temporadas, todos los géneros o una serie al azar de tu lista.
- **Llevártelo:** instálala como aplicación, descarga tu lista en JSON o borra tu cuenta.

## Cómo funciona

| Pieza | Qué hace | Dónde |
| --- | --- | --- |
| Servicios | Todas las reglas de negocio, en TypeScript | `src/server/` |
| Workflows | Importaciones y copias del catálogo que sobreviven a los reinicios | `src/workflows/` |
| Acciones y páginas | Comprueban la sesión, validan y llaman a un servicio | `src/app/` |
| Esquema y migraciones | Tablas tipadas, restricciones e índices | `src/db/`, `drizzle/` |

- **Diez toques rápidos son diez episodios.** Cada +1 es una única sentencia SQL atómica: ni los toques rápidos ni dos pestañas abiertas pierden uno.
- **Una importación nunca hace retroceder tu lista.** Cada tanda se mezcla en una sola sentencia. Si cambias una serie mientras se importa, tu cambio se queda.
- **AniList puede caerse y la lista sigue funcionando.** El catálogo se copia en nuestra base de datos, y las tareas de fondo comparten un límite de 20 peticiones por minuto.
- **La compatibilidad es una correlación.** Alguien exigente y alguien generoso que prefieren las mismas series también coinciden. Hacen falta al menos 5 series puntuadas en común.

Está hecha con Next.js, Postgres (Neon) y Drizzle, Better Auth y Vercel Workflow, y se prueba con Vitest, PGlite y Playwright.

## Cómo se ha hecho

Hecha con [Claude Code](https://claude.com/claude-code) como asistente de programación. En cada pull request, el CI pasa el linter, la comprobación de tipos y las pruebas unitarias, de integración y de navegador.

Claude propuso las opciones y escribió buena parte del código. Entre las decisiones que tomé yo:

- **Neon y Better Auth en vez de Supabase**, para tener las cuentas y los permisos en el código y la base de datos de la propia app.
- **Workflows duraderos para importar**, en vez de una sola función en segundo plano que un despliegue podría cortar a medias.
- **Una parte del límite de AniList reservada para quien busca**, más una copia propia del catálogo, para que una importación grande no bloquee a nadie.
- **Las series para adultos, ocultas a las visitas en todo el perfil**, estadísticas incluidas.
- **La interfaz en inglés**.

## Ponerla en marcha

Necesitas Node 22 o posterior y Docker.

```bash
docker run -d --name animelist-postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=animelist \
  -p 127.0.0.1:5433:5432 -v animelist-pgdata:/var/lib/postgresql/data postgres:16
cp .env.example .env   # y rellénalo
npm install
npm run db:migrate
npm run dev
```

Las variables de entorno, las pruebas y el despliegue se explican en el [README en inglés](README.md#local-setup).

## Contribuir

Se aceptan issues y pull requests. Trabaja en una rama: `main` se publica en producción. Las reglas de negocio van en `src/server/` y cada cambio del esquema necesita una migración (`npm run db:generate`). Antes de abrir un pull request, pasa `npm run lint`, `npm run typecheck` y `npm test`.

## Créditos y licencia

Los datos y las portadas vienen de [AniList](https://anilist.co). Las portadas son de sus dueños y esta licencia no las cubre. Sin relación con AniList ni con MyAnimeList.

Código bajo licencia [MIT](LICENSE).
