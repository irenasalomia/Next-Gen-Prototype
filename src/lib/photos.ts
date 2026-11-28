// Event images: an organiser's uploaded photo wins; otherwise the event's stock photo;
// otherwise a crowd photo for its category. Stock photos are free under the Unsplash License.
const unsplash = (id: string, w = 1600) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;

const CATEGORY_PHOTOS: Record<string, string> = {
  festival: "1506157786151-b8491531f063", // hands raised at a festival concert
  concert: "1501386761578-eac5c94b800a",  // excited crowd at a concert
  comedy: "1543980932-b5fc649a8000",      // audience clapping
  family: "1472653816316-3ad6f10a6592",   // people on a sunny grass field
  other: "1429962714451-bb934ecdc4ec",    // fan making a heart at a show
};

export const LOGIN_PHOTO = unsplash("1514525253161-7a46d19cd819", 1400);

export function coverFor(e: { coverId?: string | null; coverUrl?: string | null; category: string }, width = 1600): string {
  if (e.coverId) return `/api/photos/${e.coverId}`;
  if (e.coverUrl) return e.coverUrl.replace(/([?&])w=\d+/, `$1w=${width}`);
  return unsplash(CATEGORY_PHOTOS[e.category] ?? CATEGORY_PHOTOS.other, width);
}
