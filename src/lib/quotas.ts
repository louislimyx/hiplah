export const MAX_CHAPTERS_PER_USER = 20;
export const MAX_SUBCHAPTERS_PER_CHAPTER = 30;
export const MAX_PHOTOS_PER_CHAPTER = 50;
export const MAX_CHAPTER_TITLE_LENGTH = 60;
export const MAX_CHAPTER_SUBTITLE_LENGTH = 140;
export const MAX_STORAGE_BYTES_PER_USER = 500 * 1024 * 1024;
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024;
export const MAX_VIDEO_FILE_SIZE_BYTES = 150 * 1024 * 1024;
export const MAX_VAULT_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_VAULT_ATTACHMENTS_PER_BOOKING = 5;
export const MAX_VAULT_BOOKINGS_PER_VAULT = 100;

export type AccountQuotaUsage = {
  chapterCount: number;
  maxChapters: number;
  storageBytes: number;
  maxStorageBytes: number;
};

export function toAccountQuotaUsage(usage: {
  topLevelChapterCount: number;
  totalStorageBytes: number;
}): AccountQuotaUsage {
  return {
    chapterCount: usage.topLevelChapterCount,
    maxChapters: MAX_CHAPTERS_PER_USER,
    storageBytes: usage.totalStorageBytes,
    maxStorageBytes: MAX_STORAGE_BYTES_PER_USER,
  };
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    const megabytes = bytes / (1024 * 1024);
    return `${Number(megabytes.toFixed(megabytes < 10 ? 1 : 0))} MB`;
  }
  const gigabytes = bytes / (1024 * 1024 * 1024);
  return `${Number(gigabytes.toFixed(gigabytes < 10 ? 1 : 0))} GB`;
}
