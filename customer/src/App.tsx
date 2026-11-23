import { Route, Routes } from 'react-router-dom';
import LandingPage from './routes/LandingPage';
import SubmissionPage from './routes/SubmissionPage';
import ConfirmationPage from './routes/ConfirmationPage';
import PrivacyPage from './routes/PrivacyPage';
import NotFoundPage from './routes/NotFoundPage';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/submit/:type" element={<SubmissionPage />} />
      <Route path="/confirmation" element={<ConfirmationPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
