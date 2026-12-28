import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { notifyBootSuccess } from './updater/appUpdater';

// Confirm bundle booted cleanly so @capgo/capacitor-updater will not roll back
void notifyBootSuccess();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
