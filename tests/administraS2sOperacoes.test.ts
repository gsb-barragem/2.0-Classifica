import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApiApp } from '../server';
import { createAdministraEscritaHandler } from '../api/administra-escrita';
import {
  createInMemoryAdministraOutboxStore,
  createSupabaseAdministraOutboxStore,
  enqueueAndDispatchAdministraOperacao,
  isStaleProcessingRecord,
  OUTBOX_PROCESSING_TIMEOUT_MS,
  OutboxStorageError,
  reprocessAdministraOutbox,
} from '../server/administraOutbox';
import {
  ADMINISTRA_OPERACAO_ALLOWED_TOP_KEYS,
  ADMINISTRA_OPERACOES_V2_PATH,
  ADMINISTRA_OPERACOES_V2_SCOPE,
  BLOCKED_S2S_OPERACOES,
  buildS2sV2OperacoesCanonicalString,
  buildValidatedAdministraOperacao,
  computeDeterministicIdempotencyKey,
  createAdministraS2sOperacoesHeaders,
  dispatchAdministraS2sOperacao,
  IDEMPOTENCY_KEY_REGEX,
  isValidCnpjDigits,
  isValidCpfDigits,
  OperacaoValidationError,
  S2S_V2_OPERACOES_CONTENT_TYPE,
} from '../server/administraS2sOperacoes';
import { submitAdministraS2sOperation } from '../src/services/administraService';

function generateEphemeralEd25519Pair(): {
  privateKeyPem: string;
  publicKey: crypto.KeyObject;
} {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const privateKeyPem = privateKey.export({
    type: 'pkcs8',
    format: 'pem',
  }) as string;
  return { privateKeyPem, publicKey };
}

async function withEscritaServer(
  deps: Parameters<typeof createAdministraEscritaHandler>[0],
  run: (baseUrl: string) => Promise<void>
): Promise<void> {
  const escritaHandler = createAdministraEscritaHandler(deps);
  const app = createApiApp({
    administraEscrita: (req, res) => void escritaHandler(req, res),
  });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await run(baseUrl);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
}

test('assinatura Ed25519 S2S-V2 POST /api/v2/operacoes valida string canônica, escopo operacoes:write e x-consumer-user-id', async () => {
  const { privateKeyPem, publicKey } = generateEphemeralEd25519Pair();
  const keyId = 'classifica-ops-kid-01';
  const verifiedUserId = '11111111-1111-4111-8111-111111111111';

  let observedMethod = '';
  let observedPath = '';
  let observedScope = '';
  let observedConsumer = '';
  let observedConsumerRole: string | undefined;
  let observedContentType: string | undefined;
  let observedAuth: string | undefined;
  let signatureValid = false;
  let receivedBody: Record<string, any> = {};

  const mockAdministra = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on('end', () => {
      const bodyText = Buffer.concat(chunks).toString('utf8');
      receivedBody = JSON.parse(bodyText);

      const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
      observedMethod = req.method || '';
      observedPath = parsedUrl.pathname;
      observedScope = String(req.headers['x-s2s-scope'] || '');
      observedConsumer = String(req.headers['x-consumer-user-id'] || '');
      observedConsumerRole = req.headers['x-consumer-role'] as string | undefined;
      observedContentType = req.headers['content-type'] as string | undefined;
      observedAuth = req.headers.authorization;

      const bodySha = crypto.createHash('sha256').update(bodyText, 'utf8').digest('hex');
      const timestamp = String(req.headers['x-s2s-timestamp'] || '');
      const jti = String(req.headers['x-s2s-jti'] || '');
      const sig = String(req.headers['x-s2s-signature'] || '');

      const expectedCanonical =
        'S2S-V2\n' +
        'POST\n' +
        '/api/v2/operacoes\n' +
        '\n' +
        `${observedContentType}\n` +
        `${bodySha}\n` +
        `${keyId}\n` +
        `${timestamp}\n` +
        `${jti}\n` +
        `${verifiedUserId}|`;

      signatureValid =
        req.headers['x-s2s-body-sha256'] === bodySha &&
        !/[+/=]/.test(sig) &&
        crypto.verify(
          null,
          Buffer.from(expectedCanonical, 'utf8'),
          publicKey,
          Buffer.from(sig, 'base64url')
        );

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          ok: true,
          codigo: 'EMPREENDEDOR_CRIADO',
          entidade_id: '22222222-2222-4222-8222-222222222222',
        })
      );
    });
  });

  await new Promise<void>((resolve) => {
    mockAdministra.listen(0, '127.0.0.1', () => resolve());
  });

  try {
    const addr = mockAdministra.address();
    assert.ok(addr && typeof addr !== 'string');
    const mockBaseUrl = `http://127.0.0.1:${addr.port}`;
    const store = createInMemoryAdministraOutboxStore();

    await withEscritaServer(
      {
        verifySession: async () => ({
          ok: true,
          userId: verifiedUserId,
          userName: 'Analista Sintético',
          userRole: 'Analista',
          userMatricula: 'MAT-10099',
          classificaUrl: 'https://classifica.example.supabase.co',
        }),
        getOutboxStore: () => store,
        s2sEnv: {
          ADMINISTRA_API_URL: mockBaseUrl,
          CLASSIFICA_S2S_KID: keyId,
          CLASSIFICA_S2S_PRIVATE_KEY: privateKeyPem,
        },
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/administra-escrita`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid-analista-token',
            'x-consumer-user-id': '99999999-9999-4999-8999-999999999999',
          },
          body: JSON.stringify({
            action: 'operacao_s2s',
            operacao: 'cadastrar_empreendedor',
            referenciaExterna: '88888888-8888-4888-8888-888888888881',
            solicitanteUserId: '99999999-9999-4999-8999-999999999999',
            autorOrigem: { usuario: 'forged', matricula: 'FORGED' },
            dados: {
              nome: 'Empresarial Teste Sintético Ltda',
              cpf_cnpj: '11.222.333/0001-81',
              uf: 'mt',
              municipio: 'Cuiabá',
              municipio_ibge: '5103403',
              observacoes: 'Cadastro inicial sintético.',
            },
          }),
        });

        assert.equal(res.status, 200);
        const json = (await res.json()) as Record<string, any>;
        assert.equal(json.ok, true);
        assert.equal(json.estado, 'concluida');
        assert.equal(json.entidadeIdRetorno, '22222222-2222-4222-8222-222222222222');
        assert.equal(json.outbox.referencia_externa, '88888888-8888-4888-8888-888888888881');
        assert.match(json.idempotencyKey, IDEMPOTENCY_KEY_REGEX);
      }
    );

    assert.equal(observedMethod, 'POST');
    assert.equal(observedPath, ADMINISTRA_OPERACOES_V2_PATH);
    assert.equal(observedScope, ADMINISTRA_OPERACOES_V2_SCOPE);
    assert.equal(observedConsumer, verifiedUserId);
    assert.equal(observedConsumerRole, undefined);
    assert.equal(observedContentType, 'application/json');
    assert.equal(observedAuth, undefined);
    assert.equal(signatureValid, true);
    assert.deepEqual(Object.keys(receivedBody).sort(), [
      'autorOrigem',
      'dados',
      'idempotencyKey',
      'operacao',
      'referenciaExterna',
    ]);
    assert.deepEqual(receivedBody.autorOrigem, {
      usuario: verifiedUserId,
      matricula: 'MAT-10099',
    });
    assert.equal(
      receivedBody.referenciaExterna,
      '88888888-8888-4888-8888-888888888881'
    );
    assert.equal(receivedBody.dados.nome, 'Empresarial Teste Sintético Ltda');
    assert.equal(receivedBody.dados.cpf_cnpj, '11222333000181');
    assert.equal(receivedBody.dados.tipo_pessoa, 'PJ');
    assert.equal(receivedBody.dados.uf, 'MT');
    assert.equal('entidade_tipo' in receivedBody, false);
    assert.equal('entidade_id' in receivedBody, false);
    assert.equal('alteracoes' in receivedBody, false);
    assert.equal('origem' in receivedBody, false);
  } finally {
    mockAdministra.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      mockAdministra.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('idempotencyKey é determinística independentemente da ordem das chaves e bloqueia operações proibidas e mutação direta', async () => {
  const userId = '11111111-1111-4111-8111-111111111111';

  const opA = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    referenciaExterna: 'barragem-local-001',
    solicitanteUserId: userId,
    dados: {
      nome: 'Barragem Sintética Norte',
      municipio: 'Sinop',
      uf: 'mt',
    },
  });
  const opB = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    origemRegistroId: 'barragem-local-001',
    solicitanteUserId: userId,
    dados: {
      uf: 'MT',
      municipio: 'Sinop',
      nome: 'Barragem Sintética Norte',
    },
  });

  assert.equal(opA.idempotencyKey, opB.idempotencyKey);

  const keyDirect = computeDeterministicIdempotencyKey({
    operacao: 'cadastrar_barragem',
    entidadeTipo: 'barragem',
    registroId: null,
    dados: opA.dados,
    justificativa: null,
    motivo: null,
    referenciaExterna: 'barragem-local-001',
    origemDocumentoTipo: null,
    origemDocumentoId: null,
    solicitanteUserId: userId,
  });
  assert.equal(opA.idempotencyKey, keyDirect);

  for (const blockedOp of BLOCKED_S2S_OPERACOES) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: blockedOp,
          solicitanteUserId: userId,
          dados: { id: 'x' },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError &&
        err.code === 'ADMINISTRA_S2S_OPERATION_BLOCKED' &&
        err.httpStatus === 403
    );
  }

  for (const directMutation of ['atualizar_barragem', 'editar_empreendedor', 'update_rt']) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: directMutation,
          solicitanteUserId: userId,
          dados: { nome: 'Tentativa Direta' },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError &&
        err.code === 'DIRECT_MUTATION_NOT_ALLOWED'
    );
  }

  assert.throws(
    () =>
      buildValidatedAdministraOperacao({
        operacao: 'cadastrar_rt',
        entidadeId: '11111111-1111-4111-8111-111111111114',
        referenciaExterna: 'rt-existente-ref',
        solicitanteUserId: userId,
        dados: { nome: 'Eng. Existente' },
      }),
    (err: unknown) =>
      err instanceof OperacaoValidationError &&
      err.code === 'DIRECT_MUTATION_NOT_ALLOWED'
  );

  // Valida também propor_alteracao_empreendedor e propor_alteracao_rt
  const propEmp = buildValidatedAdministraOperacao({
    operacao: 'propor_alteracao_empreendedor',
    entidadeId: '11111111-1111-4111-8111-111111111112',
    justificativa: 'Correção de município sede.',
    solicitanteUserId: userId,
    dados: { municipio: 'Várzea Grande' },
  });
  assert.equal(propEmp.entidadeTipo, 'empreendedor');
  assert.equal(propEmp.requestBody.registroId, '11111111-1111-4111-8111-111111111112');
  assert.deepEqual(propEmp.requestBody.dados, { municipio: 'Várzea Grande' });

  const propRt = buildValidatedAdministraOperacao({
    operacao: 'propor_alteracao_rt',
    entidadeId: '11111111-1111-4111-8111-111111111113',
    justificativa: 'Atualização de registro profissional.',
    solicitanteUserId: userId,
    dados: { conselho: 'CREA', uf_conselho: 'mt', registro: 'CREA-MT 99999/D' },
  });
  assert.equal(propRt.entidadeTipo, 'responsavel_tecnico');
  assert.equal(propRt.requestBody.registroId, '11111111-1111-4111-8111-111111111113');
  assert.deepEqual(propRt.requestBody.dados, {
    conselho: 'CREA',
    uf_conselho: 'MT',
    registro: 'CREA-MT 99999/D',
  });
});

test('propor_alteracao_barragem retorna 202 aguardando_aprovacao e 409 conflito nunca vira sucesso', async () => {
  const store = createInMemoryAdministraOutboxStore();
  let upstreamMode: '202' | '409' = '202';

  await withEscritaServer(
    {
      verifySession: async () => ({
        ok: true,
        userId: '11111111-1111-4111-8111-111111111111',
        userName: 'Analista Sintético',
        userRole: 'Analista',
        classificaUrl: 'https://classifica.example.supabase.co',
      }),
      getOutboxStore: () => store,
      dispatchS2sOperacao: async ({ operacao }) => {
        if (upstreamMode === '202') {
          return {
            ok: true,
            outcome: 'aguardando_aprovacao',
            httpStatus: 202,
            retryable: false,
            code: 'AGUARDANDO_APROVACAO_ADMIN',
            message: 'Proposta encaminhada para aprovação.',
            idempotencyKey: operacao.idempotencyKey,
            entidadeIdRetorno: operacao.entidadeId,
            solicitacaoIdRetorno: '33333333-3333-4333-8333-333333333333',
            responsePayload: { status: 'pendente_aprovacao' },
          };
        }
        return {
          ok: false,
          outcome: 'conflito',
          httpStatus: 409,
          retryable: false,
          code: 'DUPLICIDADE_CONFLITO',
          message: 'Registro conflitante já cadastrado no Administra.',
          idempotencyKey: operacao.idempotencyKey,
          entidadeIdRetorno: null,
          solicitacaoIdRetorno: null,
          responsePayload: { conflito: true },
        };
      },
    },
    async (baseUrl) => {
      // 1. propor_alteracao_barragem -> 202 aguardando_aprovacao
      const propRes = await fetch(`${baseUrl}/api/administra-escrita`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({
          action: 'operacao_s2s',
          operacao: 'propor_alteracao_barragem',
          entidadeId: '44444444-4444-4444-8444-444444444444',
          justificativa: 'Atualização de altura após vistoria técnica.',
          dados: { altura: 18.5 },
        }),
      });
      assert.equal(propRes.status, 202);
      const propJson = (await propRes.json()) as Record<string, any>;
      assert.equal(propJson.ok, true);
      assert.equal(propJson.estado, 'aguardando_aprovacao');
      assert.equal(propJson.solicitacaoIdRetorno, '33333333-3333-4333-8333-333333333333');

      // 2. 409 conflito -> nunca convertido em sucesso
      upstreamMode = '409';
      const conflictRes = await fetch(`${baseUrl}/api/administra-escrita`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({
          action: 'operacao_s2s',
          operacao: 'cadastrar_rt',
          referenciaExterna: 'rt-local-conflito-01',
          dados: {
            nome: 'Responsável Teste Sintético',
            conselho: 'CREA',
            uf_conselho: 'MT',
            registro: 'MT-99999',
          },
        }),
      });
      assert.equal(conflictRes.status, 409);
      const conflictJson = (await conflictRes.json()) as Record<string, any>;
      assert.equal(conflictJson.ok, false);
      assert.equal(conflictJson.estado, 'conflito');
      assert.equal(conflictJson.code, 'DUPLICIDADE_CONFLITO');
    }
  );
});

test('falha 503 ou erro de rede persiste na outbox e reprocessamento seguro conclui sem duplicar idempotencyKey', async () => {
  const store = createInMemoryAdministraOutboxStore();
  let mode: '503' | 'network' | '200' = '503';
  const sentKeys: string[] = [];
  const fixedNow = new Date('2026-11-27T12:00:00.000Z');
  let clock = fixedNow;

  await withEscritaServer(
    {
      verifySession: async () => ({
        ok: true,
        userId: '11111111-1111-4111-8111-111111111111',
        userName: 'Analista Outbox',
        userRole: 'Analista',
        classificaUrl: 'https://classifica.example.supabase.co',
      }),
      getOutboxStore: () => store,
      now: () => clock,
      dispatchS2sOperacao: async ({ operacao }) => {
        sentKeys.push(operacao.idempotencyKey);
        if (mode === '503') {
          return {
            ok: false,
            outcome: 'erro_temporario',
            httpStatus: 503,
            retryable: true,
            code: 'POLICY_INACTIVE',
            message: 'Política de escrita temporariamente inativa (503).',
            idempotencyKey: operacao.idempotencyKey,
            entidadeIdRetorno: null,
            solicitacaoIdRetorno: null,
            responsePayload: null,
          };
        }
        if (mode === 'network') {
          return {
            ok: false,
            outcome: 'erro_temporario',
            httpStatus: 503,
            retryable: true,
            code: 'ADMINISTRA_NETWORK_ERROR',
            message: 'Falha de rede.',
            idempotencyKey: operacao.idempotencyKey,
            entidadeIdRetorno: null,
            solicitacaoIdRetorno: null,
            responsePayload: null,
          };
        }
        return {
          ok: true,
          outcome: 'concluida',
          httpStatus: 200,
          retryable: false,
          code: 'BARRAGEM_CRIADA',
          message: 'Barragem cadastrada com sucesso.',
          idempotencyKey: operacao.idempotencyKey,
          entidadeIdRetorno: '55555555-5555-4555-8555-555555555555',
          solicitacaoIdRetorno: null,
          responsePayload: { ok: true },
        };
      },
    },
    async (baseUrl) => {
      // Tentativa inicial com 503 -> outbox guarda erro_temporario, tentativas=1
      const first = await fetch(`${baseUrl}/api/administra-escrita`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({
          action: 'operacao_s2s',
          operacao: 'cadastrar_barragem',
          referenciaExterna: 'barragem-local-outbox-01',
          dados: {
            nome: 'Barragem Sintética Resiliente',
            municipio: 'Sorriso',
            uf: 'MT',
          },
        }),
      });
      assert.equal(first.status, 503);
      const firstJson = (await first.json()) as Record<string, any>;
      assert.equal(firstJson.ok, false);
      assert.equal(firstJson.estado, 'erro_temporario');
      assert.equal(firstJson.outbox.tentativas, 1);
      assert.ok(firstJson.outbox.proxima_tentativa_em);

      // Reprocessamento após backoff -> Administra retorna 200 com mesma idempotencyKey
      mode = '200';
      clock = new Date('2026-11-27T12:05:00.000Z');
      const retryRes = await fetch(`${baseUrl}/api/administra-escrita`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({ action: 'outbox_reprocessar', limit: 10 }),
      });
      assert.equal(retryRes.status, 200);
      const retryJson = (await retryRes.json()) as Record<string, any>;
      assert.equal(retryJson.ok, true);
      assert.equal(retryJson.processed, 1);
      assert.equal(retryJson.succeeded, 1);
      assert.equal(retryJson.items[0].tentativas, 2);
      assert.equal(retryJson.items[0].estado, 'concluida');
      assert.equal(sentKeys.length, 2);
      assert.equal(sentKeys[0], sentKeys[1]);

      // Reenvio idempotente do mesmo payload -> retorna concluida sem nova chamada remota
      const replayRes = await fetch(`${baseUrl}/api/administra-escrita`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer valid-token',
        },
        body: JSON.stringify({
          action: 'operacao_s2s',
          operacao: 'cadastrar_barragem',
          referenciaExterna: 'barragem-local-outbox-01',
          dados: {
            nome: 'Barragem Sintética Resiliente',
            municipio: 'Sorriso',
            uf: 'MT',
          },
        }),
      });
      assert.equal(replayRes.status, 200);
      const replayJson = (await replayRes.json()) as Record<string, any>;
      assert.equal(replayJson.ok, true);
      assert.equal(replayJson.deduplicated, true);
      assert.equal(sentKeys.length, 2);
    }
  );
});

test('falha fechado sem vazar segredos quando falta chave privada, falta service_role ou migration outbox não foi aplicada', async () => {
  const op = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_empreendedor',
    referenciaExterna: 'emp-sem-chave-01',
    solicitanteUserId: '11111111-1111-4111-8111-111111111111',
    dados: {
      nome: 'Empresarial Sem Chave Ltda',
      cpf_cnpj: '11222333000181',
    },
  });

  const missingKeyResult = await dispatchAdministraS2sOperacao({
    operacao: op,
    consumerUserId: '11111111-1111-4111-8111-111111111111',
    env: {
      ADMINISTRA_API_URL: 'https://administra.example.gov.br',
      CLASSIFICA_S2S_KID: 'kid-1',
      CLASSIFICA_S2S_PRIVATE_KEY: '',
    },
  });
  assert.equal(missingKeyResult.ok, false);
  assert.equal(missingKeyResult.httpStatus, 503);
  assert.equal(missingKeyResult.configError, true);
  assert.equal(missingKeyResult.outcome, 'erro_temporario');

  assert.throws(
    () =>
      createSupabaseAdministraOutboxStore({
        env: {
          SUPABASE_URL: 'https://classifica.example.supabase.co',
          SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_chave_publica_invalida',
        },
      }),
    (err: unknown) =>
      err instanceof OutboxStorageError && err.code === 'OUTBOX_INVALID_SERVICE_KEY'
  );

  // Simula PostgREST PGRST205 / 42P01 (tabela administra_operacoes_outbox ainda não criada)
  const storeMissingTable = createSupabaseAdministraOutboxStore({
    env: {
      SUPABASE_URL: 'https://classifica.example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_server_only_test',
    },
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          code: 'PGRST205',
          message: "Could not find the table 'public.administra_operacoes_outbox' in the schema cache",
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      ),
  });

  await assert.rejects(
    () => storeMissingTable.findByIdempotencyKey('s2s_op_123'),
    (err: unknown) =>
      err instanceof OutboxStorageError &&
      err.code === 'OUTBOX_MIGRATION_PENDING' &&
      err.httpStatus === 503
  );
});

test('autorização no endpoint, cliente browser seguro, isolamento de variáveis server-side e preservação de api/', async () => {
  const store = createInMemoryAdministraOutboxStore();

  await withEscritaServer(
    {
      verifySession: async (token) => {
        if (token === 'viewer-token') {
          return {
            ok: true,
            userId: '77777777-7777-4777-8777-777777777777',
            userName: 'Visualizador Sintético',
            userRole: 'Visualizador',
            classificaUrl: 'https://classifica.example.supabase.co',
          };
        }
        return {
          ok: false,
          status: 401,
          code: 'INVALID_SESSION',
          error: 'Sessão inválida.',
        };
      },
      getOutboxStore: () => store,
    },
    async (baseUrl) => {
      const unauth = await fetch(`${baseUrl}/api/administra-escrita`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'operacao_s2s', operacao: 'cadastrar_rt', dados: { nome: 'X' } }),
      });
      assert.equal(unauth.status, 401);

      const viewerRes = await fetch(`${baseUrl}/api/administra-escrita`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer viewer-token',
        },
        body: JSON.stringify({ action: 'operacao_s2s', operacao: 'cadastrar_rt', dados: { nome: 'X' } }),
      });
      assert.equal(viewerRes.status, 403);

      const blockedRes = await fetch(`${baseUrl}/api/administra-escrita`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer viewer-token',
        },
        body: JSON.stringify({
          action: 'operacao_s2s',
          operacao: 'registrar_documento',
          dados: {},
        }),
      });
      assert.equal(blockedRes.status, 403);
    }
  );

  // Wrapper do browser exige sessão e nunca assina localmente
  const browserNoAuth = await submitAdministraS2sOperation(
    { operacao: 'cadastrar_rt', dados: { nome: 'Eng. Sintético' } },
    { getAccessToken: async () => null }
  );
  assert.equal(browserNoAuth.ok, false);
  assert.equal(browserNoAuth.status, 401);

  // Garante isolamento entre server/ e código cliente (src/, components/, App.tsx)
  const forbiddenPatterns: Array<{ label: string; regex: RegExp }> = [
    { label: 'CLASSIFICA_S2S_PRIVATE_KEY', regex: /CLASSIFICA_S2S_PRIVATE_KEY/ },
    { label: 'VITE_CLASSIFICA_S2S_', regex: /VITE_CLASSIFICA_S2S_/ },
    {
      label: '(CLASSIFICA_)?SUPABASE_SERVICE_ROLE_KEY',
      regex: /\b(CLASSIFICA_)?SUPABASE_SERVICE_ROLE_KEY\b/,
    },
    { label: 'VITE_SUPABASE_SERVICE_ROLE_KEY', regex: /VITE_.*SERVICE_ROLE/ },
    { label: 'administraS2sOperacoes', regex: /administraS2sOperacoes/ },
    { label: 'administraOutbox', regex: /administraOutbox/ },
    { label: 'createPrivateKey', regex: /\bcreatePrivateKey\b/ },
  ];
  const walkTs = (dir: string): string[] => {
    const full = path.resolve(process.cwd(), dir);
    if (!fs.existsSync(full)) return [];
    const st = fs.statSync(full);
    if (st.isFile()) return [full];
    return fs.readdirSync(full).flatMap((f) => walkTs(path.join(dir, f)));
  };
  for (const root of ['src', 'components', 'App.tsx']) {
    for (const file of walkTs(root)) {
      const content = fs.readFileSync(file, 'utf8');
      for (const { label, regex } of forbiddenPatterns) {
        assert.equal(
          regex.test(content),
          false,
          `${file} não deve referenciar ${label}`
        );
      }
    }
  }

  // Preserva limite de exatamente 4 arquivos em api/
  const apiFiles = fs
    .readdirSync(path.resolve(process.cwd(), 'api'))
    .filter((f) => f.endsWith('.ts'));
  assert.equal(apiFiles.length, 4);
});

test('sanitizeFields impõe allowlists exatas do Administra, rejeita campos antigos e proíbe id em dados (cadastrar_* e propor_alteracao_*)', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const entidadeId = 'bar-123';

  // Campos antigos ou fora da allowlist devem ser rejeitados com INVALID_FIELD sem mapeamento silencioso e sem vazar valores
  const removedLegacyPayloads: Array<{
    operacao: 'cadastrar_empreendedor' | 'cadastrar_barragem' | 'cadastrar_rt';
    dados: Record<string, unknown>;
    expectedField: string;
  }> = [
    {
      operacao: 'cadastrar_empreendedor',
      dados: { nome: 'Empresa Sintética SA', cpf_cnpj: '11222333000181', razao_social: 'segredo-razao' },
      expectedField: 'razao_social',
    },
    {
      operacao: 'cadastrar_empreendedor',
      dados: { nome: 'Empresa Sintética SA', cpf_cnpj: '11222333000181', endereco: 'segredo-end' },
      expectedField: 'endereco',
    },
    {
      operacao: 'cadastrar_empreendedor',
      dados: { nome: 'Empresa Sintética SA', cpf_cnpj: '11222333000181', num_car: 'MT-123' },
      expectedField: 'num_car',
    },
    {
      operacao: 'cadastrar_barragem',
      dados: { nome: 'Barragem Legada', lat_decimal: -15.5 },
      expectedField: 'lat_decimal',
    },
    {
      operacao: 'cadastrar_barragem',
      dados: { nome: 'Barragem Legada', long_gms: '56 00 00' },
      expectedField: 'long_gms',
    },
    {
      operacao: 'cadastrar_barragem',
      dados: { nome: 'Barragem Legada', altura_maxima: 12.3 },
      expectedField: 'altura_maxima',
    },
    {
      operacao: 'cadastrar_barragem',
      dados: { nome: 'Barragem Legada', dpa_atual: 'Alto' },
      expectedField: 'dpa_atual',
    },
    {
      operacao: 'cadastrar_barragem',
      dados: { nome: 'Barragem Legada', cri_atual: 'Baixo' },
      expectedField: 'cri_atual',
    },
    {
      operacao: 'cadastrar_barragem',
      dados: { nome: 'Barragem Legada', enquadramento_pnsb: true },
      expectedField: 'enquadramento_pnsb',
    },
    {
      operacao: 'cadastrar_barragem',
      dados: { nome: 'Barragem Legada', situacao: 'Operação' },
      expectedField: 'situacao',
    },
    {
      operacao: 'cadastrar_rt',
      dados: { nome: 'Responsável Legado', registro: 'R-01', crea: 'MT-111' },
      expectedField: 'crea',
    },
    {
      operacao: 'cadastrar_rt',
      dados: { nome: 'Responsável Legado', registro: 'R-01', registro_profissional: 'RP-111' },
      expectedField: 'registro_profissional',
    },
    {
      operacao: 'cadastrar_rt',
      dados: { nome: 'Responsável Legado', registro: 'R-01', uf_crea: 'MT' },
      expectedField: 'uf_crea',
    },
    {
      operacao: 'cadastrar_rt',
      dados: { nome: 'Responsável Legado', registro: 'R-01', especialidade: 'Geotecnia' },
      expectedField: 'especialidade',
    },
  ];

  for (const item of removedLegacyPayloads) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: item.operacao,
          referenciaExterna: 'ref-legacy-01',
          solicitanteUserId: userId,
          dados: item.dados,
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError &&
        err.code === 'INVALID_FIELD' &&
        err.message.includes(item.expectedField) &&
        !err.message.includes('segredo-')
    );
  }

  // id em dados é proibido tanto em cadastrar_* quanto em propor_alteracao_*
  assert.throws(
    () =>
      buildValidatedAdministraOperacao({
        operacao: 'cadastrar_barragem',
        referenciaExterna: 'bar-id-proibido',
        solicitanteUserId: userId,
        dados: { id: '22222222-2222-4222-8222-222222222222', nome: 'Barragem Com ID' },
      }),
    (err: unknown) =>
      err instanceof OperacaoValidationError &&
      err.code === 'INVALID_FIELD' &&
      err.message.includes('id')
  );

  assert.throws(
    () =>
      buildValidatedAdministraOperacao({
        operacao: 'propor_alteracao_barragem',
        registroId: entidadeId,
        justificativa: 'Tentativa de enviar id no payload de alteração.',
        solicitanteUserId: userId,
        dados: { id: '22222222-2222-4222-8222-222222222222', altura: 15 },
      }),
    (err: unknown) =>
      err instanceof OperacaoValidationError &&
      err.code === 'INVALID_FIELD' &&
      err.message.includes('id')
  );

  // Todos os campos atuais das 3 allowlists passam corretamente
  const okEmp = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_empreendedor',
    referenciaExterna: 'emp-allowlist-ok',
    solicitanteUserId: userId,
    dados: {
      tipo_pessoa: 'PJ',
      nome: 'Empresa Allowlist Ltda',
      cpf_cnpj: '11.222.333/0001-81',
      nome_fantasia: 'Allowlist',
      email: 'CONTATO@EXAMPLE.ORG',
      telefone: '65999990000',
      uf: 'mt',
      municipio: 'Cuiabá',
      municipio_ibge: '5103403',
      observacoes: 'Obs sintética',
    },
  });
  assert.equal(okEmp.dados.email, 'contato@example.org');
  assert.equal(okEmp.dados.uf, 'MT');
  assert.equal(okEmp.dados.cpf_cnpj, '11222333000181');

  const okBar = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    referenciaExterna: 'bar-allowlist-ok',
    solicitanteUserId: userId,
    dados: {
      nome: 'Barragem Allowlist',
      car: 'MT-5103403-0001',
      uf: 'mt',
      municipio: 'Cuiabá',
      municipio_ibge: '5103403',
      empreendedor_id: '22222222-2222-4222-8222-222222222222',
      empreendimento: 'Projeto Teste',
      processo: '1234/2026',
      snisb: 'mt-001',
      curso_agua: 'Rio Cuiabá',
      latitude: -15.601,
      longitude: -56.097,
      altura: 24.5,
      volume: 150000,
      dano_potencial: 'Alto',
      categoria_risco: 'Médio',
      observacoes: 'Sem observações críticas.',
    },
  });
  assert.equal(okBar.dados.snisb, 'MT-001');
  assert.equal(okBar.dados.altura, 24.5);

  const okRt = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_rt',
    referenciaExterna: 'rt-allowlist-ok',
    solicitanteUserId: userId,
    dados: {
      nome: 'Engenheira Allowlist',
      cpf: '123.456.789-09',
      conselho: 'CREA',
      uf_conselho: 'mt',
      registro: 'MT-88888/D',
      especialidades: 'Segurança de Barragens',
      telefone: '65999991111',
      email: 'ENG@EXAMPLE.ORG',
      observacoes: 'Ativa',
    },
  });
  assert.equal(okRt.dados.uf_conselho, 'MT');
  assert.equal(okRt.dados.cpf, '12345678909');

  // Numéricos inválidos em latitude/longitude/altura/volume
  for (const invalidNumeric of [Number.NaN, Number.POSITIVE_INFINITY, 'abc', '', {}, [10], true]) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'cadastrar_barragem',
          referenciaExterna: 'bar-num-01',
          solicitanteUserId: userId,
          dados: {
            nome: 'Barragem Teste Numérico',
            altura: invalidNumeric,
          },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_FIELD'
    );
  }

  // Tipo inesperado em campo texto (objeto, array, número, booleano)
  for (const invalidText of [{ texto: 'x' }, ['x'], 12345, false]) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'cadastrar_rt',
          referenciaExterna: 'rt-text-01',
          solicitanteUserId: userId,
          dados: {
            nome: 'Responsável Sintético',
            registro: invalidText,
          },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_FIELD'
    );
  }
});

test('valida obrigatoriedade em cadastrar_*, registroId [A-Za-z0-9._:-] (2-120), justificativa (5-1000) e referenciaExterna (1-160 sem controle)', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const validUuid = '22222222-2222-4222-8222-222222222222';

  // cadastrar_empreendedor exige nome (3-200) e cpf_cnpj (11 ou 14 dígitos)
  assert.throws(
    () =>
      buildValidatedAdministraOperacao({
        operacao: 'cadastrar_empreendedor',
        referenciaExterna: 'emp-sem-cpf',
        solicitanteUserId: userId,
        dados: { nome: 'Empresa Sem Documento' },
      }),
    (err: unknown) =>
      err instanceof OperacaoValidationError && err.code === 'INVALID_EMPREENDEDOR'
  );
  for (const badNomeEmp of ['AB', 'A'.repeat(201)]) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'cadastrar_empreendedor',
          referenciaExterna: 'emp-nome-len',
          solicitanteUserId: userId,
          dados: { nome: badNomeEmp, cpf_cnpj: '11222333000181' },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_EMPREENDEDOR'
    );
  }

  // cadastrar_barragem exige nome (2-200)
  for (const badNomeBar of ['A', 'B'.repeat(201)]) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'cadastrar_barragem',
          referenciaExterna: 'bar-nome-len',
          solicitanteUserId: userId,
          dados: { nome: badNomeBar },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_BARRAGEM'
    );
  }

  // cadastrar_rt exige nome (3-200) e cpf válido OU registro
  for (const badNomeRt of ['AB', 'R'.repeat(201)]) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'cadastrar_rt',
          referenciaExterna: 'rt-nome-len',
          solicitanteUserId: userId,
          dados: { nome: badNomeRt, registro: 'MT-123' },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_RT'
    );
  }
  assert.throws(
    () =>
      buildValidatedAdministraOperacao({
        operacao: 'cadastrar_rt',
        referenciaExterna: 'rt-sem-cpf-nem-reg',
        solicitanteUserId: userId,
        dados: { nome: 'Engenheiro Sem Credencial' },
      }),
    (err: unknown) =>
      err instanceof OperacaoValidationError && err.code === 'INVALID_RT'
  );
  // Aceita apenas registro (sem cpf)
  const rtRegistroOnly = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_rt',
    referenciaExterna: 'rt-registro-only',
    solicitanteUserId: userId,
    dados: { nome: 'Engenheiro Com Registro', registro: 'CREA-MT 12345/D' },
  });
  assert.equal(rtRegistroOnly.dados.registro, 'CREA-MT 12345/D');

  // registroId aceita não-UUID de 2-120 chars no padrão [A-Za-z0-9._:-]
  const regNonUuid = buildValidatedAdministraOperacao({
    operacao: 'propor_alteracao_empreendedor',
    registroId: 'emp-local:2026_01.v2',
    justificativa: 'Ajuste sintético válido.',
    solicitanteUserId: userId,
    dados: { municipio: 'Sinop' },
  });
  assert.equal(regNonUuid.requestBody.registroId, 'emp-local:2026_01.v2');

  for (const badRegistroId of ['a', 'x'.repeat(121), 'emp com espaco', 'emp/barra']) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'propor_alteracao_empreendedor',
          registroId: badRegistroId,
          justificativa: 'Ajuste sintético válido.',
          solicitanteUserId: userId,
          dados: { municipio: 'Sinop' },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_FIELD'
    );
  }

  // justificativa exige 5-1000 chars
  for (const badJust of ['1234', 'j'.repeat(1001)]) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'propor_alteracao_barragem',
          registroId: 'bar-01',
          justificativa: badJust,
          solicitanteUserId: userId,
          dados: { altura: 12 },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError &&
        err.code === 'MISSING_JUSTIFICATIVA'
    );
  }

  // referenciaExterna obrigatória em cadastrar_*, 1-160 sem caracteres de controle, não exige UUID
  for (const cadastrarOp of ['cadastrar_empreendedor', 'cadastrar_barragem', 'cadastrar_rt'] as const) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: cadastrarOp,
          solicitanteUserId: userId,
          dados:
            cadastrarOp === 'cadastrar_empreendedor'
              ? { nome: 'Empresa Sem Ref Ltda', cpf_cnpj: '11222333000181' }
              : cadastrarOp === 'cadastrar_rt'
                ? { nome: 'Eng. Sem Ref', registro: 'MT-001' }
                : { nome: 'Barragem Sem Ref' },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError &&
        err.code === 'MISSING_REFERENCIA_EXTERNA'
    );
  }

  const refCurtaENaoUuid = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    referenciaExterna: 'classifica/barragem/42',
    solicitanteUserId: userId,
    dados: { nome: 'Barragem Ref Não UUID' },
  });
  assert.equal(refCurtaENaoUuid.referenciaExterna, 'classifica/barragem/42');

  const refMin1 = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    referenciaExterna: '1',
    solicitanteUserId: userId,
    dados: { nome: 'Barragem Ref 1 Char' },
  });
  assert.equal(refMin1.referenciaExterna, '1');

  for (const badRef of ['x'.repeat(161), 'ref\nlinha', 'ref\ttab', 'ref\u0000nul']) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'cadastrar_rt',
          referenciaExterna: badRef,
          solicitanteUserId: userId,
          dados: { nome: 'RT Ref Inválida', registro: 'MT-002' },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_FIELD'
    );
  }

  assert.throws(
    () =>
      buildValidatedAdministraOperacao({
        operacao: 'cadastrar_barragem',
        referenciaExterna: 'bar-doc-uuid-01',
        origemDocumentoId: 'doc-nao-uuid',
        solicitanteUserId: userId,
        dados: { nome: 'Barragem Teste UUID' },
      }),
    (err: unknown) =>
      err instanceof OperacaoValidationError &&
      err.code === 'INVALID_FIELD' &&
      err.message.includes('origemDocumentoId')
  );

  assert.throws(
    () =>
      buildValidatedAdministraOperacao({
        operacao: 'cadastrar_barragem',
        referenciaExterna: 'bar-emp-uuid-01',
        solicitanteUserId: userId,
        dados: {
          nome: 'Barragem Teste Empreendedor UUID',
          empreendedor_id: 'emp-nao-uuid',
        },
      }),
    (err: unknown) =>
      err instanceof OperacaoValidationError &&
      err.code === 'INVALID_FIELD' &&
      err.message.includes('dados.empreendedor_id')
  );

  const ok = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    origemDocumentoId: validUuid.toUpperCase(),
    origemRegistroId: validUuid.toUpperCase(),
    solicitanteUserId: userId,
    dados: {
      nome: 'Barragem UUID Válido',
      empreendedor_id: validUuid.toUpperCase(),
    },
  });
  assert.equal(ok.origemDocumentoId, validUuid);
  assert.equal(ok.referenciaExterna, validUuid);
  assert.equal(ok.dados.empreendedor_id, validUuid);
});

test('valida dígitos verificadores de CPF e CNPJ (cpf_cnpj e cpf) em cadastros e propostas', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const entidadeUuid = '33333333-3333-4333-8333-333333333333';

  assert.equal(isValidCpfDigits('12345678909'), true);
  assert.equal(isValidCpfDigits('12345678900'), false);
  assert.equal(isValidCpfDigits('11111111111'), false);

  assert.equal(isValidCnpjDigits('11222333000181'), true);
  assert.equal(isValidCnpjDigits('11222333000182'), false);
  assert.equal(isValidCnpjDigits('11111111000111'), false);

  // CPF válido em RT (normalizado sem máscara)
  const rtOk = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_rt',
    referenciaExterna: 'rt-cpf-01',
    solicitanteUserId: userId,
    dados: { nome: 'Eng. Sintético Válido', cpf: '123.456.789-09' },
  });
  assert.equal(rtOk.dados.cpf, '12345678909');

  // CPF inválido em RT (inclusive quando registro também é enviado)
  assert.throws(
    () =>
      buildValidatedAdministraOperacao({
        operacao: 'cadastrar_rt',
        referenciaExterna: 'rt-cpf-02',
        solicitanteUserId: userId,
        dados: {
          nome: 'Eng. Sintético Inválido',
          cpf: '123.456.789-00',
          registro: 'CREA-MT 123',
        },
      }),
    (err: unknown) =>
      err instanceof OperacaoValidationError && err.code === 'INVALID_CPF'
  );

  // CNPJ inválido em empreendedor (inclusive dígitos repetidos e DV incorreto)
  for (const badDoc of ['11.111.111/0001-11', '11.222.333/0001-82', '123456']) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'propor_alteracao_empreendedor',
          entidadeId: entidadeUuid,
          justificativa: 'Correção documental sintética.',
          solicitanteUserId: userId,
          dados: { cpf_cnpj: badDoc },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_CPF_CNPJ'
    );
  }
});

test('corpo de POST /api/v2/operacoes contém exclusivamente chaves aceitas pelo contrato real e idempotencyKey casa /^[A-Za-z0-9._:-]{8,128}$/', () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const docIdA = '44444444-4444-4444-8444-444444444441';
  const docIdB = '44444444-4444-4444-8444-444444444442';
  const registroClassifica = '55555555-5555-4555-8555-555555555555';
  const registroAdministra = '66666666-6666-4666-8666-666666666666';
  const allowedTopSet = new Set<string>(ADMINISTRA_OPERACAO_ALLOWED_TOP_KEYS);

  const cadEmp = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_empreendedor',
    referenciaExterna: registroClassifica,
    solicitanteUserId: userId,
    solicitanteMatricula: 'MAT-001',
    dados: { nome: 'Empresarial Contrato Ltda', cpf_cnpj: '11.222.333/0001-81' },
  });
  assert.deepEqual(Object.keys(cadEmp.requestBody).sort(), [
    'autorOrigem',
    'dados',
    'idempotencyKey',
    'operacao',
    'referenciaExterna',
  ]);
  assert.match(cadEmp.idempotencyKey, IDEMPOTENCY_KEY_REGEX);

  const baseDefaultSeq = buildValidatedAdministraOperacao({
    operacao: 'propor_alteracao_barragem',
    registroId: registroAdministra,
    justificativa: 'Nova proposta após ajuste técnico.',
    motivo: 'REVISAO_VISTORIA',
    origemDocumentoTipo: 'PARECER',
    origemDocumentoId: docIdA,
    referenciaExterna: registroClassifica,
    solicitanteUserId: userId,
    dados: { altura: 22.5 },
  });
  const explicitSeqZero = buildValidatedAdministraOperacao({
    operacao: 'propor_alteracao_barragem',
    entidadeId: registroAdministra,
    justificativa: 'Nova proposta após ajuste técnico.',
    motivo: 'REVISAO_VISTORIA',
    origemDocumentoTipo: 'PARECER',
    origemDocumentoId: docIdA,
    origemRegistroId: registroClassifica,
    tentativaSeq: 0,
    solicitanteUserId: userId,
    dados: { altura: 22.5 },
  });
  const retrySeqOne = buildValidatedAdministraOperacao({
    operacao: 'propor_alteracao_barragem',
    registroId: registroAdministra,
    justificativa: 'Nova proposta após ajuste técnico.',
    motivo: 'REVISAO_VISTORIA',
    origemDocumentoTipo: 'PARECER',
    origemDocumentoId: docIdA,
    referenciaExterna: registroClassifica,
    tentativaSeq: 1,
    solicitanteUserId: userId,
    dados: { altura: 22.5 },
  });
  const otherDoc = buildValidatedAdministraOperacao({
    operacao: 'propor_alteracao_barragem',
    registroId: registroAdministra,
    justificativa: 'Nova proposta após ajuste técnico.',
    motivo: 'REVISAO_VISTORIA',
    origemDocumentoTipo: 'PARECER',
    origemDocumentoId: docIdB,
    referenciaExterna: registroClassifica,
    tentativaSeq: 0,
    solicitanteUserId: userId,
    dados: { altura: 22.5 },
  });

  assert.equal(baseDefaultSeq.tentativaSeq, 0);
  assert.equal(baseDefaultSeq.idempotencyKey, explicitSeqZero.idempotencyKey);
  assert.notEqual(baseDefaultSeq.idempotencyKey, retrySeqOne.idempotencyKey);
  assert.notEqual(baseDefaultSeq.idempotencyKey, otherDoc.idempotencyKey);

  // Todas as 6 operações geram SOMENTE chaves de topo aceitas e idempotencyKey válida
  const opsSamples = [
    cadEmp,
    buildValidatedAdministraOperacao({
      operacao: 'cadastrar_barragem',
      referenciaExterna: 'classifica-bar-01',
      solicitanteUserId: userId,
      dados: { nome: 'Barragem Contrato' },
    }),
    buildValidatedAdministraOperacao({
      operacao: 'cadastrar_rt',
      referenciaExterna: 'classifica-rt-01',
      solicitanteUserId: userId,
      dados: { nome: 'Eng. Contrato', registro: 'MT-001' },
    }),
    buildValidatedAdministraOperacao({
      operacao: 'propor_alteracao_empreendedor',
      registroId: registroAdministra,
      justificativa: 'Atualização cadastral.',
      solicitanteUserId: userId,
      dados: { municipio: 'Cuiabá' },
    }),
    baseDefaultSeq,
    buildValidatedAdministraOperacao({
      operacao: 'propor_alteracao_rt',
      registroId: registroAdministra,
      justificativa: 'Atualização RT.',
      solicitanteUserId: userId,
      dados: { conselho: 'CREA', registro: 'MT-12345' },
    }),
  ];

  for (const sample of opsSamples) {
    assert.match(sample.idempotencyKey, IDEMPOTENCY_KEY_REGEX);
    for (const k of Object.keys(sample.requestBody)) {
      assert.equal(allowedTopSet.has(k), true, `Chave inesperada: ${k}`);
    }
    assert.equal('entidade_tipo' in sample.requestBody, false);
    assert.equal('entidade_id' in sample.requestBody, false);
    assert.equal('alteracoes' in sample.requestBody, false);
    assert.equal('origem' in sample.requestBody, false);
  }

  assert.deepEqual(baseDefaultSeq.requestBody, {
    operacao: 'propor_alteracao_barragem',
    idempotencyKey: baseDefaultSeq.idempotencyKey,
    autorOrigem: { usuario: userId },
    registroId: registroAdministra,
    justificativa: 'Nova proposta após ajuste técnico.',
    motivo: 'REVISAO_VISTORIA',
    referenciaExterna: registroClassifica,
    dados: { altura: 22.5 },
  });

  // Rejeita tentativaSeq negativo ou não inteiro
  for (const badSeq of [-1, 1.5, '1' as unknown as number]) {
    assert.throws(
      () =>
        buildValidatedAdministraOperacao({
          operacao: 'cadastrar_rt',
          referenciaExterna: 'rt-seq-bad',
          tentativaSeq: badSeq,
          solicitanteUserId: userId,
          dados: { nome: 'RT Seq Inválida', registro: 'MT-001' },
        }),
      (err: unknown) =>
        err instanceof OperacaoValidationError && err.code === 'INVALID_FIELD'
    );
  }
});

test('HTTP 403 POLICY_INACTIVE vira erro_temporario retryable; 409 ORIGIN_REFERENCE_CONFLICT, outro 403, 422 e 404 são terminais', async () => {
  const { privateKeyPem, publicKey } = generateEphemeralEd25519Pair();
  const userId = '11111111-1111-4111-8111-111111111111';
  const env: NodeJS.ProcessEnv = {
    ADMINISTRA_API_URL: 'https://administra.example.gov.br',
    CLASSIFICA_S2S_KID: 'kid-policy-test',
    CLASSIFICA_S2S_PRIVATE_KEY: privateKeyPem,
  };

  // 1. Verificar string canônica de 10 linhas e ausência de x-consumer-role
  const sampleOp = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    referenciaExterna: 'bar-canon-10-linhas',
    solicitanteUserId: userId,
    dados: { nome: 'Barragem Canônica' },
  });
  const bodyText = JSON.stringify(sampleOp.requestBody);
  const signed = createAdministraS2sOperacoesHeaders({
    bodyText,
    keyId: 'kid-policy-test',
    privateKeyPem,
    consumerUserId: userId,
    timestamp: '1764244800',
    jti: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
  });
  const lines = signed.canonicalString.split('\n');
  assert.equal(lines.length, 10);
  assert.equal(lines[0], 'S2S-V2');
  assert.equal(lines[1], 'POST');
  assert.equal(lines[2], '/api/v2/operacoes');
  assert.equal(lines[3], '');
  assert.equal(lines[4], signed.headers['Content-Type']);
  assert.equal(lines[4], S2S_V2_OPERACOES_CONTENT_TYPE);
  assert.equal(lines[5], signed.bodySha256);
  assert.equal(lines[6], 'kid-policy-test');
  assert.equal(lines[7], '1764244800');
  assert.equal(lines[8], 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
  assert.equal(lines[9], `${userId}|`);
  assert.equal('x-consumer-role' in signed.headers, false);
  assert.equal(
    crypto.verify(
      null,
      Buffer.from(
        buildS2sV2OperacoesCanonicalString({
          bodySha256: signed.bodySha256,
          keyId: 'kid-policy-test',
          timestamp: '1764244800',
          jti: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
          consumerUserId: userId,
        }),
        'utf8'
      ),
      publicKey,
      Buffer.from(signed.headers['x-s2s-signature'], 'base64url')
    ),
    true
  );

  // 2. 403 POLICY_INACTIVE -> erro_temporario (retryable=true) e reprocessa até concluida
  const store = createInMemoryAdministraOutboxStore();
  let callCount = 0;
  const nowStart = new Date('2026-12-01T10:00:00.000Z');
  const nowLater = new Date('2026-12-01T10:05:00.000Z');

  const firstDispatch = await enqueueAndDispatchAdministraOperacao(
    {
      input: {
        operacao: 'cadastrar_barragem',
        referenciaExterna: 'bar-policy-inactive-01',
        solicitanteUserId: userId,
        dados: { nome: 'Barragem Política Inativa' },
      },
      solicitanteNome: 'Analista Policy',
      solicitanteRole: 'Analista',
      solicitanteMatricula: 'MAT-403',
    },
    {
      store,
      env,
      now: () => nowStart,
      fetchImpl: async () => {
        callCount += 1;
        return new Response(
          JSON.stringify({
            ok: false,
            code: 'POLICY_INACTIVE',
            message: 'Política operacoes:write inativa no Administra.',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      },
    }
  );
  assert.equal(firstDispatch.ok, false);
  assert.equal(firstDispatch.httpStatus, 403);
  assert.equal(firstDispatch.code, 'POLICY_INACTIVE');
  assert.equal(firstDispatch.record.estado, 'erro_temporario');
  assert.equal(firstDispatch.record.solicitante_matricula, 'MAT-403');
  assert.equal(firstDispatch.record.referencia_externa, 'bar-policy-inactive-01');
  assert.ok(firstDispatch.record.proxima_tentativa_em);

  const reprocessedBodies: Array<Record<string, any>> = [];
  const reprocessed = await reprocessAdministraOutbox(
    { limit: 10 },
    {
      store,
      env,
      now: () => nowLater,
      fetchImpl: async (_url, init) => {
        callCount += 1;
        reprocessedBodies.push(JSON.parse(String(init?.body || '{}')));
        return new Response(
          JSON.stringify({
            ok: true,
            codigo: 'BARRAGEM_CRIADA',
            entidade_id: '77777777-7777-4777-8777-777777777778',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      },
    }
  );
  assert.equal(callCount, 2);
  assert.equal(reprocessed.processed, 1);
  assert.equal(reprocessed.succeeded, 1);
  assert.equal(reprocessed.items[0].estado, 'concluida');
  assert.equal(reprocessedBodies.length, 1);
  assert.deepEqual(reprocessedBodies[0].autorOrigem, {
    usuario: userId,
    matricula: 'MAT-403',
  });
  assert.equal('entidade_tipo' in reprocessedBodies[0], false);
  assert.equal('origem' in reprocessedBodies[0], false);

  // 3. 409 ORIGIN_REFERENCE_CONFLICT -> conflito terminal na outbox (nunca reprocessado)
  const originConflictStore = createInMemoryAdministraOutboxStore();
  let originConflictDispatchCount = 0;
  const originConflictRes = await enqueueAndDispatchAdministraOperacao(
    {
      input: {
        operacao: 'cadastrar_barragem',
        referenciaExterna: 'bar-origin-conflict-01',
        solicitanteUserId: userId,
        dados: { nome: 'Barragem Conflito Referência' },
      },
      solicitanteNome: 'Analista Conflito',
      solicitanteRole: 'Analista',
    },
    {
      store: originConflictStore,
      env,
      now: () => nowStart,
      fetchImpl: async () => {
        originConflictDispatchCount += 1;
        return new Response(
          JSON.stringify({
            ok: false,
            code: 'ORIGIN_REFERENCE_CONFLICT',
            message: 'referenciaExterna já vinculada a outro cadastro.',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      },
    }
  );
  assert.equal(originConflictRes.ok, false);
  assert.equal(originConflictRes.httpStatus, 409);
  assert.equal(originConflictRes.code, 'ORIGIN_REFERENCE_CONFLICT');
  assert.equal(originConflictRes.record.estado, 'conflito');
  assert.equal(originConflictRes.record.proxima_tentativa_em, null);

  const retryAfterConflict = await reprocessAdministraOutbox(
    { limit: 10 },
    { store: originConflictStore, env, now: () => nowLater }
  );
  assert.equal(retryAfterConflict.processed, 0);
  assert.equal(originConflictDispatchCount, 1);

  // 4. Outro 403, 409, 422 e 404 nunca viram erro_temporario nem retryable
  const nonRetryCases: Array<{
    status: number;
    code: string;
    expectedOutcome: 'rejeitada' | 'conflito';
  }> = [
    { status: 403, code: 'SCOPE_DENIED', expectedOutcome: 'rejeitada' },
    { status: 409, code: 'DUPLICIDADE_CONFLITO', expectedOutcome: 'conflito' },
    { status: 409, code: 'ORIGIN_REFERENCE_CONFLICT', expectedOutcome: 'conflito' },
    { status: 422, code: 'UNPROCESSABLE_ENTITY', expectedOutcome: 'rejeitada' },
    { status: 404, code: 'REGISTRO_NAO_ENCONTRADO', expectedOutcome: 'rejeitada' },
  ];

  for (const c of nonRetryCases) {
    const res = await dispatchAdministraS2sOperacao({
      operacao: sampleOp,
      consumerUserId: userId,
      env,
      fetchImpl: async () =>
        new Response(JSON.stringify({ ok: false, code: c.code }), {
          status: c.status,
          headers: { 'Content-Type': 'application/json' },
        }),
    });
    assert.equal(res.ok, false);
    assert.equal(res.retryable, false);
    assert.equal(res.outcome, c.expectedOutcome);
  }
});

test('migration SQL inclui processando_desde, tentativa_seq, solicitante_matricula e referencia_externa; outbox reprocessa estado processando expirado (>10 min)', async () => {
  const sqlPath = path.resolve(
    process.cwd(),
    'sql/04_administra_s2s_operacoes_outbox.sql'
  );
  const sqlContent = fs.readFileSync(sqlPath, 'utf8');
  assert.match(sqlContent, /processando_desde\s+timestamptz\s+NULL/);
  assert.match(sqlContent, /tentativa_seq\s+integer\s+NOT\s+NULL\s+DEFAULT\s+0/);
  assert.match(sqlContent, /solicitante_matricula\s+text\s+NULL/);
  assert.match(sqlContent, /referencia_externa\s+text\s+NULL/);

  const userId = '11111111-1111-4111-8111-111111111111';
  const now = new Date('2026-12-01T12:00:00.000Z');
  const fiveMinAgo = new Date(now.getTime() - 5 * 60 * 1000).toISOString();
  const elevenMinAgo = new Date(
    now.getTime() - OUTBOX_PROCESSING_TIMEOUT_MS - 60 * 1000
  ).toISOString();

  const opRecent = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    referenciaExterna: 'barragem-proc-recente',
    solicitanteUserId: userId,
    dados: { nome: 'Barragem Em Processamento Recente' },
  });
  const opStale = buildValidatedAdministraOperacao({
    operacao: 'cadastrar_barragem',
    referenciaExterna: 'barragem-proc-travado',
    solicitanteUserId: userId,
    dados: { nome: 'Barragem Em Processamento Travado' },
  });

  const store = createInMemoryAdministraOutboxStore([
    {
      id: 'aaaa1111-1111-4111-8111-111111111111',
      operacao: opRecent.operacao,
      entidade_tipo: opRecent.entidadeTipo,
      entidade_id: opRecent.entidadeId,
      idempotency_key: opRecent.idempotencyKey,
      payload: opRecent.requestBody,
      solicitante_user_id: userId,
      solicitante_nome: 'Analista Teste',
      solicitante_role: 'Analista',
      solicitante_matricula: null,
      referencia_externa: opRecent.referenciaExterna,
      origem_documento_tipo: null,
      origem_documento_id: null,
      tentativa_seq: 0,
      estado: 'processando',
      processando_desde: fiveMinAgo,
      tentativas: 0,
      max_tentativas: 5,
      proxima_tentativa_em: null,
      resposta_http_status: null,
      resposta_codigo: null,
      resposta_payload: null,
      ultimo_erro: null,
      entidade_id_retorno: null,
      solicitacao_id_retorno: null,
      created_at: fiveMinAgo,
      updated_at: fiveMinAgo,
      processado_em: null,
    },
    {
      id: 'bbbb2222-2222-4222-8222-222222222222',
      operacao: opStale.operacao,
      entidade_tipo: opStale.entidadeTipo,
      entidade_id: opStale.entidadeId,
      idempotency_key: opStale.idempotencyKey,
      payload: opStale.requestBody,
      solicitante_user_id: userId,
      solicitante_nome: 'Analista Teste',
      solicitante_role: 'Analista',
      solicitante_matricula: null,
      referencia_externa: opStale.referenciaExterna,
      origem_documento_tipo: null,
      origem_documento_id: null,
      tentativa_seq: 0,
      estado: 'processando',
      processando_desde: elevenMinAgo,
      tentativas: 0,
      max_tentativas: 5,
      proxima_tentativa_em: null,
      resposta_http_status: null,
      resposta_codigo: null,
      resposta_payload: null,
      ultimo_erro: null,
      entidade_id_retorno: null,
      solicitacao_id_retorno: null,
      created_at: elevenMinAgo,
      updated_at: elevenMinAgo,
      processado_em: null,
    },
  ]);

  assert.equal(
    isStaleProcessingRecord({ estado: 'processando', processando_desde: fiveMinAgo }, now),
    false
  );
  assert.equal(
    isStaleProcessingRecord({ estado: 'processando', processando_desde: elevenMinAgo }, now),
    true
  );

  // Registro recente (<10 min) continua bloqueado como in-flight no reenvio direto
  const blockedInFlight = await enqueueAndDispatchAdministraOperacao(
    {
      input: {
        operacao: 'cadastrar_barragem',
        referenciaExterna: 'barragem-proc-recente',
        solicitanteUserId: userId,
        dados: { nome: 'Barragem Em Processamento Recente' },
      },
      solicitanteNome: 'Analista Teste',
      solicitanteRole: 'Analista',
    },
    { store, now: () => now }
  );
  assert.equal(blockedInFlight.httpStatus, 409);
  assert.equal(blockedInFlight.code, 'OUTBOX_IN_FLIGHT');

  // Apenas o registro travado (>10 min) entra no reprocessamento automático
  const dispatchedIds: string[] = [];
  const reprocessResult = await reprocessAdministraOutbox(
    { limit: 10 },
    {
      store,
      now: () => now,
      dispatchOperacao: async ({ operacao }) => {
        dispatchedIds.push(operacao.idempotencyKey);
        return {
          ok: true,
          outcome: 'concluida',
          httpStatus: 200,
          retryable: false,
          code: 'BARRAGEM_CRIADA',
          message: 'Reprocessado após timeout de processamento.',
          idempotencyKey: operacao.idempotencyKey,
          entidadeIdRetorno: '77777777-7777-4777-8777-777777777777',
          solicitacaoIdRetorno: null,
          responsePayload: { ok: true },
        };
      },
    }
  );

  assert.equal(reprocessResult.processed, 1);
  assert.equal(reprocessResult.succeeded, 1);
  assert.deepEqual(dispatchedIds, [opStale.idempotencyKey]);
  assert.equal(reprocessResult.items[0].estado, 'concluida');
  assert.equal(reprocessResult.items[0].processando_desde, null);
});


