import React, { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { supabase } from '../src/supabaseClient';
import { AuthContext } from '../src/contexts/AuthContext';
import { User, UserRole } from '../types';
import { logActivity } from '../src/lib/auditService';
import ConfirmModal from './ui/ConfirmModal';
import {
  Users,
  UserPlus,
  Edit2,
  Check,
  X,
  Loader2,
  Search,
  AlertCircle,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Mail,
  BadgeCheck,
  Clock3,
  RefreshCw,
  UserX,
  UserCheck,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';

type AccessRequest = {
  id: string;
  auth_user_id: string;
  name: string;
  email: string;
  matricula: string;
  setor: string;
  perfil?: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_at: string;
};

type AppUser = {
  id: string;
  auth_user_id: string;
  username: string;
  email: string;
  name: string;
  matricula: string;
  setor: string;
  perfil?: string;
  role: UserRole;
  active: boolean;
  created_at?: string;
};

type FormProfile = {
  name: string;
  email: string;
  matricula: string;
  setor: string;
  perfil: string;
  role: UserRole;
  active: boolean;
};

const SECTORS = [
  'SETOR DE CLASSIFICAÇÃO DE BARRAGENS',
  'SETOR DE FISCALIZAÇÃO E MONITORAMENTO',
  'SETOR ADMINISTRATIVO',
  'COORDENADOR',
];

const PERFILS = [
  'Analista de Meio Ambiente',
  'Técnico de Meio Ambiente',
  'Residente Técnico',
  'Estagiário de Nível Superior',
  'Estagiário de Nível Médio',
  'Técnico de Desenvolvimento econômico e social',
];

const emptyProfile: FormProfile = {
  name: '',
  email: '',
  matricula: '',
  setor: '',
  perfil: '',
  role: 'Analista',
  active: true,
};

const inputClass =
  'w-full px-3.5 py-2.5 min-h-[42px] text-sm text-slate-900 rounded-xl border border-slate-300 bg-white outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 transition-colors';

export interface UserManagementProps {
  initialTab?: 'requests' | 'users';
  initialUsers?: AppUser[];
  initialRequests?: AccessRequest[];
  initialLoading?: boolean;
}

export function isSelfUserAccount(
  targetUser: Pick<AppUser, 'id' | 'auth_user_id'>,
  currentUser: Pick<User, 'id' | 'authUserId'> | null | undefined
): boolean {
  if (!currentUser) return false;
  if (targetUser.id === currentUser.id) return true;
  if (
    targetUser.auth_user_id &&
    currentUser.authUserId &&
    targetUser.auth_user_id === currentUser.authUserId
  ) {
    return true;
  }
  return false;
}

export async function toggleUserActiveStatus(
  targetUser: AppUser,
  currentUser: User | null | undefined,
  deps: {
    rpc: (
      fn: 'classifica_toggle_user_status',
      args: { p_user_id: string }
    ) => Promise<{ error: unknown }>;
    log: (
      action: 'USER_INACTIVATED' | 'USER_ACTIVATED',
      metadata: { userId: string }
    ) => Promise<unknown>;
  }
): Promise<{ ok: boolean; errorMessage?: string; nextActive?: boolean }> {
  if (currentUser?.role !== 'Administrador') {
    return {
      ok: false,
      errorMessage: 'Apenas administradores podem alterar o status do usuário.',
    };
  }
  if (isSelfUserAccount(targetUser, currentUser)) {
    return {
      ok: false,
      errorMessage: 'Você não pode inativar sua própria conta.',
    };
  }
  const { error: rpcError } = await deps.rpc('classifica_toggle_user_status', {
    p_user_id: targetUser.id,
  });
  if (rpcError) {
    return {
      ok: false,
      errorMessage: 'Erro ao alterar status do usuário.',
    };
  }
  await deps.log(targetUser.active ? 'USER_INACTIVATED' : 'USER_ACTIVATED', {
    userId: targetUser.id,
  });
  return { ok: true, nextActive: !targetUser.active };
}

export const UserManagement: React.FC<UserManagementProps> = ({
  initialTab = 'requests',
  initialUsers = [],
  initialRequests = [],
  initialLoading = true,
}) => {
  const { currentUser } = useContext(AuthContext);
  const [users, setUsers] = useState<AppUser[]>(initialUsers);
  const [requests, setRequests] = useState<AccessRequest[]>(initialRequests);
  const [loading, setLoading] = useState(initialLoading);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'requests' | 'users'>(initialTab);
  const [requestEdit, setRequestEdit] = useState<AccessRequest | null>(null);
  const [userEdit, setUserEdit] = useState<AppUser | null>(null);
  const [addingUser, setAddingUser] = useState(false);
  const [form, setForm] = useState<FormProfile>(emptyProfile);
  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    variant: 'danger' | 'warning' | 'info';
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    variant: 'warning',
    onConfirm: () => {},
  });

  const fetchAll = useCallback(async () => {
    if (currentUser?.role !== 'Administrador') return;
    setLoading(true);
    setError(null);
    try {
      const [userResult, requestResult] = await Promise.all([
        supabase.rpc('classifica_list_users'),
        supabase.rpc('classifica_list_access_requests'),
      ]);

      if (userResult.error) throw userResult.error;
      if (requestResult.error) throw requestResult.error;

      setUsers((userResult.data || []) as AppUser[]);
      setRequests((requestResult.data || []) as AccessRequest[]);
    } catch {
      setError('Não foi possível carregar usuários e solicitações via RPC segura. Verifique se as migrações SQL foram aplicadas.');
    } finally {
      setLoading(false);
    }
  }, [currentUser?.role]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const filteredUsers = useMemo(
    () =>
      users.filter((u) =>
        `${u.name} ${u.email} ${u.matricula}`.toLowerCase().includes(search.toLowerCase())
      ),
    [users, search]
  );
  const filteredRequests = useMemo(
    () =>
      requests.filter((r) =>
        `${r.name} ${r.email} ${r.matricula}`.toLowerCase().includes(search.toLowerCase())
      ),
    [requests, search]
  );

  const beginRequestEdit = (r: AccessRequest) => {
    setRequestEdit(r);
    setForm({
      name: r.name,
      email: r.email,
      matricula: r.matricula,
      setor: r.setor,
      perfil: r.perfil || '',
      role: 'Analista',
      active: true,
    });
    setError(null);
  };

  const beginUserEdit = (u: AppUser) => {
    setUserEdit(u);
    setForm({
      name: u.name,
      email: u.email || u.username,
      matricula: u.matricula || '',
      setor: u.setor || '',
      perfil: u.perfil || '',
      role: u.role,
      active: u.active,
    });
    setError(null);
  };

  const saveRequestDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestEdit) return;
    if (!form.name.trim() || !form.matricula.trim() || !SECTORS.includes(form.setor) || !PERFILS.includes(form.perfil)) {
      setError('Nome, matrícula, setor e perfil são obrigatórios.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: updateError } = await supabase.rpc('classifica_update_access_request', {
        p_request_id: requestEdit.id,
        p_name: form.name.trim(),
        p_email: form.email.trim().toLowerCase(),
        p_matricula: form.matricula.trim(),
        p_setor: form.setor,
        p_perfil: form.perfil,
      });
      if (updateError) throw updateError;
      setRequestEdit(null);
      await fetchAll();
    } catch {
      setError('Não foi possível salvar os dados revisados.');
    } finally {
      setBusy(false);
    }
  };

  const reviewRequest = async (r: AccessRequest, decision: 'approved' | 'rejected') => {
    const profile =
      requestEdit?.id === r.id
        ? form
        : {
            name: r.name,
            email: r.email,
            matricula: r.matricula,
            setor: r.setor,
            perfil: r.perfil || '',
            role: 'Analista' as UserRole,
            active: true,
          };

    if (profile.role !== 'Analista') {
      setError('Solicitações aprovadas recebem inicialmente o perfil Analista. Altere o nível depois da aprovação, se necessário.');
      return;
    }
    if (
      !profile.name.trim() ||
      !profile.email.trim() ||
      !profile.matricula.trim() ||
      !SECTORS.includes(profile.setor) ||
      !PERFILS.includes(profile.perfil)
    ) {
      setError('Revise nome, e-mail, matrícula, setor e perfil antes de analisar.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('classifica_review_access_request', {
        p_request_id: r.id,
        p_decision: decision,
        p_name: profile.name.trim(),
        p_email: profile.email.trim().toLowerCase(),
        p_matricula: profile.matricula.trim(),
        p_setor: profile.setor,
        p_perfil: profile.perfil,
      });
      if (rpcError) throw rpcError;

      await logActivity(decision === 'approved' ? 'ACCESS_REQUEST_APPROVED' : 'ACCESS_REQUEST_REJECTED', {
        requestId: r.id,
      });
      setRequestEdit(null);
      await fetchAll();
    } catch {
      setError('Não foi possível concluir a análise. Confira se a solicitação ainda está pendente e se as RPCs estão atualizadas.');
    } finally {
      setBusy(false);
    }
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (currentUser?.role !== 'Administrador') {
      setError('Apenas administradores podem atualizar perfis.');
      return;
    }
    if (!userEdit) return;
    if (isSelfUserAccount(userEdit, currentUser) && !form.active) {
      setError('Você não pode inativar sua própria conta.');
      return;
    }
    if (!form.name.trim() || !form.matricula.trim() || !SECTORS.includes(form.setor) || !PERFILS.includes(form.perfil)) {
      setError('Nome, matrícula, setor e perfil são obrigatórios.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: updateError } = await supabase.rpc('classifica_update_user_profile', {
        p_user_id: userEdit.id,
        p_name: form.name.trim(),
        p_matricula: form.matricula.trim(),
        p_setor: form.setor,
        p_perfil: form.perfil,
        p_role: form.role,
        p_active: form.active,
      });
      if (updateError) throw updateError;

      await logActivity('USER_PROFILE_UPDATED', { userId: userEdit.id });
      setUserEdit(null);
      toast.success('Perfil atualizado com sucesso.');
      await fetchAll();
    } catch {
      setError('Não foi possível atualizar o perfil.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = (u: AppUser) => {
    setConfirmState({
      isOpen: true,
      title: 'Redefinição Segura de Senha',
      message: `Deseja forçar a redefinição de senha para ${u.name}? Um link seguro de recuperação será enviado para o e-mail institucional (${u.email || u.username}) e a troca será exigida no próximo acesso.`,
      variant: 'warning',
      onConfirm: async () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        setBusy(true);
        try {
          const { error: rpcError } = await supabase.rpc('classifica_reset_user_password', {
            p_user_id: u.id,
          });
          if (rpcError) throw rpcError;

          const targetEmail = (u.email || u.username || '').trim().toLowerCase();
          if (targetEmail.includes('@')) {
            await supabase.auth.resetPasswordForEmail(targetEmail, {
              redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
            });
          }

          await logActivity('USER_PASSWORD_RESET', { userId: u.id });
          toast.success('Redefinição iniciada! Link de recuperação enviado ao e-mail institucional.');
          await fetchAll();
        } catch {
          toast.error('Não foi possível iniciar a redefinição de senha.');
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleToggleActive = async (u: AppUser) => {
    if (currentUser?.role !== 'Administrador') {
      toast.error('Apenas administradores podem alterar o status do usuário.');
      return;
    }
    if (isSelfUserAccount(u, currentUser)) {
      toast.error('Você não pode inativar sua própria conta.');
      return;
    }
    setBusy(true);
    try {
      const result = await toggleUserActiveStatus(u, currentUser, {
        rpc: async (fn, args) => await supabase.rpc(fn, args),
        log: (action, metadata) => logActivity(action, metadata),
      });
      if (!result.ok) {
        toast.error(result.errorMessage || 'Erro ao alterar status do usuário.');
        return;
      }
      toast.success(u.active ? 'Usuário inativado.' : 'Usuário ativado.');
      await fetchAll();
    } catch {
      toast.error('Erro ao alterar status do usuário.');
    } finally {
      setBusy(false);
    }
  };

  const saveNewUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !form.name.trim() ||
      !form.email.trim() ||
      !form.matricula.trim() ||
      !SECTORS.includes(form.setor) ||
      !PERFILS.includes(form.perfil)
    ) {
      setError('Todos os campos são obrigatórios.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('classifica_create_user_profile', {
        p_email: form.email.trim().toLowerCase(),
        p_name: form.name.trim(),
        p_matricula: form.matricula.trim(),
        p_setor: form.setor,
        p_perfil: form.perfil,
        p_role: form.role,
        p_active: form.active,
      });
      if (rpcError) throw rpcError;

      await logActivity('USER_CREATED', { role: form.role });
      setAddingUser(false);
      toast.success('Perfil pré-autorizado criado. O usuário deverá definir senha pessoal via recuperação ou painel Auth.');
      await fetchAll();
    } catch {
      setError('Não foi possível criar o usuário via RPC segura. Verifique se o e-mail já existe.');
    } finally {
      setBusy(false);
    }
  };

  if (currentUser?.role !== 'Administrador') {
    return (
      <div className="p-12 text-center">
        <ShieldAlert size={64} className="text-red-500 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-slate-800">Acesso Negado</h2>
        <p className="text-slate-500">Você não tem permissão para acessar esta área.</p>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 md:p-10 max-w-[1600px] mx-auto w-full animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 sm:mb-8">
        <div>
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-3">
            <Users className="text-emerald-600" />
            Gerenciar Usuários
          </h2>
          <p className="text-slate-600 text-sm sm:text-base mt-1">Revise solicitações de acesso e gerencie perfis autorizados.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setForm(emptyProfile);
              setAddingUser(true);
              setError(null);
            }}
            className="bg-emerald-600 text-white px-5 py-2.5 min-h-[42px] rounded-xl text-sm font-bold flex items-center gap-2 hover:bg-emerald-700 shadow-lg shadow-emerald-600/20 transition-all"
          >
            <UserPlus size={17} />
            Adicionar Usuário
          </button>
          <button
            type="button"
            onClick={() => void fetchAll()}
            disabled={loading}
            className="bg-white border border-slate-300 text-slate-700 px-5 py-2.5 min-h-[42px] rounded-xl text-sm font-bold flex items-center justify-center gap-2 hover:bg-slate-50"
          >
            <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
            Atualizar
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-5 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('requests')}
          className={`px-4 sm:px-5 py-3 font-bold text-sm border-b-2 transition-colors ${
            tab === 'requests' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Solicitações{' '}
          {pendingCount > 0 && (
            <span className="ml-1 px-2 py-0.5 bg-amber-100 text-amber-900 rounded-full text-xs tabular-nums">{pendingCount}</span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`px-4 sm:px-5 py-3 font-bold text-sm border-b-2 transition-colors tabular-nums ${
            tab === 'users' ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Usuários cadastrados ({users.length})
        </button>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/70 flex items-center gap-3">
          <Search size={18} className="text-slate-500 shrink-0" />
          <input
            type="search"
            placeholder="Buscar por nome, e-mail ou matrícula..."
            className="bg-transparent border-none outline-none text-sm text-slate-900 placeholder:text-slate-500 w-full"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {error && (
          <div role="alert" className="m-4 p-3.5 bg-red-50 border border-red-200 text-red-800 text-sm rounded-xl flex items-start gap-2">
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
            {error}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[860px]">
            <thead>
              <tr className="bg-slate-50 text-slate-600 text-xs uppercase tracking-wider font-bold">
                <th className="px-5 py-4 border-b border-slate-200">Pessoa</th>
                <th className="px-5 py-4 border-b border-slate-200">Matrícula</th>
                <th className="px-5 py-4 border-b border-slate-200">Setor / Perfil</th>
                <th className="px-5 py-4 border-b border-slate-200">
                  {tab === 'requests' ? 'Solicitado em / Situação' : 'Papel / Status'}
                </th>
                <th className="px-5 py-4 border-b border-slate-200 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-600">
                    <Loader2 className="animate-spin text-emerald-600 mx-auto mb-2" size={32} />
                    Carregando...
                  </td>
                </tr>
              ) : tab === 'requests' ? (
                filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-slate-600">
                      Nenhuma solicitação encontrada.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <div className="font-bold text-slate-900">{r.name}</div>
                        <div className="text-xs text-slate-600 flex items-center gap-1.5 mt-1">
                          <Mail size={13} className="text-slate-500" />
                          {r.email}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-sm text-slate-700 tabular-nums">
                        <span className="inline-flex items-center gap-1.5">
                          <BadgeCheck size={14} className="text-slate-500" />
                          {r.matricula}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-700">
                        <div className="font-semibold text-slate-900">{r.setor}</div>
                        <div className="text-slate-600 mt-0.5">{r.perfil || 'Perfil não informado'}</div>
                      </td>
                      <td className="px-5 py-4">
                        <div className="text-xs text-slate-600 flex items-center gap-1.5 tabular-nums">
                          <Clock3 size={13} className="text-slate-500" />
                          {new Date(r.requested_at).toLocaleString('pt-BR')}
                        </div>
                        <span
                          className={`inline-block mt-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                            r.status === 'pending'
                              ? 'bg-amber-100 text-amber-900'
                              : r.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {r.status === 'pending' ? 'Pendente' : r.status === 'approved' ? 'Aprovada' : 'Recusada'}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right">
                        {r.status === 'pending' ? (
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => beginRequestEdit(r)}
                              className="p-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                              title="Editar dados antes de analisar"
                            >
                              <Edit2 size={17} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void reviewRequest(r, 'approved')}
                              disabled={busy}
                              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Check size={15} />
                              Aprovar
                            </button>
                            <button
                              type="button"
                              onClick={() => void reviewRequest(r, 'rejected')}
                              disabled={busy}
                              className="px-3 py-2 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold rounded-lg inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <X size={15} />
                              Recusar
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-slate-600">Analisada</span>
                        )}
                      </td>
                    </tr>
                  ))
                )
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-slate-600">
                    Nenhum usuário encontrado.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <div className="font-bold text-slate-900">{u.name}</div>
                      <div className="text-xs text-slate-600 flex items-center gap-1.5 mt-1">
                        <Mail size={13} className="text-slate-500" />
                        {u.email || u.username}
                      </div>
                    </td>
                    <td className="px-5 py-4 text-sm text-slate-700 tabular-nums">{u.matricula || '—'}</td>
                    <td className="px-5 py-4 text-xs text-slate-700">
                      <div className="font-semibold text-slate-900">{u.setor || 'Não informado'}</div>
                      <div className="text-slate-600 mt-0.5">{u.perfil || '—'}</div>
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold ${
                          u.role === 'Administrador'
                            ? 'bg-purple-100 text-purple-800'
                            : u.role === 'Analista'
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {u.role === 'Administrador' ? (
                          <ShieldAlert size={12} />
                        ) : u.role === 'Analista' ? (
                          <ShieldCheck size={12} />
                        ) : (
                          <Shield size={12} />
                        )}{' '}
                        {u.role}
                      </span>
                      <span
                        className={`ml-2 inline-block px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          u.active ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {u.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => beginUserEdit(u)}
                          className="p-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg"
                          title="Editar perfil"
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResetPassword(u)}
                          className="p-2 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg"
                          title="Enviar redefinição segura de senha"
                        >
                          <RotateCcw size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          disabled={busy || isSelfUserAccount(u, currentUser)}
                          className={`p-2 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed ${
                            u.active
                              ? 'text-slate-600 hover:text-orange-700 hover:bg-orange-50'
                              : 'text-emerald-700 hover:bg-emerald-50'
                          }`}
                          title={
                            isSelfUserAccount(u, currentUser)
                              ? 'Você não pode inativar sua própria conta'
                              : u.active
                              ? 'Inativar usuário'
                              : 'Ativar usuário'
                          }
                        >
                          {u.active ? <UserX size={16} /> : <UserCheck size={16} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {(requestEdit || userEdit || addingUser) && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[95vh] overflow-y-auto custom-scrollbar">
            <div className="p-5 sm:p-6 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                  {addingUser ? 'Novo Usuário' : requestEdit ? 'Revisar solicitação' : 'Editar usuário'}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  {addingUser
                    ? 'Preencha os dados do novo usuário.'
                    : requestEdit
                    ? 'Ajuste as informações antes da decisão.'
                    : 'Atualize os dados de perfil, sem acesso às credenciais.'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Fechar modal"
                onClick={() => {
                  setRequestEdit(null);
                  setUserEdit(null);
                  setAddingUser(false);
                }}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>
            <form
              onSubmit={addingUser ? saveNewUser : requestEdit ? saveRequestDraft : saveUser}
              className="p-5 sm:p-6 space-y-4"
            >
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">Nome completo</label>
                <input
                  className={inputClass}
                  required
                  maxLength={160}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1.5">E-mail institucional / login</label>
                <input
                  type="email"
                  className={inputClass}
                  required
                  maxLength={254}
                  value={form.email}
                  disabled={!!userEdit || !!requestEdit}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
                {(userEdit || requestEdit) && (
                  <p className="text-xs text-slate-600 mt-1">O e-mail de autenticação não é alterado nesta tela.</p>
                )}
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Matrícula</label>
                <input
                  className={inputClass}
                  required
                  maxLength={40}
                  value={form.matricula}
                  onChange={(e) => setForm({ ...form, matricula: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Setor</label>
                <select
                  className={inputClass}
                  required
                  value={form.setor}
                  onChange={(e) => setForm({ ...form, setor: e.target.value })}
                >
                  <option value="">Selecione</option>
                  {SECTORS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-bold text-slate-700 mb-1">Perfil Profissional</label>
                <select
                  className={inputClass}
                  required
                  value={form.perfil}
                  onChange={(e) => setForm({ ...form, perfil: e.target.value })}
                >
                  <option value="">Selecione</option>
                  {PERFILS.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </div>
              {(userEdit || addingUser) && (
                <>
                  <div>
                    <label className="block text-sm font-bold text-slate-700 mb-1">Papel</label>
                    <select
                      className={inputClass}
                      value={form.role}
                      onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                    >
                      <option>Administrador</option>
                      <option>Analista</option>
                      <option>Visualizador</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={form.active}
                      disabled={Boolean(userEdit && isSelfUserAccount(userEdit, currentUser))}
                      onChange={(e) => setForm({ ...form, active: e.target.checked })}
                    />
                    Usuário ativo
                  </label>
                </>
              )}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setRequestEdit(null);
                    setUserEdit(null);
                    setAddingUser(false);
                  }}
                  className="flex-1 px-4 py-2 rounded-lg border border-slate-200 font-bold text-slate-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-1 px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : addingUser ? (
                    'Criar Usuário'
                  ) : requestEdit ? (
                    'Salvar revisão'
                  ) : (
                    'Salvar'
                  )}
                </button>
              </div>
            </form>
            {requestEdit && (
              <div className="px-6 pb-6 flex gap-3">
                <button
                  onClick={() => void reviewRequest(requestEdit, 'approved')}
                  disabled={busy}
                  className="flex-1 px-4 py-2 rounded-lg bg-emerald-600 text-white font-bold flex items-center justify-center gap-2"
                >
                  <Check size={17} />
                  Aprovar
                </button>
                <button
                  onClick={() => void reviewRequest(requestEdit, 'rejected')}
                  disabled={busy}
                  className="flex-1 px-4 py-2 rounded-lg bg-red-50 text-red-700 font-bold flex items-center justify-center gap-2"
                >
                  <X size={17} />
                  Recusar
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        variant={confirmState.variant}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
