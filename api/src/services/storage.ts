import crypto from "node:crypto";
import { Readable } from "node:stream";
import mongoose from "mongoose";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { config } from "../config.js";
import { logger } from "../lib/logger.js";

export type StorageDriver = "s3" | "gridfs";

let s3: S3Client | null = null;
function client() {
  if (!s3) {
    s3 = new S3Client({
      region: config.storage.region,
      endpoint: config.storage.endpoint || undefined,
      forcePathStyle: config.storage.forcePathStyle,
      credentials: {
        accessKeyId: config.storage.accessKeyId,
        secretAccessKey: config.storage.secretAccessKey,
      },
    });
  }
  return s3;
}

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: "uploads" });

export const activeDriver = (): StorageDriver => (config.storage.enabled ? "s3" : "gridfs");

export function keyFor(userId: string, originalName: string) {
  const ext = originalName.includes(".") ? originalName.slice(originalName.lastIndexOf(".")) : "";
  return `u/${userId}/${Date.now()}-${crypto.randomBytes(8).toString("hex")}${ext.toLowerCase()}`;
}

/** Stores the bytes and returns the driver that accepted them. */
export async function put(
  key: string,
  body: Buffer,
  contentType: string,
): Promise<StorageDriver> {
  if (config.storage.enabled) {
    await client().send(
      new PutObjectCommand({
        Bucket: config.storage.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
      }),
    );
    return "s3";
  }
  await new Promise<void>((resolve, reject) => {
    const stream = bucket().openUploadStream(key, { metadata: { contentType } });
    stream.on("error", reject);
    stream.on("finish", () => resolve());
    stream.end(body);
  });
  logger.debug({ key }, "stored upload in GridFS (no S3 credentials configured)");
  return "gridfs";
}

export async function getStream(
  key: string,
  driver: StorageDriver,
): Promise<Readable> {
  if (driver === "s3") {
    const out = await client().send(
      new GetObjectCommand({ Bucket: config.storage.bucket, Key: key }),
    );
    return out.Body as Readable;
  }
  return bucket().openDownloadStreamByName(key);
}

export async function getBuffer(key: string, driver: StorageDriver): Promise<Buffer> {
  const stream = await getStream(key, driver);
  const parts: Buffer[] = [];
  for await (const chunk of stream) parts.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(parts);
}

export async function remove(key: string, driver: StorageDriver) {
  try {
    if (driver === "s3") {
      await client().send(new DeleteObjectCommand({ Bucket: config.storage.bucket, Key: key }));
      return;
    }
    const files = await bucket().find({ filename: key }).toArray();
    await Promise.all(files.map((f) => bucket().delete(f._id)));
  } catch (err) {
    // A missing object must not block deleting the database row.
    logger.warn({ err, key }, "could not delete stored file");
  }
}

/**
 * A time-limited direct download link. Only S3/R2 can issue one; GridFS
 * downloads are streamed through the API instead (`null` signals that).
 */
export async function signedUrl(
  key: string,
  filename: string,
  driver: StorageDriver,
): Promise<string | null> {
  if (driver !== "s3") return null;
  return getSignedUrl(
    client(),
    new GetObjectCommand({
      Bucket: config.storage.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${filename.replace(/"/g, "")}"`,
    }),
    { expiresIn: 300 },
  );
}
