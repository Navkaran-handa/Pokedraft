/** Entry point: load the Pokédex, then start the app. */
import '@fontsource/rubik/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rubik/800.css';
import './styles.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App.tsx';
import { AppProvider } from './app/AppContext.tsx';
import type { PokedexFile } from './data/pokedex.ts';

registerSW({ immediate: true });

function Root() {
  const [dex, setDex] = useState<PokedexFile | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}data/pokedex.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<PokedexFile>;
      })
      .then(setDex)
      .catch((e: unknown) => setError(String(e)));
  }, []);
  if (error) return <p className="loading">Couldn't load the Pokédex ({error}). Check your connection and reload.</p>;
  if (!dex) return <p className="loading">Loading the Pokédex…</p>;
  return (
    <AppProvider pokedex={dex}>
      <App />
    </AppProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
