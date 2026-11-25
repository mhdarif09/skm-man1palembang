import { Outlet } from 'react-router-dom';

/**
 * Standalone layout for the WordPress iframe.
 * No navigation, no footer links — independent rendering, responsive.
 */
export function EmbedLayout() {
  return (
    <div className="min-h-screen bg-page">
      <main>
        <Outlet />
      </main>
    </div>
  );
}
