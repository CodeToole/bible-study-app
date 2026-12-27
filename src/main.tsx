import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AuthProvider } from './hooks/AuthContext';
import { AudienceOutputView } from './features/teach/AudienceOutputView';
import { isAudienceOutputLocation } from './services/liveOutputSync';
import './index.css';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Root element #root was not found.');
}

// The second-monitor Audience Output renders before (and without) the Google sign-in gate.
const audienceOutput = isAudienceOutputLocation();

createRoot(root).render(
  <StrictMode>
    {audienceOutput ? (
      <AudienceOutputView />
    ) : (
      <AuthProvider>
        <App />
      </AuthProvider>
    )}
  </StrictMode>,
);
