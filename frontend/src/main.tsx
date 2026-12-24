import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/onest';
import { prepare } from './lib/base';
import './styles.css';

const App = lazy(() => import('./App'));
const Thumbs = import.meta.env.DEV && location.search === '?thumbs' ? lazy(() => import('./dev/Thumbs')) : null;

prepare()
  .then(() => createRoot(document.getElementById('root')!).render(<StrictMode><Suspense>{Thumbs ? <Thumbs /> : <App />}</Suspense></StrictMode>))
  .catch(() => { document.getElementById('root')!.textContent = 'Няма връзка. Презареди страницата.'; });
