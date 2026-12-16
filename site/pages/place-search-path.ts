// Where a place's own search index is served (place-search.ts builds it; the tab bar names it).
export const placeSearchPath = (placeId: string): string => `/data/search/${placeId}.json`;
