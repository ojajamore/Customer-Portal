import type { FormEventHandler, ReactNode } from 'react';
import { Link } from 'react-router-dom';

type Props = {
  title: string;
  description: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
  submitting: boolean;
  error?: string;
  children: ReactNode;
};

export default function FormShell({
  title,
  description,
  onSubmit,
  submitting,
  error,
  children,
}: Props) {
  return (
    <main className="page narrow form-page">
      <img className="brand-logo" src="/ojaja-logo.png" alt="OjajaMore" />
      <Link className="back" to="/">
        ← Back
      </Link>
      <header className="form-header">
        <h1>{title}</h1>
        <p>{description}</p>
      </header>

      <form onSubmit={onSubmit} noValidate>
        {children}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="button submit" type="submit" disabled={submitting}>
          {submitting ? 'Sending…' : 'Send feedback'}
        </button>
      </form>
    </main>
  );
}
