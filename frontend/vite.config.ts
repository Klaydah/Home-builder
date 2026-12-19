import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// plans/ и catalog/ живеят в корена на repo-то, затова позволяваме достъп до родителската папка.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: ['..'] } },
});
