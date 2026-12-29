export interface ExifData {
  camera: string;
  lens: string;
  aperture: string;
  shutterSpeed?: string | null;
  iso: number | null;
  gpsLatitude?: number | null;
  gpsLongitude?: number | null;
}

export interface Photo {
  id: string;
  src: string;
  thumbSrc?: string;
  downloadUrl?: string;
  mediaType?: "photo" | "video";
  videoSrc?: string;
  videoMimeType?: string | null;
  videoDurationSeconds?: number | null;
  alt: string;
  aspectRatio: string;
  orientation: "landscape" | "portrait";
  isCover: boolean;
  caption: string;
  width?: number;
  height?: number;
  exif: ExifData;
}

export interface GuestNote {
  id: string;
  photoId: string;
  author: string;
  initials: string;
  body: string;
  date: string;
  createdAt?: string;
  edited?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface Reaction {
  id: string;
  photoId: string;
  emoji: "❤️";
  count: number;
  reacted?: boolean;
}

export interface Chapter {
  id: string;
  title: string;
  subtitle: string;
  dateRange: string;
  location: string;
  country?: string | null;
  countries?: string[] | null;
  city?: string | null;
  category?: string | null;
  tag?: string | null;
  eventDate?: string | null;
  endDate?: string | null;
  shareToken?: string;
  parent?: { id: string; title: string; shareToken: string } | null;
  subchapters?: Chapter[];
  coverPhotoId?: string;
  photos: Photo[];
  guestNotes: GuestNote[];
  reactions: Reaction[];
}
