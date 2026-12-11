
import React, { useState, useContext, useMemo, useEffect, useRef } from 'react';
import { Search, X, FileText, User, Building2, Calendar, ArrowRight, Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { DataContext, AppDocument } from '../src/contexts/DataContext';

interface GlobalSearchProps {
  onNavigate: (view: any, doc: AppDocument | null, viewOnly: boolean) => void;
}

export const GlobalSearch: React.FC<GlobalSearchProps> = ({ onNavigate }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { documents, loading } = useContext(DataContext);
  const searchRef = useRef<HTMLDivElement>(null);

  // Close search on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Handle ESC key
  useEffect(() => {
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  const results = useMemo(() => {
    if (!query.trim() || query.length < 2) return [];

    const searchTerm = query.toLowerCase();

    return documents.filter(doc => {
      // Helper to check fields
      const check = (val?: string | null) => val?.toLowerCase().includes(searchTerm);

      // Common fields across types
      const protocolo = (doc as any).protocolo || '';
      const processo = (doc as any).processo || (doc as any).numProcesso || (doc as any).nProcesso || '';
      const empreendedor = (doc as any).interessado || (doc as any).razaoSocial || (doc as any).empreendedor || (doc as any).nomeEmpreendedor || (doc as any).novoProprietario || (doc as any).antigoProprietario || '';
      const docIdent = (doc as any).cpfCnpj || (doc as any).novoDoc || (doc as any).antigoDoc || '';

      return (
        check(protocolo) ||
        check(processo) ||
        check(empreendedor) ||
        check(docIdent) ||
        check(doc.tipo_documento)
      );
    }).slice(0, 10); // Limit results for performance and UI
  }, [query, documents]);

  const handleSelect = (doc: AppDocument) => {
    let view: any = 'dashboard';
    if (doc.tipo_documento === 'Parecer Técnico') view = 'form';
    else if (doc.tipo_documento === 'Ofício de Pendências') view = 'oficio';
    else if (doc.tipo_documento === 'Não Obrigatoriedade') view = 'no-obligatory';
    else if (doc.tipo_documento === 'Indeferimento') view = 'rejection';
    else if (doc.tipo_documento === 'Transferência de Titularidade') view = 'transfer';

    onNavigate(view, doc, true);
    setIsOpen(false);
    setQuery('');
  };

  const getDocIcon = (type: string) => {
    switch (type) {
      case 'Parecer Técnico': return <FileText className="text-emerald-500" size={16} />;
      case 'Ofício de Pendências': return <FileText className="text-blue-500" size={16} />;
      case 'Não Obrigatoriedade': return <FileText className="text-amber-500" size={16} />;
      case 'Indeferimento': return <X className="text-rose-500" size={16} />;
      case 'Transferência de Titularidade': return <Building2 className="text-purple-500" size={16} />;
      default: return <FileText className="text-slate-500" size={16} />;
    }
  };

  const formatDocId = (doc: any) => {
    return doc.protocolo || doc.processo || doc.numProcesso || doc.nProcesso || 'S/N';
  };

  const formatOwner = (doc: any) => {
    return doc.interessado || doc.razaoSocial || doc.empreendedor || doc.nomeEmpreendedor || doc.novoProprietario || 'Não informado';
  };

  return (
    <div className="relative" ref={searchRef}>
      <div className="flex items-center">
        <div className={`
          flex items-center bg-slate-100 rounded-2xl px-3.5 py-2 transition-all duration-300 border border-transparent min-h-[40px]
          ${isOpen ? 'w-52 sm:w-64 md:w-80 bg-white border-emerald-500/40 shadow-lg ring-4 ring-emerald-500/10' : 'w-10 md:w-52 overflow-hidden'}
        `}>
          <Search 
            size={18} 
            className={`shrink-0 transition-colors cursor-pointer ${isOpen ? 'text-emerald-600' : 'text-slate-500'}`} 
            onClick={() => setIsOpen(true)}
          />
          <input 
            type="text"
            placeholder="Buscar documentos..."
            aria-label="Buscar documentos"
            className={`
              ml-2.5 bg-transparent border-none focus:outline-none text-sm font-medium text-slate-800 placeholder:text-slate-500 w-full
              ${!isOpen && 'hidden md:block'}
            `}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setIsOpen(true)}
          />
          {isOpen && query && (
            <button type="button" aria-label="Limpar busca" onClick={() => setQuery('')} className="ml-2 p-1 text-slate-500 hover:text-slate-800">
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>
        {isOpen && query.length >= 2 && (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            className="absolute top-full mt-2 left-0 md:left-auto md:right-0 w-[calc(100vw-2rem)] max-w-[460px] bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden z-[100]"
          >
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Resultados da busca</span>
              <span className="text-xs font-bold text-slate-600 tabular-nums">{results.length} encontrados</span>
            </div>

            <div className="max-h-[400px] overflow-y-auto custom-scrollbar">
              {loading ? (
                <div className="p-10 flex flex-col items-center justify-center gap-3">
                  <Loader2 className="animate-spin text-emerald-600" size={24} />
                  <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Sincronizando banco...</span>
                </div>
              ) : results.length > 0 ? (
                <div className="p-2 space-y-1">
                  {results.map((doc) => (
                    <button
                      key={doc.id}
                      onClick={() => handleSelect(doc)}
                      className="w-full text-left p-3.5 rounded-2xl hover:bg-slate-50 transition-all group flex items-start gap-3.5 border border-transparent hover:border-emerald-200"
                    >
                      <div className="mt-0.5 p-2 bg-slate-100 rounded-xl group-hover:bg-white transition-colors group-hover:shadow-sm shrink-0">
                        {getDocIcon(doc.tipo_documento)}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                            {doc.tipo_documento}
                          </span>
                          {doc.status === 'Concluído' ? (
                            <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">Finalizado</span>
                          ) : (
                            <span className="text-xs font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">Rascunho</span>
                          )}
                        </div>
                        <h4 className="text-sm font-bold text-slate-900 truncate group-hover:text-emerald-700 transition-colors">
                          {formatDocId(doc)}
                        </h4>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-slate-600">
                          <div className="flex items-center gap-1 min-w-0">
                            <User size={13} className="shrink-0 text-slate-500" />
                            <span className="text-xs font-medium truncate max-w-[180px]">{formatOwner(doc)}</span>
                          </div>
                          {(doc as any).data && (
                            <div className="flex items-center gap-1 shrink-0">
                              <Calendar size={13} className="shrink-0 text-slate-500" />
                              <span className="text-xs font-medium tabular-nums">{new Date((doc as any).data).toLocaleDateString('pt-BR')}</span>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="self-center text-slate-400 group-hover:text-emerald-600 transition-colors shrink-0">
                        <ArrowRight size={16} />
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="p-10 text-center">
                  <div className="w-14 h-14 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-3">
                    <Search className="text-slate-400" size={28} />
                  </div>
                  <p className="text-sm font-bold text-slate-900 mb-1 tracking-tight">Nenhum resultado encontrado</p>
                  <p className="text-xs font-medium text-slate-600">Verifique os dados informados e tente novamente.</p>
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-center">
              <p className="text-xs font-semibold text-slate-600">
                Pressione <kbd className="bg-white px-2 py-0.5 rounded border border-slate-300 shadow-sm mx-1 font-mono text-slate-800">ESC</kbd> para fechar
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
