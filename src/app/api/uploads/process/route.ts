import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import exifr from "exifr";
import { NextResponse } from "next/server";
import sharp from "sharp";
import { BUILDER_PHOTO_COLUMNS } from "@/lib/data/chapters";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import {
  MAX_FILE_SIZE_BYTES,
  MAX_PHOTOS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
  formatBytes,
} from "@/lib/quotas";
import { deleteR2Objects, generateMediaUrl, r2 } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

const SHARP_INPUT_LIMIT_OPTIONS = { limitInputPixels: 100_000_000 };

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }
  if (!isProcessInput(input)) {
    return NextResponse.json({ error: "Invalid processing request." }, { status: 400 });
  }
  if (!isSafeOriginalKey(input.targetChapterId, input.originalKey)) {
    return NextResponse.json({ error: "Invalid original object key." }, { status: 400 });
  }

  const { data: chapter } = await supabase
    .from("chapters")
    .select("id")
    .eq("id", input.targetChapterId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found." }, { status: 403 });
  }

  let derivativeKeys: string[] = [];
  try {
    const bucket = requiredEnvironmentVariable("R2_BUCKET_NAME");
    const head = await r2.send(
      new HeadObjectCommand({ Bucket: bucket, Key: input.originalKey }),
    );
    const originalSize = Number(head.ContentLength ?? 0);
    if (!originalSize || originalSize > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "The uploaded original is missing or exceeds 25 MB." },
        { status: 413 },
      );
    }
    const [{ totalStorageBytes }, { count: photoCount, error: photoCountError }] =
      await Promise.all([
        getUserQuotaUsage(supabase),
        supabase
          .from("photos")
          .select("id", { count: "exact", head: true })
          .eq("chapter_id", chapter.id),
      ]);
    if (photoCountError) {
      throw new Error(`Unable to check photo limit: ${photoCountError.message}`);
    }
    if ((photoCount ?? 0) >= MAX_PHOTOS_PER_CHAPTER) {
      await deleteR2Objects([input.originalKey]);
      return NextResponse.json(
        {
          error: `This chapter has reached its ${MAX_PHOTOS_PER_CHAPTER}-photo limit.`,
        },
        { status: 403 },
      );
    }
    if (totalStorageBytes + originalSize > MAX_STORAGE_BYTES_PER_USER) {
      await deleteR2Objects([input.originalKey]);
      return NextResponse.json(
        {
          error: `Your account has reached the Friends Beta ${formatBytes(MAX_STORAGE_BYTES_PER_USER)} storage limit.`,
        },
        { status: 403 },
      );
    }

    const original = await r2.send(
      new GetObjectCommand({ Bucket: bucket, Key: input.originalKey }),
    );
    if (!original.Body) {
      return NextResponse.json({ error: "Uploaded original could not be read." }, { status: 422 });
    }

    const originalBuffer = Buffer.from(await original.Body.transformToByteArray());
    if (originalBuffer.byteLength > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { error: "The uploaded original exceeds 25 MB." },
        { status: 413 },
      );
    }

    const exif = await exifr.parse(originalBuffer, {
      ifd0: { pick: ["Make", "Model"] },
      exif: {
        pick: [
          "LensModel",
          "FNumber",
          "ExposureTime",
          "ISO",
          "ISOSpeedRatings",
          "DateTimeOriginal",
          "CreateDate",
          "ModifyDate",
        ],
      },
      gps: true,
      makerNote: false,
      userComment: false,
      xmp: false,
      icc: false,
      iptc: false,
    });
    const safeExif = readSafeExif(exif);

    const normalized = await sharp(originalBuffer, SHARP_INPUT_LIMIT_OPTIONS)
      .rotate()
      .toBuffer({ resolveWithObject: true });
    const exactWidth = normalized.info.width;
    const exactHeight = normalized.info.height;
    const orientation = exactHeight > exactWidth ? "portrait" : "landscape";
    const aspectRatio = `${reduceDimension(exactWidth, exactHeight)}`;
    const imageId = input.originalKey.split("/").at(-1)!.split(".")[0];
    const thumbKey = `chapters/${input.targetChapterId}/thumbs/${imageId}.webp`;
    const displayKey = `chapters/${input.targetChapterId}/display/${imageId}.webp`;
    derivativeKeys = [thumbKey, displayKey];

    const [thumb, display] = await Promise.all([
      sharp(normalized.data, SHARP_INPUT_LIMIT_OPTIONS)
        .resize({ width: 400, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer(),
      sharp(normalized.data, SHARP_INPUT_LIMIT_OPTIONS)
        .resize({ width: 2560, withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer(),
    ]);

    await Promise.all([
      r2.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: thumbKey,
          Body: thumb,
          ContentType: "image/webp",
        }),
      ),
      r2.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: displayKey,
          Body: display,
          ContentType: "image/webp",
        }),
      ),
    ]);

    const { data: lastPhoto, error: sortError } = await supabase
      .from("photos")
      .select("sort_order")
      .eq("chapter_id", input.targetChapterId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (sortError) throw new Error(`Unable to determine photo order: ${sortError.message}`);
    const sortOrder = (lastPhoto?.sort_order ?? -1) + 1;
    const [thumbUrl, displayUrl] = await Promise.all([
      generateMediaUrl(thumbKey),
      generateMediaUrl(displayKey),
    ]);

    const { data: photo, error } = await supabase
      .from("photos")
      .insert({
        chapter_id: input.targetChapterId,
        src: displayKey,
        original_key: input.originalKey,
        display_key: displayKey,
        thumb_key: thumbKey,
        file_size_bytes: originalBuffer.byteLength,
        file_hash: input.fileHash ?? null,
        original_filename: input.originalFilename ?? null,
        aspect_ratio: aspectRatio,
        orientation,
        camera: safeExif.camera,
        lens: safeExif.lens,
        aperture: safeExif.aperture,
        shutter_speed: safeExif.shutterSpeed,
        iso: safeExif.iso,
        gps_latitude: safeExif.gpsLatitude,
        gps_longitude: safeExif.gpsLongitude,
        taken_at: safeExif.takenAt,
        sort_order: sortOrder,
      })
      .select(BUILDER_PHOTO_COLUMNS)
      .single();

    if (error) throw new Error(`Unable to save photo: ${error.message}`);
    return NextResponse.json({
      photo: { ...photo, thumbUrl, displayUrl },
      takenAt: safeExif.takenAt,
      fallbackTakenAt: input.fallbackTakenAt ?? null,
      fileHash: photo.file_hash,
      originalFilename: photo.original_filename,
    });
  } catch (error) {
    console.error("Photo processing failed", error);
    if (derivativeKeys.length > 0) {
      try {
        await deleteR2Objects(derivativeKeys);
      } catch (cleanupError) {
        console.error("Derivative cleanup failed", cleanupError);
      }
    }
    return NextResponse.json({ error: "Photo processing failed." }, { status: 500 });
  }
}

function isProcessInput(
  input: unknown,
): input is {
  targetChapterId: string;
  originalKey: string;
  fallbackTakenAt?: string;
  fileHash?: string | null;
  originalFilename?: string;
} {
  if (!input || typeof input !== "object") return false;
  const value = input as Record<string, unknown>;
  return (
    typeof value.targetChapterId === "string" &&
    typeof value.originalKey === "string" &&
    (value.fallbackTakenAt === undefined ||
      typeof value.fallbackTakenAt === "string") &&
    (value.fileHash === undefined ||
      value.fileHash === null ||
      (typeof value.fileHash === "string" &&
        /^[0-9a-f]{64}$/i.test(value.fileHash))) &&
    (value.originalFilename === undefined ||
      (typeof value.originalFilename === "string" &&
        value.originalFilename.length > 0 &&
        value.originalFilename.length <= 255))
  );
}

function isSafeOriginalKey(chapterId: string, key: string) {
  const prefix = `chapters/${chapterId}/originals/`;
  const filename = key.startsWith(prefix) ? key.slice(prefix.length) : "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(filename);
}

function readSafeExif(exif: unknown) {
  const tags =
    exif && typeof exif === "object"
      ? (exif as Record<string, unknown>)
      : {};
  const make = safeText(tags.Make);
  const model = safeText(tags.Model);
  const isoValue = Array.isArray(tags.ISO)
    ? tags.ISO[0]
    : Array.isArray(tags.ISOSpeedRatings)
      ? tags.ISOSpeedRatings[0]
      : tags.ISO ?? tags.ISOSpeedRatings;
  const isoNumber = Number(isoValue);
  const apertureNumber = Number(tags.FNumber);
  const shutterSpeed = formatShutterSpeed(tags.ExposureTime);
  const gps = readSafeGps(tags.latitude, tags.longitude);
  const takenAt = toIsoDate(
    tags.DateTimeOriginal ?? tags.CreateDate ?? tags.ModifyDate,
  );

  return {
    camera: [make, model]
      .filter((value, index, values) => value && values.indexOf(value) === index)
      .join(" ") || null,
    lens: safeText(tags.LensModel),
    aperture: Number.isFinite(apertureNumber) ? `f/${apertureNumber}` : null,
    shutterSpeed,
    iso: Number.isSafeInteger(isoNumber) && isoNumber > 0 ? isoNumber : null,
    gpsLatitude: gps.latitude,
    gpsLongitude: gps.longitude,
    takenAt,
  };
}

function formatShutterSpeed(value: unknown) {
  const exposure = Number(value);
  if (!Number.isFinite(exposure) || exposure <= 0 || exposure > 3600) {
    return null;
  }
  if (exposure < 1) {
    const reciprocal = Math.round(1 / exposure);
    if (reciprocal >= 2) return `1/${reciprocal}s`;
    return `${Number(exposure.toFixed(1))}s`;
  }
  return `${Number(exposure.toFixed(1))}s`;
}

function readSafeGps(rawLat: unknown, rawLon: unknown) {
  const lat = typeof rawLat === "number" ? rawLat : Number(rawLat);
  const lon = typeof rawLon === "number" ? rawLon : Number(rawLon);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180 ||
    (lat === 0 && lon === 0)
  ) {
    return { latitude: null, longitude: null };
  }
  return {
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lon.toFixed(6)),
  };
}

function toIsoDate(value: unknown) {
  const date =
    value instanceof Date
      ? value
      : typeof value === "string" || typeof value === "number"
        ? new Date(value)
        : null;
  return date && Number.isFinite(date.valueOf()) ? date.toISOString() : null;
}

function safeText(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = String(value).trim();
  return text ? text.slice(0, 120) : null;
}

function reduceDimension(width: number, height: number) {
  const greatestCommonDivisor = (a: number, b: number): number =>
    b === 0 ? a : greatestCommonDivisor(b, a % b);
  const divisor = greatestCommonDivisor(width, height);
  return `${width / divisor} / ${height / divisor}`;
}

function requiredEnvironmentVariable(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured.`);
  return value;
}
