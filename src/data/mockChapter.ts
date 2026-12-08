import type { Chapter, Photo, Reaction } from "@/types/chapter";

const exif = {
  camera: "Google Pixel 9 Pro",
  lens: "Pixel 9 Pro back camera 6.9mm f/1.68",
  aperture: "f/1.68",
  iso: 22,
};

const photo = (
  id: string,
  filename: string,
  alt: string,
  aspectRatio: string,
  orientation: Photo["orientation"],
  caption: string,
  iso = 22,
): Photo => ({
  id,
  src: `/sample-photos/${filename}`,
  alt,
  aspectRatio,
  orientation,
  isCover: false,
  caption,
  exif: { ...exif, iso },
});

const reactions = (photos: Photo[]): Reaction[] =>
  photos.flatMap((item, photoIndex) =>
    ["❤️", "🔥", "✨", "👏"].map((emoji, emojiIndex) => ({
      id: `${item.id}-${emojiIndex}`,
      photoId: item.id,
      emoji,
      count: [12, 4, 8, 3, 6, 10][(photoIndex + emojiIndex) % 6],
    })),
  );

const tramPhoto = photo(
  "tram-corridor",
  "PXL_20261112_050002328.jpg",
  "A tram moving through a vertical city street lined with high-rises and overhead wires",
  "1995 / 3547",
  "portrait",
  "The tram carried the afternoon through a canyon of glass.",
);
const domePhoto = photo(
  "domed-garden",
  "PXL_20261112_054218753.jpg",
  "A historic domed building framed by garden trees beneath a clear sky",
  "2268 / 4032",
  "portrait",
  "One clear dome, held in the open space between the trees.",
);
const firstLookPhotos = [tramPhoto, domePhoto];

const riverPhoto = photo(
  "river-skyline",
  "PXL_20261113_015050982.jpg",
  "A city skyline and observation wheel reflected in still river water",
  "4032 / 2268",
  "landscape",
  "Across the river, the whole skyline lowered its voice.",
  25,
);
const bridgePhoto = photo(
  "river-bridge",
  "PXL_20261114_051921251.jpg",
  "A stone bridge crossing beneath a slender white spire",
  "2268 / 4032",
  "portrait",
  "The bridge kept the old rhythm while the city shifted around it.",
);
const riverfrontPhoto = photo(
  "riverfront-boats",
  "PXL_20261114_055519886.jpg",
  "A bright riverfront with moored boats, trees, and Melbourne towers",
  "2268 / 4032",
  "portrait",
  "Small boats waited below the glass and concrete.",
  24,
);
const riverLightPhotos = [riverPhoto, bridgePhoto, riverfrontPhoto];

const stationPhoto = photo(
  "station-front",
  "PXL_20261114_042711387.jpg",
  "A historic railway station facade framed by tram wires and a busy street",
  "3614 / 2142",
  "landscape",
  "The station watched everyone arrive, leave, and arrive again.",
  24,
);
const clockPhoto = photo(
  "stone-clock",
  "PXL_20261114_030054846.jpg",
  "An ornate stone clock tower rising above civic buildings and tram wires",
  "2268 / 3447",
  "portrait",
  "Above the wires, the clock kept its own unhurried time.",
);
const cafePhoto = photo(
  "cafe-counter",
  "PXL_20261114_032340096.jpg",
  "A bakery counter crowded with cakes and pastries beneath a hanging lamp display",
  "2268 / 4032",
  "portrait",
  "The counter made a late afternoon impossible to rush.",
);
const cathedralPhoto = photo(
  "cathedral-geometry",
  "PXL_20261114_052553416.jpg",
  "A stone cathedral with modern glass towers beneath moving clouds",
  "4032 / 2268",
  "landscape",
  "Old stone and new glass shared the same narrow strip of sky.",
);
const memorialPhoto = photo(
  "memorial-lawn",
  "PXL_20261114_070619518.jpg",
  "A war memorial on an open lawn beneath a blue sky",
  "4032 / 2268",
  "landscape",
  "At the last stop, the lawn made room for a slower kind of silence.",
  24,
);
const finalDayPhotos = [
  stationPhoto,
  clockPhoto,
  cafePhoto,
  cathedralPhoto,
  memorialPhoto,
];

const subchapters: Chapter[] = [
  {
    id: "first-look",
    title: "Day 1 · First Look",
    subtitle: "Tram lines, garden shade, and the first quiet hour in the city.",
    dateRange: "12 NOV 2026",
    location: "Melbourne",
    city: "Melbourne",
    category: "City Break",
    eventDate: "2026-11-12",
    coverPhotoId: tramPhoto.id,
    photos: firstLookPhotos,
    guestNotes: [{
      id: "note-tram",
      photoId: tramPhoto.id,
      author: "Mia Chen",
      initials: "MC",
      body: "This is exactly how the city felt from the window: lines, motion, and one bright patch of afternoon.",
      date: "12 Nov",
    }],
    reactions: reactions(firstLookPhotos),
  },
  {
    id: "river-light",
    title: "Day 2 · River Light",
    subtitle: "A slower path beside the Yarra, between bridges and open sky.",
    dateRange: "13 NOV 2026",
    location: "Southbank",
    city: "Melbourne",
    category: "City Break",
    eventDate: "2026-11-13",
    coverPhotoId: riverPhoto.id,
    photos: riverLightPhotos,
    guestNotes: [{
      id: "note-river",
      photoId: riverPhoto.id,
      author: "James Park",
      initials: "JP",
      body: "The river made everything feel farther away, even while the city was still right there.",
      date: "13 Nov",
    }],
    reactions: reactions(riverLightPhotos),
  },
  {
    id: "last-stops",
    title: "Day 3 · Last Stops",
    subtitle: "Old facades, a cake counter, and a final loop before leaving.",
    dateRange: "14 NOV 2026",
    location: "CBD · Melbourne",
    city: "Melbourne",
    category: "City Break",
    eventDate: "2026-11-14",
    coverPhotoId: stationPhoto.id,
    photos: finalDayPhotos,
    guestNotes: [
      {
        id: "note-cafe",
        photoId: cafePhoto.id,
        author: "Leah",
        initials: "L",
        body: "This counter alone could have been its own chapter.",
        date: "14 Nov",
      },
      {
        id: "note-lawn",
        photoId: memorialPhoto.id,
        author: "Noah Bell",
        initials: "NB",
        body: "That last stretch of grass felt like the whole weekend finally exhaled.",
        date: "14 Nov",
      },
    ],
    reactions: reactions(finalDayPhotos),
  },
];

export const mockChapter: Chapter = {
  id: "melbourne-between-stops",
  title: "A City, Between Stops",
  subtitle: "Three days in Melbourne, kept as one chapter and three quieter detours.",
  dateRange: "12 NOV - 14 NOV 2026",
  location: "Melbourne, Australia",
  country: "Australia",
  category: "City Break",
  eventDate: "2026-11-14",
  coverPhotoId: stationPhoto.id,
  photos: [],
  guestNotes: [],
  reactions: [],
  subchapters,
};
