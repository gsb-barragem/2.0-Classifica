/**
 * Utilitários centralizados para tradução, formatação e higienização de rótulos
 * técnicos (colunas de banco, propriedades de API, ações de auditoria e origens)
 * na interface visível ao usuário do Classifica CSB.
 */

const EXACT_TECHNICAL_ID_KEYS = new Set([
  'id',
  'uid',
  'uuid',
  'user_id',
  'userid',
  'auth_user_id',
  'created_by_user_id',
  'updated_by_user_id',
  'solicitante_user_id',
  'responsavel_id',
  'empreendedor_id',
  'barragem_id',
  'rt_id',
  'referencia_id',
  'produto_origem_id',
  'entidade_id',
  'entidade_id_retorno',
  'solicitacao_id_retorno',
  'outbox_id',
  'parecer_id',
  'v2_id',
  'id_empreendedor',
  'id_barragem',
  'id_rt',
  'id_usuario',
  'id_referencia',
  'id_origem',
]);

const EXACT_NON_HIDDEN_ID_KEYS = new Set([
  'municipio_ibge',
  'codigo_ibge',
  'codigo_snisb',
  'snisb',
  'origem_ref_id',
]);

export function isUuidLike(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value.trim()
  );
}

/**
 * Determina se uma chave representa um identificador técnico interno que deve
 * ser ocultado da exibição comum ao usuário.
 */
export function isTechnicalIdKey(key: string): boolean {
  const normalized = key.trim().toLowerCase();
  if (!normalized) return false;
  if (EXACT_NON_HIDDEN_ID_KEYS.has(normalized)) return false;
  if (EXACT_TECHNICAL_ID_KEYS.has(normalized)) return true;
  if (normalized.endsWith('_id') || normalized.endsWith('id') && /[a-z]Id$/.test(key.trim())) {
    return true;
  }
  if (normalized.startsWith('id_')) return true;
  if (normalized.endsWith('_uuid') || normalized.endsWith('_uid')) return true;
  return false;
}

/**
 * Retorna um rótulo claro para campos de documento (CPF, CNPJ ou CPF/CNPJ)
 * conforme a quantidade de dígitos quando identificável sem máscara parcial.
 */
export function getDocumentFieldLabel(value?: unknown): 'CPF' | 'CNPJ' | 'CPF/CNPJ' {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed && !trimmed.includes('*')) {
      const digits = trimmed.replace(/\D/g, '');
      if (digits.length === 11) return 'CPF';
      if (digits.length === 14) return 'CNPJ';
    }
  }
  return 'CPF/CNPJ';
}

export function formatSistemaOrigemLabel(value?: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '—';
  const normalized = raw.toUpperCase();
  if (normalized === 'CLASSIFICA_CSB' || normalized === 'CLASSIFICA') {
    return 'Classifica CSB';
  }
  if (normalized === 'ADMINISTRA_BARRAGENS' || normalized === 'ADMINISTRA') {
    return 'Administra Barragens';
  }
  if (normalized === 'NOTIFICA_CSB' || normalized === 'NOTIFICA') {
    return 'Notifica CSB';
  }
  if (normalized === 'FISCALIZA_BARRAGENS' || normalized === 'FISCALIZA') {
    return 'Fiscaliza Barragens';
  }
  return raw;
}

export function getAdministraTableLabel(tableOrRpc?: string | null): string {
  const normalized = String(tableOrRpc ?? '').trim().toLowerCase();
  switch (normalized) {
    case 'empreendedores':
    case 'csb_ler_empreendedores':
      return 'Empreendedores';
    case 'barragens':
    case 'barragens_v2':
    case 'csb_ler_barragens':
      return 'Barragens';
    case 'rts':
    case 'csb_ler_rts':
      return 'Responsáveis Técnicos';
    case 'responsaveis_tecnicos_barragens':
    case 'csb_ler_vinculos_rt_barragem':
    case 'vinculos':
      return 'Vínculos RT–Barragem';
    default:
      return 'Base Central';
  }
}

const KNOWN_FIELD_LABELS: Record<string, string> = {
  // Empreendedor
  empreendedor: 'Empreendedor',
  empreendedor_nome: 'Empreendedor',
  razao_social: 'Razão social',
  nome_razao: 'Razão social',
  nome_razao_social: 'Razão social',
  nome_fantasia: 'Nome fantasia',
  tipo_pessoa: 'Tipo de pessoa',
  cpf: 'CPF',
  cnpj: 'CNPJ',
  empreendedor_municipio: 'Município',
  email: 'E-mail',
  telefone: 'Telefone',
  uf: 'UF',
  municipio: 'Município',
  municipio_ibge: 'Código IBGE do município',
  codigo_ibge: 'Código IBGE do município',
  observacoes: 'Observações',
  observacao: 'Observação',

  // Barragem (v1 e v2)
  nome: 'Nome',
  barragem: 'Barragem',
  barragem_nome: 'Barragem',
  nome_barragem: 'Barragem',
  empreendimento: 'Empreendimento',
  car: 'Número do CAR',
  num_car: 'Número do CAR',
  processo: 'Número do processo',
  numero_processo: 'Número do processo',
  processo_referencia: 'Número do processo',
  snisb: 'Código SNISB',
  codigo_snisb: 'Código SNISB',
  upg: 'UPG',
  sub_bacia: 'Sub-bacia',
  curso_agua: "Curso d'água",
  zona: 'Zona',
  localizacao: 'Localização',
  latitude: 'Latitude',
  longitude: 'Longitude',
  lat_gms: 'Latitude (GMS)',
  latitude_gms: 'Latitude (GMS)',
  long_gms: 'Longitude (GMS)',
  longitude_gms: 'Longitude (GMS)',
  lat_decimal: 'Latitude (decimal)',
  latitude_decimal: 'Latitude (decimal)',
  long_decimal: 'Longitude (decimal)',
  longitude_decimal: 'Longitude (decimal)',
  altura: 'Altura (m)',
  altura_maxima: 'Altura máxima (m)',
  comprimento_coroamento: 'Comprimento do coroamento (m)',
  largura_coroamento: 'Largura do coroamento (m)',
  volume: 'Volume',
  volume_nmo: 'Volume NMO',
  volume_nmm: 'Volume NMM',
  volume_maximo: 'Volume máximo',
  tipo_estrutural: 'Tipo estrutural',
  tipo_fundacao: 'Tipo de fundação',
  finalidade: 'Finalidade',
  situacao: 'Situação',
  dano_potencial: 'Dano potencial associado (DPA)',
  dpa: 'Dano potencial associado (DPA)',
  dpa_atual: 'Dano potencial associado (DPA)',
  categoria_risco: 'Categoria de risco (CRI)',
  cri: 'Categoria de risco (CRI)',
  cri_atual: 'Categoria de risco (CRI)',
  enquadramento_pnsb: 'Enquadramento na PNSB',
  enquadrada_pnsb: 'Enquadrada na PNSB',
  classificada_em: 'Data da classificação',

  // Responsável Técnico e Vínculos
  rt_nome: 'Responsável técnico',
  nome_rt: 'Responsável técnico',
  conselho: 'Conselho profissional',
  uf_conselho: 'UF do conselho',
  registro: 'Registro',
  registro_profissional: 'Registro profissional',
  numero_registro: 'Número de registro',
  conselho_registro: 'Registro no conselho',
  especialidades: 'Especialidades',
  art: 'Número da ART',
  atividade: 'Atividade técnica',
  funcao: 'Função',

  // Ecossistema, Auditoria e Pendências
  sistema_origem: 'Sistema de origem',
  created_by_name: 'Cadastrado por',
  created_at: 'Data de cadastro',
  updated_at: 'Última atualização',
  origem: 'Origem',
  tipo_referencia: 'Tipo de referência',
  origem_ref_id: 'Protocolo / Referência de origem',
  referencia_id: 'Vínculo de referência',
  responsavel_id: 'Responsável',
  empreendedor_id: 'Vínculo com empreendedor',
  barragem_id: 'Vínculo com barragem',
  criacao: 'Registro inicial',
  titulo: 'Título',
  descricao: 'Descrição',
  tipo: 'Tipo',
  type: 'Tipo',
  doc: 'Documento / Protocolo',
  interessado: 'Interessado',
  role: 'Perfil de acesso',
  newrole: 'Novo perfil de acesso',
  motivo: 'Motivo',
  reason: 'Motivo',
  entidade: 'Entidade',
  decisao: 'Decisão',
  destino: 'Sistema de destino',
  count: 'Quantidade',
  setor: 'Setor',
  matricula: 'Matrícula',
  target_user_name: 'Usuário',
  email_usuario: 'E-mail do usuário',
  status: 'Situação',
  parecer_numero: 'Número do parecer',
};

const ACRONYM_TOKENS = new Set([
  'CPF',
  'CNPJ',
  'SNISB',
  'CAR',
  'ART',
  'DPA',
  'CRI',
  'PNSB',
  'IBGE',
  'UF',
  'UPG',
  'RT',
  'NMO',
  'NMM',
  'GMS',
  'S2S',
  'CSB',
]);

const DOCUMENT_KEYS = new Set([
  'cpf_cnpj',
  'cnpj_cpf',
  'empreendedor_cpf_cnpj',
  'documento',
  'doc_empreendedor',
]);

/**
 * Converte um nome técnico de campo em rótulo natural em português.
 * Campos genuinamente desconhecidos recebem higienização neutra (espaçamento e
 * capitalização simples) sem inventar significados.
 */
export function getNaturalFieldLabel(key: string, value?: unknown): string {
  const trimmed = key.trim();
  if (!trimmed) return 'Informação';

  const snake = trimmed
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();

  if (DOCUMENT_KEYS.has(snake)) {
    return getDocumentFieldLabel(value);
  }

  if (KNOWN_FIELD_LABELS[snake]) {
    return KNOWN_FIELD_LABELS[snake];
  }

  // Fallback neutro para chaves dinâmicas indeterminadas (sem inventar domínio)
  const words = snake.split('_').filter(Boolean);
  if (words.length === 0) return 'Informação';

  return words
    .map((word, index) => {
      const upper = word.toUpperCase();
      if (ACRONYM_TOKENS.has(upper)) return upper;
      if (index === 0) {
        return word.charAt(0).toUpperCase() + word.slice(1);
      }
      return word;
    })
    .join(' ');
}

function formatDateValue(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [year, month, day] = trimmed.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
    }
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(trimmed)) {
    const date = new Date(trimmed);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleString('pt-BR');
    }
  }
  return null;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN_SUCCESS: 'Login realizado',
  LOGIN_FAIL: 'Falha de login',
  LOGOUT: 'Saída do sistema',
  CREATE_OPINION: 'Parecer emitido',
  EDIT_OPINION: 'Parecer editado',
  DELETE_OPINION: 'Parecer excluído',
  DELETE_OFICIO: 'Ofício excluído',
  DELETE_NOTIFICACAO: 'Notificação excluída',
  USER_CREATED: 'Usuário cadastrado',
  USER_DELETED: 'Usuário excluído',
  USER_PROFILE_UPDATED: 'Perfil de usuário atualizado',
  ACCESS_REQUEST_APPROVED: 'Solicitação de acesso aprovada',
  ACCESS_REQUEST_REJECTED: 'Solicitação de acesso recusada',
  PASSWORD_CHANGED: 'Senha alterada',
  DOWNLOAD_DOCUMENT: 'Download de documento',
  USER_PASSWORD_RESET: 'Redefinição de senha',
  USER_ACTIVATED: 'Usuário ativado',
  USER_INACTIVATED: 'Usuário inativado',
  ECOSYSTEM_ENTITY_CREATED: 'Cadastro enviado ao Ecossistema',
  ECOSYSTEM_ENTITY_UPDATED: 'Cadastro atualizado no Ecossistema',
  ECOSYSTEM_CHANGE_REQUEST_SENT: 'Solicitação de alteração enviada',
  ECOSYSTEM_CHANGE_REQUEST_REVIEWED: 'Solicitação de alteração avaliada',
  ECOSYSTEM_SYNC_PRODUCT: 'Sincronização com sistema externo',
};

export function formatAuditActionLabel(action?: string | null): string {
  const raw = String(action ?? '').trim();
  if (!raw) return 'Ação registrada';
  if (AUDIT_ACTION_LABELS[raw]) return AUDIT_ACTION_LABELS[raw];
  return getNaturalFieldLabel(raw);
}

const VALUE_ENUM_LABELS: Record<string, string> = {
  PF: 'Pessoa Física',
  PJ: 'Pessoa Jurídica',
  PESSOA_FISICA: 'Pessoa Física',
  PESSOA_JURIDICA: 'Pessoa Jurídica',
  APROVADA: 'Aprovada',
  REJEITADA: 'Rejeitada',
  PENDENTE: 'Pendente',
  CONCLUIDA: 'Concluída',
  EM_ANALISE: 'Em análise',
};

/**
 * Formata um valor de campo para exibição legível ao usuário, evitando JSON bruto.
 */
export function formatReadableFieldValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '—';
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return '—';
    const snakeKey = key
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
      .toLowerCase();
    if (snakeKey === 'sistema_origem' || snakeKey === 'origem' || snakeKey === 'destino') {
      const formattedOrigem = formatSistemaOrigemLabel(trimmed);
      if (formattedOrigem !== trimmed) return formattedOrigem;
    }
    const formattedDate = formatDateValue(trimmed);
    if (formattedDate) return formattedDate;
    const upper = trimmed.toUpperCase();
    if (VALUE_ENUM_LABELS[upper] && (snakeKey === 'tipo_pessoa' || snakeKey === 'decisao' || snakeKey === 'status')) {
      return VALUE_ENUM_LABELS[upper];
    }
    return trimmed;
  }
  if (Array.isArray(value)) {
    const items = value
      .map((item) => formatReadableFieldValue(key, item))
      .filter((item) => item && item !== '—');
    return items.length > 0 ? items.join(', ') : '—';
  }
  if (typeof value === 'object') {
    const pairs = extractDisplayFields(value as Record<string, unknown>, {
      omitTechnicalIds: true,
    });
    if (pairs.length === 0) return '—';
    return pairs.map((item) => `${item.label}: ${item.value}`).join(' • ');
  }
  return String(value);
}

export interface DisplayFieldEntry {
  key: string;
  label: string;
  value: string;
}

export interface ExtractDisplayFieldsOptions {
  omitTechnicalIds?: boolean;
  skipKeys?: string[];
}

/**
 * Extrai pares rótulo/valor prontos para exibição em cartões, detalhes e modais,
 * omitindo identificadores técnicos internos e evitando duplicações evidentes.
 */
export function extractDisplayFields(
  record: Record<string, unknown> | null | undefined,
  options: ExtractDisplayFieldsOptions = {}
): DisplayFieldEntry[] {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    return [];
  }

  const { omitTechnicalIds = true, skipKeys = [] } = options;
  const skipSet = new Set(skipKeys.map((k) => k.trim().toLowerCase()));
  const seenLabels = new Map<string, string>();
  const entries: DisplayFieldEntry[] = [];

  for (const [rawKey, rawVal] of Object.entries(record)) {
    const normalizedKey = rawKey.trim().toLowerCase();
    if (!normalizedKey || skipSet.has(normalizedKey)) continue;
    if (omitTechnicalIds && isTechnicalIdKey(rawKey)) continue;
    if (rawVal === null || rawVal === undefined || rawVal === '') continue;

    // Se um campo não-ID (ex: origem_ref_id) contiver um UUID puro, ocultar da UI comum
    if (omitTechnicalIds && normalizedKey === 'origem_ref_id' && isUuidLike(rawVal)) {
      continue;
    }

    const label = getNaturalFieldLabel(rawKey, rawVal);
    const value = formatReadableFieldValue(rawKey, rawVal);
    if (!value || value === '—') continue;

    const existingValue = seenLabels.get(label.toLowerCase());
    if (existingValue !== undefined && existingValue === value) {
      continue;
    }
    seenLabels.set(label.toLowerCase(), value);

    entries.push({
      key: rawKey,
      label,
      value,
    });
  }

  return entries;
}
