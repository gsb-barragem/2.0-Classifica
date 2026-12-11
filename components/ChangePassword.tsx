import React, { useContext, useState } from 'react';
import { supabase } from '../src/supabaseClient';
import { AuthContext } from '../src/contexts/AuthContext';
import { logActivity } from '../src/lib/auditService';
import { Key, Lock, ShieldCheck, Loader2, AlertCircle, CheckCircle2, Eye, EyeOff } from 'lucide-react';

interface ChangePasswordProps { forced?: boolean; onComplete?: () => void; }
export const ChangePassword: React.FC<ChangePasswordProps> = ({ forced = false, onComplete }) => {
  const { currentUser, refreshProfile } = useContext(AuthContext);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError(null); setSuccess(false);
    if (newPassword.length < 6) { setError('A nova senha deve ter pelo menos 6 caracteres.'); setLoading(false); return; }
    if (newPassword !== confirmPassword) { setError('A nova senha e a confirmação não coincidem.'); setLoading(false); return; }
    try {
      if (forced) {
        if (!currentUser?.forcePasswordChange) throw new Error('A troca obrigatória não está mais pendente. Atualize a página e entre novamente.');
      } else if (!currentPassword) {
        throw new Error('Informe sua senha atual para alterá-la.');
      } else {
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError || !user?.email) throw new Error('Não foi possível validar sua sessão.');
        const { error: verifyError } = await supabase.auth.signInWithPassword({ email: user.email, password: currentPassword });
        if (verifyError) throw new Error('A senha atual está incorreta.');
      }
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw new Error('Não foi possível atualizar a senha no Supabase Auth.');
      if (forced || currentUser?.forcePasswordChange) {
        const { error: rpcError } = await supabase.rpc('classifica_finish_password_change');
        if (rpcError) {
          throw new Error('Não foi possível concluir a validação de troca de senha no servidor.');
        }
      }
      await logActivity('PASSWORD_CHANGED');
      await refreshProfile();
      setSuccess(true); setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      if (forced) onComplete?.();
    } catch (err: any) { setError(err.message || 'Erro ao alterar senha.'); }
    finally { setLoading(false); }
  };

  const passwordField = (label: string, value: string, set: (value: string) => void, visible: boolean, toggle: () => void, required: boolean, autoComplete: string) => <div><label className="block text-sm font-bold text-slate-700 mb-1.5 flex items-center gap-2"><Lock size={16} className="text-slate-500"/>{label}</label><div className="relative"><input type={visible ? 'text' : 'password'} required={required} minLength={required ? 6 : undefined} autoComplete={autoComplete} className="w-full pl-4 pr-11 py-3 min-h-[44px] text-sm text-slate-900 placeholder:text-slate-500 rounded-xl border border-slate-300 outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-600 transition-all" placeholder={required ? 'Mínimo 6 caracteres' : 'Senha atual'} value={value} onChange={e=>set(e.target.value)}/><button type="button" aria-label={visible?'Ocultar senha':'Mostrar senha'} onClick={toggle} className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-slate-800 rounded-lg">{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></div>;

  return <div className="p-4 sm:p-6 md:p-10 max-w-[820px] mx-auto w-full animate-fade-in"><div className="mb-6 sm:mb-8"><h2 className="text-2xl sm:text-3xl font-bold text-slate-900 flex items-center gap-3"><Key className="text-emerald-600"/>{forced ? 'Atualize sua senha' : 'Alterar Senha'}</h2><p className="text-slate-600 text-sm sm:text-base mt-1">{forced ? 'Por segurança, defina uma senha pessoal antes de continuar.' : 'A senha é gerenciada pelo Supabase Auth.'}</p></div><div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden"><div className="p-5 sm:p-8"><form onSubmit={handleSubmit} className="space-y-6 max-w-md mx-auto"><div className="bg-slate-50 p-4 sm:p-5 rounded-xl border border-slate-200 flex items-center gap-4"><div className="bg-emerald-100 p-3 rounded-full text-emerald-700 shrink-0"><ShieldCheck size={24}/></div><div className="min-w-0"><p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Usuário autenticado</p><p className="text-slate-900 font-bold text-sm sm:text-base truncate">{currentUser?.name}</p><p className="text-slate-600 text-xs font-mono truncate">{currentUser?.email}</p></div></div><div className="space-y-4">{!forced && passwordField('Senha atual',currentPassword,setCurrentPassword,showCurrentPassword,()=>setShowCurrentPassword(!showCurrentPassword),true,'current-password')}{passwordField('Nova senha',newPassword,setNewPassword,showNewPassword,()=>setShowNewPassword(!showNewPassword),true,'new-password')}{passwordField('Confirmar nova senha',confirmPassword,setConfirmPassword,showConfirmPassword,()=>setShowConfirmPassword(!showConfirmPassword),true,'new-password')}</div>{error&&<div role="alert" className="p-4 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl flex items-center gap-3"><AlertCircle size={20} className="shrink-0"/>{error}</div>}{success&&<div role="status" className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm rounded-xl flex items-center gap-3"><CheckCircle2 size={20} className="shrink-0"/>Senha alterada com sucesso!</div>}<button type="submit" disabled={loading} className="w-full min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white py-3.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-50">{loading?<Loader2 className="animate-spin" size={20}/>:forced?'Salvar senha e continuar':'Atualizar senha'}</button></form></div>{!forced&&<div className="bg-slate-50 p-5 border-t border-slate-200 text-center"><p className="text-xs sm:text-sm text-slate-600">Se não conseguir acessar sua conta, entre em contato com um administrador.</p></div>}</div></div>;
};
