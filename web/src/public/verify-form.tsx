import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { ErrorBox, Field, Loading } from '../ui';
import { ResultCard } from './verify-result';
import type { VerifyResult } from './types';
import { useTranslation } from '../i18n';

/**
 * Formulaire de vérification (ID ou fichier PDF) + affichage du résultat.
 * Extrait de home.tsx pour être réutilisé sur la landing page
 * (et éventuellement sur une future page /verifier).
 * `autoFocus` retiré : sur la home il n'est plus le premier élément.
 */
export function VerifyForm() {
  const nav = useNavigate();
  const { t } = useTranslation();
  const [tab, setTab] = useState<'id' | 'file'>('id');
  const [id, setId] = useState('');
  const [res, setRes] = useState<VerifyResult | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const submitId = (e: FormEvent) => {
    e.preventDefault();
    const v = id.trim().toUpperCase();
    if (v) nav(`/verify/${encodeURIComponent(v)}`);
  };

  const sendFile = async (f: File) => {
    if (f.size > 10 * 1024 * 1024) {
      setErr(new Error('Le fichier dépasse 10 Mo.'));
      return;
    }
    setBusy(true);
    setErr(null);
    setRes(null);
    try {
      const fd = new FormData();
      fd.append('file', f);
      setRes(await api<VerifyResult>('POST', '/public/verify-file', fd));
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="verify-box card">
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'id'}
            onClick={() => setTab('id')}
          >
            {t('tabId')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'file'}
            onClick={() => setTab('file')}
          >
            {t('tabFile')}
          </button>
        </div>

        {tab === 'id' ? (
          <form onSubmit={submitId} noValidate>
            <Field label={t('refLabel')} hint="Format : SC-2026-XXXXXXXXXX">
              <input
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder="SC-2026-ABCDEFGHJK"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                inputMode="text"
                maxLength={20}
              />
            </Field>
            <button type="submit" className="btn" disabled={!id.trim()}>
              {t('verifyBtn')}
            </button>
          </form>
        ) : (
          <div
            className={`drop ${over ? 'over' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const f = e.dataTransfer.files[0];
              if (f) sendFile(f);
            }}
          >
            <p>
              <strong>{t('dropFile')}</strong>
              <br />
              <span className="muted small">{t('fileHint')}</span>
            </p>
            <label className="btn secondary" style={{ display: 'inline-flex', width: 'auto' }}>
              {t('chooseFile')}
              <input
                type="file"
                accept="application/pdf"
                hidden
                onChange={(e) => e.target.files?.[0] && sendFile(e.target.files[0])}
              />
            </label>
          </div>
        )}

        {busy && (
          <div style={{ marginTop: 16 }}>
            <Loading rows={2} />
          </div>
        )}
        <div className="spacer" />
        <ErrorBox e={err} />
      </div>

      {res && (
        <div className="verify-box" style={{ marginTop: 20 }} aria-live="polite" aria-atomic="true">
          <ResultCard r={res} />
        </div>
      )}
    </>
  );
}