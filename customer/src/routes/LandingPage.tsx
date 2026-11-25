import { Link } from 'react-router-dom';
import { submissionTypes, type SubmissionType } from '../lib/contract';

const COPY: Record<SubmissionType, { title: string; description: string }> = {
  missing_product: {
    title: 'Something Is Missing',
    description: "Tell us about a product you couldn't find on the shelf.",
  },
  product_suggestion: {
    title: 'Suggest a Product',
    description: 'Ask us to stock something new.',
  },
  product_feedback: {
    title: 'Rate a Product',
    description: "Share what worked and what didn't.",
  },
  shopping_experience: {
    title: 'Your Visit',
    description: 'Tell us about the store, checkout, or staff.',
  },
};

export default function LandingPage() {
  return (
    <main className="page landing">
      <header className="masthead">
        <img className="brand-logo" src="/ojaja-logo.png" alt="OjajaMore" />
        <h1>Tell us what you noticed.</h1>
        <p className="lede">
          Your feedback helps OjajaMore keep the shelves useful. Pick one option to start — it takes
          about two minutes.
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
        No account needed. Please do not include personal details in your feedback.
      </p>
    </main>
  );
}
