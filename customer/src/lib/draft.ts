import type { FormValues } from './forms';

const PREFIX = 'yvos.draft.v2.';

export type StoredDraft = {
  values: FormValues;
  images: string[];
};

export function readDraft(type: string): StoredDraft | null {
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${type}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const value = parsed as Partial<StoredDraft>;
    const values = value.values && typeof value.values === 'object' ? value.values : {};
    const images = Array.isArray(value.images) ? value.images.filter((item) => typeof item === 'string') : [];
    return { values, images };
  } catch {
    return null;
  }
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function dataUrlToFile(dataUrl: string, index: number): File {
  const [header, body] = dataUrl.split(',', 2);
  const mime = header.match(/data:([^;]+)/)?.[1] ?? 'image/webp';
  const binary = atob(body ?? '');
  const bytes = new Uint8Array(binary.length);
  for (let offset = 0; offset < binary.length; offset += 1) {
    bytes[offset] = binary.charCodeAt(offset);
  }
  return new File([bytes], `draft-${index}.webp`, { type: mime });
}

export async function saveDraft(type: string, values: FormValues, files: File[]): Promise<void> {
  try {
    const images = await Promise.all(files.map(fileToDataUrl));
    window.localStorage.setItem(`${PREFIX}${type}`, JSON.stringify({ values, images }));
  } catch {
    return;
  }
}

export async function draftFiles(draft: StoredDraft | null): Promise<File[]> {
  if (!draft) return [];
  return draft.images.map(dataUrlToFile);
}

export function clearDraft(type: string): void {
  try {
    window.localStorage.removeItem(`${PREFIX}${type}`);
  } catch {
    return;
  }
}
