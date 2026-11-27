import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { getActiveSurvey, submitSurveyResponse } from '../services/survey';
import { PageHeader } from '../components/ui/PageHeader';
import { Card, CardBody } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Textarea } from '../components/ui/Field';
import { ErrorState, LoadingState } from '../components/ui/States';
import { formatDate } from '../lib/format';

/**
 * Public survey form — renders entirely from the active period's published
 * questionnaire payload (no hardcoded questions).
 */
export default function SurveyPage() {
  const navigate = useNavigate();
  const [answers, setAnswers] = useState({}); // questionId → optionId | string[] | string
  const [errors, setErrors] = useState({}); // questionId → message
  const [honeypot, setHoneypot] = useState('');

  const surveyQuery = useQuery({
    queryKey: ['survey', 'active'],
    queryFn: getActiveSurvey,
    retry: false,
  });

  const submitMut = useMutation({
    mutationFn: submitSurveyResponse,
    onSuccess: (res) => {
      navigate('/survei/konfirmasi', {
        state: { submissionRef: res.data.submissionRef, duplicate: res.data.duplicate },
        replace: true,
      });
    },
  });

  const survey = surveyQuery.data?.data;
  const elements = useMemo(() => survey?.questionnaire?.elements ?? [], [survey]);

  function setAnswer(questionId, value) {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    setErrors((prev) => {
      if (!prev[questionId]) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  }

  function handleSubmit(e) {
    e.preventDefault();
    if (!survey) return;

    const nextErrors = {};
    const payloadAnswers = [];

    for (const el of elements) {
      for (const q of el.questions) {
        const value = answers[q.id];
        const missing =
          value === undefined ||
          value === null ||
          value === '' ||
          (Array.isArray(value) && value.length === 0);

        if (q.isRequired && missing) {
          nextErrors[q.id] = 'Pertanyaan ini wajib dijawab.';
          continue;
        }
        if (missing) continue;

        if (q.type === 'MULTI_CHOICE') {
          for (const optionId of value) {
            payloadAnswers.push({ questionId: q.id, optionId });
          }
        } else if (q.type === 'TEXT') {
          payloadAnswers.push({ questionId: q.id, textValue: String(value).slice(0, 2000) });
        } else {
          payloadAnswers.push({ questionId: q.id, optionId: value });
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      document
        .getElementById(`q-${firstKey}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (payloadAnswers.length === 0) {
      setErrors({ _form: 'Jawab minimal satu pertanyaan sebelum mengirim.' });
      return;
    }

    setErrors({});
    submitMut.mutate({
      periodId: survey.period.id,
      honeypot,
      answers: payloadAnswers,
    });
  }

  if (surveyQuery.isLoading) {
    return (
      <div className="container-page py-10">
        <LoadingState label="Memuat kuesioner…" />
      </div>
    );
  }

  if (surveyQuery.isError) {
    const notFound = surveyQuery.error.status === 404;
    return (
      <div className="container-page py-10">
        <Card>
          <ErrorState
            title={notFound ? 'Survei belum dibuka' : 'Gagal memuat kuesioner'}
            description={
              notFound
                ? 'Belum ada periode survei yang aktif. Silakan kembali lagi nanti.'
                : surveyQuery.error.message
            }
            onRetry={notFound ? undefined : () => surveyQuery.refetch()}
          />
          {!notFound && (
            <div className="flex justify-center pb-6">
              <Button variant="secondary" size="sm" onClick={() => navigate('/')}>
                Kembali ke beranda
              </Button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="container-page max-w-3xl py-8">
      <PageHeader
        title={survey.period.name}
        description={
          survey.period.description || 'Survei kepuasan masyarakat — isi sesuai pengalaman Anda.'
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2 text-sm text-muted">
        <Badge tone="neutral">Periode {survey.period.code}</Badge>
        <span>
          {formatDate(survey.period.startsAt)} – {formatDate(survey.period.endsAt)}
        </span>
      </div>

      <p className="mb-6 rounded-md border border-line bg-surface px-4 py-3 text-sm text-muted">
        Jawaban Anda bersifat anonim dan hanya digunakan untuk keperluan evaluasi layanan. Tidak
        diminta nama atau data pribadi.
      </p>

      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
        {submitMut.isError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {submitMut.error.message}
          </div>
        )}
        {errors._form && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {errors._form}
          </div>
        )}

        {elements.map((el, elIdx) => (
          <Card key={el.id}>
            <div className="border-b border-line px-4 py-4 sm:px-5">
              <div className="flex items-center gap-2">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-soft text-xs font-semibold text-primary">
                  {elIdx + 1}
                </span>
                <h2 className="min-w-0 break-words text-base font-semibold text-ink">{el.name}</h2>
              </div>
              {el.description && (
                <p className="mt-1 break-words pl-9 text-sm text-muted">{el.description}</p>
              )}
            </div>

            <CardBody className="flex flex-col gap-6">
              {el.questions.map((q, qIdx) => (
                <QuestionField
                  key={q.id}
                  question={q}
                  index={qIdx + 1}
                  value={answers[q.id]}
                  error={errors[q.id]}
                  onChange={(v) => setAnswer(q.id, v)}
                />
              ))}
            </CardBody>
          </Card>
        ))}

        {/* Honeypot — invisible to humans, catches naive bots. */}
        <input
          type="text"
          name="honeypot"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="absolute left-[-9999px] h-0 w-0 opacity-0"
        />

        <div className="flex flex-col items-center gap-2">
          <Button type="submit" size="lg" loading={submitMut.isPending} className="w-full sm:w-auto">
            <Send aria-hidden="true" className="size-4" />
            Kirim jawaban
          </Button>
          <p className="text-center text-xs text-muted">
            Dengan mengirim, Anda menyetujui penggunaan jawaban untuk evaluasi layanan.
          </p>
        </div>
      </form>
    </div>
  );
}

function QuestionField({ question, index, value, error, onChange }) {
  const options = question.answerOptions;

  if (question.type === 'TEXT') {
    return (
      <div id={`q-${question.id}`} className="flex flex-col gap-1.5">
        <label htmlFor={`input-${question.id}`} className="text-sm font-medium text-ink">
          <span className="mr-1.5 text-muted">{index}.</span>
          {question.label}
          {question.isRequired && (
            <span aria-hidden="true" className="ml-0.5 text-red-600">
              *
            </span>
          )}
        </label>
        {question.helpText && <p className="text-xs text-muted">{question.helpText}</p>}
        <Textarea
          id={`input-${question.id}`}
          rows={3}
          maxLength={2000}
          value={value ?? ''}
          invalid={Boolean(error)}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Tulis jawaban Anda…"
          aria-describedby={error ? `err-${question.id}` : undefined}
        />
        {error && (
          <p id={`err-${question.id}`} role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}
      </div>
    );
  }

  const isMulti = question.type === 'MULTI_CHOICE';
  const selected = isMulti ? (Array.isArray(value) ? value : []) : value;

  return (
    <fieldset id={`q-${question.id}`} className="flex flex-col gap-2">
      <legend className="text-sm font-medium text-ink">
        <span className="mr-1.5 text-muted">{index}.</span>
        {question.label}
        {question.isRequired && (
          <span aria-hidden="true" className="ml-0.5 text-red-600">
            *
          </span>
        )}
      </legend>
      {question.helpText && <p className="text-xs text-muted">{question.helpText}</p>}

      <div className="mt-1 flex flex-col gap-1.5" role="group" aria-label={question.label}>
        {options.map((opt) => {
          const checked = isMulti ? selected.includes(opt.id) : selected === opt.id;
          return (
            <label
              key={opt.id}
              className={`flex cursor-pointer items-center gap-3 rounded-md border px-3.5 py-2.5 text-sm transition-colors ${
                checked
                  ? 'border-accent bg-soft text-ink'
                  : 'border-line bg-white text-ink hover:bg-surface'
              }`}
            >
              <input
                type={isMulti ? 'checkbox' : 'radio'}
                name={`q-${question.id}`}
                value={opt.id}
                checked={checked}
                onChange={() => {
                  if (isMulti) {
                    onChange(
                      checked ? selected.filter((id) => id !== opt.id) : [...selected, opt.id],
                    );
                  } else {
                    onChange(opt.id);
                  }
                }}
                className="size-4 shrink-0 accent-[#16A34A]"
              />
              <span className="min-w-0 break-words">{opt.label}</span>
            </label>
          );
        })}
        {options.length === 0 && <p className="text-sm text-muted">Opsi jawaban tidak tersedia.</p>}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}
