import { useEffect, useState } from 'react';
import { Image, message } from 'antd';
import { adminApiUrl, TOKEN_KEY } from '../lib/http';

export type SubmissionImage = {
  id: string;
  mimeType?: string;
  width?: number;
  height?: number;
};

type LoadedImage = SubmissionImage & { url: string };

export default function ImageViewer({ images }: { images: SubmissionImage[] }) {
  const [loaded, setLoaded] = useState<LoadedImage[]>([]);
  const imageIds = images.map((image) => image.id).join(',');

  useEffect(() => {
    const controller = new AbortController();
    const token = window.localStorage.getItem(TOKEN_KEY);
    let urls: string[] = [];

    Promise.all(
      images.map(async (image) => {
        const response = await fetch(
          adminApiUrl(`/api/manage/images/${encodeURIComponent(image.id)}/file`).toString(),
          {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            credentials: 'omit',
            signal: controller.signal,
          },
        );
        if (!response.ok) throw new Error(`Image ${image.id} could not be loaded`);
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        urls.push(url);
        return { ...image, url };
      }),
    )
      .then((result) => {
        if (!controller.signal.aborted) setLoaded(result);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          message.error(error instanceof Error ? error.message : 'Images could not be loaded');
        }
      });

    return () => {
      controller.abort();
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [imageIds]);

  if (!images.length) return <p className="muted">No images were submitted.</p>;

  return (
    <div className="image-strip">
      <Image.PreviewGroup>
        {loaded.map((image) => (
          <Image
            key={image.id}
            src={image.url}
            alt={`Submitted image ${image.id}`}
            width={88}
            height={88}
            className="image-thumb"
          />
        ))}
      </Image.PreviewGroup>
    </div>
  );
}
