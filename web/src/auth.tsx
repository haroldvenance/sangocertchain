import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { get, post, setActiveOrg } from './api';

export interface Membership { 
  orgId: string; 
  orgName: string; 
  orgLogo: string | null;
  orgStatus: string; 
  role: string; 
  permissions: string[]; 
  requireApproval: boolean 
}

export interface Me { 
  user: { id: string; email: string; firstName: string; lastName: string }; 
  isPlatformAdmin: boolean; 
  mfaEnabled: boolean; 
  mustSetupMfa: boolean; 
  memberships: Membership[]; 
  activeOrgId: string | null 
}

interface Ctx { 
  me: Me | null; 
  loading: boolean; 
  refresh: () => Promise<void>; 
  logout: () => Promise<void>; 
  active?: Membership; 
  can: (p: string) => boolean 
}

const C = createContext<Ctx>(null as any);
export const useAuth = () => useContext(C);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null); 
  const [loading, setLoading] = useState(true);

  const refresh = async () => { 
    try { 
      const m = await get<Me>('/auth/me'); 
      if (m.activeOrgId) setActiveOrg(m.activeOrgId); 
      setMe(m); 
    } catch { 
      setMe(null); 
    } finally { 
      setLoading(false); 
    } 
  };

  useEffect(() => { refresh(); }, []);

  const logout = async () => { 
    await post('/auth/logout').catch(() => undefined); 
    setMe(null); 
  };

  const active = me?.memberships.find((m) => m.orgId === me.activeOrgId) ?? me?.memberships[0];

  return (
    <C.Provider value={{ me, loading, refresh, logout, active, can: (p) => !!active?.permissions.includes(p) }}>
      {children}
    </C.Provider>
  );
}
