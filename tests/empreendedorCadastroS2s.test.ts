import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthContext } from '../src/contexts/AuthContext';
import { DataContext } from '../src/contexts/DataContext';
import { CLASSIFICA_INTEGRATION_ARCHITECTURE } from '../src/config/integrationArchitecture';
import { EcosystemSelector } from '../components/EcosystemSelector';
import { EmpreendedorAdministraS2sCard } from '../components/EmpreendedorAdministraS2sCard';
import { Topic2PedidoEmpreendedor } from '../components/opinion/Topic2PedidoEmpreendedor';
import {
  submitAdministraS2sOperation,
  type AdministraOutboxSummary,
} from '../src/services/administraService';
import {
  buildEmpreendedorPayloadFingerprint,
  buildEmpreendedorReferenciaExterna,
  dispatchCadastrarEmpreendedorS2s,
  EMPREENDEDOR_S2S_STATUS_LABELS,
  getValidOrigemDocumentoUuid,
  INITIAL_EMPREENDEDOR_S2S_UI_STATE,
  isValidCnpjDigits,
  isValidCpfDigits,
  mapOutboxItemToUiState,
  mapS2sResponseToUiState,
  validateCadastrarEmpreendedorInput,
  type EmpreendedorS2sUiState,
} from '../src/utils/empreendedorCadastroS2s';
import type { ParecerData, User } from '../types';

const ANALYST_USER: User = {
  id: 'user-analista-1',
  authUserId: '11111111-1111-4111-8111-111111111111',
  username: 'analista.csb',
  email: 'analista@sema.mt.gov.br',
  name: 'Maria Analista CSB',
  role: 'Analista',
  setor: 'SETOR DE CLASSIFICAÇÃO DE BARRAGENS',
  perfil: 'Analista de Meio Ambiente',
  matricula: 'MAT-2026-042',
  active: true,
  forcePasswordChange: false,
};

const VIEWER_USER: User = {
  ...ANALYST_USER,
  id: 'user-viewer-1',
  name: 'Paulo Visualizador',
  role: 'Visualizador',
  perfil: 'Técnico de Meio Ambiente',
  matricula: 'MAT-0001',
};

function makeOutboxSummary(
  overrides: Partial<AdministraOutboxSummary> = {}
): AdministraOutboxSummary {
  return {
    id: '22222222-2222-4222-8222-222222222222',
    operacao: 'cadastrar_empreendedor',
    entidade_tipo: 'empreendedor',
    entidade_id: null,
    idempotency_key: 'a'.repeat(64),
    estado: 'erro_temporario',
    tentativas: 0,
    max_tentativas: 5,
    proxima_tentativa_em: '2026-12-10T18:00:00.000Z',
    resposta_http_status: 403,
    resposta_codigo: 'POLICY_INACTIVE',
    ultimo_erro: 'Política S2S inativa no Administra Barragens.',
    entidade_id_retorno: null,
    solicitacao_id_retorno: null,
    tentativa_seq: 0,
    processando_desde: null,
    created_at: '2026-12-10T17:00:00.000Z',
    updated_at: '2026-12-10T17:00:00.000Z',
    processado_em: null,
    ...overrides,
  };
}

function makeBaseParecer(overrides: Partial<ParecerData> = {}): ParecerData {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    protocolo: '456789/2026',
    analista: 'Maria Analista CSB',
    analistaOutro: '',
    data: '2026-12-10',
    dataRecebimentoProcesso: '',
    interessado: '',
    empreendimento: 'Fazenda Esperança',
    coordenadas: '',
    razaoSocial: 'Agropecuária Esperança Ltda',
    cpfCnpj: '11.222.333/0001-81',
    localizacao: 'Zona Rural',
    numCAR: 'MT-1234',
    municipio: 'Cuiabá',
    condicaoArea: '',
    vigenciaContratoAnos: '',
    vigenciaInicio: '',
    finalidade: '',
    finalidadeOutro: '',
    situacaoEmpreendimento: '',
    situacaoEmpreendimentoOutro: '',
    cursoAgua: '',
    propriedadesLimites: '',
    subBacia: '',
    upg: '',
    areaBacia: '',
    indicePluviosidade: '',
    legendaTabela1: '',
    responsaveisTecnicos: [],
    tipoClassificacao: 'Classificação Inicial',
    tipoClassificacaoOutro: '',
    tipoBarragem: 'Terra',
    tipoBarragemOutro: '',
    docsGerais: [],
    docsGeraisOutro: [],
    docsIdentificacao: [],
    docsIdentificacaoOutro: [],
    espolio: false,
    docsEspolio: [],
    docsEspolioOutro: [],
    docsArt: [],
    docsArtOutro: [],
    docsTecnicos: [],
    docsTecnicosOutro: [],
    introducao: '',
    infoBarramento: '',
    barragemPrincipal: {
      id: 'main',
      nome: 'Barragem Esperança',
      snisb: '',
      lat: '',
      long: '',
      alturaMaxima: '10',
      alturaMaximaFls: '',
      bordaLivre: '',
      bordaLivreFls: '',
      cotaCoroamento: '',
      cotaCoroamentoFls: '',
      comprimentoCoroamento: '100',
      comprimentoCoroamentoFls: '',
      larguraCoroamento: '',
      larguraCoroamentoFls: '',
      tipoEstrutural: 'Terra homogênea (1 ponto)',
      tipoFundacao: 'Solo saprolítico (2 pontos)',
      idade: '5',
      scoreIdade: 1,
      cotaNNO: '',
      cotaNMM: '',
      areaNNO: '',
      areaNMM: '',
      volumeNMO: '',
      volumeNMM: '2,0',
      vazaoMaxima: '',
      estruturas: [],
      possuiAdequacao: false,
    },
    barragensMontante: [],
    classificacao: {
      dpa1Select: '',
      dpa2Select: 'Não existem (0 pontos)',
      dpa3Select: 'Não existem (0 pontos)',
      dpa4Select: 'Baixo (1 ponto)',
      scoreDpa1: 0,
      scoreDpa2: 0,
      scoreDpa3: 0,
      scoreDpa4: 1,
      totalDpa: 3,
      dpaClass: 'Baixo' as ParecerData['classificacao']['dpaClass'],
      rupturaTexto: '',
      legendaDPA: '',
      criPreClassificacao: false,
      scoreCt1: 0,
      scoreCt2: 1,
      scoreCt3: 1,
      scoreCt4: 2,
      scoreCt5: 1,
      ct6Select: 'Extravasor com capacidade adequada (0 pontos)',
      scoreCt6: 0,
      ec1Select: 'Confiável (0 pontos)',
      scoreEc1: 0,
      ec2Select: 'Inexistente (0 pontos)',
      scoreEc2: 0,
      ec3Select: 'Ausente (0 pontos)',
      scoreEc3: 0,
      ec4Select: 'Ausente (0 pontos)',
      scoreEc4: 0,
      ec5Select: 'Bom (0 pontos)',
      scoreEc5: 0,
      ps1Select: 'Sim (0 pontos)',
      scorePs1: 0,
      ps2Select: 'Sim (0 pontos)',
      scorePs2: 0,
      ps3Select: 'Sim (0 pontos)',
      scorePs3: 0,
      ps4Select: 'Sim (0 pontos)',
      scorePs4: 0,
      ps5Select: 'Sim (0 pontos)',
      scorePs5: 0,
      ps6Select: 'Não se aplica (0 pontos)',
      scorePs6: 0,
      totalCT: 5,
      totalEC: 0,
      totalPS: 0,
      riskGeral: 'Baixa' as ParecerData['classificacao']['riskGeral'],
      valGeral: 5,
      riskPercolacao: 'Baixa' as ParecerData['classificacao']['riskPercolacao'],
      valPercolacao: 3,
      riskGalgamento: 'Baixa' as ParecerData['classificacao']['riskGalgamento'],
      valGalgamento: 2,
      riskGerencial: 'Baixa' as ParecerData['classificacao']['riskGerencial'],
      valGerencial: 0,
      risco: 'Baixa' as ParecerData['classificacao']['risco'],
      resumo: 'Classe C',
    },
    parecer_final: '',
    status: 'Rascunho',
    tipo_documento: 'Parecer Técnico',
    ...overrides,
  };
}

function renderWithContexts(
  element: React.ReactElement,
  currentUser: User | null = ANALYST_USER
): string {
  return renderToStaticMarkup(
    React.createElement(
      AuthContext.Provider,
      {
        value: {
          currentUser,
          login: async () => ({ success: false }),
          logout: async () => undefined,
          loading: false,
          refreshProfile: async () => undefined,
        },
      },
      React.createElement(
        DataContext.Provider,
        {
          value: {
            pareceres: [],
            oficios: [],
            noObligatoriedades: [],
            indeferimentos: [],
            transferencias: [],
            documents: [],
            loading: false,
            refreshData: async () => undefined,
            deleteParecer: async () => ({ success: false }),
            deleteOficio: async () => ({ success: false }),
            deleteNoObligatoriedade: async () => ({ success: false }),
            deleteIndeferimento: async () => ({ success: false }),
            deleteTransferencia: async () => ({ success: false }),
          },
        },
        element
      )
    )
  );
}

test('EcosystemSelector substitui mensagem legada e diferencia leitura da Base Central do S2S condicional sem declarar envio habilitado', () => {
  const selectorSource = fs.readFileSync(
    path.resolve(process.cwd(), 'components/EcosystemSelector.tsx'),
    'utf8'
  );
  assert.equal(
    selectorSource.includes('Escrita no Administra bloqueada (somente leitura)'),
    false
  );
  assert.equal(selectorSource.toLowerCase().includes('envio habilitado'), false);

  const html = renderWithContexts(
    React.createElement(EcosystemSelector, {
      selectedEmpreendedorId: undefined,
      selectedBarragemId: undefined,
      showRtSelector: true,
      readOnly: false,
    })
  );

  assert.equal(
    html.includes('Escrita no Administra bloqueada (somente leitura)'),
    false
  );
  assert.equal(html.toLowerCase().includes('envio habilitado'), false);
  assert.match(html, /Consulta à Base Central \(somente leitura\)/);
  assert.match(
    html,
    /novo cadastro de empreendedor via S2S depende de configuração e política ativas/i
  );
});

test('Validação de cadastrar_empreendedor exige nome (3-200) e CPF/CNPJ válidos antes de qualquer chamada remota', async () => {
  assert.equal(isValidCpfDigits('52998224725'), true);
  assert.equal(isValidCpfDigits('11111111111'), false);
  assert.equal(isValidCpfDigits('52998224726'), false);
  assert.equal(isValidCnpjDigits('11222333000181'), true);
  assert.equal(isValidCnpjDigits('11111111111111'), false);
  assert.equal(isValidCnpjDigits('11222333000182'), false);

  const invalidCases = [
    { nome: 'AB', cpfCnpj: '52998224725' },
    { nome: 'A'.repeat(201), cpfCnpj: '52998224725' },
    { nome: 'Produtor Válido', cpfCnpj: '' },
    { nome: 'Produtor Válido', cpfCnpj: '529.982.247-26' },
    { nome: 'Produtor Válido', cpfCnpj: '11.222.333/0001-82' },
    { nome: 'Produtor Válido', cpfCnpj: '111.111.111-11' },
    { nome: 'Produtor Válido', cpfCnpj: '123456' },
    { nome: 'Produtor Válido', cpfCnpj: '5299822472X' },
  ];

  let submitCalls = 0;
  for (const c of invalidCases) {
    const check = validateCadastrarEmpreendedorInput(c);
    assert.equal(check.ok, false);

    const outcome = await dispatchCadastrarEmpreendedorS2s({
      nome: c.nome,
      cpfCnpj: c.cpfCnpj,
      municipio: 'Cuiabá',
      origemDocumentoTipo: 'parecer',
      documentoId: '33333333-3333-4333-8333-333333333333',
      draftRefId: 'draft-1',
      currentUser: ANALYST_USER,
      submitOperationFn: async () => {
        submitCalls += 1;
        throw new Error('Não deve chamar operacao_s2s quando validação falhar');
      },
    });
    assert.equal(outcome.kind, 'validation_error');
  }
  assert.equal(submitCalls, 0);

  const valid = validateCadastrarEmpreendedorInput({
    nome: '  Fazenda   Boa Vista S/A  ',
    cpfCnpj: '11.222.333/0001-81',
    municipio: ' Cuiabá ',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.deepEqual(valid.dados, {
      nome: 'Fazenda Boa Vista S/A',
      cpf_cnpj: '11222333000181',
      municipio: 'Cuiabá',
    });
    assert.equal('id' in valid.dados, false);
    assert.equal('tipo_pessoa' in valid.dados, false);
    assert.equal('endereco' in valid.dados, false);
    assert.equal('num_car' in valid.dados, false);
  }
});

test('dispatchCadastrarEmpreendedorS2s envia via operacao_s2s com referenciaExterna, autoria, matrícula e payload canônico', async () => {
  const fetchCalls: Array<{ url: string; init: RequestInit }> = [];

  const mockFetch: typeof fetch = async (input, init) => {
    fetchCalls.push({ url: String(input), init: init || {} });
    return new Response(
      JSON.stringify({
        ok: true,
        deduplicated: false,
        code: 'OPERACAO_CONCLUIDA',
        message: 'Empreendedor cadastrado com sucesso no Administra.',
        idempotencyKey: 'b'.repeat(64),
        estado: 'concluida',
        entidadeIdRetorno: 'emp-administra-uuid-1',
        solicitacaoIdRetorno: null,
        outbox: makeOutboxSummary({
          estado: 'concluida',
          resposta_http_status: 201,
          resposta_codigo: 'OPERACAO_CONCLUIDA',
          ultimo_erro: null,
          entidade_id_retorno: 'emp-administra-uuid-1',
        }),
      }),
      { status: 201, headers: { 'Content-Type': 'application/json' } }
    );
  };

  assert.equal(
    getValidOrigemDocumentoUuid('parecer-nao-uuid'),
    null
  );
  assert.equal(
    getValidOrigemDocumentoUuid('33333333-3333-4333-8333-333333333333'),
    '33333333-3333-4333-8333-333333333333'
  );

  const outcome = await dispatchCadastrarEmpreendedorS2s({
    nome: 'Agropecuária Esperança Ltda',
    cpfCnpj: '11.222.333/0001-81',
    municipio: 'Cuiabá',
    origemDocumentoTipo: 'parecer',
    documentoId: '33333333-3333-4333-8333-333333333333',
    draftRefId: 'draft-abc',
    currentUser: ANALYST_USER,
    deps: {
      getAccessToken: async () => 'token-sessao-valida',
      fetchImpl: mockFetch,
    },
    submitOperationFn: submitAdministraS2sOperation,
  });

  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].url, '/api/administra-escrita');
  assert.equal(fetchCalls[0].init.method, 'POST');
  const headers = fetchCalls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer token-sessao-valida');

  const sentBody = JSON.parse(String(fetchCalls[0].init.body));
  assert.equal(sentBody.action, 'operacao_s2s');
  assert.equal(sentBody.operacao, 'cadastrar_empreendedor');
  assert.equal(sentBody.entidadeTipo, 'empreendedor');
  assert.equal(
    sentBody.referenciaExterna,
    'classifica:parecer:33333333-3333-4333-8333-333333333333:empreendedor'
  );
  assert.equal(sentBody.origemDocumentoTipo, 'parecer');
  assert.equal(
    sentBody.origemDocumentoId,
    '33333333-3333-4333-8333-333333333333'
  );
  assert.equal(sentBody.solicitanteMatricula, 'MAT-2026-042');
  assert.deepEqual(sentBody.dados, {
    nome: 'Agropecuária Esperança Ltda',
    cpf_cnpj: '11222333000181',
    municipio: 'Cuiabá',
  });

  assert.equal(outcome.kind, 'result');
  if (outcome.kind === 'result') {
    assert.equal(outcome.uiState.status, 'concluido');
    assert.equal(outcome.uiState.entidadeIdRetorno, 'emp-administra-uuid-1');
  }
});

test('Todos os 5 estados de UI são mapeados e renderizados corretamente pelo EmpreendedorAdministraS2sCard', () => {
  const fingerprint = buildEmpreendedorPayloadFingerprint({
    nome: 'Agropecuária Esperança Ltda',
    cpf_cnpj: '11222333000181',
    municipio: 'Cuiabá',
  });

  // 1. Não enviado
  assert.equal(EMPREENDEDOR_S2S_STATUS_LABELS.nao_enviado, 'Não enviado');

  // 2. Enviando
  assert.equal(EMPREENDEDOR_S2S_STATUS_LABELS.enviando, 'Enviando');

  // 3. Concluído (201 concluida e 202 aguardando_aprovacao)
  const concluido = mapS2sResponseToUiState(
    {
      ok: true,
      status: 201,
      code: 'OPERACAO_CONCLUIDA',
      message: 'Cadastrado.',
      estado: 'concluida',
      entidadeIdRetorno: 'emp-1',
    },
    fingerprint
  );
  assert.equal(concluido.status, 'concluido');

  const aguardandoAprovacao = mapS2sResponseToUiState(
    {
      ok: true,
      status: 202,
      code: 'OPERACAO_PENDENTE_APROVACAO',
      message: 'Aguardando aprovação.',
      estado: 'aguardando_aprovacao',
      solicitacaoIdRetorno: 'sol-1',
    },
    fingerprint
  );
  assert.equal(aguardandoAprovacao.status, 'concluido');
  assert.equal(aguardandoAprovacao.awaitingApproval, true);

  // 4. Aguardando política/configuração (retentável)
  for (const code of [
    'POLICY_INACTIVE',
    'POLICY_NOT_FOUND',
    'ADMINISTRA_S2S_CONFIG_INVALID',
    'OUTBOX_MIGRATION_PENDING',
    'NETWORK_ERROR',
  ]) {
    const retryable = mapS2sResponseToUiState(
      {
        ok: false,
        status: code === 'NETWORK_ERROR' ? 0 : 403,
        code,
        message: 'Pendente de política/configuração.',
        outbox: code === 'NETWORK_ERROR' ? undefined : makeOutboxSummary({ resposta_codigo: code }),
      },
      fingerprint
    );
    assert.equal(
      retryable.status,
      'aguardando_politica_configuracao',
      `Código ${code} deve mapear para aguardando_politica_configuracao`
    );
  }

  // 5. Erro definitivo
  const definitivo = mapS2sResponseToUiState(
    {
      ok: false,
      status: 422,
      code: 'ADMINISTRA_VALIDATION_ERROR',
      message: 'CPF/CNPJ já cadastrado com divergência definitiva.',
      estado: 'rejeitada',
    },
    fingerprint
  );
  assert.equal(definitivo.status, 'erro_definitivo');

  const statesToRender: Array<{
    state: EmpreendedorS2sUiState;
    expectedLabel: string;
    expectButton: boolean;
  }> = [
    {
      state: INITIAL_EMPREENDEDOR_S2S_UI_STATE,
      expectedLabel: 'Não enviado',
      expectButton: true,
    },
    {
      state: { ...INITIAL_EMPREENDEDOR_S2S_UI_STATE, status: 'enviando' },
      expectedLabel: 'Enviando',
      expectButton: true,
    },
    {
      state: concluido,
      expectedLabel: 'Concluído',
      expectButton: false,
    },
    {
      state: mapOutboxItemToUiState(makeOutboxSummary(), undefined, fingerprint),
      expectedLabel: 'Aguardando política/configuração (retentável)',
      expectButton: true,
    },
    {
      state: definitivo,
      expectedLabel: 'Erro definitivo',
      expectButton: true,
    },
  ];

  for (const item of statesToRender) {
    const html = renderWithContexts(
      React.createElement(EmpreendedorAdministraS2sCard, {
        nome: 'Agropecuária Esperança Ltda',
        cpfCnpj: '11.222.333/0001-81',
        municipio: 'Cuiabá',
        documentoId: '33333333-3333-4333-8333-333333333333',
        origemDocumentoTipo: 'parecer',
        onEmpreendedorLinked: () => undefined,
        initialUiState: item.state,
      })
    );
    assert.ok(
      html.includes(item.expectedLabel),
      `HTML deve exibir o estado "${item.expectedLabel}"`
    );
    assert.match(html, /Maria Analista CSB/);
    assert.match(html, /MAT-2026-042/);
    assert.match(
      html,
      /classifica:parecer:33333333-3333-4333-8333-333333333333:empreendedor/
    );
    if (item.expectButton) {
      assert.equal(
        html.includes('Cadastrar no Administra') || html.includes('Enviando...'),
        true
      );
    } else {
      assert.equal(html.includes('Cadastrar no Administra'), false);
    }
  }

  // Perfil Visualizador não pode enviar
  const viewerHtml = renderWithContexts(
    React.createElement(EmpreendedorAdministraS2sCard, {
      nome: 'Agropecuária Esperança Ltda',
      cpfCnpj: '11.222.333/0001-81',
      municipio: 'Cuiabá',
      documentoId: '33333333-3333-4333-8333-333333333333',
      origemDocumentoTipo: 'parecer',
      onEmpreendedorLinked: () => undefined,
    }),
    VIEWER_USER
  );
  assert.match(viewerHtml, /Perfil Visualizador: envio desabilitado/);
  assert.match(viewerHtml, /<button[^>]*disabled/);
});

test('Reenvio em estado retentável com mesmo payload usa outbox_reprocessar e transiciona para concluído', async () => {
  const dados = {
    nome: 'Agropecuária Esperança Ltda',
    cpf_cnpj: '11222333000181',
    municipio: 'Cuiabá',
  };
  const fingerprint = buildEmpreendedorPayloadFingerprint(dados);

  const retryState = mapOutboxItemToUiState(
    makeOutboxSummary({ id: 'outbox-retry-1', estado: 'erro_temporario' }),
    undefined,
    fingerprint
  );
  assert.equal(retryState.status, 'aguardando_politica_configuracao');

  let submitCalled = 0;
  let reprocessCalled = 0;
  let capturedOutboxId: string | undefined;

  const retryOutcome = await dispatchCadastrarEmpreendedorS2s({
    nome: 'Agropecuária Esperança Ltda',
    cpfCnpj: '11.222.333/0001-81',
    municipio: 'Cuiabá',
    origemDocumentoTipo: 'oficio',
    documentoId: null,
    draftRefId: 'draft-oficio-1',
    currentUser: ANALYST_USER,
    previousState: retryState,
    submitOperationFn: async () => {
      submitCalled += 1;
      throw new Error('Mesmo payload deve reprocessar o item existente na outbox');
    },
    reprocessOutboxFn: async (params = {}) => {
      reprocessCalled += 1;
      capturedOutboxId = params.outboxId;
      return {
        ok: true,
        status: 200,
        processed: 1,
        succeeded: 1,
        awaitingApproval: 0,
        conflicts: 0,
        failedTemporary: 0,
        rejected: 0,
        items: [
          makeOutboxSummary({
            id: 'outbox-retry-1',
            estado: 'concluida',
            resposta_http_status: 201,
            resposta_codigo: 'OPERACAO_CONCLUIDA',
            ultimo_erro: null,
            entidade_id_retorno: 'emp-reprocessed-99',
          }),
        ],
      };
    },
  });

  assert.equal(submitCalled, 0);
  assert.equal(reprocessCalled, 1);
  assert.equal(capturedOutboxId, 'outbox-retry-1');
  assert.equal(retryOutcome.kind, 'result');
  if (retryOutcome.kind === 'result') {
    assert.equal(retryOutcome.uiState.status, 'concluido');
    assert.equal(retryOutcome.uiState.entidadeIdRetorno, 'emp-reprocessed-99');
  }
});

test('Topic2PedidoEmpreendedor e formulários integram somente cadastrar_empreendedor sem criar botões para barragem, RT ou empreendimento', () => {
  const parecer = makeBaseParecer({ empreendedorId: undefined });
  const topic2Html = renderWithContexts(
    React.createElement(Topic2PedidoEmpreendedor, {
      formData: parecer,
      isOpen: true,
      readOnly: false,
      onRemoveRT: () => undefined,
      onToggleSection: () => undefined,
      onInputChange: () => undefined,
      onBatchUpdate: () => undefined,
      maskCpfCnpj: (v) => v,
    })
  );

  assert.match(topic2Html, /Cadastrar no Administra/);
  assert.match(topic2Html, /Cadastro S2S \(Empreendedor\)/);
  assert.match(topic2Html, /Não enviado/);
  assert.equal(topic2Html.includes('cadastrar_barragem'), false);
  assert.equal(topic2Html.includes('cadastrar_rt'), false);
  assert.equal(topic2Html.includes('Cadastrar barragem no Administra'), false);
  assert.equal(topic2Html.includes('Cadastrar RT no Administra'), false);
  assert.equal(topic2Html.includes('Cadastrar empreendimento no Administra'), false);

  // ReferenciaExterna sem documentoId usa draftRefId determinístico
  assert.equal(
    buildEmpreendedorReferenciaExterna({
      origemDocumentoTipo: 'parecer',
      documentoId: null,
      draftRefId: 'rascunho-123',
    }),
    'classifica:parecer:rascunho-123:empreendedor'
  );

  // Todos os 5 formulários com campos de empreendedor incluem EmpreendedorAdministraS2sCard e nenhum envia barragem/RT/empreendimento via S2S
  const formPaths = [
    'components/opinion/Topic2PedidoEmpreendedor.tsx',
    'components/NoObligatoryForm.tsx',
    'components/OficioForm.tsx',
    'components/RejectionForm.tsx',
    'components/TransferForm.tsx',
  ];

  for (const relPath of formPaths) {
    const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
    assert.match(
      content,
      /EmpreendedorAdministraS2sCard/,
      `${relPath} deve renderizar EmpreendedorAdministraS2sCard`
    );
    assert.equal(
      content.includes('cadastrar_barragem'),
      false,
      `${relPath} não deve conter cadastrar_barragem`
    );
    assert.equal(
      content.includes('cadastrar_rt'),
      false,
      `${relPath} não deve conter cadastrar_rt`
    );
    assert.equal(
      content.includes('cadastrar_empreendimento'),
      false,
      `${relPath} não deve conter cadastrar_empreendimento`
    );
  }

  // Arquitetura e endpoints existentes preservados (sem alterações em api/, server/ ou sql/)
  assert.equal(CLASSIFICA_INTEGRATION_ARCHITECTURE.masterWriteApi.blocked, true);
  const apiDir = path.resolve(process.cwd(), 'api');
  const entries = fs
    .readdirSync(apiDir)
    .filter((file) => file.endsWith('.ts'))
    .sort();
  assert.deepEqual(entries, [
    'administra-escrita.ts',
    'administra-leitura.ts',
    'pendencias.ts',
    'solicitacoes-vistoria.ts',
  ]);
});
