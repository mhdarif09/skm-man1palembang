import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { PublicLayout } from '../layouts/PublicLayout';
import { AdminLayout } from '../layouts/AdminLayout';
import { EmbedLayout } from '../layouts/EmbedLayout';
import { LoadingState } from '../components/ui/States';
import { useSession } from '../hooks/useSession';

// Route-based code splitting — every page is its own chunk.
const HomePage = lazy(() => import('../pages/HomePage'));
const SurveyPage = lazy(() => import('../pages/SurveyPage'));
const SurveyConfirmationPage = lazy(() => import('../pages/SurveyConfirmationPage'));
const DashboardPage = lazy(() => import('../pages/DashboardPage'));
const EmbedDashboardPage = lazy(() => import('../pages/EmbedDashboardPage'));
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'));

const LoginPage = lazy(() => import('../pages/admin/LoginPage'));
const AdminDashboardPage = lazy(() => import('../pages/admin/DashboardPage'));
const PeriodsPage = lazy(() => import('../pages/admin/PeriodsPage'));
const QuestionnairesPage = lazy(() => import('../pages/admin/QuestionnairesPage'));
const QuestionnaireDetailPage = lazy(() => import('../pages/admin/QuestionnaireDetailPage'));
const VersionEditorPage = lazy(() => import('../pages/admin/VersionEditorPage'));
const ResponsesPage = lazy(() => import('../pages/admin/ResponsesPage'));
const AnalyticsPage = lazy(() => import('../pages/admin/AnalyticsPage'));
const CalculationsPage = lazy(() => import('../pages/admin/CalculationsPage'));
const ImportPage = lazy(() => import('../pages/admin/ImportPage'));
const AuditPage = lazy(() => import('../pages/admin/AuditPage'));
const UsersPage = lazy(() => import('../pages/admin/UsersPage'));

function PageFallback() {
  return (
    <div className="container-page py-10">
      <LoadingState />
    </div>
  );
}

/** Redirects to login when there is no valid session (default-deny). */
function RequireAuth({ children }) {
  const { status } = useSession();
  const location = useLocation();

  if (status === 'loading') return <PageFallback />;
  if (status === 'unauthenticated') {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

function RequireAnon({ children }) {
  const { status } = useSession();
  if (status === 'loading') return <PageFallback />;
  if (status === 'authenticated') return <Navigate to="/admin" replace />;
  return children;
}

/** Restricts a subtree to specific roles (403-equivalent → redirect to dashboard). */
function RequireRole({ roles, children }) {
  const { status, user } = useSession();
  const location = useLocation();

  if (status === 'loading') return <PageFallback />;
  if (status === 'unauthenticated') {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }
  if (user && !roles.includes(user.role)) return <Navigate to="/admin" replace />;
  return children;
}

export function AppRoutes() {
  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        {/* Public */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/survei" element={<SurveyPage />} />
          <Route path="/survei/konfirmasi" element={<SurveyConfirmationPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* Embeddable dashboard (no chrome, iframe-safe) */}
        <Route path="/embed" element={<EmbedLayout />}>
          <Route path="dashboard" element={<EmbedDashboardPage />} />
        </Route>

        {/* Admin */}
        <Route
          path="/admin/login"
          element={
            <RequireAnon>
              <LoginPage />
            </RequireAnon>
          }
        />
        <Route
          path="/admin"
          element={
            <RequireAuth>
              <AdminLayout />
            </RequireAuth>
          }
        >
          <Route index element={<AdminDashboardPage />} />
          <Route path="periode" element={<PeriodsPage />} />
          <Route path="kuesioner" element={<QuestionnairesPage />} />
          <Route path="kuesioner/:id" element={<QuestionnaireDetailPage />} />
          <Route path="kuesioner/:id/versi/:vid" element={<VersionEditorPage />} />
          <Route path="respons" element={<ResponsesPage />} />
          <Route path="analitik" element={<AnalyticsPage />} />
          <Route path="kalkulasi" element={<CalculationsPage />} />
          <Route path="impor" element={<ImportPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route
            path="pengguna"
            element={
              <RequireRole roles={['ADMIN']}>
                <UsersPage />
              </RequireRole>
            }
          />
        </Route>
      </Routes>
    </Suspense>
  );
}
