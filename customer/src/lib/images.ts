import { contract } from './contract';

const limits = contract.limits.images;

export const maxImages = limits.max;

function readableBytes(bytes: number): string {
  return `${Math.round(bytes / 1024 / 1024)} MB`;
}

export const imageAccept = limits.acceptedInputMimeTypes.join(',');

export const imageWarning =
  'Please do not include people, faces, receipts or personal documents in photos.';

export function canAddImage(count: number): boolean {
  return count <= limits.max;
}

export async function prepareImage(file: File): Promise<File> {
  if (!limits.acceptedInputMimeTypes.includes(file.type)) {
    throw new Error(`Use a ${limits.acceptedInputMimeTypes
      .map((type) => type.replace('image/', ''))
      .join(', ')} photo.`);
  }
  if (file.size > limits.maxBytesEach) {
    throw new Error(`Each photo must be under ${readableBytes(limits.maxBytesEach)}.`);
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('This photo could not be opened. Try a JPEG or PNG.');
  }

  const targetEdge = Math.min(1600, limits.maxEdgePixels);
  const scale = Math.min(1, targetEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));

  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    throw new Error('This device could not prepare the photo.');
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, limits.outputMimeType, limits.quality / 100),
  );
  let extension = 'webp';

  if (!blob || blob.type !== limits.outputMimeType) {
    blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', limits.quality / 100),
    );
    extension = 'jpg';
  }

  if (!blob) {
    throw new Error('This device could not prepare the photo.');
  }

  return new File([blob], `photo-${Date.now()}.${extension}`, { type: blob.type });
}
