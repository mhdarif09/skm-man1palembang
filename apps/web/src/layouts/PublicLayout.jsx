import { Link, NavLink, Outlet } from 'react-router-dom';
import { GraduationCap, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { cn } from '../lib/cn';

const navLinks = [
  { to: '/', label: 'Beranda', end: true },
  { to: '/survei', label: 'Isi Survei' },
  { to: '/dashboard', label: 'Dashboard Publik' },
];

/** Public site chrome — institutional header + footer. */
export function PublicLayout() {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-col bg-page">
      <a
        href="#konten"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-white"
      >
        Lewati ke konten
      </a>

      <header className="border-b border-line bg-white">
        <div className="container-page flex h-16 items-center justify-between gap-2 sm:gap-4">
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2 sm:gap-3"
            onClick={() => setOpen(false)}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary text-white">
              <GraduationCap aria-hidden="true" className="size-5" />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold text-primary">
                MAN 1 Palembang
              </span>
              <span className="block truncate text-xs text-muted">
                Sistem Survei Kepuasan Masyarakat
              </span>
            </span>
          </Link>

          <nav aria-label="Navigasi utama" className="hidden items-center gap-1 md:flex">
            {navLinks.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  cn(
                    'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-soft text-primary'
                      : 'text-muted hover:bg-surface hover:text-ink',
                  )
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>

          <button
            type="button"
            className="rounded-md p-2 text-ink hover:bg-surface md:hidden"
            aria-expanded={open}
            aria-label={open ? 'Tutup menu' : 'Buka menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <X aria-hidden="true" className="size-5" />
            ) : (
              <Menu aria-hidden="true" className="size-5" />
            )}
          </button>
        </div>

        {open && (
          <nav aria-label="Navigasi seluler" className="border-t border-line bg-white md:hidden">
            <div className="container-page flex flex-col py-2">
              {navLinks.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'rounded-md px-3 py-2.5 text-sm font-medium',
                      isActive ? 'bg-soft text-primary' : 'text-ink',
                    )
                  }
                >
                  {l.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </header>

      <main id="konten" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-line bg-surface">
        <div className="container-page flex flex-col gap-4 py-8 text-sm text-muted md:flex-row md:items-center md:justify-between">
          <div>
            <p className="font-medium text-ink">Madrasah Aliyah Negeri 1 Palembang</p>
            <p className="mt-1">
              Sistem Survei Kepuasan Masyarakat ·{' '}
              <a
                className="underline hover:text-primary"
                href="https://man1palembang.sch.id"
                rel="noopener noreferrer"
                target="_blank"
              >
                man1palembang.sch.id
              </a>
            </p>
          </div>
          <p className="text-xs">
            Data responden bersifat anonim. Hanya hasil agregat yang ditampilkan publik.
          </p>
        </div>
      </footer>
    </div>
  );
}
