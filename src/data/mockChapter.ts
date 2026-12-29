import { HEART_REACTION } from "@/lib/reactions";
import type { Chapter, Photo, Reaction } from "@/types/chapter";

const photo = (
  id: string,
  filename: string,
  alt: string,
  width: number,
  height: number,
  caption: string,
  iso = 22,
  shutterSpeed = "1/320s",
  gps?: { latitude: number; longitude: number },
): Photo => ({
  id,
  src: `/sample-photos/${filename}`,
  alt,
  width,
  height,
  aspectRatio: `${width} / ${height}`,
  orientation: width > height ? "landscape" : "portrait",
  isCover: false,
  caption,
  exif: {
    camera: "Google Pixel 9 Pro",
    lens: "Pixel 9 Pro back camera 6.9mm f/1.68",
    aperture: "f/1.68",
    shutterSpeed,
    iso,
    gpsLatitude: gps?.latitude ?? null,
    gpsLongitude: gps?.longitude ?? null,
  },
});

const photoHearts: Record<string, number> = {
  "river-skyline": 18,
  "tram-corridor": 11,
  "domed-garden": 7,
  "station-front": 13,
  "cathedral-geometry": 16,
  "river-bridge": 9,
  "riverfront-boats": 14,
  "stone-clock": 6,
  "cafe-counter": 15,
  "memorial-lawn": 4,
};

const reactions = (photos: Photo[]): Reaction[] =>
  photos.map((item) => ({
    id: `${item.id}-${encodeURIComponent(HEART_REACTION)}`,
    photoId: item.id,
    emoji: HEART_REACTION,
    count: photoHearts[item.id],
  }));

const tramPhoto = photo(
  "tram-corridor",
  "PXL_20261112_050002328.jpg",
  "Historic green Route 35 City Circle tram passing Melbourne Central and State Library Stop 6",
  1995,
  3547,
  "Route 35 clattered past Melbourne Central right after our first Collins Street flat white.",
);
const domePhoto = photo(
  "domed-garden",
  "PXL_20261112_054218753.jpg",
  "Royal Exhibition Building dome framed by green trees in Carlton Gardens under blue sky",
  2268,
  4032,
  "The Royal Exhibition Building dome peeking through Carlton Gardens under a clear sky.",
);
const dayOnePhotos = [tramPhoto, domePhoto];

const riverPhoto = photo(
  "river-skyline",
  "PXL_20261113_015050982.jpg",
  "Melbourne skyline and observation wheel reflected in the Yarra River from Southbank",
  4032,
  2268,
  "Across the Yarra from Southbank, the skyline and observation wheel settled into quiet water.",
  25,
  "1/160s",
  { latitude: -37.8206, longitude: 144.9652 },
);
const clockPhoto = photo(
  "stone-clock",
  "PXL_20261114_030054846.jpg",
  "Ornate stone clock tower above Bourke Street framed by Melbourne tram wires",
  2268,
  3447,
  "The old Bourke Street clock tower keeping its own unhurried time above the wires.",
);
const cafePhoto = photo(
  "cafe-counter",
  "PXL_20261114_032340096.jpg",
  "Block Arcade patisserie window stacked with meringue tarts, pear tarts, and almond cakes",
  2268,
  4032,
  "Tiered passionfruit meringue and almond cakes in the Block Arcade window - impossible to rush.",
);
const dayTwoPhotos = [riverPhoto, clockPhoto, cafePhoto];

const stationPhoto = photo(
  "station-front",
  "PXL_20261114_042711387.jpg",
  "Flinders Street Station facade framed by overhead tram wires and afternoon foot traffic",
  3614,
  2142,
  "Flinders Street Station watched the afternoon tram lines cross and reset.",
  24,
  "1/500s",
  { latitude: -37.8183, longitude: 144.9671 },
);
const cathedralPhoto = photo(
  "cathedral-geometry",
  "PXL_20261114_052553416.jpg",
  "St Paul's Cathedral sandstone spires rising in front of modern Melbourne glass towers",
  4032,
  2268,
  "St Paul's sandstone spires framed cleanly against the glass towers off Swanston Street.",
);
const bridgePhoto = photo(
  "river-bridge",
  "PXL_20261114_051921251.jpg",
  "Princes Bridge spanning the Yarra River toward the white Arts Centre Melbourne spire",
  2268,
  4032,
  "Crossing Princes Bridge with the Arts Centre spire rising above the river palms.",
);
const riverfrontPhoto = photo(
  "riverfront-boats",
  "PXL_20261114_055519886.jpg",
  "Riverland waterfront along the Yarra River with a moored riverboat and Melbourne towers",
  2268,
  4032,
  "Moored boats and afternoon chatter along Riverland on the Yarra waterfront.",
  24,
);
const memorialPhoto = photo(
  "memorial-lawn",
  "PXL_20261114_070619518.jpg",
  "Shrine of Remembrance overlooking a wide green lawn beside the Royal Botanic Gardens",
  4032,
  2268,
  "A quiet final pause on the Shrine of Remembrance lawn before heading back to the airport.",
  24,
  "1/640s",
  { latitude: -37.8305, longitude: 144.9734 },
);
const dayThreePhotos = [
  stationPhoto,
  cathedralPhoto,
  bridgePhoto,
  riverfrontPhoto,
  memorialPhoto,
];

const notes = {
  tram: [
    {
      id: "demo-note-tram-sam",
      photoId: tramPhoto.id,
      author: "Sam",
      initials: "S",
      body: "Still thinking about how good the flat whites near Collins Street were that morning.",
      date: "12 Nov, 4:26 PM",
    },
  ],
  river: [
    {
      id: "demo-note-river-maya",
      photoId: riverPhoto.id,
      author: "Maya",
      initials: "M",
      body: "That evening walk along Southbank hit just right after a full day in the city.",
      date: "13 Nov, 6:42 PM",
    },
    {
      id: "demo-note-river-alex",
      photoId: riverPhoto.id,
      author: "Alex",
      initials: "A",
      body: "Downloading the HD version of this one for my desktop wallpaper.",
      date: "13 Nov, 6:48 PM",
    },
    {
      id: "demo-note-river-sam",
      photoId: riverPhoto.id,
      author: "Sam",
      initials: "S",
      body: "You made the whole Yarra look calm, even with all four of us debating dinner.",
      date: "13 Nov, 7:03 PM",
    },
    {
      id: "demo-note-river-ben",
      photoId: riverPhoto.id,
      author: "Ben",
      initials: "B",
      body: "Still my favorite view from the whole weekend in Melbourne.",
      date: "13 Nov, 7:11 PM",
    },
  ],
  cafe: [
    {
      id: "demo-note-cafe-sam",
      photoId: cafePhoto.id,
      author: "Sam",
      initials: "S",
      body: "I would cross town again for that passionfruit meringue tart.",
      date: "13 Nov, 3:37 PM",
    },
    {
      id: "demo-note-cafe-maya",
      photoId: cafePhoto.id,
      author: "Maya",
      initials: "M",
      body: "That window looked too pretty to touch, glad we grabbed a box anyway.",
      date: "13 Nov, 3:45 PM",
    },
  ],
  station: [
    {
      id: "demo-note-station-ben",
      photoId: stationPhoto.id,
      author: "Ben",
      initials: "B",
      body: "We walked past Flinders Street twice before looking up at the copper domes.",
      date: "14 Nov, 2:18 PM",
    },
  ],
  cathedral: [
    {
      id: "demo-note-cathedral-maya",
      photoId: cathedralPhoto.id,
      author: "Maya",
      initials: "M",
      body: "The bright clouds behind St Paul's made the sandstone glow.",
      date: "14 Nov, 3:04 PM",
    },
    {
      id: "demo-note-cathedral-alex",
      photoId: cathedralPhoto.id,
      author: "Alex",
      initials: "A",
      body: "Old stone in front of all that glass. Classic Melbourne contrast.",
      date: "14 Nov, 3:12 PM",
    },
  ],
  memorial: [
    {
      id: "demo-note-memorial-alex",
      photoId: memorialPhoto.id,
      author: "Alex",
      initials: "A",
      body: "A calm final loop through the gardens before our SkyBus back to Tullamarine.",
      date: "14 Nov, 5:20 PM",
    },
  ],
};

const subchapters: Chapter[] = [
  {
    id: "day-1",
    title: "Day 1 · Arrival & Carlton",
    subtitle: "Collins Street flat whites, Route 35 trams, and Carlton Gardens.",
    dateRange: "12 NOV 2026",
    location: "CBD & Carlton",
    city: "Melbourne",
    category: "Trip",
    tag: "City",
    eventDate: "2026-11-12",
    coverPhotoId: tramPhoto.id,
    photos: dayOnePhotos,
    guestNotes: [...notes.tram],
    reactions: reactions(dayOnePhotos),
  },
  {
    id: "day-2",
    title: "Day 2 · River & Laneways",
    subtitle: "Southbank reflections, Bourke Street clock tower, and Block Arcade pastries.",
    dateRange: "13 NOV 2026",
    location: "Southbank & CBD",
    city: "Melbourne",
    category: "Trip",
    tag: "Food & Cafe",
    eventDate: "2026-11-13",
    coverPhotoId: riverPhoto.id,
    photos: dayTwoPhotos,
    guestNotes: [...notes.river, ...notes.cafe],
    reactions: reactions(dayTwoPhotos),
  },
  {
    id: "day-3",
    title: "Day 3 · Flinders Street & Shrine",
    subtitle: "Flinders Street domes, St Paul's spires, Yarra boats, and the Shrine lawn.",
    dateRange: "14 NOV 2026",
    location: "CBD & Domain",
    city: "Melbourne",
    category: "Trip",
    tag: "Culture",
    eventDate: "2026-11-14",
    coverPhotoId: cathedralPhoto.id,
    photos: dayThreePhotos,
    guestNotes: [...notes.station, ...notes.cathedral, ...notes.memorial],
    reactions: reactions(dayThreePhotos),
  },
];

export const mockChapter: Chapter = {
  id: "three-days-in-melbourne",
  title: "Three Days in Melbourne",
  subtitle: "Laneway flat whites, heritage trams, river walks, and sandstone landmarks across the CBD.",
  dateRange: "12 NOV - 14 NOV 2026",
  location: "Melbourne, Australia",
  country: "Australia",
  countries: ["Australia"],
  category: "Trip",
  eventDate: "2026-11-12",
  endDate: "2026-11-14",
  coverPhotoId: riverPhoto.id,
  photos: [],
  guestNotes: [],
  reactions: [],
  subchapters,
};
