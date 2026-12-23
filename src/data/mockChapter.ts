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

const riverPhoto = photo(
  "river-skyline",
  "PXL_20261113_015050982.jpg",
  "A city skyline and observation wheel reflected in still river water",
  4032,
  2268,
  "Across the river, the skyline settled into the evening light.",
  25,
  "1/160s",
  { latitude: -37.8206, longitude: 144.9652 },
);
const tramPhoto = photo(
  "tram-corridor",
  "PXL_20261112_050002328.jpg",
  "A tram moving through a city street lined with high-rises and overhead wires",
  1995,
  3547,
  "The tram carried the afternoon through a canyon of glass.",
);
const domePhoto = photo(
  "domed-garden",
  "PXL_20261112_054218753.jpg",
  "A historic domed building framed by garden trees beneath a clear sky",
  2268,
  4032,
  "The dome appeared briefly between leaves and open sky.",
);
const stationPhoto = photo(
  "station-front",
  "PXL_20261114_042711387.jpg",
  "A historic railway station facade framed by tram wires and a busy street",
  3614,
  2142,
  "The station watched everyone arrive, leave, and arrive again.",
  24,
  "1/500s",
  { latitude: -37.8183, longitude: 144.9671 },
);
const dayOnePhotos = [riverPhoto, tramPhoto, domePhoto, stationPhoto];

const cathedralPhoto = photo(
  "cathedral-geometry",
  "PXL_20261114_052553416.jpg",
  "A stone cathedral with modern glass towers beneath moving clouds",
  4032,
  2268,
  "Old stone and new glass shared the same narrow strip of sky.",
);
const bridgePhoto = photo(
  "river-bridge",
  "PXL_20261114_051921251.jpg",
  "A stone bridge crossing beneath a slender white spire",
  2268,
  4032,
  "The bridge kept the old rhythm while the city shifted around it.",
);
const riverfrontPhoto = photo(
  "riverfront-boats",
  "PXL_20261114_055519886.jpg",
  "A bright riverfront with moored boats, trees, and Melbourne towers",
  2268,
  4032,
  "Small boats waited below the glass and concrete.",
  24,
);
const clockPhoto = photo(
  "stone-clock",
  "PXL_20261114_030054846.jpg",
  "An ornate stone clock tower rising above civic buildings and tram wires",
  2268,
  3447,
  "Above the wires, the clock kept its own unhurried time.",
);
const cafePhoto = photo(
  "cafe-counter",
  "PXL_20261114_032340096.jpg",
  "A bakery counter crowded with cakes and pastries beneath a hanging lamp display",
  2268,
  4032,
  "The counter made a late afternoon impossible to rush.",
);
const memorialPhoto = photo(
  "memorial-lawn",
  "PXL_20261114_070619518.jpg",
  "A war memorial on an open lawn beneath a blue sky",
  4032,
  2268,
  "At the last stop, the lawn made room for a slower kind of silence.",
  24,
  "1/640s",
  { latitude: -37.8305, longitude: 144.9734 },
);
const dayTwoPhotos = [
  cathedralPhoto,
  bridgePhoto,
  riverfrontPhoto,
  clockPhoto,
  cafePhoto,
  memorialPhoto,
];

const notes = {
  river: [
    {
      id: "demo-note-river-maya",
      photoId: riverPhoto.id,
      author: "Maya",
      initials: "M",
      body: "The light right after sunset was unreal. Glad you grabbed this before we walked down.",
      date: "13 Nov, 6:42 PM",
    },
    {
      id: "demo-note-river-daniel",
      photoId: riverPhoto.id,
      author: "Daniel",
      initials: "D",
      body: "Downloading the HD version of this one for my desktop wallpaper.",
      date: "13 Nov, 6:48 PM",
    },
    {
      id: "demo-note-river-priya",
      photoId: riverPhoto.id,
      author: "Priya",
      initials: "P",
      body: "You made the whole river look calm, even with all of us laughing behind you.",
      date: "13 Nov, 7:03 PM",
    },
    {
      id: "demo-note-river-brandon",
      photoId: riverPhoto.id,
      author: "Brandon",
      initials: "B",
      body: "This is the view I keep coming back to. The reflections were perfect.",
      date: "13 Nov, 7:11 PM",
    },
  ],
  tram: [
    {
      id: "demo-note-tram-chloe",
      photoId: tramPhoto.id,
      author: "Chloe",
      initials: "C",
      body: "Still thinking about how good the coffee near this corner was.",
      date: "13 Nov, 4:26 PM",
    },
  ],
  station: [
    {
      id: "demo-note-station-dominic",
      photoId: stationPhoto.id,
      author: "Dominic",
      initials: "D",
      body: "We ran past this twice before realising how much detail was above the street.",
      date: "13 Nov, 9:18 PM",
    },
  ],
  cathedral: [
    {
      id: "demo-note-cathedral-maya",
      photoId: cathedralPhoto.id,
      author: "Maya",
      initials: "M",
      body: "The clouds make this feel completely different from the afternoon version.",
      date: "14 Nov, 11:04 AM",
    },
    {
      id: "demo-note-cathedral-brandon",
      photoId: cathedralPhoto.id,
      author: "Brandon",
      initials: "B",
      body: "Old stone in front of all that glass. I love this contrast.",
      date: "14 Nov, 11:12 AM",
    },
  ],
  cafe: [
    {
      id: "demo-note-cafe-chloe",
      photoId: cafePhoto.id,
      author: "Chloe",
      initials: "C",
      body: "I would cross town again for that almond pastry.",
      date: "14 Nov, 3:37 PM",
    },
    {
      id: "demo-note-cafe-priya",
      photoId: cafePhoto.id,
      author: "Priya",
      initials: "P",
      body: "The counter looked too pretty to touch, but I am glad we did.",
      date: "14 Nov, 3:45 PM",
    },
  ],
  memorial: [
    {
      id: "demo-note-memorial-daniel",
      photoId: memorialPhoto.id,
      author: "Daniel",
      initials: "D",
      body: "A good last pause before we headed back to the airport.",
      date: "14 Nov, 5:20 PM",
    },
  ],
};

const subchapters: Chapter[] = [
  {
    id: "day-1",
    title: "Day 1",
    subtitle: "River light, tram lines, and the first quiet hour in the city.",
    dateRange: "13 NOV 2026",
    location: "Southbank",
    city: "Melbourne",
    category: "Trip",
    tag: "City",
    eventDate: "2026-11-13",
    coverPhotoId: riverPhoto.id,
    photos: dayOnePhotos,
    guestNotes: [
      ...notes.river,
      ...notes.tram,
      ...notes.station,
    ],
    reactions: reactions(dayOnePhotos),
  },
  {
    id: "day-2",
    title: "Day 2",
    subtitle: "Old facades, open water, and a final loop before leaving.",
    dateRange: "14 NOV 2026",
    location: "CBD",
    city: "Melbourne",
    category: "Trip",
    tag: "Culture",
    eventDate: "2026-11-14",
    coverPhotoId: cathedralPhoto.id,
    photos: dayTwoPhotos,
    guestNotes: [
      ...notes.cathedral,
      ...notes.cafe,
      ...notes.memorial,
    ],
    reactions: reactions(dayTwoPhotos),
  },
];

export const mockChapter: Chapter = {
  id: "melbourne-between-stops",
  title: "A City, Between Stops",
  subtitle: "Two days in Melbourne, kept as one chapter and two quieter detours.",
  dateRange: "13 NOV - 14 NOV 2026",
  location: "Melbourne, Australia",
  country: "Australia",
  category: "Trip",
  eventDate: "2026-11-14",
  coverPhotoId: riverPhoto.id,
  photos: [],
  guestNotes: [],
  reactions: [],
  subchapters,
};
