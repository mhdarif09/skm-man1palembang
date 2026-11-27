import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { login } from '../../services/auth';
import { Button } from '../../components/ui/Button';
import { Card, CardBody } from '../../components/ui/Card';
import { Field, Input } from '../../components/ui/Field';

const loginSchema = z.object({
  username: z.string().trim().min(3, 'Username minimal 3 karakter'),
  password: z.string().min(1, 'Password wajib diisi'),
});

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: '', password: '' },
  });

  async function onSubmit(values) {
    setServerError(null);
    try {
      await login(values.username, values.password);
      // Session cookie is set — refresh the session query so guards see it.
      await queryClient.invalidateQueries({ queryKey: ['session'] });
      const from = location.state?.from;
      navigate(from && from !== '/admin/login' ? from : '/admin', { replace: true });
    } catch (err) {
      setServerError(err.message || 'Login gagal. Periksa username dan password.');
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-surface px-4 py-8 sm:py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <span className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full bg-soft text-primary">
            <ShieldCheck aria-hidden="true" className="size-5" />
          </span>
          <h1 className="text-lg font-semibold text-ink">SKM MAN 1 Palembang</h1>
          <p className="mt-1 text-sm text-muted">Masuk ke panel administrasi</p>
        </div>

        <Card>
          <CardBody className="px-5 py-6 sm:px-6">
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
              {serverError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
                >
                  {serverError}
                </div>
              )}

              <Field label="Username" id="username" required error={errors.username?.message}>
                {(props) => (
                  <Input
                    id="username"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    invalid={Boolean(errors.username)}
                    {...props}
                    {...register('username')}
                  />
                )}
              </Field>

              <Field label="Password" id="password" required error={errors.password?.message}>
                {(props) => (
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    invalid={Boolean(errors.password)}
                    {...props}
                    {...register('password')}
                  />
                )}
              </Field>

              <Button type="submit" loading={isSubmitting} className="mt-1">
                Masuk
              </Button>
            </form>
          </CardBody>
        </Card>

        <p className="mt-4 text-center text-xs text-muted">
          Akses terbatas untuk petugas yang berwenang.
        </p>
      </div>
    </div>
  );
}
