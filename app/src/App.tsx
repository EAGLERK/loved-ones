import { useRoute } from './lib/router';
import CakeStudio from './pages/CakeStudio';
import Open from './pages/Open';

/**
 * Two screens only: the cake bench, where you create, customise and send a cake,
 * and the full-screen unwrap a recipient sees when they open the link.
 */
export default function App() {
  const { path, param } = useRoute();
  if (path === '/open') return <Open token={param} />;
  return (
    <main id="main" tabIndex={-1}>
      <CakeStudio />
    </main>
  );
}
