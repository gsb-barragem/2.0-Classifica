import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { AuthContext } from '../src/contexts/AuthContext';
import type { AdministraS2sClientDeps } from '../src/services/administraService';
import {
  buildEmpreendedorReferenciaExterna,
  dispatchCadastrarEmpreendedorS2s,
  EMPREENDEDOR_S2S_STATUS_LABELS,
  type EmpreendedorS2sUiState,
  INITIAL_EMPREENDEDOR_S2S_UI_STATE,
} from '../src/utils/empreendedorCadastroS2s';

export interface EmpreendedorAdministraS2sCardProps {
  nome: string;
  cpfCnpj: string;
  municipio?: string | null;
  empreendedorId?: string;
  documentoId?: string | null;
  origemDocumentoTipo:
    | 'parecer'
    | 'oficio'
    | 'nao_obrigatoriedade'
    | 'indeferimento'
    | 'transferencia_titularidade';
  readOnly?: boolean;
  onEmpreendedorLinked: (
    empreendedorId: string,
    canonicalNome?: string,
    canonicalCpfCnpj?: string
  ) => void;
  initialUiState?: EmpreendedorS2sUiState;
  submitDeps?: AdministraS2sClientDeps;
}

function generateDraftRefId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `draft_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const STATUS_BADGE_STYLES: Record<EmpreendedorS2sUiState['status'], string> = {
  nao_enviado: 'bg-slate-100 text-slate-700 border-slate-300',
  enviando: 'bg-blue-50 text-blue-800 border-blue-200',
  concluido: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  aguardando_politica_configuracao:
    'bg-amber-100 text-amber-900 border-amber-300',
  erro_definitivo: 'bg-red-100 text-red-800 border-red-300',
};

const CARD_CONTAINER_STYLES: Record<EmpreendedorS2sUiState['status'], string> = {
  nao_enviado: 'bg-white border-slate-200',
  enviando: 'bg-blue-50/40 border-blue-200',
  concluido: 'bg-emerald-50/60 border-emerald-200',
  aguardando_politica_configuracao: 'bg-amber-50/70 border-amber-200',
  erro_definitivo: 'bg-red-50/70 border-red-200',
};

export const EmpreendedorAdministraS2sCard: React.FC<
  EmpreendedorAdministraS2sCardProps
> = ({
  nome,
  cpfCnpj,
  municipio,
  empreendedorId,
  documentoId,
  origemDocumentoTipo,
  readOnly = false,
  onEmpreendedorLinked,
  initialUiState = INITIAL_EMPREENDEDOR_S2S_UI_STATE,
  submitDeps,
}) => {
  const { currentUser } = useContext(AuthContext);
  const [draftRefId] = useState<string>(() => generateDraftRefId());
  const [uiState, setUiState] = useState<EmpreendedorS2sUiState>(initialUiState);
  const [validationError, setValidationError] = useState<string | null>(null);

  const prevEmpIdRef = useRef<string | undefined>(empreendedorId);
  const isFirstInputMountRef = useRef(true);

  useEffect(() => {
    const prevId = prevEmpIdRef.current;
    prevEmpIdRef.current = empreendedorId;
    if (prevId && !empreendedorId && uiState.status === 'concluido') {
      setUiState(INITIAL_EMPREENDEDOR_S2S_UI_STATE);
    }
  }, [empreendedorId, uiState.status]);

  useEffect(() => {
    if (isFirstInputMountRef.current) {
      isFirstInputMountRef.current = false;
      return;
    }
    setValidationError(null);
    setUiState((prev) =>
      prev.status === 'erro_definitivo' ? INITIAL_EMPREENDEDOR_S2S_UI_STATE : prev
    );
  }, [nome, cpfCnpj, municipio]);

  const referenciaExterna = useMemo(
    () =>
      buildEmpreendedorReferenciaExterna({
        origemDocumentoTipo,
        documentoId,
        draftRefId,
      }),
    [origemDocumentoTipo, documentoId, draftRefId]
  );

  // Se já existe empreendedor vinculado pela Base Central e não foi recém-criado nesta sessão S2S, não exibe botão de novo cadastro.
  if (empreendedorId && uiState.status !== 'concluido') {
    return null;
  }

  if (readOnly && uiState.status === 'nao_enviado') {
    return null;
  }

  const isSending = uiState.status === 'enviando';
  const isViewer = currentUser?.role === 'Visualizador';
  const statusLabel = EMPREENDEDOR_S2S_STATUS_LABELS[uiState.status];

  const handleCadastrar = async () => {
    if (readOnly || isSending) return;
    setValidationError(null);

    const prevState = uiState;
    setUiState((prev) => ({
      ...prev,
      status: 'enviando',
      message: null,
    }));

    const outcome = await dispatchCadastrarEmpreendedorS2s({
      nome,
      cpfCnpj,
      municipio,
      origemDocumentoTipo,
      documentoId,
      draftRefId,
      currentUser,
      previousState: prevState,
      deps: submitDeps,
    });

    if (outcome.kind === 'validation_error') {
      setUiState(prevState.status === 'enviando' ? INITIAL_EMPREENDEDOR_S2S_UI_STATE : prevState);
      setValidationError(outcome.message);
      toast.warning(outcome.message);
      return;
    }

    setUiState(outcome.uiState);

    if (outcome.uiState.status === 'concluido') {
      if (outcome.uiState.entidadeIdRetorno) {
        onEmpreendedorLinked(
          outcome.uiState.entidadeIdRetorno,
          outcome.dados.nome,
          outcome.dados.cpf_cnpj
        );
      }
      toast.success(outcome.uiState.message || 'Empreendedor cadastrado no Administra.');
    } else if (outcome.uiState.status === 'aguardando_politica_configuracao') {
      toast.warning(
        outcome.uiState.message ||
          'Envio aguardando política ou configuração ativa no Administra (retentável).'
      );
    } else if (outcome.uiState.status === 'erro_definitivo') {
      toast.error(
        outcome.uiState.message || 'Erro definitivo ao cadastrar empreendedor no Administra.'
      );
    }
  };

  return (
    <div
      data-testid="empreendedor-administra-s2s-card"
      data-s2s-status={uiState.status}
      className={`mt-3 rounded-xl border p-4 space-y-2.5 transition-colors ${CARD_CONTAINER_STYLES[uiState.status]}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
            Cadastro S2S (Empreendedor):
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${STATUS_BADGE_STYLES[uiState.status]}`}
          >
            {uiState.status === 'enviando' && (
              <Loader2 size={13} className="animate-spin" />
            )}
            {uiState.status === 'concluido' && <CheckCircle2 size={13} />}
            {uiState.status === 'aguardando_politica_configuracao' && (
              <Clock size={13} />
            )}
            {uiState.status === 'erro_definitivo' && <ShieldAlert size={13} />}
            {uiState.status === 'nao_enviado' && <AlertTriangle size={13} />}
            {statusLabel}
          </span>
        </div>

        {!readOnly && uiState.status !== 'concluido' && (
          <button
            type="button"
            onClick={() => void handleCadastrar()}
            disabled={isSending || isViewer}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSending ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Send size={14} />
            )}
            {isSending ? 'Enviando...' : 'Cadastrar no Administra'}
          </button>
        )}
      </div>

      {validationError && (
        <p
          role="alert"
          className="text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 leading-relaxed"
        >
          {validationError}
        </p>
      )}

      {!validationError && uiState.status === 'nao_enviado' && (
        <p className="text-xs text-slate-600 leading-relaxed">
          Envio de novo cadastro via <code className="font-mono text-slate-800 bg-slate-100 px-1 py-0.5 rounded">operacao_s2s</code>{' '}
          (sujeito à configuração e política ativas no Administra). Envia somente ao clicar, após validar nome (3–200) e CPF/CNPJ.
        </p>
      )}

      {uiState.status === 'enviando' && (
        <p className="text-xs sm:text-sm text-blue-800 font-medium leading-relaxed">
          Enviando cadastro do empreendedor para a outbox e Administra Barragens...
        </p>
      )}

      {uiState.status === 'concluido' && (
        <div className="text-xs sm:text-sm text-emerald-900 space-y-1.5">
          <p className="font-semibold leading-relaxed">
            {uiState.message || 'Empreendedor cadastrado no Administra Barragens.'}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-emerald-800">
            {uiState.entidadeIdRetorno && (
              <span>
                ID Administra:{' '}
                <code className="font-mono font-bold">
                  {uiState.entidadeIdRetorno}
                </code>
              </span>
            )}
            {uiState.solicitacaoIdRetorno && (
              <span>
                Solicitação:{' '}
                <code className="font-mono font-bold">
                  {uiState.solicitacaoIdRetorno}
                </code>
              </span>
            )}
            {uiState.awaitingApproval && (
              <span className="font-semibold">
                Aguardando aprovação administrativa no Administra
              </span>
            )}
          </div>
        </div>
      )}

      {uiState.status === 'aguardando_politica_configuracao' && (
        <div className="text-xs sm:text-sm text-amber-900 space-y-1.5">
          <p className="font-semibold leading-relaxed">{uiState.message}</p>
          <p className="text-xs text-amber-800 leading-relaxed">
            Operação retentável preservada na outbox
            {uiState.outbox?.id ? ` (${uiState.outbox.id})` : ''}. Clique em{' '}
            <strong>Cadastrar no Administra</strong> para tentar novamente quando a política/configuração estiver ativa.
          </p>
        </div>
      )}

      {uiState.status === 'erro_definitivo' && (
        <div className="text-xs sm:text-sm text-red-800 space-y-1">
          <p className="font-semibold leading-relaxed">{uiState.message}</p>
          {uiState.code && (
            <p className="text-xs text-red-700 font-mono">
              Código: {uiState.code}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 border-t border-slate-200/80 text-xs text-slate-600 leading-relaxed">
        <span>
          Autoria:{' '}
          <strong className="text-slate-800">
            {currentUser?.name || 'Sessão não autenticada'}
          </strong>
          {currentUser?.matricula ? ` • Matrícula: ${currentUser.matricula}` : ''}
        </span>
        <span className="break-all">
          Ref.: <code className="font-mono text-slate-700">{referenciaExterna}</code>
        </span>
        {isViewer && (
          <span className="text-amber-800 font-semibold">
            Perfil Visualizador: envio desabilitado.
          </span>
        )}
      </div>
    </div>
  );
};
