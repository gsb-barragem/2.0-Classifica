import React, { useEffect, useState, useMemo, useContext } from 'react';
import { supabase } from '../src/supabaseClient';
import { format } from 'date-fns';
import { AuthContext } from '../src/contexts/AuthContext';
import {
  Shield,
  Search,
  Filter,
  User,
  Activity,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  AlertTriangle,
  Monitor,
  Smartphone,
  Info,
  Table,
  CheckCircle2,
  XCircle,
  Trash2,
  RotateCcw as RotateCcwIcon,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'sonner';
import { extractDisplayFields, formatAuditActionLabel } from '../src/utils/fieldLabels';

interface AuditLog {
  id: string;
  created_at: string;
  user_email: string;
  user_name: string;
  user_role?: string;
  action: string;
  details: any;
  user_agent?: string;
}

export const AuditLogs: React.FC = () => {
  const { currentUser } = useContext(AuthContext);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(0);
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [activeFilter, setActiveFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const pageSize = 20;

  const isAdmin = currentUser?.role === 'Administrador';

  const fetchLogs = async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const rpcRes = await supabase.rpc('classifica_list_audit_logs', {
        p_limit: pageSize,
        p_offset: page * pageSize,
      });

      if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        setLogs(rpcRes.data as AuditLog[]);
      } else {
        const { data, error } = await supabase
          .from('audit_logs')
          .select('id, created_at, user_email, user_name, user_role, action, details, user_agent')
          .order('created_at', { ascending: false })
          .range(page * pageSize, (page + 1) * pageSize - 1);

        if (!error && data) {
          setLogs(data as AuditLog[]);
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      void fetchLogs();
    } else {
      setLoading(false);
    }
  }, [page, isAdmin]);

  const filteredLogs = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return logs.filter((log) => {
      const actionLabel = formatAuditActionLabel(log.action).toLowerCase();
      const readableDetails = extractDisplayFields(log.details, { omitTechnicalIds: true })
        .map((d) => `${d.label} ${d.value}`)
        .join(' ')
        .toLowerCase();
      const matchesSearch =
        (log.user_email || '').toLowerCase().includes(term) ||
        (log.user_name || '').toLowerCase().includes(term) ||
        (log.action || '').toLowerCase().includes(term) ||
        actionLabel.includes(term) ||
        readableDetails.includes(term);

      const matchesAction = activeFilter === 'ALL' || log.action === activeFilter;
      const matchesRole = roleFilter === 'ALL' || log.user_role === roleFilter;

      return matchesSearch && matchesAction && matchesRole;
    });
  }, [logs, searchTerm, activeFilter, roleFilter]);

  const stats = useMemo(() => {
    const total = logs.length;
    const logins = logs.filter((l) => l.action === 'LOGIN_SUCCESS').length;
    const fails = logs.filter((l) => l.action === 'LOGIN_FAIL').length;

    const userCounts: Record<string, number> = {};
    logs.forEach((l) => {
      const key = l.user_name || l.user_email || 'Sistema';
      userCounts[key] = (userCounts[key] || 0) + 1;
    });
    const mostActive = Object.entries(userCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '-';

    return { total, logins, fails, mostActive };
  }, [logs]);

  if (!isAdmin) {
    return (
      <div className="p-12 text-center">
        <AlertTriangle size={64} className="text-red-500 mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-slate-800">Acesso Negado</h2>
        <p className="text-slate-500">Você não tem permissão para acessar esta área.</p>
      </div>
    );
  }

  const exportToCSV = () => {
    const headers = ['Data/Hora', 'Usuário', 'Perfil', 'Ação', 'Dispositivo', 'Detalhes'];
    const rows = filteredLogs.map((log) => {
      const detailsText = extractDisplayFields(log.details, { omitTechnicalIds: true })
        .map((d) => `${d.label}: ${d.value}`)
        .join(' | ');
      return [
        format(new Date(log.created_at), 'dd/MM/yyyy HH:mm:ss'),
        log.user_name,
        log.user_role || '-',
        formatAuditActionLabel(log.action),
        log.user_agent || '-',
        detailsText.replace(/"/g, '""'),
      ];
    });

    const csvContent = [
      headers.join(','),
      ...rows.map((r) => r.map((cell) => `"${cell}"`).join(',')),
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `audit_logs_${format(new Date(), 'yyyy-MM-dd')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Logs exportados com sucesso!');
  };

  const getActionBadge = (action: string) => {
    const label = formatAuditActionLabel(action);
    switch (action) {
      case 'LOGIN_SUCCESS':
        return (
          <span className="inline-flex items-center gap-1 text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full text-xs font-bold border border-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" /> {label}
          </span>
        );
      case 'LOGIN_FAIL':
        return (
          <span className="inline-flex items-center gap-1 text-red-700 bg-red-50 px-2.5 py-1 rounded-full text-xs font-bold border border-red-200">
            <AlertTriangle className="w-3.5 h-3.5" /> {label}
          </span>
        );
      case 'DELETE_OPINION':
      case 'DELETE_OFICIO':
      case 'DELETE_NOTIFICACAO':
      case 'USER_DELETED':
        return (
          <span className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full text-xs font-bold border border-amber-200">
            <Trash2 className="w-3.5 h-3.5" /> {label}
          </span>
        );
      case 'DOWNLOAD_DOCUMENT':
        return (
          <span className="inline-flex items-center gap-1 text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full text-xs font-bold border border-blue-200">
            <Download className="w-3.5 h-3.5" /> {label}
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 bg-slate-100 text-slate-700 border border-slate-200 rounded-full text-xs font-bold inline-block">
            {label}
          </span>
        );
    }
  };

  const getDeviceIcon = (ua?: string) => {
    if (!ua) return <Activity className="w-4 h-4 text-slate-400" />;
    if (ua.includes('Mobi')) return <Smartphone className="w-4 h-4 text-slate-500" />;
    return <Monitor className="w-4 h-4 text-slate-500" />;
  };

  return (
    <div className="p-4 sm:p-6 md:p-10 max-w-[1600px] mx-auto space-y-6 sm:space-y-8 animate-fade-in">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight flex items-center gap-3">
            <div className="w-11 h-11 bg-emerald-600 rounded-2xl flex items-center justify-center shadow-lg shadow-emerald-600/20 shrink-0">
              <Shield className="w-6 h-6 text-white" />
            </div>
            Central de Auditoria
          </h1>
          <p className="text-slate-600 text-sm sm:text-base mt-1 font-medium">
            Monitoramento inteligente de integridade, acessos e integrações do ecossistema.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative group flex-1 sm:flex-initial">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-emerald-600 transition-colors" />
            <input
              type="text"
              placeholder="Buscar logs..."
              aria-label="Buscar logs"
              className="pl-10 pr-4 py-2.5 min-h-[42px] bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder:text-slate-500 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-all outline-none w-full md:w-80 shadow-sm"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <button
            type="button"
            onClick={exportToCSV}
            className="flex items-center gap-2 px-4 py-2.5 min-h-[42px] bg-white border border-slate-300 rounded-xl hover:bg-slate-50 transition-all shadow-sm font-bold text-sm text-slate-700 active:scale-95"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            Exportar CSV
          </button>
          <button
            type="button"
            aria-label="Atualizar logs"
            onClick={() => void fetchLogs()}
            className="p-2.5 min-w-[42px] min-h-[42px] flex items-center justify-center bg-emerald-50 text-emerald-700 rounded-xl hover:bg-emerald-100 transition-colors shadow-sm border border-emerald-200"
          >
            <RotateCcwIcon className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Eventos Capturados', value: stats.total, icon: Activity, color: 'text-emerald-700', bg: 'bg-emerald-50' },
          { label: 'Logins com Sucesso', value: stats.logins, icon: CheckCircle2, color: 'text-blue-700', bg: 'bg-blue-50' },
          { label: 'Alertas de Segurança', value: stats.fails, icon: AlertTriangle, color: 'text-red-700', bg: 'bg-red-50' },
          { label: 'Analista Mais Ativo', value: stats.mostActive, icon: User, color: 'text-amber-700', bg: 'bg-amber-50' },
        ].map((kpi, i) => (
          <div key={i} className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition-all flex items-center gap-4 group">
            <div className={`w-12 h-12 ${kpi.bg} rounded-xl flex items-center justify-center shrink-0`}>
              <kpi.icon className={`w-6 h-6 ${kpi.color}`} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">{kpi.label}</p>
              <p className="text-xl font-black text-slate-900 truncate tabular-nums">{kpi.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-4 sm:gap-6 bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2 text-slate-700 font-bold text-xs uppercase tracking-wider">
          <Filter className="w-4 h-4 text-slate-600" /> Filtrar ações:
        </div>

        <div className="relative flex-1 sm:flex-initial min-w-[200px]">
          <select
            aria-label="Filtrar por ação"
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value)}
            className="appearance-none w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 min-h-[42px] text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 shadow-sm cursor-pointer pr-10 transition-all"
          >
            <option value="ALL">Todas as Ações</option>
            <option value="LOGIN_SUCCESS">Login realizado</option>
            <option value="LOGIN_FAIL">Falha de login</option>
            <option value="CREATE_OPINION">Parecer emitido</option>
            <option value="EDIT_OPINION">Parecer editado</option>
            <option value="DELETE_OPINION">Parecer excluído</option>
            <option value="DELETE_OFICIO">Ofício excluído</option>
            <option value="DELETE_NOTIFICACAO">Notificação excluída</option>
            <option value="DOWNLOAD_DOCUMENT">Download de documento</option>
            <option value="USER_CREATED">Usuário cadastrado</option>
            <option value="USER_PROFILE_UPDATED">Perfil de usuário atualizado</option>
            <option value="USER_ACTIVATED">Usuário ativado</option>
            <option value="USER_INACTIVATED">Usuário inativado</option>
            <option value="USER_PASSWORD_RESET">Redefinição de senha</option>
            <option value="PASSWORD_CHANGED">Senha alterada</option>
            <option value="ACCESS_REQUEST_APPROVED">Solicitação de acesso aprovada</option>
            <option value="ACCESS_REQUEST_REJECTED">Solicitação de acesso recusada</option>
            <option value="USER_DELETED">Usuário excluído</option>
            <option value="ECOSYSTEM_ENTITY_CREATED">Cadastro enviado ao Ecossistema</option>
            <option value="ECOSYSTEM_ENTITY_UPDATED">Cadastro atualizado no Ecossistema</option>
            <option value="ECOSYSTEM_CHANGE_REQUEST_SENT">Solicitação de alteração enviada</option>
            <option value="ECOSYSTEM_CHANGE_REQUEST_REVIEWED">Solicitação de alteração avaliada</option>
            <option value="ECOSYSTEM_SYNC_PRODUCT">Sincronização com sistema externo</option>
            <option value="LOGOUT">Saída do sistema</option>
          </select>
          <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        <div className="relative flex-1 sm:flex-initial min-w-[180px]">
          <select
            aria-label="Filtrar por perfil"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="appearance-none w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 min-h-[42px] text-sm font-semibold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 shadow-sm cursor-pointer pr-10 transition-all"
          >
            <option value="ALL">Quaisquer Perfis</option>
            <option value="Administrador">Administrador</option>
            <option value="Analista">Analista</option>
            <option value="Visualizador">Visualizador</option>
          </select>
          <ChevronDown className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      <div className="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="px-5 py-4 text-xs font-bold text-slate-600 uppercase tracking-wider">Data Local</th>
                <th className="px-5 py-4 text-xs font-bold text-slate-600 uppercase tracking-wider">Operador</th>
                <th className="px-5 py-4 text-xs font-bold text-slate-600 uppercase tracking-wider">Função</th>
                <th className="px-5 py-4 text-xs font-bold text-slate-600 uppercase tracking-wider">Ação</th>
                <th className="px-5 py-4 text-xs font-bold text-slate-600 uppercase tracking-wider text-center">Dispositivo</th>
                <th className="px-5 py-4 text-xs font-bold text-slate-600 uppercase tracking-wider text-right">Detalhes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td colSpan={6} className="px-6 py-6 h-12 bg-slate-50/40"></td>
                  </tr>
                ))
              ) : filteredLogs.length > 0 ? (
                filteredLogs.map((log) => (
                  <motion.tr
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    key={log.id}
                    className="hover:bg-emerald-50/30 transition-colors group"
                  >
                    <td className="px-5 py-4 whitespace-nowrap tabular-nums">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-slate-800">
                          {format(new Date(log.created_at), 'dd/MM/yyyy')}
                        </span>
                        <span className="text-xs font-mono text-slate-600">
                          {format(new Date(log.created_at), 'HH:mm:ss')}
                        </span>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-col">
                        <span className="text-sm font-bold text-slate-900">{log.user_name}</span>
                        <span className="text-xs text-slate-600">{log.user_email}</span>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span className="text-xs font-bold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md">
                        {log.user_role || '-'}
                      </span>
                    </td>
                    <td className="px-5 py-4">{getActionBadge(log.action)}</td>
                    <td className="px-5 py-4 text-center">
                      <div className="flex justify-center">{getDeviceIcon(log.user_agent)}</div>
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        aria-label="Detalhes do evento"
                        onClick={() => setSelectedLog(log)}
                        className="p-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-all"
                      >
                        <Info className="w-5 h-5" />
                      </button>
                    </td>
                  </motion.tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <Search className="w-10 h-10 text-slate-400" />
                      <p className="text-slate-600 font-bold uppercase tracking-wider text-xs sm:text-sm">
                        Nenhum evento localizado nos registros
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="px-5 sm:px-8 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-bold text-slate-600 uppercase tracking-wider tabular-nums">
            {filteredLogs.length} eventos nesta página
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Página anterior"
              disabled={page === 0}
              onClick={() => setPage((p) => p - 1)}
              className="p-2.5 bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-all shadow-sm"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="w-10 h-10 bg-slate-900 text-white rounded-xl flex items-center justify-center font-bold text-sm tabular-nums shadow-sm">
              {page + 1}
            </div>
            <button
              type="button"
              aria-label="Próxima página"
              disabled={logs.length < pageSize}
              onClick={() => setPage((p) => p + 1)}
              className="p-2.5 bg-white border border-slate-300 text-slate-700 rounded-xl hover:bg-slate-50 disabled:opacity-50 transition-all shadow-sm"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {selectedLog && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedLog(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-md"
            ></motion.div>
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto custom-scrollbar"
            >
              <div className="h-2 bg-emerald-600"></div>
              <div className="p-5 sm:p-8 space-y-6">
                <div className="flex justify-between items-start gap-3">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">Detalhes do Evento</h2>
                    <p className="text-slate-600 mt-1 font-semibold text-xs uppercase tracking-wider">
                      Registro de auditoria
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Fechar detalhes"
                    onClick={() => setSelectedLog(null)}
                    className="p-2 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors text-slate-600 hover:text-slate-900"
                  >
                    <XCircle className="w-6 h-6" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">Operador</p>
                      <p className="font-bold text-slate-900 text-sm sm:text-base">{selectedLog.user_name}</p>
                      <p className="text-xs text-slate-600">{selectedLog.user_email}</p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">Ação Executada</p>
                      <div className="inline-block mt-1">{getActionBadge(selectedLog.action)}</div>
                    </div>
                  </div>
                  <div className="space-y-4 sm:border-l sm:border-slate-200 sm:pl-6">
                    <div>
                      <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">Temporalidade</p>
                      <p className="font-bold text-slate-900 text-sm sm:text-base tabular-nums">
                        {format(new Date(selectedLog.created_at), 'dd/MM/yyyy HH:mm:ss')}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">Perfil de Acesso</p>
                      <p className="font-bold text-emerald-700 text-sm sm:text-base">{selectedLog.user_role || '---'}</p>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-2xl p-4 sm:p-5 border border-slate-200">
                  <p className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Table className="w-4 h-4 text-slate-600" /> Informações do Evento
                  </p>
                  {(() => {
                    const detailsEntries = extractDisplayFields(selectedLog.details, {
                      omitTechnicalIds: true,
                    });
                    if (detailsEntries.length === 0) {
                      return (
                        <p className="text-xs sm:text-sm text-slate-600 bg-white p-3.5 rounded-xl border border-slate-200">
                          Sem informações adicionais registradas para este evento.
                        </p>
                      );
                    }
                    return (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {detailsEntries.map((item) => (
                          <div
                            key={item.key}
                            className="bg-white p-3 rounded-xl border border-slate-200 text-xs"
                          >
                            <span className="block font-bold text-slate-600">{item.label}</span>
                            <span className="font-medium text-slate-900 break-words mt-0.5 block">
                              {item.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {selectedLog.user_agent && (
                  <div>
                    <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                      Dispositivo / Navegador
                    </p>
                    <p className="text-xs text-slate-700 break-all leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                      {selectedLog.user_agent}
                    </p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
