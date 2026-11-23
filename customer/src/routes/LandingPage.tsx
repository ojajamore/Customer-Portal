import { Link } from 'react-router-dom';
import { submissionTypes, type SubmissionType } from '../lib/contract';

const COPY: Record<SubmissionType, { title: string; description: string }> = {
  missing_product: {
    title: 'Something is missing',
    description: 'Tell us a product you could not find on the shelf.',
  },
  product_suggestion: {
    title: 'Suggest a product',
    description: 'Ask us to stock something new.',
  },
  product_feedback: {
    title: 'Rate a product',
    description: 'Share what worked or what did not.',
  },
  shopping_experience: {
    title: 'Your visit',
    description: 'Tell us about the store, checkout or staff.',
  },
};

export default function LandingPage() {
  return (
    <main className="page landing">
      <header className="masthead">
        <p className="brand">Your Voice, Our Shelves</p>
        <h1>Tell us what you noticed.</h1>
        <p className="lede">
          Your feedback helps us keep the shelves useful. Pick one option to start — it takes about
          two minutes.
        </p>
      </header>

      <nav aria-label="What would you like to do?">
        <ol className="choices">
          {submissionTypes.map((type) => (
            <li key={type}>
              <Link className="choice" to={`/submit/${type}`}>
                <span className="choice-copy">
                  <span className="choice-title">{COPY[type].title}</span>
                  <span className="choice-description">{COPY[type].description}</span>
                </span>
                <span className="choice-arrow" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ol>
      </nav>

      <p className="quiet">
        No account needed. Please do not include personal details in your answers or photos.
      </p>
    </main>
  );
}
