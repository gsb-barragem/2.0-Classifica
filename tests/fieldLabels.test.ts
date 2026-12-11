import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthContext } from '../src/contexts/AuthContext';
import { DataContext } from '../src/contexts/DataContext';
import { EcosystemHub } from '../components/EcosystemHub';
import { EmpreendedorAdministraS2sCard } from '../components/EmpreendedorAdministraS2sCard';
import { SolicitarVistoriaModal } from '../components/SolicitarVistoriaModal';
import {
  extractDisplayFields,
  formatAuditActionLabel,
  formatReadableFieldValue,
  formatSistemaOrigemLabel,
  getAdministraTableLabel,
  getDocumentFieldLabel,
  getNaturalFieldLabel,
  isTechnicalIdKey,
  isUuidLike,
} from '../src/utils/fieldLabels';

test('isTechnicalIdKey oculta IDs técnicos e preserva códigos funcionais de negócio', () => {
  assert.equal(isTechnicalIdKey('id'), true);
  assert.equal(isTechnicalIdKey('empreendedor_id'), true);
  assert.equal(isTechnicalIdKey('barragem_id'), true);
  assert.equal(isTechnicalIdKey('rt_id'), true);
  assert.equal(isTechnicalIdKey('created_by_user_id'), true);
  assert.equal(isTechnicalIdKey('userId'), true);

  assert.equal(isTechnicalIdKey('municipio_ibge'), false);
  assert.equal(isTechnicalIdKey('snisb'), false);
  assert.equal(isTechnicalIdKey('processo'), false);
  assert.equal(isTechnicalIdKey('car'), false);
  assert.equal(isTechnicalIdKey('registro'), false);
});

test('getDocumentFieldLabel diferencia CPF, CNPJ e fallback mascarado', () => {
  assert.equal(getDocumentFieldLabel('123.456.789-01'), 'CPF');
  assert.equal(getDocumentFieldLabel('12345678901'), 'CPF');
  assert.equal(getDocumentFieldLabel('11.222.333/0001-81'), 'CNPJ');
  assert.equal(getDocumentFieldLabel('11222333000181'), 'CNPJ');
  assert.equal(getDocumentFieldLabel('***.222.333-**'), 'CPF/CNPJ');
  assert.equal(getDocumentFieldLabel(null), 'CPF/CNPJ');
});

test('getNaturalFieldLabel traduz campos conhecidos e aplica fallback neutro para chaves desconhecidas', () => {
  assert.equal(getNaturalFieldLabel('empreendedor_nome'), 'Empreendedor');
  assert.equal(getNaturalFieldLabel('empreendedor_municipio'), 'Município');
  assert.equal(getNaturalFieldLabel('rt_nome'), 'Responsável técnico');
  assert.equal(getNaturalFieldLabel('created_at'), 'Data de cadastro');
  assert.equal(getNaturalFieldLabel('processo'), 'Número do processo');
  assert.equal(getNaturalFieldLabel('cpf_cnpj', '12345678901'), 'CPF');
  assert.equal(getNaturalFieldLabel('cpf_cnpj', '11222333000181'), 'CNPJ');
  assert.equal(getNaturalFieldLabel('cpf_cnpj', '***.456.789-**'), 'CPF/CNPJ');

  // Fallback neutro sem inventar semântica
  assert.equal(getNaturalFieldLabel('campo_dinamico_extra'), 'Campo dinamico extra');
});

test('formatReadableFieldValue e extractDisplayFields evitam JSON bruto, ocultam IDs e removem duplicações', () => {
  assert.equal(formatReadableFieldValue('enquadrada_pnsb', true), 'Sim');
  assert.equal(formatReadableFieldValue('enquadrada_pnsb', false), 'Não');
  assert.equal(formatReadableFieldValue('sistema_origem', 'CLASSIFICA_CSB'), 'Classifica CSB');
  assert.equal(
    formatReadableFieldValue('detalhes', { empreendedor_id: 'emp-1', municipio: 'Cuiabá', uf: 'MT' }),
    'Município: Cuiabá • UF: MT'
  );

  const fields = extractDisplayFields({
    id: 'uuid-1',
    empreendedor_id: 'uuid-2',
    empreendedor_nome: 'Usina Piloto Ltda',
    razao_social: 'Usina Piloto Ltda',
    empreendedor_municipio: 'Cuiabá',
    cpf_cnpj: '11.222.333/0001-81',
    sistema_origem: 'ADMINISTRA_BARRAGENS',
    origem_ref_id: '550e8400-e29b-41d4-a716-446655440000',
  });

  const keys = fields.map((f) => f.key);
  assert.equal(keys.includes('id'), false);
  assert.equal(keys.includes('empreendedor_id'), false);
  assert.equal(keys.includes('origem_ref_id'), false);

  assert.deepEqual(
    fields.map((f) => [f.label, f.value]),
    [
      ['Empreendedor', 'Usina Piloto Ltda'],
      ['Razão social', 'Usina Piloto Ltda'],
      ['Município', 'Cuiabá'],
      ['CNPJ', '11.222.333/0001-81'],
      ['Sistema de origem', 'Administra Barragens'],
    ]
  );

  // Mesma semântica (mesmo label + mesmo valor) é deduplicada
  const deduped = extractDisplayFields({
    empreendedor: 'Usina Piloto Ltda',
    empreendedor_nome: 'Usina Piloto Ltda',
  });
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].label, 'Empreendedor');
});

test('formatAuditActionLabel, formatSistemaOrigemLabel e getAdministraTableLabel retornam rótulos claros', () => {
  assert.equal(formatAuditActionLabel('LOGIN_SUCCESS'), 'Login realizado');
  assert.equal(formatAuditActionLabel('ECOSYSTEM_ENTITY_CREATED'), 'Cadastro enviado ao Ecossistema');
  assert.equal(formatSistemaOrigemLabel('CLASSIFICA_CSB'), 'Classifica CSB');
  assert.equal(formatSistemaOrigemLabel('classifica'), 'Classifica CSB');
  assert.equal(getAdministraTableLabel('responsaveis_tecnicos_barragens'), 'Vínculos RT–Barragem');
  assert.equal(isUuidLike('550e8400-e29b-41d4-a716-446655440000'), true);
  assert.equal(isUuidLike('PROC-2026-001'), false);
});

function wrapWithTestContexts(element: React.ReactElement) {
  return React.createElement(
    AuthContext.Provider,
    {
      value: {
        currentUser: {
          id: 'admin-1',
          authUserId: 'auth-admin-1',
          username: 'admin.teste',
          name: 'Admin Teste',
          email: 'admin@classifica.test',
          role: 'Administrador',
          active: true,
          forcePasswordChange: false,
        },
        login: async () => ({ success: false }),
        logout: async () => {},
        loading: false,
        refreshProfile: async () => {},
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
          documents: [
            {
              id: 'doc-1',
              tipo_documento: 'Parecer Técnico',
              protocolo: '2026-0001',
              razaoSocial: 'Maria da Silva',
              cpfCnpj: '123.456.789-01',
              municipio: 'Cuiabá',
              created_at: '2026-02-01T10:00:00Z',
            } as any,
            {
              id: 'doc-2',
              tipo_documento: 'Ofício',
              protocolo: '2026-0002',
              razaoSocial: 'Empresa Exemplo S/A',
              cpfCnpj: '11.222.333/0001-81',
              municipio: 'Várzea Grande',
              created_at: '2026-02-02T10:00:00Z',
            } as any,
          ],
          loading: false,
          refreshData: async () => {},
          deleteParecer: async () => ({ success: false }),
          deleteOficio: async () => ({ success: false }),
          deleteNoObligatoriedade: async () => ({ success: false }),
          deleteIndeferimento: async () => ({ success: false }),
          deleteTransferencia: async () => ({ success: false }),
        },
      },
      element
    )
  );
}

test('EcosystemHub não expõe empreendedor_id nem ID bruto da barragem e diferencia CPF/CNPJ em Produtos', () => {
  const barragensHtml = renderToStaticMarkup(
    wrapWithTestContexts(
      React.createElement(EcosystemHub, {
        initialTab: 'barragens',
        initialLegacyDiagnosticsState: { skipInitialDiagnostics: true },
        initialBarragensV2State: {
          maskingPolicy: 'masked',
          limit: 25,
          cursorHistory: [null],
          cursorPageIndex: 0,
          pagination: { limit: 25, nextCursor: null, hasMore: false, total: 1 },
          items: [
            {
              id: '99999999-1111-4111-8111-999999999999',
              nome: 'Barragem Cristal',
              car: 'MT-1234',
              uf: 'MT',
              municipio: 'Cuiabá',
              municipio_ibge: '5103403',
              empreendimento: 'Fazenda Cristal',
              processo: 'PROC-99',
              snisb: 'SNISB-99',
              curso_agua: 'Rio Coxipó',
              latitude: -15.6,
              longitude: -56.09,
              altura: 18,
              volume: 420000,
              dano_potencial: 'Alto',
              categoria_risco: 'Baixo',
              classificada_em: '2026-02-15',
              situacao: 'Ativa',
              empreendedor_id: '88888888-2222-4222-8222-888888888888',
            },
          ],
          skipInitialFetch: true,
        },
      })
    )
  );

  assert.equal(barragensHtml.includes('88888888-2222-4222-8222-888888888888'), false);
  assert.equal(barragensHtml.includes('99999999-1111-4111-8111-999999999999'), false);
  assert.equal(barragensHtml.includes('Empreendedor ID'), false);
  assert.equal(barragensHtml.includes('Barragem (v2)'), false);
  assert.equal(barragensHtml.includes('Número do processo:'), true);
  assert.equal(barragensHtml.includes('Número do CAR:'), true);
  assert.equal(barragensHtml.includes('Código IBGE:'), true);
  assert.equal(barragensHtml.includes('Lat/Long:'), true);

  const produtosHtml = renderToStaticMarkup(
    wrapWithTestContexts(
      React.createElement(EcosystemHub, {
        initialTab: 'produtos',
        initialLegacyDiagnosticsState: { skipInitialDiagnostics: true },
        initialBarragensV2State: { skipInitialFetch: true },
      })
    )
  );

  assert.equal(produtosHtml.includes('CPF:'), true);
  assert.equal(produtosHtml.includes('CNPJ:'), true);
});

test('SolicitarVistoriaModal oculta UUIDs técnicos mantendo indicação clara de vínculo', () => {
  const html = renderToStaticMarkup(
    React.createElement(SolicitarVistoriaModal, {
      isOpen: true,
      onClose: () => undefined,
      prefill: {
        origem_ref_id: '11111111-2222-4333-8444-555555555555',
        barragem_id: '22222222-2222-4333-8444-555555555555',
        barragem_nome: 'Barragem Teste',
        empreendedor_id: '33333333-2222-4333-8444-555555555555',
        empreendedor_nome: 'Empreendedor Teste',
      },
    })
  );

  assert.equal(html.includes('11111111-2222-4333-8444-555555555555'), false);
  assert.equal(html.includes('22222222-2222-4333-8444-555555555555'), false);
  assert.equal(html.includes('33333333-2222-4333-8444-555555555555'), false);
  assert.equal(html.includes('Barragem vinculada à Base Central'), true);
  assert.equal(html.includes('Empreendedor vinculado à Base Central'), true);
  assert.equal(html.includes('Vinculado ao parecer ou classificação de origem.'), true);
});

test('EmpreendedorAdministraS2sCard não exibe jargão técnico como operacao_s2s, outbox ou ID Administra', () => {
  const html = renderToStaticMarkup(
    wrapWithTestContexts(
      React.createElement(EmpreendedorAdministraS2sCard, {
        nome: 'Fazenda Esperança Ltda',
        cpfCnpj: '11.222.333/0001-81',
        municipio: 'Cuiabá',
        documentoId: '33333333-3333-4333-8333-333333333333',
        origemDocumentoTipo: 'parecer',
        onEmpreendedorLinked: () => undefined,
      })
    )
  );

  assert.equal(html.includes('operacao_s2s'), false);
  assert.equal(html.includes('outbox'), false);
  assert.equal(html.includes('ID Administra'), false);
});

