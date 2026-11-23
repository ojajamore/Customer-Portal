import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <main className="page narrow">
      <h1>That page is not here.</h1>
      <p>The link may be old. You can start again from the first page.</p>
      <Link className="button" to="/">
        Start again
      </Link>
    </main>
  );
}
