import { Link } from 'react-router-dom';

export default function PrivacyPage() {
  return (
    <main className="page narrow">
      <Link className="back" to="/">
        ← Back
      </Link>
      <h1>Privacy notice</h1>
      <p>
        We collect only what you choose to share in this form: your answers and up to three photos.
        We use them to review products and your shopping experience. Store managers can see them.
      </p>
      <p>
        Do not include names, contact details, faces or documents. Photos are stored privately and
        removed under the retention policy. Because submissions are anonymous, removal requests
        need the reference number shown after you submit.
      </p>
    </main>
  );
}
