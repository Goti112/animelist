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
    isAdult
    popularity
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

export const GET_RELEASING = /* GraphQL */ `
  query ($page: Int) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      media(status: RELEASING, type: ANIME, isAdult: false, sort: ID) { ...MediaFields }
    }
  }
  ${MEDIA_FIELDS}
`;

export const USER_LIST = /* GraphQL */ `
  query ($userName: String, $chunk: Int, $perChunk: Int) {
    MediaListCollection(userName: $userName, type: ANIME, chunk: $chunk, perChunk: $perChunk) {
      hasNextChunk
      lists {
        entries {
          status
          progress
          score(format: POINT_10_DECIMAL)
          startedAt { year month day }
          completedAt { year month day }
          media { ...MediaFields }
        }
      }
    }
  }
  ${MEDIA_FIELDS}
`;

// No isAdult filter: imports bring everything the user has.
export const MEDIA_BY_MAL_IDS = /* GraphQL */ `
  query ($idMal_in: [Int]) {
    Page(page: 1, perPage: 50) {
      media(idMal_in: $idMal_in, type: ANIME) { ...MediaFields }
    }
  }
  ${MEDIA_FIELDS}
`;

// AniList stops paginating one query at 5,000 results and has no id-range filter, so the
// catalog is walked one release year at a time (a busy year has under 1,000 anime).
export const CATALOG_YEAR_PAGE = /* GraphQL */ `
  query ($startDateGreater: FuzzyDateInt, $startDateLesser: FuzzyDateInt, $page: Int) {
    Page(page: $page, perPage: 50) {
      pageInfo { hasNextPage }
      media(
        type: ANIME
        startDate_greater: $startDateGreater
        startDate_lesser: $startDateLesser
        sort: ID
      ) { ...MediaFields }
    }
  }
  ${MEDIA_FIELDS}
`;
