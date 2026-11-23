import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

import sharp from 'sharp';

import { getContract } from '../dist/src/services/contract.js';
import {
  imageHeaders,
  incomingBytes,
  processImages,
  sniffMimeType,
  storagePathFor,
} from '../dist/src/services/images.js';

const directory = await mkdtemp(path.join(os.tmpdir(), 'yvos-images-'));
process.env.PRIVATE_UPLOAD_DIR = directory;
after(async () => {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      await rm(directory, { recursive: true, force: true });
      return;
    } catch (error) {
      if (error?.code !== 'EBUSY') throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
});

const png = (width = 4, height = 4) =>
  sharp({
    create: { width, height, channels: 3, background: '#ffffff' },
  })
    .png()
    .toBuffer();

test('sniffing rejects a renamed non-image', async () => {
  await assert.rejects(
    sniffMimeType(Buffer.from('not an image')),
    (error) => error.status === 415 && error.code === 'UNSUPPORTED_IMAGE_TYPE',
  );
});

test('oversized dimensions are rejected before re-encode', async () => {
  const input = await png(getContract().limits.images.maxEdgePixels + 1, 1);

  await assert.rejects(
    processImages([{ buffer: input, size: input.length }]),
    (error) => error.status === 413,
  );
});

test('images are re-encoded as webp without metadata', async () => {
  const input = await png();

  const [image] = await processImages([{ buffer: input, size: input.length }]);
  assert.equal(image.mimeType, 'image/webp');
  assert.match(image.storagePath, /^\d{4}\/\d{2}\/[0-9a-f-]+\.webp$/);
  const metadata = await sharp(image.absolutePath).metadata();
  assert.equal(metadata.exif, undefined);
});

test('storage paths never expose original filenames', () => {
  assert.match(storagePathFor(new Date('2026-11-22T00:00:00Z')), /^2026\/11\/[0-9a-f-]+\.webp$/);
});

test('stream headers are private and explicit', () => {
  assert.deepEqual(imageHeaders('image/webp'), {
    'Content-Type': 'image/webp',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  });
});

test('GPS EXIF is removed from a phone-style JPEG', async () => {
  const input = await sharp({
    create: { width: 8, height: 8, channels: 3, background: '#336699' },
  })
    .withMetadata({
      exif: {
        IFD0: { Copyright: 'GPS-TEST' },
        GPS: { GPSLatitudeRef: 'N', GPSLongitudeRef: 'W' },
      },
    })
    .jpeg()
    .toBuffer();
  assert.match((await sharp(input).metadata()).exif?.toString('latin1') ?? '', /GPS-TEST|GPS/);

  const [image] = await processImages([{ buffer: input, size: input.length }]);
  const metadata = await sharp(image.absolutePath).metadata();
  assert.equal(metadata.exif, undefined);
  const bytes = await readFile(image.absolutePath);
  assert.equal(bytes.includes(Buffer.from('GPS-TEST')), false);
});

test('client MIME and filename are ignored', async () => {
  const input = await png();
  const [image] = await processImages([
    {
      buffer: input,
      size: input.length,
      mimetype: 'text/plain',
      originalFilename: 'evil.exe',
    },
  ]);
  assert.equal(image.mimeType, 'image/webp');
  assert.match(image.storagePath, /\.webp$/);
  const bytes = await readFile(image.absolutePath);
  assert.equal(bytes.includes(Buffer.from('evil.exe')), false);
});

test('polyglot trailing bytes are not served back', async () => {
  const jpeg = await sharp({
    create: { width: 4, height: 4, channels: 3, background: '#ffffff' },
  })
    .jpeg()
    .toBuffer();
  const input = Buffer.concat([jpeg, Buffer.from('\n<?php echo "x"; ?>')]);

  const [image] = await processImages([{ buffer: input, size: input.length }]);
  const bytes = await readFile(image.absolutePath);
  assert.equal(bytes.includes(Buffer.from('<?php')), false);
});

test('too many files and oversized byte counts are rejected', async () => {
  const input = await png();
  await assert.rejects(
    processImages(Array.from({ length: 4 }, () => ({ buffer: input, size: input.length }))),
    (error) => error.code === 'PAYLOAD_TOO_LARGE',
  );
  const max = getContract().limits.images.maxBytesEach;
  await assert.rejects(
    processImages([{ buffer: Buffer.alloc(max + 1), size: max + 1 }]),
    (error) => error.code === 'IMAGE_TOO_LARGE',
  );
  assert.equal(incomingBytes([{ size: 100 }, { size: 50 }]), 150);
});

test('a later failure leaves no orphan file behind', async () => {
  const before = (await readdir(directory)).sort();
  const input = await png();
  await assert.rejects(
    processImages([
      { buffer: input, size: input.length },
      { buffer: Buffer.from('not an image'), size: 12 },
    ]),
    (error) => error.status === 415,
  );
  assert.deepEqual((await readdir(directory)).sort(), before);
});
