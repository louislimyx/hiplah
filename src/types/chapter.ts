export interface ExifData {
  camera: string;
  lens: string;
  aperture: string;
  iso: number | null;
}

export interface Photo {
  id: string;
  src: string;
  thumbSrc?: string;
  downloadUrl?: string;
  alt: string;
  aspectRatio: string;
  orientation: "landscape" | "portrait";
  caption: string;
  exif: ExifData;
}

export interface GuestNote {
  id: string;
  photoId: string;
  author: string;
  initials: string;
  body: string;
  date: string;
}

export interface Reaction {
  id: string;
  photoId: string;
  emoji: string;
  count: number;
  reacted?: boolean;
}

export interface Chapter {
  id: string;
  title: string;
  subtitle: string;
  dateRange: string;
  location: string;
  photos: Photo[];
  guestNotes: GuestNote[];
  reactions: Reaction[];
}
