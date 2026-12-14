import { useRoute } from './lib/router';
import MusicToggle from './components/MusicToggle';
import CakeStudio from './pages/CakeStudio';
import Open from './pages/Open';

/**
 * Two screens only: the cake bench, where you create, customise and send a cake,
 * and the full-screen unwrap a recipient sees when they open the link.
 */
export default function App() {
  const { path, param } = useRoute();
  return (
    <>
      {path === '/open' ? (
        <Open token={param} />
      ) : (
        <main id="main" tabIndex={-1}>
          <CakeStudio />
        </main>
      )}
      <MusicToggle />
    </>
  );
}
