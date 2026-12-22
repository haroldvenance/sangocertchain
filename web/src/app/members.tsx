import { useState } from 'react';
import { get, patch, post } from '../api';
import { Avatar, ErrorBox, Icon, Loading, PageHead, ROLES, StatCard, fmtDate, fmtDateTime } from '../ui';
import { Badge } from '../ui';
import { useAsync, useToast } from '../ui/hooks';

interface Member {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  role_code: string;
  status: string;
  mfa_enabled: boolean;
  last_login_at: string | null;
}
interface Invitation {
  id: string;
  email: string;
  role_code: string;
  expires_at: string;
  created_at: string;
}
interface MembersData {
  members: Member[];
  invitations: Invitation[];
}

export function Members() {
  const { data, error, loading, reload } = useAsync<MembersData>(
    (s) => get('/members', s),
    [],
  );
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('ISSUER');
  const [err, setErr] = useState<unknown>(null);
  const { show } = useToast();
  const byRole = (r: string) => data?.members.filter((m) => m.role_code === r).length ?? 0;

  return (
    <>
      <PageHead title="Équipe" sub="Gérez les membres, leurs rôles et leurs accès à la plateforme." />
      <ErrorBox e={error ?? err} />

      {data && (
        <div className="stats">
          <StatCard icon="users" tone="green" value={data.members.length} label="Membres" />
          <StatCard icon="shieldCheck" tone="violet" value={byRole('ORG_ADMIN')} label={ROLES.ORG_ADMIN} />
          <StatCard icon="pencil" tone="blue" value={byRole('ISSUER')} label={`${ROLES.ISSUER}s`} />
          <StatCard icon="award" tone="amber" value={byRole('APPROVER')} label={`${ROLES.APPROVER}s`} />
        </div>
      )}

      <form
        className="card row"
        style={{ marginBottom: 18, alignItems: 'flex-end' }}
        aria-label="Inviter un membre"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr(null);
          try {
            await post('/members/invite', { email, role });
            setEmail('');
            show('Invitation envoyée.', 'success');
            reload();
          } catch (x) {
            setErr(x);
          }
        }}
      >
        <div style={{ flex: 2, minWidth: 220 }}>
          <label htmlFor="invite-email">Inviter par e-mail</label>
          <input
            id="invite-email"
            name="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div style={{ flex: 1, minWidth: 170 }}>
          <label htmlFor="invite-role">Rôle</label>
          <select
            id="invite-role"
            name="role"
            value={role}
            onChange={(e) => setRole(e.target.value)}
          >
            {Object.entries(ROLES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn">
          <Icon name="userPlus" size={18} />
          Inviter
        </button>
      </form>

      {loading && !data ? (
        <Loading />
      ) : data ? (
        <>
          <div className="table-wrap">
            <table aria-label="Membres de l’organisme">
              <thead>
                <tr>
                  <th scope="col">Membre</th>
                  <th scope="col">Rôle</th>
                  <th scope="col">MFA</th>
                  <th scope="col">Dernière connexion</th>
                  <th scope="col">Statut</th>
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.members.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div className="cell-user">
                        <Avatar name={`${m.first_name} ${m.last_name}`} size={38} />
                        <div>
                          <strong>{m.first_name} {m.last_name}</strong>
                          <div className="muted small">{m.email}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <select
                        className={`role-select role-${m.role_code}`}
                        value={m.role_code}
                        aria-label={`Rôle de ${m.first_name} ${m.last_name}`}
                        onChange={async (e) => {
                          try {
                            await patch(`/members/${m.id}`, { role: e.target.value });
                            reload();
                          } catch (x) {
                            setErr(x);
                          }
                        }}
                      >
                        {Object.entries(ROLES).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                    </td>
                    <td>{m.mfa_enabled ? <span className="qty-pos" title="MFA activée"><Icon name="check" size={18} strokeWidth={3} /></span> : <span className="muted">—</span>}</td>
                    <td>{fmtDateTime(m.last_login_at)}</td>
                    <td><Badge s={m.status} /></td>
                    <td>
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={async () => {
                          try {
                            await patch(`/members/${m.id}`, {
                              status: m.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE',
                            });
                            reload();
                          } catch (x) {
                            setErr(x);
                          }
                        }}
                      >
                        {m.status === 'ACTIVE' ? 'Désactiver' : 'Réactiver'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.invitations.length > 0 && (
            <>
              <h3 style={{ marginTop: 24 }}>Invitations en attente</h3>
              <div className="table-wrap">
                <table aria-label="Invitations en attente">
                  <tbody>
                    {data.invitations.map((i) => (
                      <tr key={i.id}>
                        <td>{i.email}</td>
                        <td>{ROLES[i.role_code]}</td>
                        <td>Expire le {fmtDate(i.expires_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      ) : null}
    </>
  );
}