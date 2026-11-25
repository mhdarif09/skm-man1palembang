import { Link } from 'react-router-dom';
import { EmptyState } from '../components/ui/States';
import { Button } from '../components/ui/Button';

export default function NotFoundPage() {
  return (
    <div className="container-page py-16">
      <EmptyState
        title="Halaman tidak ditemukan"
        description="Halaman yang Anda cari tidak ada atau sudah dipindahkan."
        action={
          <Link to="/">
            <Button variant="secondary">Kembali ke beranda</Button>
          </Link>
        }
      />
    </div>
  );
}
