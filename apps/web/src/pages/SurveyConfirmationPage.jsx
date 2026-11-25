import { Link, useLocation, Navigate } from 'react-router-dom';
import { CheckCircle2, Copy } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card, CardBody } from '../components/ui/Card';

/**
 * Submission confirmation — shows only the opaque reference number.
 * No PII is stored in navigation state.
 */
export default function SurveyConfirmationPage() {
  const location = useLocation();
  const state = location.state;

  // Arrived without submitting → send home.
  if (!state?.submissionRef) return <Navigate to="/" replace />;

  async function copyRef() {
    try {
      await navigator.clipboard.writeText(state.submissionRef);
    } catch {
      // Clipboard may be unavailable (insecure context) — the ref stays visible on screen.
    }
  }

  return (
    <div className="container-page max-w-2xl py-12">
      <Card>
        <CardBody className="flex flex-col items-center gap-4 px-6 py-10 text-center">
          <span className="flex size-14 items-center justify-center rounded-full bg-soft text-primary">
            <CheckCircle2 aria-hidden="true" className="size-7" />
          </span>

          <div>
            <h1 className="text-xl font-semibold text-ink">Terima kasih, jawaban Anda terkirim</h1>
            <p className="mt-1.5 text-sm text-muted">
              Survei kepuasan masyarakat telah kami terima. Jawaban Anda digunakan untuk perbaikan
              layanan di MAN 1 Palembang.
            </p>
          </div>

          <div className="w-full rounded-md border border-line bg-surface px-4 py-3">
            <p className="text-xs uppercase tracking-wide text-muted">Nomor referensi</p>
            <div className="mt-1 flex items-center justify-center gap-2">
              <code className="text-base font-semibold text-ink">{state.submissionRef}</code>
              <Button
                variant="ghost"
                size="sm"
                onClick={copyRef}
                aria-label="Salin nomor referensi"
              >
                <Copy aria-hidden="true" className="size-3.5" />
                Salin
              </Button>
            </div>
            {state.duplicate && (
              <p className="mt-2 text-xs text-muted">
                Jawaban serupa sudah tercatat sebelumnya — nomor referensi sebelumnya dikembalikan.
              </p>
            )}
          </div>

          <p className="text-xs text-muted">
            Simpan nomor referensi ini sebagai bukti pengiriman. Nomor ini tidak mengandung data
            pribadi Anda.
          </p>

          <div className="mt-2 flex gap-2">
            <Link
              to="/"
              className="inline-flex h-11 items-center rounded-md border border-line bg-white px-4 text-sm font-medium text-primary hover:bg-surface"
            >
              Kembali ke beranda
            </Link>
            <Link
              to="/dashboard"
              className="inline-flex h-11 items-center rounded-md bg-primary px-4 text-sm font-medium text-white hover:bg-primary-2"
            >
              Lihat dashboard publik
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
