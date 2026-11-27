import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ClipboardList,
  FileSpreadsheet,
  History,
  LayoutDashboard,
  LogOut,
  Calculator,
  CalendarRange,
  NotebookPen,
  Users,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { postRequest } from '../services/api';
import { useSession } from '../hooks/useSession';

const navItems = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/periode', label: 'Periode Survei', icon: CalendarRange },
  { to: '/admin/kuesioner', label: 'Kuesioner', icon: NotebookPen },
  { to: '/admin/respons', label: 'Respons', icon: ClipboardList },
  { to: '/admin/analitik', label: 'Analitik', icon: BarChart3 },
  { to: '/admin/kalkulasi', label: 'Kalkulasi IKM', icon: Calculator },
  { to: '/admin/impor', label: 'Impor Excel', icon: FileSpreadsheet },
  { to: '/admin/audit', label: 'Log Audit', icon: History },
  { to: '/admin/pengguna', label: 'Pengguna', icon: Users, roles: ['ADMIN'] },
];

/** Admin chrome — sidebar navigation, no decorative elements. */
export function AdminLayout() {
  const navigate = useNavigate();
  const { user, refetch } = useSession();

  const visibleItems = navItems.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role)),
  );

  async function handleLogout() {
    try {
      await postRequest('/auth/logout', {});
    } catch {
      // Session may already be gone — navigate regardless.
    }
    await refetch();
    navigate('/admin/login', { replace: true });
  }

  return (
    <div className="flex min-h-dvh bg-surface">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-line bg-white lg:flex">
        <div className="border-b border-line px-5 py-4">
          <Link to="/" className="text-sm font-semibold text-primary">
            SKM MAN 1 Palembang
          </Link>
          <p className="mt-0.5 text-xs text-muted">Panel Administrasi</p>
        </div>

        <nav aria-label="Navigasi admin" className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="flex flex-col gap-0.5">
            {visibleItems.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-soft text-primary'
                        : 'text-muted hover:bg-surface hover:text-ink',
                    )
                  }
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t border-line px-4 py-3">
          <p className="truncate text-sm font-medium text-ink">{user?.fullName ?? 'Admin'}</p>
          <p className="truncate text-xs text-muted">{user?.role ?? ''}</p>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-2 flex items-center gap-2 text-sm text-muted hover:text-red-700"
          >
            <LogOut aria-hidden="true" className="size-4" />
            Keluar
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-line bg-white px-4 py-3 lg:hidden">
          <Link to="/" className="min-w-0 truncate text-sm font-semibold text-primary">
            SKM MAN 1 Palembang
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex shrink-0 items-center gap-1.5 text-sm text-muted"
          >
            <LogOut aria-hidden="true" className="size-4" />
            Keluar
          </button>
        </header>

        {/* Mobile nav */}
        <nav
          aria-label="Navigasi admin seluler"
          className="flex gap-1 overflow-x-auto border-b border-line bg-white px-3 py-2 lg:hidden"
        >
          {visibleItems.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium',
                  isActive ? 'bg-soft text-primary' : 'text-muted',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>

        <main className="flex-1 px-4 py-5 sm:py-6 lg:px-8">
          <div className="mx-auto w-full min-w-0 max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
