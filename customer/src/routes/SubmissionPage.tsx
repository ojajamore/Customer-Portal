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
import {
  buildSubmissionPayload,
  defaultValues,
  fieldRequired,
  fieldVisible,
  formDefinition,
  formFields,
  type FieldValue,
  type FormField,
  type FormValues,
  type SubmissionType,
} from '../lib/forms';
import NotFoundPage from './NotFoundPage';

function newRequestId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const isEmpty = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0);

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
  const definition = useMemo(
    () => (validType ? formDefinition(validType) : null),
    [validType],
  );
  const fields = useMemo(
    () => (validType ? formFields(validType) : []),
    [validType],
  );

  const {
    register: registerField,
    handleSubmit,
    watch,
    getValues,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ defaultValues: {} });

  const register = registerField as (
    name: string,
    options?: { validate?: (value: FieldValue | undefined) => true | string },
  ) => Record<string, unknown>;

  const srcParam = new URLSearchParams(location.search).get('src');
  const src = srcParam && contract.sourceTags.allowed.includes(srcParam) ? srcParam : '';

  useEffect(() => {
    if (!validType) return;
    let active = true;
    setDraftReady(false);

    const next: FormValues = {
      clientRequestId: draft?.values.clientRequestId || newRequestId(),
      website: '',
      ...defaultValues(validType),
      ...draft?.values,
    };
    next.website = '';
    next.type = validType;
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
  }, [validType, draft, reset]);

  useEffect(() => {
    if (!validType || !draftReady) return;
    void saveDraft(validType, getValues(), images);
  }, [validType, draftReady, images, getValues]);

  useEffect(() => {
    if (!validType || !draftReady) return;
    const subscription = watch((values) => {
      void saveDraft(validType, values as FormValues, images);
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

  if (!validType || !definition) return <NotFoundPage />;

  const current = watch();

  const onSubmit = handleSubmit(async (values) => {
    setFormError('');
    setImageError('');
    if (!turnstileToken) {
      setFormError('Please complete the security check before sending.');
      return;
    }

    const payload = buildSubmissionPayload(
      validType,
      String(values.clientRequestId ?? ''),
      src,
      values,
      categories,
    );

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
        if (cause.status !== 503) {
          setTurnstileToken('');
          setChallengeKey((key) => key + 1);
        }
      } else {
        setFormError('We could not send this right now. Your answers are still on this page.');
      }
    }
  });

  const validation = (field: FormField) => (value: FieldValue | undefined) => {
    const values = getValues();
    if (!fieldVisible(field, values)) return true;
    if (fieldRequired(field, values) && isEmpty(value)) return `${field.label} is required`;
    if (isEmpty(value)) return true;
    if (field.maxLength && typeof value === 'string' && value.length > field.maxLength) {
      return `Use at most ${field.maxLength} characters`;
    }
    if (field.options) {
      const selected = Array.isArray(value) ? value : [value];
      if (selected.some((item) => !field.options?.some((option) => option.value === item))) {
        return 'Choose an available option';
      }
    }
    if (field.kind === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value))) {
      return 'Enter a valid email address';
    }
    if (field.kind === 'url') {
      try {
        new URL(String(value));
      } catch {
        return 'Enter a valid URL starting with https://';
      }
    }
    if (field.kind === 'date') {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return 'Enter a valid date';
      if (field.noFuture && String(value) > new Date().toISOString().slice(0, 10)) {
        return 'Date cannot be in the future';
      }
    }
    if (field.kind === 'rating') {
      const rating = Number(value);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return 'Choose a rating';
    }
    return true;
  };

  const optionsFor = (field: FormField) =>
    field.name === 'category'
      ? categories.map((category) => ({ value: category.id, label: category.name }))
      : (field.options ?? []);

  const describedBy = (field: FormField) =>
    [
      field.maxLength ? `${field.name}-count` : '',
      errors[field.name] ? `${field.name}-error` : '',
    ]
      .filter(Boolean)
      .join(' ');

  const errorFor = (name: string) => (errors as Record<string, { message?: string }>)[name]?.message;

  const renderStars = (
    name: string,
    label: string,
    value: FieldValue | undefined,
    error?: string,
    required = true,
    hideLabel = false,
  ) => (
    <fieldset className={`field star-field${hideLabel ? ' nested-star-field' : ''}`} key={name}>
      {!hideLabel && <legend>{label}</legend>}
      <div className="stars" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => {
          const rating = Number(value);
          const selected = Number.isFinite(rating) && rating >= star;
          return (
            <span key={star}>
              <input
                className="visually-hidden"
                id={`${name}-${star}`}
                type="radio"
                value={star}
                {...register(name, { validate: validation({ name, kind: 'rating', label, required }) })}
              />
              <label
                className="star-option"
                htmlFor={`${name}-${star}`}
                aria-label={`${star} of 5`}
                data-selected={selected}
              >
                ★
              </label>
            </span>
          );
        })}
      </div>
      {error && <p className="field-error" id={`${name}-error`} role="alert">{error}</p>}
    </fieldset>
  );

  const renderField = (field: FormField) => {
    if (!fieldVisible(field, current) || field.kind === 'photo') return null;
    const required = fieldRequired(field, current);
    const value = current[field.name];
    const error = errorFor(field.name);
    const options = optionsFor(field);

    if (field.kind === 'rating') {
      return renderStars(
        field.name,
        `${field.label}${required ? ' *' : ''}`,
        value,
        error,
        required,
      );
    }

    if (field.kind === 'ratingGroup') {
      const group = (typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string>;
      return (
        <fieldset className="field rating-group-field" key={field.name}>
          <legend>{field.label}</legend>
          <div className="rating-group">
            {(field.items ?? []).map((item) => (
              <div className="rating-row" key={item.name}>
                <span>{item.label}</span>
                {renderStars(
                  `${field.name}.${item.name}`,
                  item.label,
                  group[item.name],
                  errorFor(`${field.name}.${item.name}`),
                  false,
                  true,
                )}
              </div>
            ))}
          </div>
        </fieldset>
      );
    }


    if (field.kind === 'radio' || field.kind === 'checkbox') {
      return (
        <fieldset className="field" key={field.name} aria-describedby={describedBy(field) || undefined}>
          <legend>{field.label}{required ? ' *' : ''}</legend>
          <div className="choice-list">
            {options.map((option) => (
              <label className="choice" key={option.value}>
                <input
                  type={field.kind === 'radio' ? 'radio' : 'checkbox'}
                  value={option.value}
                  {...register(field.name, { validate: validation(field) })}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          {error && <p className="field-error" id={`${field.name}-error`} role="alert">{error}</p>}
        </fieldset>
      );
    }

    if (field.kind === 'select' || field.kind === 'category') {
      return (
        <div className="field" key={field.name}>
          <label htmlFor={field.name}>{field.label}{required ? ' *' : ''}</label>
          <select
            id={field.name}
            aria-required={required}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy(field) || undefined}
            {...register(field.name, { validate: validation(field) })}
          >
            <option value="">Choose one</option>
            {options.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          {error && <p className="field-error" id={`${field.name}-error`} role="alert">{error}</p>}
        </div>
      );
    }

    const inputType =
      field.kind === 'email' ? 'email'
        : field.kind === 'url' ? 'url'
          : field.kind === 'date' ? 'date'
            : field.kind === 'phone' ? 'tel'
              : 'text';

    return (
      <div className="field" key={field.name}>
        <label htmlFor={field.name}>{field.label}{required ? ' *' : ''}</label>
        {field.kind === 'longText' ? (
          <textarea
            id={field.name}
            rows={4}
            placeholder={field.placeholder}
            maxLength={field.maxLength}
            aria-required={required}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy(field) || undefined}
            {...register(field.name, { validate: validation(field) })}
          />
        ) : (
          <input
            id={field.name}
            type={inputType}
            inputMode={field.kind === 'currency' ? 'decimal' : undefined}
            placeholder={field.placeholder}
            maxLength={field.maxLength}
            aria-required={required}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy(field) || undefined}
            {...register(field.name, { validate: validation(field) })}
          />
        )}
        {field.maxLength && (
          <p className="counter" id={`${field.name}-count`} aria-live="polite">
            {String(value ?? '').length}/{field.maxLength}
          </p>
        )}
        {error && <p className="field-error" id={`${field.name}-error`} role="alert">{error}</p>}
      </div>
    );
  };

  const photoField = fields.find((field) => field.kind === 'photo');

  return (
    <FormShell
      title={definition.title}
      description={definition.subtitle}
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

      {definition.sections.map((section) => (
        <section className="form-section" key={section.id}>
          <h2 className="section-title">{section.title ?? section.id.replaceAll('_', ' ')}</h2>
          <div className="fields">
            {section.fields.map(renderField)}
          </div>
        </section>
      ))}

      {photoField && (
        <ImagePicker
          label={photoField.label}
          value={images}
          onChange={setImages}
          error={imageError}
        />
      )}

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
        include personal contact details in your answers or photos.
      </p>
    </FormShell>
  );
}
