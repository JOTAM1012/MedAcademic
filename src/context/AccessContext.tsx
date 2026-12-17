import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from './AuthContext';

// Papel e acesso vindos do servidor (função my_access no Supabase). Tudo que é sensível
// (ver usuários, bloquear, excluir, avisos, manutenção) é checado de novo no banco.
export type AccessRole = 'owner' | 'moderator' | null;
export type SubStatus = 'trialing' | 'pending' | 'active' | 'past_due' | 'canceled' | 'expired';

/** Dias inteiros que faltam até uma data (0 quando já passou) */
export const daysUntil = (iso: string | null) => {
  if (!iso) return 0;
  const ms = new Date(iso).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 86_400_000) : 0;
};

export interface AccessState {
  loaded: boolean;
  role: AccessRole;
  isOwner: boolean;
  isAdmin: boolean;
  blocked: boolean;
  blockReason?: string | null;
  plan: string;
  lifetime: boolean;
  /** Acesso completo (teste grátis, assinatura em dia, vitalício ou Dono/Moderador). Sem ele, só leitura. */
  isPremium: boolean;
  subStatus: SubStatus | null;
  trialEndsAt: string | null;
  billingCycle: 'monthly' | 'semiannual' | 'yearly' | null;
  /** Valor que a assinatura cobra (guarda o preço de fundador) */
  billingPrice: number | null;
  periodEnd: string | null;
  hasSubscription: boolean;
  maintenance: boolean;
  maintenanceMessage?: string | null;
  refresh: () => Promise<void>;
}

const DEFAULT: AccessState = {
  loaded: false,
  role: null,
  isOwner: false,
  isAdmin: false,
  blocked: false,
  plan: 'free',
  lifetime: false,
  // Antes da resposta do servidor ninguém fica em "só leitura" (o servidor confere de novo ao gravar)
  isPremium: true,
  subStatus: null,
  trialEndsAt: null,
  billingCycle: null,
  billingPrice: null,
  periodEnd: null,
  hasSubscription: false,
  maintenance: false,
  refresh: async () => {},
};

// Só no site local de teste (build "localtest", sem servidor): simular teste grátis/assinatura.
// Nunca vale no site publicado.
const readLocalPreview = (): Partial<AccessState> | null => {
  if (import.meta.env.MODE !== 'localtest') return null;
  try {
    const raw = localStorage.getItem('medacademic_preview_access');
    return raw ? (JSON.parse(raw) as Partial<AccessState>) : null;
  } catch {
    return null;
  }
};

const AccessContext = createContext<AccessState>(DEFAULT);

// Último acesso confirmado pelo servidor, por usuário. Sem internet ou com erro na checagem,
// o app usa esta cópia por até 7 dias, em vez de tratar a conta como "comum" sem papel nem plano
// (ou de liberar algo que estava bloqueado).
const ACCESS_CACHE_MAX_MS = 7 * 24 * 60 * 60 * 1000;
const accessCacheKey = (uid: string) => `medacademic_access_cache_${uid}`;
type CachedAccess = Omit<AccessState, 'refresh' | 'loaded'>;
const readAccessCache = (uid: string): CachedAccess | null => {
  try {
    const raw = localStorage.getItem(accessCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; access: CachedAccess };
    if (!parsed?.access || Date.now() - parsed.savedAt > ACCESS_CACHE_MAX_MS) return null;
    return parsed.access;
  } catch {
    return null;
  }
};
const writeAccessCache = (uid: string, access: CachedAccess) => {
  try {
    localStorage.setItem(accessCacheKey(uid), JSON.stringify({ savedAt: Date.now(), access }));
  } catch {
    // sem espaço: segue sem cópia
  }
};

export const AccessProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { cloudUserId } = useAuth();
  const [state, setState] = useState<Omit<AccessState, 'refresh'>>(DEFAULT);
  // Troca de conta: o papel/plano da conta anterior não vale para a nova nem por um instante
  const [stateUser, setStateUser] = useState<string | null>(cloudUserId);
  if (stateUser !== cloudUserId) {
    setStateUser(cloudUserId);
    setState(cloudUserId ? { ...DEFAULT, ...(readAccessCache(cloudUserId) || {}), loaded: false } : DEFAULT);
  }

  const refresh = useCallback(async () => {
    if (!supabase || !cloudUserId) {
      // Só no desenvolvimento local: pré-visualizar a interface do Dono (o servidor nunca é afetado)
      if (import.meta.env.DEV && localStorage.getItem('medacademic_dev_role') === 'owner') {
        setState({ ...DEFAULT, loaded: true, role: 'owner', isOwner: true, isAdmin: true, plan: 'vitalicio', lifetime: true, maintenance: localStorage.getItem('medacademic_dev_maint') === '1' });
        return;
      }
      setState({ ...DEFAULT, ...(readLocalPreview() || {}), loaded: true });
      return;
    }
    const { data, error } = await supabase.rpc('my_access');
    if (error || !data) {
      // Offline ou erro: mantém o último acesso confirmado (até 7 dias); sem cópia, segue como conta comum
      const cached = readAccessCache(cloudUserId);
      setState((s) => ({ ...s, ...(cached || {}), loaded: true }));
      return;
    }
    const d = data as Record<string, any>;
    const role = (d.role as AccessRole) || null;
    const access: CachedAccess = {
      role,
      isOwner: role === 'owner',
      isAdmin: role === 'owner' || role === 'moderator',
      blocked: !!d.blocked,
      blockReason: d.block_reason,
      plan: d.plan || 'free',
      lifetime: !!d.lifetime,
      // Servidor antigo (sem is_premium): não bloqueia ninguém
      isPremium: d.is_premium === undefined ? true : !!d.is_premium,
      subStatus: (d.status as SubStatus) || null,
      trialEndsAt: d.trial_ends_at || null,
      billingCycle: ['monthly', 'semiannual', 'yearly'].includes(d.billing_cycle) ? d.billing_cycle : null,
      billingPrice: d.billing_price == null ? null : Number(d.billing_price),
      periodEnd: d.current_period_end || null,
      hasSubscription: !!d.has_subscription,
      maintenance: !!d.maintenance,
      maintenanceMessage: d.maintenance_message,
    };
    // Manutenção é passageira: não fica na cópia (sem internet, ninguém fica preso na tela de manutenção)
    writeAccessCache(cloudUserId, { ...access, maintenance: false, maintenanceMessage: null });
    setState({ loaded: true, ...access });
  }, [cloudUserId]);

  useEffect(() => {
    refresh();
    if (!cloudUserId) return;
    const t = window.setInterval(refresh, 5 * 60 * 1000);
    const onFocus = () => refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', onFocus);
    };
  }, [refresh, cloudUserId]);

  return <AccessContext.Provider value={{ ...state, refresh }}>{children}</AccessContext.Provider>;
};

export const useAccess = () => useContext(AccessContext);
