import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';

import { getContract } from './contract';
import { ApiError } from './errors';

export type ProcessedImage = {
  storagePath: string;
  absolutePath: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  sha256: string;
};

const privateDir = (): string =>
  process.env.PRIVATE_UPLOAD_DIR || path.join(process.cwd(), 'private-uploads');

export const sniffMimeType = async (buffer: Buffer): Promise<string> => {
  const detected = await fileTypeFromBuffer(buffer);
  const mime = detected?.mime ?? '';
  if (!getContract().limits.images.acceptedInputMimeTypes.includes(mime)) {
    throw new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'Unsupported or invalid image');
  }
  return mime;
};

export const storagePathFor = (now: Date = new Date()): string => {
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}/${month}/${randomUUID()}.webp`;
};

const writeAtomic = async (target: string, data: Buffer): Promise<void> => {
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data);
    await rename(temporary, target);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
};

export const incomingBytes = (files: any[] = []): number =>
  files.reduce((sum, file) => sum + (Number(file.size) || 0), 0);

export const processImages = async (files: any[] = []): Promise<ProcessedImage[]> => {
  const contract = getContract().limits;
  if (files.length > contract.images.max) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Too many submission images');
  }
  const received = incomingBytes(files);
  if (received > contract.request.maxBytes) {
    throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Submission payload is too large');
  }

  const written: ProcessedImage[] = [];
  try {
    for (const file of files) {
      const buffer: Buffer = file.buffer ?? (await readFile(file.filepath));
      if (buffer.length > contract.images.maxBytesEach) {
        throw new ApiError(413, 'IMAGE_TOO_LARGE', 'Image is too large');
      }
      await sniffMimeType(buffer);

      const options = {
        failOn: 'error' as const,
        limitInputPixels: contract.images.maxEdgePixels ** 2,
      };
      let metadata;
      try {
        metadata = await sharp(buffer, options).metadata();
      } catch {
        throw new ApiError(413, 'IMAGE_TOO_LARGE', 'Image dimensions exceed the limit');
      }
      if ((metadata.pages ?? 1) > 1) {
        throw new ApiError(415, 'UNSUPPORTED_IMAGE_TYPE', 'Animated images are not supported');
      }
      if (
        (metadata.width ?? 0) > contract.images.maxEdgePixels ||
        (metadata.height ?? 0) > contract.images.maxEdgePixels
      ) {
        throw new ApiError(413, 'IMAGE_TOO_LARGE', 'Image dimensions exceed the limit');
      }

      const encoded = await sharp(buffer, options)
        .rotate()
        .webp({ quality: contract.images.quality })
        .toBuffer({ resolveWithObject: true });
      const storagePath = storagePathFor();
      const absolutePath = path.join(privateDir(), storagePath);
      await writeAtomic(absolutePath, encoded.data);
      written.push({
        storagePath,
        absolutePath,
        mimeType: contract.images.outputMimeType,
        sizeBytes: encoded.data.length,
        width: encoded.info.width,
        height: encoded.info.height,
        sha256: createHash('sha256').update(encoded.data).digest('hex'),
      });
    }
    return written;
  } catch (error) {
    await cleanupImages(written);
    throw error;
  }
};

export const cleanupImages = async (images: ProcessedImage[]): Promise<void> => {
  await Promise.all(images.map((image) => unlink(image.absolutePath).catch(() => undefined)));
};

export const readStoredImage = (storagePath: string): Promise<Buffer> =>
  readFile(path.join(privateDir(), storagePath));

export const deleteStoredImage = (storagePath: string): Promise<void> =>
  unlink(path.join(privateDir(), storagePath)).catch(() => undefined);

export const imageHeaders = (mimeType: string): Record<string, string> => ({
  'Content-Type': mimeType,
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'private, no-store',
});

export const imageRecord = (image: ProcessedImage, submissionId: string) => ({
  submission: submissionId,
  storagePath: image.storagePath,
  mimeType: image.mimeType,
  sizeBytes: image.sizeBytes,
  width: image.width,
  height: image.height,
  sha256: image.sha256,
});

export default {
  deleteStoredImage,
  imageHeaders,
  imageRecord,
  incomingBytes,
  processImages,
  cleanupImages,
  readStoredImage,
  sniffMimeType,
  storagePathFor,
};
