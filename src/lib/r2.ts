import "server-only";

import {
  DeleteObjectsCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

function requiredEnvironmentVariable(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}

export const r2 = new S3Client({
  region: "auto",
  endpoint: requiredEnvironmentVariable("R2_ENDPOINT"),
  requestChecksumCalculation: "WHEN_REQUIRED",
  credentials: {
    accessKeyId: requiredEnvironmentVariable("R2_ACCESS_KEY_ID"),
    secretAccessKey: requiredEnvironmentVariable("R2_SECRET_ACCESS_KEY"),
  },
});

function bucketName() {
  return requiredEnvironmentVariable("R2_BUCKET_NAME");
}

export function generatePresignedPutUrl(
  key: string,
  contentType: string,
  expiresIn = 5 * 60,
) {
  return getSignedUrl(
    r2,
    new PutObjectCommand({
      Bucket: bucketName(),
      Key: key,
      ContentType: contentType,
    }),
    { expiresIn },
  );
}

export function generatePresignedGetUrl(
  key: string,
  expiresIn = 60 * 60,
  responseContentDisposition?: string,
  options: { signingDate?: Date; responseCacheControl?: string } = {},
) {
  return getSignedUrl(
    r2,
    new GetObjectCommand({
      Bucket: bucketName(),
      Key: key,
      ResponseContentDisposition: responseContentDisposition,
      ResponseCacheControl: options.responseCacheControl,
    }),
    { expiresIn, signingDate: options.signingDate },
  );
}

const MEDIA_URL_BUCKET_MS = 60 * 60 * 1000;
const MEDIA_URL_EXPIRES_IN_SECONDS = 2 * 60 * 60;

// Signing at the start of the UTC hour keeps URLs identical within that hour so
// browser/CDN caches can hit; the 2h expiry leaves >= 60 min of validity at :59.
export const generateMediaUrl = (key: string) =>
  generatePresignedGetUrl(key, MEDIA_URL_EXPIRES_IN_SECONDS, undefined, {
    signingDate: new Date(
      Math.floor(Date.now() / MEDIA_URL_BUCKET_MS) * MEDIA_URL_BUCKET_MS,
    ),
    responseCacheControl: "private, max-age=3600",
  });

export async function resolveChapterCoverUrl(photo: {
  thumb_key: string | null;
  display_key: string | null;
  src: string;
}) {
  const key = photo.thumb_key || photo.display_key;
  if (key) return generateMediaUrl(key);
  return /^https:\/\//i.test(photo.src) || photo.src.startsWith("/")
    ? photo.src
    : null;
}

export const generateOriginalDownloadUrl = (
  key: string,
  filename: string,
) =>
  generatePresignedGetUrl(
    key,
    5 * 60,
    `attachment; filename="${filename.replaceAll('"', "")}"`,
  );

export async function getR2ObjectBuffer(key: string) {
  const object = await r2.send(
    new GetObjectCommand({
      Bucket: bucketName(),
      Key: key,
    }),
  );
  if (!object.Body) {
    throw new Error(`R2 object "${key}" could not be read.`);
  }

  return Buffer.from(await object.Body.transformToByteArray());
}

export async function deleteR2Objects(
  keys: (string | null | undefined)[],
) {
  const objects = [...new Set(
    keys
      .map((key) => key?.trim())
      .filter((key): key is string => Boolean(key)),
  )].map((Key) => ({ Key }));
  if (objects.length === 0) return;

  for (let index = 0; index < objects.length; index += 1000) {
    const result = await r2.send(
      new DeleteObjectsCommand({
        Bucket: bucketName(),
        Delete: { Objects: objects.slice(index, index + 1000) },
      }),
    );
    const errors = (result.Errors ?? []).filter(
      (item) => item.Code !== "NoSuchKey" && item.Code !== "NotFound",
    );
    if (errors.length) {
      throw new Error(
        `Unable to delete R2 objects: ${errors.map((item) => item.Key).join(", ")}`,
      );
    }
  }
}
