import type { User } from '../../types';
import {
  reprocessAdministraOutboxItems,
  submitAdministraS2sOperation,
  type AdministraOutboxSummary,
  type AdministraS2sClientDeps,
  type SubmitAdministraS2sOperacaoResult,
} from '../services/administraService';

export type EmpreendedorS2sUiStatus =
  | 'nao_enviado'
  | 'enviando'
  | 'concluido'
  | 'aguardando_politica_configuracao'
  | 'erro_definitivo';

export const EMPREENDEDOR_S2S_STATUS_LABELS: Record<EmpreendedorS2sUiStatus, string> = {
  nao_enviado: 'Não enviado',
  enviando: 'Enviando',
  concluido: 'Concluído',
  aguardando_politica_configuracao: 'Aguardando política/configuração (retentável)',
  erro_definitivo: 'Erro definitivo',
};

export interface EmpreendedorS2sUiState {
  status: EmpreendedorS2sUiStatus;
  code: string | null;
  message: string | null;
  idempotencyKey: string | null;
  entidadeIdRetorno: string | null;
  solicitacaoIdRetorno: string | null;
  awaitingApproval: boolean;
  outbox: AdministraOutboxSummary | null;
  sentFingerprint: string | null;
}

export const INITIAL_EMPREENDEDOR_S2S_UI_STATE: EmpreendedorS2sUiState = {
  status: 'nao_enviado',
  code: null,
  message: null,
  idempotencyKey: null,
  entidadeIdRetorno: null,
  solicitacaoIdRetorno: null,
  awaitingApproval: false,
  outbox: null,
  sentFingerprint: null,
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const RETRYABLE_POLICY_OR_CONFIG_CODES = new Set([
  'POLICY_INACTIVE',
  'POLICY_NOT_FOUND',
  'ADMINISTRA_S2S_CONFIG_INVALID',
  'OUTBOX_STORAGE_UNAVAILABLE',
  'OUTBOX_INVALID_SERVICE_KEY',
  'OUTBOX_MIGRATION_PENDING',
  'OUTBOX_STORAGE_ERROR',
  'OUTBOX_PENDING',
  'OUTBOX_IN_FLIGHT',
  'ADMINISTRA_INDISPONIVEL',
  'ADMINISTRA_NETWORK_ERROR',
  'NETWORK_ERROR',
  'TIMESTAMP_EXPIRED',
  'IDEMPOTENCY_IN_PROGRESS',
  'JTI_REPLAY',
  'INVALID_RESPONSE',
]);

export function isValidCpfDigits(digits: string): boolean {
  if (!/^\d{11}$/.test(digits)) return false;
  if (/^(\d)\1{10}$/.test(digits)) return false;
  const nums = digits.split('').map(Number);

  let sum1 = 0;
  for (let i = 0; i < 9; i += 1) {
    sum1 += nums[i] * (10 - i);
  }
  const rem1 = (sum1 * 10) % 11;
  const d1 = rem1 === 10 ? 0 : rem1;
  if (d1 !== nums[9]) return false;

  let sum2 = 0;
  for (let i = 0; i < 10; i += 1) {
    sum2 += nums[i] * (11 - i);
  }
  const rem2 = (sum2 * 10) % 11;
  const d2 = rem2 === 10 ? 0 : rem2;
  return d2 === nums[10];
}

export function isValidCnpjDigits(digits: string): boolean {
  if (!/^\d{14}$/.test(digits)) return false;
  if (/^(\d)\1{13}$/.test(digits)) return false;
  const nums = digits.split('').map(Number);
  const w1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const w2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];

  let sum1 = 0;
  for (let i = 0; i < 12; i += 1) {
    sum1 += nums[i] * w1[i];
  }
  const rem1 = sum1 % 11;
  const d1 = rem1 < 2 ? 0 : 11 - rem1;
  if (d1 !== nums[12]) return false;

  let sum2 = 0;
  for (let i = 0; i < 13; i += 1) {
    sum2 += nums[i] * w2[i];
  }
  const rem2 = sum2 % 11;
  const d2 = rem2 < 2 ? 0 : 11 - rem2;
  return d2 === nums[13];
}

export interface ValidatedEmpreendedorCadastroDados {
  nome: string;
  cpf_cnpj: string;
  municipio?: string;
}

export type EmpreendedorValidationResult =
  | {
      ok: true;
      dados: ValidatedEmpreendedorCadastroDados;
    }
  | {
      ok: false;
      field: 'nome' | 'cpf_cnpj';
      message: string;
    };

export function validateCadastrarEmpreendedorInput(input: {
  nome: string;
  cpfCnpj: string;
  municipio?: string | null;
}): EmpreendedorValidationResult {
  const nome = String(input.nome ?? '')
    .trim()
    .replace(/\s+/g, ' ');
  if (nome.length < 3 || nome.length > 200) {
    return {
      ok: false,
      field: 'nome',
      message:
        'Informe o nome ou razão social do empreendedor entre 3 e 200 caracteres.',
    };
  }

  const rawDoc = String(input.cpfCnpj ?? '').trim();
  if (!rawDoc || /[^\d.\-/\s]/.test(rawDoc)) {
    return {
      ok: false,
      field: 'cpf_cnpj',
      message: 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.',
    };
  }

  const digits = rawDoc.replace(/\D/g, '');
  if (digits.length === 11) {
    if (!isValidCpfDigits(digits)) {
      return {
        ok: false,
        field: 'cpf_cnpj',
        message: 'CPF inválido: verifique os dígitos verificadores.',
      };
    }
  } else if (digits.length === 14) {
    if (!isValidCnpjDigits(digits)) {
      return {
        ok: false,
        field: 'cpf_cnpj',
        message: 'CNPJ inválido: verifique os dígitos verificadores.',
      };
    }
  } else {
    return {
      ok: false,
      field: 'cpf_cnpj',
      message: 'CPF/CNPJ deve conter 11 dígitos (CPF) ou 14 dígitos (CNPJ).',
    };
  }

  const cleanMunicipio = String(input.municipio ?? '')
    .trim()
    .replace(/\s+/g, ' ');

  return {
    ok: true,
    dados: {
      nome,
      cpf_cnpj: digits,
      ...(cleanMunicipio ? { municipio: cleanMunicipio } : {}),
    },
  };
}

export function buildEmpreendedorPayloadFingerprint(
  dados: ValidatedEmpreendedorCadastroDados
): string {
  return JSON.stringify({
    nome: dados.nome,
    cpf_cnpj: dados.cpf_cnpj,
    municipio: dados.municipio ?? null,
  });
}

export function buildEmpreendedorReferenciaExterna(params: {
  origemDocumentoTipo: string;
  documentoId?: string | null;
  draftRefId: string;
}): string {
  const safeTipo =
    String(params.origemDocumentoTipo || 'documento')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._:-]/g, '_') || 'documento';
  const rawAnchor = (params.documentoId || '').trim() || params.draftRefId.trim();
  const safeAnchor =
    rawAnchor
      .replace(/[\u0000-\u001F\u007F\s]/g, '_')
      .replace(/[^A-Za-z0-9._:-]/g, '_') || 'rascunho';
  return `classifica:${safeTipo}:${safeAnchor}:empreendedor`.slice(0, 160);
}

export function getValidOrigemDocumentoUuid(
  documentoId?: string | null
): string | null {
  if (!documentoId) return null;
  const clean = documentoId.trim();
  if (!UUID_REGEX.test(clean)) return null;
  return clean.toLowerCase();
}

export function mapS2sResponseToUiState(
  res: SubmitAdministraS2sOperacaoResult,
  sentFingerprint: string | null = null
): EmpreendedorS2sUiState {
  const upperCode = String(res.code || '').trim().toUpperCase();
  const outbox = res.outbox ?? null;
  const outboxEstado = res.estado ?? outbox?.estado;
  const entidadeIdRetorno =
    res.entidadeIdRetorno ?? outbox?.entidade_id_retorno ?? null;
  const solicitacaoIdRetorno =
    res.solicitacaoIdRetorno ?? outbox?.solicitacao_id_retorno ?? null;
  const idempotencyKey =
    res.idempotencyKey ?? outbox?.idempotency_key ?? null;

  if (
    res.ok &&
    (outboxEstado === 'concluida' ||
      outboxEstado === 'aguardando_aprovacao' ||
      (res.status >= 200 && res.status < 300))
  ) {
    return {
      status: 'concluido',
      code: res.code || 'OPERACAO_CONCLUIDA',
      message: res.message || 'Empreendedor cadastrado no Administra Barragens.',
      idempotencyKey,
      entidadeIdRetorno,
      solicitacaoIdRetorno,
      awaitingApproval: outboxEstado === 'aguardando_aprovacao' || res.status === 202,
      outbox,
      sentFingerprint,
    };
  }

  const isRetryable =
    outboxEstado === 'erro_temporario' ||
    outboxEstado === 'pendente' ||
    outboxEstado === 'processando' ||
    RETRYABLE_POLICY_OR_CONFIG_CODES.has(upperCode) ||
    res.status === 0 ||
    res.status === 429 ||
    res.status === 502 ||
    res.status === 503 ||
    res.status === 504;

  if (isRetryable) {
    return {
      status: 'aguardando_politica_configuracao',
      code: res.code || 'AGUARDANDO_POLITICA_CONFIGURACAO',
      message:
        res.message ||
        'Envio aguardando política ou configuração S2S ativa no Administra. A operação pode ser tentada novamente.',
      idempotencyKey,
      entidadeIdRetorno,
      solicitacaoIdRetorno,
      awaitingApproval: false,
      outbox,
      sentFingerprint,
    };
  }

  return {
    status: 'erro_definitivo',
    code: res.code || 'ADMINISTRA_OPERACAO_REJEITADA',
    message:
      res.message ||
      'Operação rejeitada em definitivo pelo Administra Barragens.',
    idempotencyKey,
    entidadeIdRetorno,
    solicitacaoIdRetorno,
    awaitingApproval: false,
    outbox,
    sentFingerprint,
  };
}

export function mapOutboxItemToUiState(
  item: AdministraOutboxSummary,
  fallbackMessage?: string,
  sentFingerprint: string | null = null
): EmpreendedorS2sUiState {
  if (item.estado === 'concluida' || item.estado === 'aguardando_aprovacao') {
    return {
      status: 'concluido',
      code: item.resposta_codigo || 'OPERACAO_CONCLUIDA',
      message:
        fallbackMessage ||
        (item.estado === 'aguardando_aprovacao'
          ? 'Solicitação registrada e aguardando aprovação de Administrador no Administra.'
          : 'Empreendedor cadastrado no Administra Barragens.'),
      idempotencyKey: item.idempotency_key,
      entidadeIdRetorno: item.entidade_id_retorno,
      solicitacaoIdRetorno: item.solicitacao_id_retorno,
      awaitingApproval: item.estado === 'aguardando_aprovacao',
      outbox: item,
      sentFingerprint,
    };
  }

  if (
    item.estado === 'erro_temporario' ||
    item.estado === 'pendente' ||
    item.estado === 'processando'
  ) {
    return {
      status: 'aguardando_politica_configuracao',
      code: item.resposta_codigo || 'AGUARDANDO_POLITICA_CONFIGURACAO',
      message:
        item.ultimo_erro ||
        fallbackMessage ||
        'Operação preservada na outbox aguardando política/configuração ativa (retentável).',
      idempotencyKey: item.idempotency_key,
      entidadeIdRetorno: item.entidade_id_retorno,
      solicitacaoIdRetorno: item.solicitacao_id_retorno,
      awaitingApproval: false,
      outbox: item,
      sentFingerprint,
    };
  }

  return {
    status: 'erro_definitivo',
    code: item.resposta_codigo || 'ADMINISTRA_OPERACAO_REJEITADA',
    message:
      item.ultimo_erro ||
      fallbackMessage ||
      'Operação rejeitada em definitivo pelo Administra Barragens.',
    idempotencyKey: item.idempotency_key,
    entidadeIdRetorno: item.entidade_id_retorno,
    solicitacaoIdRetorno: item.solicitacao_id_retorno,
    awaitingApproval: false,
    outbox: item,
    sentFingerprint,
  };
}

export interface DispatchCadastrarEmpreendedorParams {
  nome: string;
  cpfCnpj: string;
  municipio?: string | null;
  origemDocumentoTipo: string;
  documentoId?: string | null;
  draftRefId: string;
  currentUser: Pick<User, 'id' | 'authUserId' | 'name' | 'role' | 'matricula'> | null;
  previousState?: EmpreendedorS2sUiState;
  deps?: AdministraS2sClientDeps;
  submitOperationFn?: typeof submitAdministraS2sOperation;
  reprocessOutboxFn?: typeof reprocessAdministraOutboxItems;
}

export type DispatchCadastrarEmpreendedorOutcome =
  | {
      kind: 'validation_error';
      field: 'nome' | 'cpf_cnpj';
      message: string;
    }
  | {
      kind: 'result';
      uiState: EmpreendedorS2sUiState;
      dados: ValidatedEmpreendedorCadastroDados;
      referenciaExterna: string;
    };

export async function dispatchCadastrarEmpreendedorS2s(
  params: DispatchCadastrarEmpreendedorParams
): Promise<DispatchCadastrarEmpreendedorOutcome> {
  const validation = validateCadastrarEmpreendedorInput({
    nome: params.nome,
    cpfCnpj: params.cpfCnpj,
    municipio: params.municipio,
  });

  if (validation.ok === false) {
    return {
      kind: 'validation_error',
      field: validation.field,
      message: validation.message,
    };
  }

  const referenciaExterna = buildEmpreendedorReferenciaExterna({
    origemDocumentoTipo: params.origemDocumentoTipo,
    documentoId: params.documentoId,
    draftRefId: params.draftRefId,
  });
  const fingerprint = buildEmpreendedorPayloadFingerprint(validation.dados);

  if (!params.currentUser) {
    return {
      kind: 'result',
      dados: validation.dados,
      referenciaExterna,
      uiState: {
        status: 'erro_definitivo',
        code: 'AUTH_REQUIRED',
        message: 'Sessão autenticada do Classifica CSB obrigatória.',
        idempotencyKey: null,
        entidadeIdRetorno: null,
        solicitacaoIdRetorno: null,
        awaitingApproval: false,
        outbox: null,
        sentFingerprint: fingerprint,
      },
    };
  }

  if (params.currentUser.role === 'Visualizador') {
    return {
      kind: 'result',
      dados: validation.dados,
      referenciaExterna,
      uiState: {
        status: 'erro_definitivo',
        code: 'FORBIDDEN_ROLE',
        message:
          'Usuários com perfil Visualizador não podem enviar operações cadastrais ao Administra.',
        idempotencyKey: null,
        entidadeIdRetorno: null,
        solicitacaoIdRetorno: null,
        awaitingApproval: false,
        outbox: null,
        sentFingerprint: fingerprint,
      },
    };
  }

  const submitFn = params.submitOperationFn ?? submitAdministraS2sOperation;
  const reprocessFn = params.reprocessOutboxFn ?? reprocessAdministraOutboxItems;
  const prev = params.previousState;

  const canRetryExistingOutbox =
    prev?.status === 'aguardando_politica_configuracao' &&
    Boolean(prev.outbox?.id) &&
    prev.sentFingerprint === fingerprint;

  if (canRetryExistingOutbox && prev?.outbox?.id) {
    const reprocessRes = await reprocessFn(
      { outboxId: prev.outbox.id, force: true },
      params.deps
    );
    const updatedItem = reprocessRes.items[0];
    if (updatedItem) {
      return {
        kind: 'result',
        dados: validation.dados,
        referenciaExterna,
        uiState: mapOutboxItemToUiState(
          updatedItem,
          reprocessRes.message,
          fingerprint
        ),
      };
    }

    const fallbackUi = mapS2sResponseToUiState(
      {
        ok: reprocessRes.ok,
        status: reprocessRes.status,
        code: reprocessRes.code || 'OUTBOX_REPROCESS_FAILED',
        message:
          reprocessRes.message ||
          'Não foi possível reprocessar o item na outbox.',
        outbox: prev.outbox,
      },
      fingerprint
    );
    return {
      kind: 'result',
      dados: validation.dados,
      referenciaExterna,
      uiState: fallbackUi,
    };
  }

  const origemDocumentoId = getValidOrigemDocumentoUuid(params.documentoId);
  const res = await submitFn(
    {
      operacao: 'cadastrar_empreendedor',
      entidadeTipo: 'empreendedor',
      dados: validation.dados as unknown as Record<string, unknown>,
      referenciaExterna,
      origemDocumentoTipo: params.origemDocumentoTipo,
      origemDocumentoId,
      origemRegistroId: referenciaExterna,
      solicitanteMatricula: params.currentUser.matricula?.trim() || null,
    },
    params.deps
  );

  return {
    kind: 'result',
    dados: validation.dados,
    referenciaExterna,
    uiState: mapS2sResponseToUiState(res, fingerprint),
  };
}
