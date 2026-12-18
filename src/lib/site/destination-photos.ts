// Real photos for the destination cards on the home and hotels pages. Every photo is free to use
// commercially without asking, under the Unsplash License (https://unsplash.com/license). Credits
// are listed here and in docs/PHOTO_CREDITS.md. The app fetches each one once from Unsplash's image
// host, already resized and in WebP, and serves it from /destination-photo/{code}.

export interface DestinationPhoto {
  /** Unsplash image id (the photo-... part of images.unsplash.com). */
  image: string;
  /** Unsplash photo page. */
  page: string;
  by: string;
  profile: string;
  place: string;
}

export const DESTINATION_PHOTOS: Record<string, DestinationPhoto> = {
  GOA: { image: "photo-1695453463057-aa5d48d9e3d4", page: "https://unsplash.com/photos/M5AR9jscKgM", by: "Chirayu Sharma", profile: "https://unsplash.com/@chirvisuals", place: "Kakolem Beach, Goa" },
  DEL: { image: "photo-1662852742109-2c05a1274bf8", page: "https://unsplash.com/photos/1quFrRMEScA", by: "Carolina Avinceta", profile: "https://unsplash.com/@theroamfree", place: "India Gate, New Delhi" },
  BOM: { image: "photo-1667849521367-61c7f5662163", page: "https://unsplash.com/photos/Ub8Z0UsaWIw", by: "Daniel Dara", profile: "https://unsplash.com/@daniel_dara", place: "Gateway of India, Mumbai" },
  BLR: { image: "photo-1588416936097-41850ab3d86d", page: "https://unsplash.com/photos/qI97C620KMg", by: "Arif Khan", profile: "https://unsplash.com/@passiondroid", place: "Vidhana Soudha, Bengaluru" },
  JAI: { image: "photo-1524230507669-5ff97982bb5e", page: "https://unsplash.com/photos/WCgioEcEVNc", by: "Annie Spratt", profile: "https://unsplash.com/@anniespratt", place: "Hawa Mahal, Jaipur" },
  UDR: { image: "photo-1695956353120-54ce5e91632b", page: "https://unsplash.com/photos/t2x2R0ZpXpw", by: "Maitree Patel", profile: "https://unsplash.com/@maitree_", place: "City Palace on Lake Pichola, Udaipur" },
  MNL: { image: "photo-1679407985739-b6df6dcf2e44", page: "https://unsplash.com/photos/iszo8uYFMGY", by: "Aditya Chache", profile: "https://unsplash.com/@adityachache", place: "Manali after fresh snow" },
  COK: { image: "photo-1696966358360-f64c761e0cb5", page: "https://unsplash.com/photos/7FNVvI2Lezc", by: "Sleeba Thomas", profile: "https://unsplash.com/@sleeba_thomas", place: "Waterfront, Fort Kochi" },
  DXB: { image: "photo-1748626083682-611d0a66cb50", page: "https://unsplash.com/photos/Bu435tjPsvk", by: "Shinzan Murray", profile: "https://unsplash.com/@shinzan", place: "Burj Khalifa and Downtown Dubai" },
  SIN: { image: "photo-1774075884764-be7319c06e08", page: "https://unsplash.com/photos/3GRENNknIsw", by: "Sigrid", profile: "https://unsplash.com/@sigridpan", place: "Marina Bay, Singapore" },
  BKK: { image: "photo-1613672803979-a6edfc5a179b", page: "https://unsplash.com/photos/0DKDTSFBXc8", by: "Anantachai Saothong", profile: "https://unsplash.com/@thisismanta", place: "Wat Arun, Bangkok" },
  DPS: { image: "photo-1555400038-63f5ba517a47", page: "https://unsplash.com/photos/-2WlTWZLnRc", by: "Niklas Weiss", profile: "https://unsplash.com/@treesoftheplanet", place: "Tegallalang rice terraces, Bali" },
};

/** Widths the app serves. Kept small so the cache stays a few megabytes. */
export const PHOTO_WIDTHS = [480, 800, 1280] as const;
export type PhotoWidth = (typeof PHOTO_WIDTHS)[number];

export const photoWidth = (w: unknown): PhotoWidth => {
  const n = Number(w);
  return PHOTO_WIDTHS.find((x) => x >= n) ?? PHOTO_WIDTHS[PHOTO_WIDTHS.length - 1];
};

/** Unsplash's image host resizes and converts on its side, so the app needs no image library. */
export const unsplashUrl = (image: string, width: number) =>
  `https://images.unsplash.com/${image}?w=${width}&h=${Math.round((width * 3) / 4)}&fit=crop&crop=entropy&fm=webp&q=70`;

export const photoSrcSet = (code: string) =>
  DESTINATION_PHOTOS[code] ? PHOTO_WIDTHS.map((w) => `/destination-photo/${code}?w=${w} ${w}w`).join(", ") : undefined;
