import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/onest';
import App from './App';
import './styles.css';

const Thumbs = import.meta.env.DEV && location.search === '?thumbs' ? lazy(() => import('./dev/Thumbs')) : null;

createRoot(document.getElementById('root')!).render(<StrictMode>{Thumbs ? <Suspense><Thumbs /></Suspense> : <App />}</StrictMode>);
