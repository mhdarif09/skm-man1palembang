import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Plus, Pencil, Layers, Send, EyeOff, Eye, ChevronDown } from 'lucide-react';
import {
  getVersionTree,
  publishVersion,
  addElement,
  updateElement,
  addQuestion,
  updateQuestion,
  archiveQuestion,
  addAnswerOption,
  updateAnswerOption,
} from '../../services/questionnaire';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card, CardBody } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Dialog, ConfirmDialog } from '../../components/ui/Dialog';
import { Field, Input, Textarea, Select } from '../../components/ui/Field';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/States';
import { formatDateTime } from '../../lib/format';

const STATUS_TONE = { DRAFT: 'warning', PUBLISHED: 'success', ARCHIVED: 'neutral' };
const STATUS_LABEL = { DRAFT: 'Draf', PUBLISHED: 'Terbit', ARCHIVED: 'Arsip' };

const TYPE_LABEL = {
  SINGLE_CHOICE: 'Pilihan tunggal',
  MULTI_CHOICE: 'Pilihan ganda',
  TEXT: 'Teks bebas',
  SCALE: 'Skala',
};

const elementSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode minimal 2 karakter')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Hanya huruf besar, angka, garis bawah, dan dash'),
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(120),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  weight: z.coerce.number().min(0).max(1000),
  isOfficialIkMElement: z.boolean(),
});

const questionSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, 'Kode minimal 2 karakter')
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Hanya huruf besar, angka, garis bawah, dan dash'),
  label: z.string().trim().min(3, 'Teks soal minimal 3 karakter').max(1000),
  helpText: z.string().trim().max(500).optional().or(z.literal('')),
  type: z.enum(['SINGLE_CHOICE', 'MULTI_CHOICE', 'TEXT', 'SCALE']),
  direction: z.enum(['POSITIVE', 'NEGATIVE']),
  isRequired: z.boolean(),
});

const optionSchema = z.object({
  label: z.string().trim().min(1, 'Teks opsi wajib diisi').max(120),
  score: z.coerce.number().int().min(-1000).max(1000),
});

export default function VersionEditorPage() {
  const { id, vid } = useParams();
  const queryClient = useQueryClient();
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [dialog, setDialog] = useState(null);
  // null | {type:'element', element?} | {type:'question', element, question?} | {type:'option', question}

  const treeQuery = useQuery({
    queryKey: ['admin', 'questionnaire-version', vid],
    queryFn: () => getVersionTree(vid),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'questionnaire-version', vid] });
    await queryClient.invalidateQueries({ queryKey: ['admin', 'questionnaire', id] });
    await queryClient.invalidateQueries({ queryKey: ['admin', 'questionnaires'] });
  };

  const onError = () => {}; // errors surface through mutation.error in dialogs

  const elementMut = useMutation({
    mutationFn: ({ elementId, payload }) =>
      elementId ? updateElement(vid, elementId, payload) : addElement(vid, payload),
    onSuccess: async () => {
      setDialog(null);
      await invalidate();
    },
    onError,
  });

  const questionMut = useMutation({
    mutationFn: ({ elementId, questionId, payload }) =>
      questionId ? updateQuestion(questionId, payload) : addQuestion(vid, elementId, payload),
    onSuccess: async () => {
      setDialog(null);
      await invalidate();
    },
  });

  const archiveMut = useMutation({
    mutationFn: ({ questionId, isArchived }) => archiveQuestion(questionId, isArchived),
    onSuccess: invalidate,
  });

  const optionMut = useMutation({
    mutationFn: ({ questionId, optionId, payload }) =>
      optionId ? updateAnswerOption(optionId, payload) : addAnswerOption(questionId, payload),
    onSuccess: async () => {
      setDialog(null);
      await invalidate();
    },
  });

  const publishMut = useMutation({
    mutationFn: () => publishVersion(vid, {}),
    onSuccess: async () => {
      setConfirmPublish(false);
      await invalidate();
    },
  });

  if (treeQuery.isLoading) return <LoadingState />;
  if (treeQuery.isError) {
    return <ErrorState description={treeQuery.error.message} onRetry={() => treeQuery.refetch()} />;
  }

  const tree = treeQuery.data?.data;
  const isDraft = tree.status === 'DRAFT';

  return (
    <div>
      <Link
        to={`/admin/kuesioner/${id}`}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        {tree.questionnaire.name}
      </Link>

      <PageHeader
        title={`Versi v${tree.version}`}
        description={
          tree.notes
            ? tree.notes
            : `Instrumen ${tree.questionnaire.code}${tree.publishedAt ? ` · terbit ${formatDateTime(tree.publishedAt)}` : ''}`
        }
        actions={
          <>
            <Badge tone={STATUS_TONE[tree.status] ?? 'neutral'}>
              {STATUS_LABEL[tree.status] ?? tree.status}
            </Badge>
            {isDraft ? (
              <>
                <Button variant="secondary" onClick={() => setDialog({ type: 'element' })}>
                  <Plus aria-hidden="true" className="size-4" />
                  Tambah elemen
                </Button>
                <Button onClick={() => setConfirmPublish(true)}>
                  <Send aria-hidden="true" className="size-4" />
                  Terbitkan
                </Button>
              </>
            ) : (
              <span className="text-sm text-muted">Versi terbit bersifat baca-saja.</span>
            )}
          </>
        }
      />

      {!isDraft && (
        <p className="mb-4 rounded-md border border-line bg-surface px-4 py-2.5 text-sm text-muted">
          Versi ini sudah dibekukan. Perubahan hanya bisa dilakukan dengan membuat versi draf baru.
        </p>
      )}

      {tree.elements.length === 0 ? (
        <Card>
          <EmptyState
            icon={Layers}
            title="Belum ada elemen"
            description={
              isDraft
                ? 'Tambahkan elemen (contoh: Sarana, Prosedur) lalu isi soal di dalamnya.'
                : 'Versi ini tidak memiliki elemen.'
            }
            action={
              isDraft ? (
                <Button size="sm" onClick={() => setDialog({ type: 'element' })}>
                  <Plus aria-hidden="true" className="size-4" />
                  Tambah elemen
                </Button>
              ) : null
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {tree.elements.map((el) => (
            <Card key={el.id}>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-ink">{el.name}</h2>
                    <Badge tone="neutral">{el.code}</Badge>
                    {el.isOfficialIkMElement && <Badge tone="info">Elemen IKM resmi</Badge>}
                  </div>
                  {el.description && <p className="mt-0.5 text-sm text-muted">{el.description}</p>}
                  <p className="mt-1 text-xs text-muted">
                    Urutan {el.sortOrder} · bobot {el.weight}
                  </p>
                </div>
                {isDraft && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setDialog({ type: 'element', element: el })}
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                      Ubah
                    </Button>
                    <Button size="sm" onClick={() => setDialog({ type: 'question', element: el })}>
                      <Plus aria-hidden="true" className="size-4" />
                      Tambah soal
                    </Button>
                  </div>
                )}
              </div>

              <CardBody>
                {el.questions.length === 0 ? (
                  <p className="py-2 text-sm text-muted">
                    Belum ada soal pada elemen ini.{isDraft && ' Klik "Tambah soal" untuk mulai.'}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {el.questions.map((q) => (
                      <QuestionRow
                        key={q.id}
                        question={q}
                        isDraft={isDraft}
                        onEdit={() => setDialog({ type: 'question', element: el, question: q })}
                        onToggleArchive={() =>
                          archiveMut.mutate({ questionId: q.id, isArchived: !q.isArchived })
                        }
                        onAddOption={() => setDialog({ type: 'option', question: q })}
                        onEditOption={(opt) =>
                          setDialog({ type: 'option', question: q, option: opt })
                        }
                      />
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}

      {/* ── Dialogs ─────────────────────────────────────────────── */}

      {dialog?.type === 'element' && (
        <ElementDialog
          initial={dialog.element}
          error={elementMut.error?.message}
          loading={elementMut.isPending}
          onSubmit={(values) =>
            elementMut.mutate(
              dialog.element
                ? { elementId: dialog.element.id, payload: values }
                : { payload: values },
            )
          }
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.type === 'question' && (
        <QuestionDialog
          initial={dialog.question}
          error={questionMut.error?.message}
          loading={questionMut.isPending}
          onSubmit={(values) =>
            questionMut.mutate(
              dialog.question
                ? { questionId: dialog.question.id, payload: values }
                : { elementId: dialog.element.id, payload: values },
            )
          }
          onClose={() => setDialog(null)}
        />
      )}

      {dialog?.type === 'option' && (
        <OptionDialog
          initial={dialog.option}
          questionType={dialog.question.type}
          error={optionMut.error?.message}
          loading={optionMut.isPending}
          onSubmit={(values) =>
            optionMut.mutate(
              dialog.option
                ? { optionId: dialog.option.id, payload: values }
                : { questionId: dialog.question.id, payload: values },
            )
          }
          onClose={() => setDialog(null)}
        />
      )}

      <ConfirmDialog
        open={confirmPublish}
        onClose={() => setConfirmPublish(false)}
        onConfirm={() => publishMut.mutate()}
        title="Terbitkan versi ini?"
        description="Setelah diterbitkan, isi versi tidak bisa diubah lagi. Periode survei baru dapat menunjuk versi ini."
        confirmLabel="Terbitkan"
        loading={publishMut.isPending}
      />
      {publishMut.isError && confirmPublish && (
        <p className="mt-2 text-sm text-red-700">{publishMut.error.message}</p>
      )}
    </div>
  );
}

function QuestionRow({ question, isDraft, onEdit, onToggleArchive, onAddOption, onEditOption }) {
  const [showOptions, setShowOptions] = useState(true);
  const needsOptions = question.type !== 'TEXT';

  return (
    <li
      className={`rounded-md border border-line px-4 py-3 ${question.isArchived ? 'opacity-60' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">{question.label}</span>
            <Badge tone="neutral">{question.code}</Badge>
            <Badge tone="info">{TYPE_LABEL[question.type] ?? question.type}</Badge>
            {question.direction === 'NEGATIVE' && <Badge tone="warning">Arah negatif</Badge>}
            {!question.isRequired && <Badge tone="neutral">Opsional</Badge>}
            {question.isArchived && <Badge tone="danger">Diarsipkan</Badge>}
          </div>
          {question.helpText && <p className="mt-1 text-xs text-muted">{question.helpText}</p>}
          <p className="mt-1 text-xs text-muted">Urutan {question.sortOrder}</p>
        </div>

        {isDraft && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={onEdit}>
              <Pencil aria-hidden="true" className="size-3.5" />
              Ubah
            </Button>
            <Button variant="secondary" size="sm" onClick={onToggleArchive}>
              {question.isArchived ? (
                <>
                  <Eye aria-hidden="true" className="size-3.5" />
                  Pulihkan
                </>
              ) : (
                <>
                  <EyeOff aria-hidden="true" className="size-3.5" />
                  Arsipkan
                </>
              )}
            </Button>
          </div>
        )}
      </div>

      {needsOptions && (
        <div className="mt-3 border-t border-line pt-3">
          <button
            type="button"
            onClick={() => setShowOptions((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink"
            aria-expanded={showOptions}
          >
            <ChevronDown
              aria-hidden="true"
              className={`size-3.5 transition-transform ${showOptions ? '' : '-rotate-90'}`}
            />
            Opsi jawaban ({question.answerOptions.length})
          </button>

          {showOptions && (
            <>
              <ul className="mt-2 flex flex-col gap-1.5">
                {question.answerOptions.length === 0 && (
                  <li className="text-sm text-muted">
                    Belum ada opsi — soal ini harus punya minimal satu opsi sebelum diterbitkan.
                  </li>
                )}
                {question.answerOptions.map((opt) => (
                  <li
                    key={opt.id}
                    className="flex items-center justify-between gap-3 rounded-md bg-surface px-3 py-1.5 text-sm"
                  >
                    <span className="min-w-0 break-words text-ink">
                      {opt.label}
                      <span className="ml-2 text-xs text-muted">skor {opt.score}</span>
                    </span>
                    {isDraft && (
                      <button
                        type="button"
                        onClick={() => onEditOption(opt)}
                        className="shrink-0 text-xs font-medium text-primary hover:underline"
                      >
                        Ubah
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {isDraft && (
                <Button variant="ghost" size="sm" className="mt-2" onClick={onAddOption}>
                  <Plus aria-hidden="true" className="size-4" />
                  Tambah opsi
                </Button>
              )}
            </>
          )}
        </div>
      )}
    </li>
  );
}

function DialogShell({
  title,
  description,
  error,
  loading,
  submitLabel,
  onSubmit,
  onClose,
  children,
}) {
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Batal
          </Button>
          <Button onClick={onSubmit} loading={loading}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
          >
            {error}
          </div>
        )}
        {children}
      </div>
    </Dialog>
  );
}

function ElementDialog({ initial, error, loading, onSubmit, onClose }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(elementSchema),
    defaultValues: {
      code: initial?.code ?? '',
      name: initial?.name ?? '',
      description: initial?.description ?? '',
      weight: initial?.weight ?? 1,
      isOfficialIkMElement: initial?.isOfficialIkMElement ?? false,
    },
  });

  return (
    <DialogShell
      title={initial ? 'Ubah elemen' : 'Tambah elemen'}
      description="Elemen adalah kelompok besar (mis. Sarana & Prasarana, Prosedur)."
      error={error}
      loading={loading}
      submitLabel={initial ? 'Simpan' : 'Tambah elemen'}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <Field label="Kode" id="el-code" required error={errors.code?.message}>
          {(p) => (
            <Input
              id="el-code"
              placeholder="SARANA"
              autoComplete="off"
              invalid={Boolean(errors.code)}
              {...p}
              {...register('code')}
            />
          )}
        </Field>
        <Field label="Nama elemen" id="el-name" required error={errors.name?.message}>
          {(p) => (
            <Input
              id="el-name"
              placeholder="Sarana dan Prasarana"
              invalid={Boolean(errors.name)}
              {...p}
              {...register('name')}
            />
          )}
        </Field>
        <Field label="Deskripsi" id="el-desc" error={errors.description?.message}>
          {(p) => (
            <Textarea
              id="el-desc"
              rows={2}
              invalid={Boolean(errors.description)}
              {...p}
              {...register('description')}
            />
          )}
        </Field>
        <Field
          label="Bobot"
          id="el-weight"
          hint="Bobot relatif antar elemen (default 1)."
          error={errors.weight?.message}
        >
          {(p) => (
            <Input
              id="el-weight"
              type="number"
              step="0.1"
              min="0"
              invalid={Boolean(errors.weight)}
              {...p}
              {...register('weight')}
            />
          )}
        </Field>
        <label className="flex flex-wrap items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-[#16A34A]"
            {...register('isOfficialIkMElement')}
          />
          Tandai sebagai elemen IKM resmi
          <span className="text-xs text-muted">(hanya untuk instrumen yang sudah divalidasi)</span>
        </label>
      </form>
    </DialogShell>
  );
}

function QuestionDialog({ initial, error, loading, onSubmit, onClose }) {
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(questionSchema),
    defaultValues: {
      code: initial?.code ?? '',
      label: initial?.label ?? '',
      helpText: initial?.helpText ?? '',
      type: initial?.type ?? 'SINGLE_CHOICE',
      direction: initial?.direction ?? 'POSITIVE',
      isRequired: initial?.isRequired ?? true,
    },
  });

  const type = useWatch({ control, name: 'type' });

  return (
    <DialogShell
      title={initial ? 'Ubah soal' : 'Tambah soal'}
      description="Rumuskan soal jelas dan netral. Arah negatif ditandai untuk instrumen tertentu."
      error={error}
      loading={loading}
      submitLabel={initial ? 'Simpan' : 'Tambah soal'}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <Field label="Kode soal" id="q-code" required error={errors.code?.message}>
          {(p) => (
            <Input
              id="q-code"
              placeholder="Q01"
              autoComplete="off"
              invalid={Boolean(errors.code)}
              {...p}
              {...register('code')}
            />
          )}
        </Field>
        <Field label="Teks soal" id="q-label" required error={errors.label?.message}>
          {(p) => (
            <Textarea
              id="q-label"
              rows={3}
              invalid={Boolean(errors.label)}
              {...p}
              {...register('label')}
            />
          )}
        </Field>
        <Field label="Bantuan (opsional)" id="q-help" error={errors.helpText?.message}>
          {(p) => (
            <Input
              id="q-help"
              invalid={Boolean(errors.helpText)}
              {...p}
              {...register('helpText')}
            />
          )}
        </Field>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Tipe" id="q-type" required error={errors.type?.message}>
            {(p) => (
              <Select id="q-type" {...p} {...register('type')}>
                {Object.entries(TYPE_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Arah" id="q-direction" required error={errors.direction?.message}>
            {(p) => (
              <Select id="q-direction" {...p} {...register('direction')}>
                <option value="POSITIVE">Positif</option>
                <option value="NEGATIVE">Negatif (butuh pembalikan skor)</option>
              </Select>
            )}
          </Field>
        </div>
        {type !== 'TEXT' && (
          <p className="rounded-md bg-surface px-3 py-2 text-xs text-muted">
            Setelah soal dibuat, tambahkan opsi jawaban beserta skornya.
          </p>
        )}
        <label className="flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" className="size-4 shrink-0 accent-[#16A34A]" {...register('isRequired')} />
          Wajib dijawab
        </label>
      </form>
    </DialogShell>
  );
}

function OptionDialog({ initial, questionType, error, loading, onSubmit, onClose }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(optionSchema),
    defaultValues: {
      label: initial?.label ?? '',
      score: initial?.score ?? 0,
    },
  });

  return (
    <DialogShell
      title={initial ? 'Ubah opsi' : 'Tambah opsi jawaban'}
      description={
        questionType === 'SCALE'
          ? 'Skor pada skala mengikuti rentang yang digunakan instrumen.'
          : 'Skor dipakai mesin kalkulasi; atur sesuai pedoman penilaian.'
      }
      error={error}
      loading={loading}
      submitLabel={initial ? 'Simpan' : 'Tambah opsi'}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <Field label="Teks opsi" id="opt-label" required error={errors.label?.message}>
          {(p) => (
            <Input
              id="opt-label"
              placeholder="Sangat Puas"
              invalid={Boolean(errors.label)}
              {...p}
              {...register('label')}
            />
          )}
        </Field>
        <Field label="Skor" id="opt-score" required error={errors.score?.message}>
          {(p) => (
            <Input
              id="opt-score"
              type="number"
              step="1"
              invalid={Boolean(errors.score)}
              {...p}
              {...register('score')}
            />
          )}
        </Field>
      </form>
    </DialogShell>
  );
}
