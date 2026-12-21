import "server-only";

import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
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

export function vaultBucketName() {
  return process.env.R2_VAULT_BUCKET_NAME?.trim() || bucketName();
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

export async function deleteR2ObjectsInBatches(
  keys: (string | null | undefined)[],
): Promise<{ deletedCount: number; failedKeys: string[] }> {
  const uniqueKeys = [
    ...new Set(
      keys
        .filter((key): key is string => typeof key === "string")
        .map((key) => key.trim())
        .filter((key) => key.length > 0 && !key.includes("..")),
    ),
  ];
  if (uniqueKeys.length === 0) {
    return { deletedCount: 0, failedKeys: [] };
  }

  let deletedCount = 0;
  const failedKeys: string[] = [];

  for (let index = 0; index < uniqueKeys.length; index += 1000) {
    const batch = uniqueKeys.slice(index, index + 1000);
    try {
      const result = await r2.send(
        new DeleteObjectsCommand({
          Bucket: bucketName(),
          Delete: {
            Objects: batch.map((Key) => ({ Key })),
            Quiet: false,
          },
        }),
      );
      const batchErrors = (result.Errors ?? []).filter(
        (item) => item.Code !== "NoSuchKey" && item.Code !== "NotFound",
      );
      const batchFailedSet = new Set(
        batchErrors
          .map((item) => item.Key)
          .filter((key): key is string => Boolean(key)),
      );
      if (batchErrors.length > 0) {
        console.error(
          "Partial R2 batch delete errors",
          batchErrors.map((item) => ({
            key: item.Key,
            code: item.Code,
            message: item.Message,
          })),
        );
        failedKeys.push(...batchFailedSet);
      }
      deletedCount += batch.length - batchFailedSet.size;
    } catch (error) {
      console.error("R2 batch delete failed", error);
      failedKeys.push(...batch);
    }
  }

  return { deletedCount, failedKeys };
}

export type VaultAllowedMimeType =
  | "application/pdf"
  | "image/jpeg"
  | "image/png"
  | "image/webp";

export function generateVaultPresignedPutUrl(
  key: string,
  contentType: VaultAllowedMimeType,
  expiresIn = 5 * 60,
) {
  return getSignedUrl(
    r2,
    new PutObjectCommand({
      Bucket: vaultBucketName(),
      Key: key,
      ContentType: contentType,
    }),
    { expiresIn },
  );
}

export async function putVaultObjectBuffer(
  key: string,
  body: Buffer | Uint8Array,
  contentType: VaultAllowedMimeType,
) {
  await r2.send(
    new PutObjectCommand({
      Bucket: vaultBucketName(),
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

export async function headVaultObject(key: string) {
  return r2.send(
    new HeadObjectCommand({
      Bucket: vaultBucketName(),
      Key: key,
    }),
  );
}

export async function getVaultObjectHeaderBytes(
  key: string,
  byteCount = 16,
): Promise<Uint8Array> {
  const object = await r2.send(
    new GetObjectCommand({
      Bucket: vaultBucketName(),
      Key: key,
      Range: `bytes=0-${Math.max(0, byteCount - 1)}`,
    }),
  );
  if (!object.Body) {
    throw new Error(`Vault R2 object "${key}" could not be read.`);
  }
  return await object.Body.transformToByteArray();
}

export async function getVaultObjectStream(key: string) {
  const object = await r2.send(
    new GetObjectCommand({
      Bucket: vaultBucketName(),
      Key: key,
    }),
  );
  if (!object.Body) {
    throw new Error(`Vault R2 object "${key}" could not be read.`);
  }
  return {
    stream: object.Body.transformToWebStream(),
    contentLength: object.ContentLength,
    contentType: object.ContentType,
  };
}

export function detectVaultMagicMimeType(
  bytes: Uint8Array,
): VaultAllowedMimeType | null {
  if (bytes.length >= 5) {
    // %PDF-
    if (
      bytes[0] === 0x25 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x44 &&
      bytes[3] === 0x46 &&
      bytes[4] === 0x2d
    ) {
      return "application/pdf";
    }
  }
  if (bytes.length >= 3) {
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return "image/jpeg";
    }
  }
  if (bytes.length >= 8) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    ) {
      return "image/png";
    }
  }
  if (bytes.length >= 12) {
    // WebP: RIFF....WEBP
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    ) {
      return "image/webp";
    }
  }
  return null;
}

export async function deleteVaultR2ObjectsInBatches(
  keys: (string | null | undefined)[],
): Promise<{ deletedCount: number; failedKeys: string[] }> {
  const uniqueKeys = [
    ...new Set(
      keys
        .filter((key): key is string => typeof key === "string")
        .map((key) => key.trim())
        .filter((key) => key.length > 0 && !key.includes("..")),
    ),
  ];
  if (uniqueKeys.length === 0) {
    return { deletedCount: 0, failedKeys: [] };
  }

  let deletedCount = 0;
  const failedKeys: string[] = [];

  for (let index = 0; index < uniqueKeys.length; index += 1000) {
    const batch = uniqueKeys.slice(index, index + 1000);
    try {
      const result = await r2.send(
        new DeleteObjectsCommand({
          Bucket: vaultBucketName(),
          Delete: {
            Objects: batch.map((Key) => ({ Key })),
            Quiet: false,
          },
        }),
      );
      const batchErrors = (result.Errors ?? []).filter(
        (item) => item.Code !== "NoSuchKey" && item.Code !== "NotFound",
      );
      const batchFailedSet = new Set(
        batchErrors
          .map((item) => item.Key)
          .filter((key): key is string => Boolean(key)),
      );
      if (batchErrors.length > 0) {
        console.error(
          "Partial Vault R2 batch delete errors",
          batchErrors.map((item) => ({
            key: item.Key,
            code: item.Code,
            message: item.Message,
          })),
        );
        failedKeys.push(...batchFailedSet);
      }
      deletedCount += batch.length - batchFailedSet.size;
    } catch (error) {
      console.error("Vault R2 batch delete failed", error);
      failedKeys.push(...batch);
    }
  }

  return { deletedCount, failedKeys };
}
