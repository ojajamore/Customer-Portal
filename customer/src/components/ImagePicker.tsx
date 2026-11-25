import { useEffect, useRef, useState } from 'react';
import {
  canAddImage,
  imageAccept,
  imageWarning,
  maxImages,
  prepareImage,
} from '../lib/images';

type Props = {
  label?: string;
  value: File[];
  onChange: (files: File[]) => void;
  error?: string;
};

export default function ImagePicker({ label = 'Photos (optional)', value, onChange, error }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const [previews, setPreviews] = useState<{ url: string; name: string }[]>([]);

  useEffect(() => {
    const next = value.map((file) => ({ url: URL.createObjectURL(file), name: file.name }));
    setPreviews(next);
    return () => next.forEach((preview) => URL.revokeObjectURL(preview.url));
  }, [value]);

  async function handleFiles(files: FileList | null) {
    if (!files?.length) return;
    setMessage('');

    if (!canAddImage(value.length + files.length)) {
      setMessage(`You can add up to ${maxImages} photos only.`);
      if (inputRef.current) inputRef.current.value = '';
      return;
    }

    try {
      const prepared = await Promise.all(Array.from(files).map(prepareImage));
      onChange([...value, ...prepared]);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'That photo could not be added.');
    }
    if (inputRef.current) inputRef.current.value = '';
  }

  return (
    <fieldset className="field image-field">
      <legend id="images-legend">{label}</legend>
      <p className="hint">{imageWarning}</p>
      <input
        ref={inputRef}
        id="images"
        name="images"
        type="file"
        aria-labelledby="images-legend"
        accept={imageAccept}
        multiple
        onChange={(event) => void handleFiles(event.target.files)}
      />
      {(message || error) && (
        <p className="field-error" role="alert">
          {message || error}
        </p>
      )}
      {previews.length > 0 && (
        <ul className="thumbnails">
          {previews.map((preview, index) => (
            <li key={preview.url}>
              <img src={preview.url} alt={`Selected photo ${index + 1}`} />
              <button
                type="button"
                className="remove-photo"
                onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
