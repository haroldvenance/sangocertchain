import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { Alert, ErrorBox, Field, Loading } from '../ui';
import { ResultCard } from './verify-result';
import type { VerifyResult } from './types';

export function HomePage() {
  const nav = useNavigate();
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
    <div>
      <div className="hero">
        <h1>Vérifiez l’authenticité d’un certificat</h1>
        <p>
          Saisissez la référence imprimée sur le certificat, scannez son QR code ou déposez le
          fichier PDF. Le résultat est instantané et gratuit.
        </p>
      </div>

      <div className="verify-box card">
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'id'}
            onClick={() => setTab('id')}
          >
            Par référence
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'file'}
            onClick={() => setTab('file')}
          >
            Par fichier PDF
          </button>
        </div>

        {tab === 'id' ? (
          <form onSubmit={submitId} noValidate>
            <Field label="Référence du certificat" hint="Format : SC-2026-XXXXXXXXXX">
              <input
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder="SC-2026-ABCDEFGHJK"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                inputMode="text"
              />
            </Field>
            <button type="submit" className="btn" disabled={!id.trim()}>
              Vérifier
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
              <strong>Déposez le PDF ici</strong>
              <br />
              <span className="muted small">
                Le fichier n’est pas conservé : seule son empreinte est comparée.
              </span>
            </p>
            <label className="btn secondary" style={{ display: 'inline-flex', width: 'auto' }}>
              Choisir un fichier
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

      {!res && !busy && (
        <div className="card" style={{ marginTop: 20 }}>
          <h3>Comment ça marche ?</h3>
          <ol style={{ paddingLeft: 20, margin: 0, lineHeight: 1.8 }}>
            <li>
              <strong>Vous scannez</strong> le QR code du document ou saisissez sa référence.
            </li>
            <li>
              <strong>SangoCertChain</strong> recherche le certificat et vérifie son statut.
            </li>
            <li>
              <strong>La blockchain</strong> confirme que l’empreinte du document existait bien à
              la date d’émission.
            </li>
          </ol>
          <Alert kind="info" >
            <span>
              Aucune donnée personnelle n’est inscrite sur la blockchain. Seule une empreinte
              cryptographique du PDF y est publiée.
            </span>
          </Alert>
        </div>
      )}
    </div>
  );
}