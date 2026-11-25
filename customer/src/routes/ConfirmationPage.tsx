import { Link, useLocation } from 'react-router-dom';

type ConfirmationState = { reference?: string; createdAt?: string };

export default function ConfirmationPage() {
  const { state } = useLocation();
  const reference = (state as ConfirmationState | null)?.reference;

  return (
    <main className="page narrow confirmation">
      <div className="success-mark" aria-hidden="true" />
      <h1>Thank you.</h1>
      <p>Thanks! Your feedback helps us make OjajaMore better. Keep the reference below in case you need it.</p>
      <p className="reference" aria-live="polite">
        Reference: <strong>{reference ?? 'Available in your submission receipt'}</strong>
      </p>
      <Link className="button" to="/">
        Done
      </Link>
    </main>
  );
}
