import { createRoot } from 'react-dom/client';
import './ui/style.css';
import { App } from './ui/App';
import { bootOk } from './ui/updates';
void bootOk();
createRoot(document.getElementById('root')!).render(<App />);
