import { useEffect, useState } from 'react';
import { api, errorMessage, openResume } from '../api/client';
import { useFetch } from '../hooks/useFetch';
import { Spinner, ErrorState, Notice } from '../components/States';
import { Field, PageHeader, fmtDate } from '../components/ui';

const MAX_BYTES = 2 * 1024 * 1024;

export default function Profile() {
  const { data: me, loading, error, reload } = useFetch('/students/me');
  const [form, setForm] = useState({ fullName: '', phone: '' });
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (me) setForm({ fullName: me.user.fullName, phone: me.phone || '' });
  }, [me]);

  async function save(e) {
    e.preventDefault();
    setNotice(null);
    try {
      await api.put('/students/me', { fullName: form.fullName, phone: form.phone || null });
      setNotice({ type: 'success', text: 'Profile saved' });
      reload();
    } catch (err) {
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  if (loading && !me) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="My profile" />
      <div className="card">
        <h2 className="mb-3 font-semibold">Academic record</h2>
        <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
          <div><dt className="text-slate-500">Roll no.</dt><dd>{me.rollNo}</dd></div>
          <div><dt className="text-slate-500">Branch</dt><dd>{me.branch}</dd></div>
          <div><dt className="text-slate-500">Batch</dt><dd>{me.batch}</dd></div>
          <div><dt className="text-slate-500">CGPA</dt><dd>{me.cgpa}</dd></div>
          <div><dt className="text-slate-500">Backlogs</dt><dd>{me.backlogs}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-slate-500">Academic details are verified and maintained by the placement cell.</p>
      </div>

      <form onSubmit={save} className="card space-y-4">
        <h2 className="font-semibold">Contact details</h2>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Full name"><input className="input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        </div>
        <Notice notice={notice} onClose={() => setNotice(null)} />
        <button className="btn">Save</button>
      </form>

      <ResumeUpload student={me} onUploaded={reload} />
    </div>
  );
}

/**
 * Resume upload with a progress bar (Axios onUploadProgress).
 * Client-side checks are only for fast feedback; the server checks MIME type,
 * size and the PDF signature independently and is the authority.
 */
function ResumeUpload({ student, onUploaded }) {
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(null);
  const [notice, setNotice] = useState(null);

  function choose(e) {
    const f = e.target.files[0];
    setNotice(null);
    setProgress(null);
    if (!f) return setFile(null);
    if (f.type !== 'application/pdf') {
      setFile(null);
      return setNotice({ type: 'error', text: 'Please choose a PDF file.' });
    }
    if (f.size > MAX_BYTES) {
      setFile(null);
      return setNotice({ type: 'error', text: `File is ${(f.size / 1024 / 1024).toFixed(1)} MB; the limit is 2 MB.` });
    }
    setFile(f);
  }

  async function upload() {
    const body = new FormData();
    body.append('resume', file);
    setProgress(0);
    setNotice(null);
    try {
      await api.post('/students/me/resume', body, {
        onUploadProgress: (e) => setProgress(e.total ? Math.round((e.loaded / e.total) * 100) : null),
      });
      setNotice({ type: 'success', text: 'Resume uploaded' });
      setFile(null);
      onUploaded();
    } catch (err) {
      setProgress(null);
      setNotice({ type: 'error', text: errorMessage(err) });
    }
  }

  return (
    <div className="card space-y-3">
      <h2 className="font-semibold">Resume</h2>
      {student.hasResume ? (
        <p className="text-sm">
          Current: <strong>{student.resumeOriginalName}</strong> (uploaded {fmtDate(student.resumeUploadedAt)}){' '}
          <button className="text-indigo-600 hover:underline" onClick={() => openResume(student.id).catch((e) => setNotice({ type: 'error', text: errorMessage(e) }))}>
            View
          </button>
        </p>
      ) : (
        <p className="text-sm text-amber-700">No resume uploaded yet. You need one to apply for jobs.</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <input type="file" accept="application/pdf" onChange={choose} className="text-sm" />
        <button className="btn" disabled={!file || (progress !== null && progress < 100)} onClick={upload}>
          Upload
        </button>
      </div>
      <p className="text-xs text-slate-500">PDF only, maximum 2 MB.</p>
      {progress !== null && (
        <div>
          <div className="h-2 w-full overflow-hidden rounded bg-slate-200">
            <div className="h-full bg-indigo-600 transition-all" style={{ width: `${progress}%` }} />
          </div>
          <p className="mt-1 text-xs text-slate-600">{progress}%</p>
        </div>
      )}
      <Notice notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}
