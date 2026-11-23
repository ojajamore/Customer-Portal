import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import FormShell from '../components/FormShell';
import ImagePicker from '../components/ImagePicker';
import Turnstile from '../components/Turnstile';
import { submitSubmission, SubmissionApiError } from '../lib/api';
import { useCategories } from '../lib/categories';
import { contract, isSubmissionType } from '../lib/contract';
import { clearDraft, draftFiles, readDraft, saveDraft } from '../lib/draft';
import { allowedFields, fieldSpecs, registerOptions } from '../lib/rules';
import NotFoundPage from './NotFoundPage';

const TITLES = {
  missing_product: 'Something is missing',
  product_suggestion: 'Suggest a product',
  product_feedback: 'Rate a product',
  shopping_experience: 'Your visit',
};

function newRequestId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function optionLabel(value: string): string {
  const spaced = value.replaceAll('_', ' ');
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

export default function SubmissionPage() {
  const { type } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { categories, fromCache } = useCategories();
  const [images, setImages] = useState<File[]>([]);
  const [imageError, setImageError] = useState('');
  const [formError, setFormError] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [challengeKey, setChallengeKey] = useState(0);
  const [draftReady, setDraftReady] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const abortRef = useRef<AbortController | null>(null);

  const validType = isSubmissionType(type) ? type : null;
  const draft = useMemo(() => (validType ? readDraft(validType) : null), [validType]);
  const specs = useMemo(
    () => (validType ? fieldSpecs(validType) : []),
    [validType],
  );

  const {
    register,
    handleSubmit,
    watch,
    getValues,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Record<string, string>>({
    defaultValues: {
      clientRequestId: draft?.values.clientRequestId || newRequestId(),
      type: validType ?? '',
      website: '',
      ...draft?.values,
    },
  });

  const srcParam = new URLSearchParams(location.search).get('src');
  const src =
    srcParam && contract.sourceTags.allowed.includes(srcParam) ? srcParam : '';

  useEffect(() => {
    if (!validType) return;
    let active = true;
    setDraftReady(false);

    const current = getValues();
    const allowed = allowedFields(validType);
    const next: Record<string, string> = {};
    allowed.forEach((name) => {
      next[name] = draft?.values[name] ?? current[name] ?? '';
    });
    next.clientRequestId = next.clientRequestId || newRequestId();
    next.type = validType;
    next.website = '';
    next.src = src;
    reset(next);

    void draftFiles(draft).then((files) => {
      if (!active) return;
      setImages(files);
      setDraftReady(true);
    });

    setTurnstileToken('');
    setImageError('');
    setFormError('');
    return () => {
      active = false;
    };
  }, [validType, src, draft, getValues, reset]);

  useEffect(() => {
    if (!validType || !draftReady) return;
    void saveDraft(validType, getValues(), images);
  }, [validType, draftReady, images, getValues]);

  useEffect(() => {
    if (!validType || !draftReady) return;
    const subscription = watch((values) => {
      void saveDraft(validType, values as Record<string, string>, images);
    });
    return () => subscription.unsubscribe();
  }, [validType, draftReady, images, watch]);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  if (!validType) return <NotFoundPage />;

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    setImageError('');
    if (!turnstileToken) {
      setFormError('Please complete the security check before sending.');
      return;
    }

    const payload: Record<string, string> = {
      type: validType,
      clientRequestId: values.clientRequestId,
      website: values.website ?? '',
    };
    if (src) payload.src = src;
    specs.forEach((spec) => {
      const value = (values[spec.name] ?? '').trim();
      if (value) payload[spec.name] = value;
    });

    abortRef.current = new AbortController();
    try {
      const result = await submitSubmission(
        payload,
        images,
        turnstileToken,
        abortRef.current.signal,
      );
      clearDraft(validType);
      navigate('/confirmation', {
        replace: true,
        state: { reference: result.reference, createdAt: result.createdAt },
      });
    } catch (cause) {
      if (cause instanceof SubmissionApiError) {
        setFormError(cause.message);
        if (cause.status === 403) {
          setTurnstileToken('');
          setChallengeKey((key) => key + 1);
        }
      } else {
        setFormError('We could not send this right now. Your answers are still on this page.');
      }
    }
  });

  function renderField(name: string) {
    const spec = specs.find((item) => item.name === name);
    if (!spec) return null;

    const error = errors[spec.name]?.message;
    const value = watch(spec.name) ?? '';
    const describedBy = [
      spec.maxLength ? `${spec.name}-count` : '',
      error ? `${spec.name}-error` : '',
    ]
      .filter(Boolean)
      .join(' ');
    const options =
      spec.name === 'category'
        ? categories.map((category) => ({ value: category.id, label: category.name }))
        : spec.options?.map((option) => ({ value: option, label: optionLabel(option) }));

    return (
      <div className="field" key={spec.name}>
        <label htmlFor={spec.name}>
          {spec.label}
          {spec.required && <span className="visually-hidden"> (required)</span>}
          <span aria-hidden="true"> *</span>
        </label>

        {spec.kind === 'textarea' ? (
          <textarea
            id={spec.name}
            rows={4}
            aria-required={spec.required}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy || undefined}
            {...register(spec.name, registerOptions(spec))}
          />
        ) : options ? (
          <select
            id={spec.name}
            aria-required={spec.required}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy || undefined}
            {...register(spec.name, registerOptions(spec))}
          >
            <option value="">Choose one</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={spec.name}
            type="text"
            aria-required={spec.required}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy || undefined}
            {...register(spec.name, registerOptions(spec))}
          />
        )}

        {spec.maxLength && (
          <p className="counter" id={`${spec.name}-count`} aria-live="polite">
            {value.length}/{spec.maxLength}
          </p>
        )}
        {error && (
          <p className="field-error" id={`${spec.name}-error`} role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <FormShell
      title={TITLES[validType]}
      description="Fields marked * are required. You can add up to three photos."
      onSubmit={onSubmit}
      submitting={isSubmitting}
      error={formError}
    >
      <input type="hidden" {...register('clientRequestId')} />
      <div className="honeypot" aria-hidden="true">
        <label htmlFor="website">Website</label>
        <input id="website" type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
      </div>

      {!online && (
        <p className="offline" role="status">
          You are offline. Your answers and photos are saved on this device.
        </p>
      )}
      {fromCache && <p className="hint">Categories are shown from your last visit.</p>}
      <div className="fields">
        {specs.filter((spec) => spec.required).map((spec) => renderField(spec.name))}
      </div>
      <div className="fields optional">
        <h2>Optional details</h2>
        {specs.filter((spec) => !spec.required).map((spec) => renderField(spec.name))}
      </div>

      <ImagePicker value={images} onChange={setImages} error={imageError} />

      <Turnstile
        token={turnstileToken}
        onToken={setTurnstileToken}
        onExpired={() => {
          setTurnstileToken('');
          setFormError('Verification expired. Wait for the security check to finish.');
        }}
        onError={() => {
          setTurnstileToken('');
          setFormError('Verification failed. Please try again.');
        }}
        challengeKey={challengeKey}
      />

      <p className="consent">
        By sending this, you agree to our <Link to="/privacy">privacy notice</Link>. Please do not
        include personal information.
      </p>
    </FormShell>
  );
}
