const MEDIA_FIELDS = /* GraphQL */ `
  fragment MediaFields on Media {
    id
    idMal
    title { romaji english native }
    format
    status
    episodes
    duration
    season
    seasonYear
    coverImage { extraLarge large }
    bannerImage
    description(asHtml: false)
    averageScore
    genres
    studios { nodes { id name isAnimationStudio } }
    nextAiringEpisode { airingAt episode }
  }
`;

export const GET_MEDIA = /* GraphQL */ `
  query ($id: Int) {
    Media(id: $id, type: ANIME) { ...MediaFields }
  }
  ${MEDIA_FIELDS}
`;

export const SEARCH = /* GraphQL */ `
  query ($search: String, $perPage: Int) {
    Page(page: 1, perPage: $perPage) {
      media(search: $search, type: ANIME, isAdult: false, sort: SEARCH_MATCH) { ...MediaFields }
    }
  }
  ${MEDIA_FIELDS}
`;

// Sorted by id so that pages stay stable while a sync walks through them.
export const GET_SEASON = /* GraphQL */ `
  query ($season: MediaSeason, $year: Int, $page: Int) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      media(season: $season, seasonYear: $year, type: ANIME, isAdult: false, sort: ID) {
        ...MediaFields
      }
    }
  }
  ${MEDIA_FIELDS}
`;
