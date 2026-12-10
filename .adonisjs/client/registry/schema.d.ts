/* eslint-disable prettier/prettier */
/// <reference path="../manifest.d.ts" />

import type { ExtractBody, ExtractErrorResponse, ExtractQuery, ExtractQueryForGet, ExtractResponse } from '@tuyau/core/types'
import type { InferInput, SimpleError } from '@vinejs/vine/types'

export type ParamValue = string | number | bigint | boolean

export interface Registry {
  'invitationAcceptances.show': {
    methods: ["GET","HEAD"]
    pattern: '/invitations/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/invitation_acceptances_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/invitation_acceptances_controller').default['show']>>>
    }
  }
  'invitationAcceptances.store': {
    methods: ["POST"]
    pattern: '/invitations/:token/accept'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/invitation_acceptances_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/invitation_acceptances_controller').default['store']>>>
    }
  }
  'health_checks.live': {
    methods: ["GET","HEAD"]
    pattern: '/health/live'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/health_checks_controller').default['live']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/health_checks_controller').default['live']>>>
    }
  }
  'health_checks.ready': {
    methods: ["GET","HEAD"]
    pattern: '/health/ready'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/health_checks_controller').default['ready']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/health_checks_controller').default['ready']>>>
    }
  }
  'home': {
    methods: ["GET","HEAD"]
    pattern: '/'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
    }
  }
  'new_account.create': {
    methods: ["GET","HEAD"]
    pattern: '/signup'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/new_account_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/new_account_controller').default['create']>>>
    }
  }
  'new_account.store': {
    methods: ["POST"]
    pattern: '/signup'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').signupValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').signupValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/new_account_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/new_account_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'session.create': {
    methods: ["GET","HEAD"]
    pattern: '/login'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/session_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/session_controller').default['create']>>>
    }
  }
  'session.store': {
    methods: ["POST"]
    pattern: '/login'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').loginValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').loginValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/session_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/session_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'password_reset.create': {
    methods: ["GET","HEAD"]
    pattern: '/forgot-password'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/password_reset_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/password_reset_controller').default['create']>>>
    }
  }
  'password_reset.store': {
    methods: ["POST"]
    pattern: '/forgot-password'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').forgotPasswordValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/user').forgotPasswordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/password_reset_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/password_reset_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'password_reset.edit': {
    methods: ["GET","HEAD"]
    pattern: '/reset-password/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/password_reset_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/password_reset_controller').default['edit']>>>
    }
  }
  'password_reset.update': {
    methods: ["POST"]
    pattern: '/reset-password/:token'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/user').resetPasswordValidator)>>
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/user').resetPasswordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/password_reset_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/password_reset_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'email_verification.verify': {
    methods: ["GET","HEAD"]
    pattern: '/verify-email/:token'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { token: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/email_verification_controller').default['verify']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/email_verification_controller').default['verify']>>>
    }
  }
  'session.destroy': {
    methods: ["POST"]
    pattern: '/logout'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/session_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/session_controller').default['destroy']>>>
    }
  }
  'email_verification.notice': {
    methods: ["GET","HEAD"]
    pattern: '/verify-email'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/email_verification_controller').default['notice']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/email_verification_controller').default['notice']>>>
    }
  }
  'email_verification.resend': {
    methods: ["POST"]
    pattern: '/verify-email/resend'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/email_verification_controller').default['resend']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/email_verification_controller').default['resend']>>>
    }
  }
  'settings.show': {
    methods: ["GET","HEAD"]
    pattern: '/settings'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['show']>>>
    }
  }
  'settings.profile': {
    methods: ["PATCH"]
    pattern: '/settings/profile'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/settings').profileValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/settings').profileValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['profile']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['profile']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'settings.preferences': {
    methods: ["PATCH"]
    pattern: '/settings/preferences'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['preferences']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['preferences']>>>
    }
  }
  'settings.password': {
    methods: ["PUT"]
    pattern: '/settings/password'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/settings').passwordValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/settings').passwordValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['password']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['password']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'settings.credentials.store': {
    methods: ["PUT"]
    pattern: '/settings/credentials/:kind/:provider'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/settings').credentialValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { kind: ParamValue; provider: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/settings').credentialValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['storeCredential']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['storeCredential']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'settings.credentials.destroy': {
    methods: ["DELETE"]
    pattern: '/settings/credentials/:kind/:provider'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { kind: ParamValue; provider: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['destroyCredential']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/settings_controller').default['destroyCredential']>>>
    }
  }
  'workspaces.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['index']>>>
    }
  }
  'workspaces.store': {
    methods: ["POST"]
    pattern: '/workspaces'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/workspace').createWorkspaceValidator)>>
      paramsTuple: []
      params: {}
      query: ExtractQuery<InferInput<(typeof import('#validators/workspace').createWorkspaceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'workspaces.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['show']>>>
    }
  }
  'workspaces.update': {
    methods: ["PATCH"]
    pattern: '/workspaces/:workspaceId'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/workspace').createWorkspaceValidator)>>
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/workspace').createWorkspaceValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'workspaces.select': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/selection'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['select']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspaces_controller').default['select']>>>
    }
  }
  'workspace_members.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/members'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspace_members_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspace_members_controller').default['index']>>>
    }
  }
  'workspace_members.destroy': {
    methods: ["DELETE"]
    pattern: '/workspaces/:workspaceId/members/:membershipId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; membershipId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspace_members_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspace_members_controller').default['destroy']>>>
    }
  }
  'workspaceInvitations.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/invitations'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/workspace_invitation').invitationValidator)>>
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/workspace_invitation').invitationValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspace_invitations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspace_invitations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'workspaceInvitations.resend': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/invitations/:invitationId/resend'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; invitationId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspace_invitations_controller').default['resend']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspace_invitations_controller').default['resend']>>>
    }
  }
  'workspaceInvitations.destroy': {
    methods: ["DELETE"]
    pattern: '/workspaces/:workspaceId/invitations/:invitationId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; invitationId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/workspace_invitations_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/workspace_invitations_controller').default['destroy']>>>
    }
  }
  'documentIssues.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/issues'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_issue').issueValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_issue').issueValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_issues_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_issues_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentIssues.update': {
    methods: ["PATCH"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/issues/:issueId'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_issue').issueUpdateValidator)>>
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; issueId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_issue').issueUpdateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_issues_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_issues_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentPreview.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/preview'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['htmlPreview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['htmlPreview']>>>
    }
  }
  'documentPreview.web': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/preview/web'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['webPreview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['webPreview']>>>
    }
  }
  'templates.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/templates'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/templates_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/templates_controller').default['index']>>>
    }
  }
  'layoutCatalog.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/layout/catalog'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/layout').catalogValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/layout_catalog_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/layout_catalog_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentLayouts.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/layout'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_layouts_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_layouts_controller').default['show']>>>
    }
  }
  'documentLayouts.update': {
    methods: ["PUT"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/layout'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').layoutSelectionValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').layoutSelectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_layouts_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_layouts_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentLayouts.applyPreset': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/layout/preset'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').applyPresetValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').applyPresetValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_layouts_controller').default['applyPreset']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_layouts_controller').default['applyPreset']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'layoutPresets.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/layout-presets'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['index']>>>
    }
  }
  'layoutPresets.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/layout-presets'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').presetCreateValidator)>>
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').presetCreateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'layoutPresets.update': {
    methods: ["PATCH"]
    pattern: '/workspaces/:workspaceId/layout-presets/:presetId'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').presetUpdateValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; presetId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').presetUpdateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'layoutPresets.duplicate': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/layout-presets/:presetId/duplicate'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').presetDuplicateValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; presetId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').presetDuplicateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['duplicate']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['duplicate']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'layoutPresets.destroy': {
    methods: ["DELETE"]
    pattern: '/workspaces/:workspaceId/layout-presets/:presetId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; presetId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/layout_presets_controller').default['destroy']>>>
    }
  }
  'collections.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/collections'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['index']>>>
    }
  }
  'collections.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/collections'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').collectionCreateValidator)>>
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').collectionCreateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'collections.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/collections/:collectionId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; collectionId: ParamValue }
      query: ExtractQueryForGet<InferInput<(typeof import('#validators/layout').collectionBudgetValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['show']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'collections.update': {
    methods: ["PATCH"]
    pattern: '/workspaces/:workspaceId/collections/:collectionId'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').collectionUpdateValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; collectionId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').collectionUpdateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'collections.arrange': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/collections/:collectionId/arrange'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').collectionBudgetValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; collectionId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').collectionBudgetValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['arrange']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['arrange']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'collections.approve': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/collections/:collectionId/approval'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/layout').collectionApprovalValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; collectionId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/layout').collectionApprovalValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['approve']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['approve']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'collections.preview': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/collections/:collectionId/preview'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; collectionId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['preview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['preview']>>>
    }
  }
  'collections.download': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/collections/:collectionId/download'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; collectionId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['download']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/collections_controller').default['download']>>>
    }
  }
  'projects.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/projects'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/projects_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/projects_controller').default['index']>>>
    }
  }
  'projects.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/projects'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/project').createProjectValidator)>>
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/project').createProjectValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/projects_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/projects_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'projects.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/projects/:projectId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/projects_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/projects_controller').default['show']>>>
    }
  }
  'projects.update': {
    methods: ["PATCH"]
    pattern: '/workspaces/:workspaceId/projects/:projectId'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/project').createProjectValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; projectId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/project').createProjectValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/projects_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/projects_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentIssues.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/issues'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_issues_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_issues_controller').default['index']>>>
    }
  }
  'documentReviews.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/reviews'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_review').reviewValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_review').reviewValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_reviews_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_reviews_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentReviews.approve': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/approvals'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_review').approvalValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_review').approvalValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_reviews_controller').default['approve']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_reviews_controller').default['approve']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentPreviews.legacy': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/versions/:versionId/preview/:format'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; versionId: ParamValue; format: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['legacyPreview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['legacyPreview']>>>
    }
  }
  'exportPdfs.preview': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/preview/pdf'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['preview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['preview']>>>
    }
  }
  'exportPdfs.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/exports/pdf'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['handle']>>>
    }
  }
  'exportPdfs.web': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/exports/web'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['web']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['web']>>>
    }
  }
  'exportPdfs.download': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/exports/:taskId/download'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; taskId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['download']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/export_pdfs_controller').default['download']>>>
    }
  }
  'assets.derived': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/files/:id/revisions/:revisionId/assets/:assetId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue; revisionId: ParamValue; assetId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/assets_controller').default['derived']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/assets_controller').default['derived']>>>
    }
  }
  'documents.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['index']>>>
    }
  }
  'documents.create': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/create'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['create']>>>
    }
  }
  'documents.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/documents').documentValidator)>>
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/documents').documentValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documents.edit': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:id/edit'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['edit']>>>
    }
  }
  'documents.update': {
    methods: ["PUT","PATCH"]
    pattern: '/workspaces/:workspaceId/documents/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/documents').documentUpdateValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/documents').documentUpdateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documents.destroy': {
    methods: ["DELETE"]
    pattern: '/workspaces/:workspaceId/documents/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/documents_controller').default['destroy']>>>
    }
  }
  'briefs.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/briefs'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/brief').briefValidator)>>
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/brief').briefValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/briefs_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/briefs_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentImages.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/images'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_images_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_images_controller').default['index']>>>
    }
  }
  'documentImages.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/images'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_image').documentImageValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_image').documentImageValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_images_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_images_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentImages.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/images/:imageId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; imageId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_images_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_images_controller').default['show']>>>
    }
  }
  'documentImages.update': {
    methods: ["PATCH"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/images/:imageId'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_image').documentImageTextValidator)>>
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; imageId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_image').documentImageTextValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_images_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_images_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'canvasTemplates.workspaceIndex': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/canvas-templates'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/canvas_templates_controller').default['workspaceIndex']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/canvas_templates_controller').default['workspaceIndex']>>>
    }
  }
  'canvasTemplates.workspacePreview': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/canvas-templates/:templateId/preview'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; templateId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/canvas_templates_controller').default['workspacePreview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/canvas_templates_controller').default['workspacePreview']>>>
    }
  }
  'documentCanvases.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['show']>>>
    }
  }
  'documentCanvases.project': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/project'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['project']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['project']>>>
    }
  }
  'documentCanvases.enable': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/enable'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/canvas').canvasEnableValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/canvas').canvasEnableValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['enable']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['enable']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentCanvases.disable': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/disable'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['disable']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['disable']>>>
    }
  }
  'documentCanvases.draft': {
    methods: ["PUT"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/draft'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/canvas').canvasDraftValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/canvas').canvasDraftValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['draft']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['draft']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentCanvases.save': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/versions'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/canvas').canvasSaveValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/canvas').canvasSaveValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['save']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_canvases_controller').default['save']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'canvasTemplates.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/templates'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/canvas_templates_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/canvas_templates_controller').default['index']>>>
    }
  }
  'canvasTemplates.preview': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/templates/:templateId/preview'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; templateId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/canvas_templates_controller').default['preview']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/canvas_templates_controller').default['preview']>>>
    }
  }
  'canvasGenerations.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/generate'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/canvas_generation').canvasGenerateValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/canvas_generation').canvasGenerateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/canvas_generations_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/canvas_generations_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'canvasGenerations.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/generation'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/canvas_generations_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/canvas_generations_controller').default['show']>>>
    }
  }
  'canvasGenerations.regenerate': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/canvas/pages/:index/regenerate'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/canvas_generation').canvasRegenerateValidator)>>
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; index: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/canvas_generation').canvasRegenerateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/canvas_generations_controller').default['regenerate']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/canvas_generations_controller').default['regenerate']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentVersions.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/versions'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_version').documentVersionValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_version').documentVersionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_versions_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_versions_controller').default['handle']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentRevisions.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/revisions'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_revision').documentRevisionValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_revision').documentRevisionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_revisions_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_revisions_controller').default['handle']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentTasks.generate': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/generation'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_task').generateValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_task').generateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_tasks_controller').default['generate']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_tasks_controller').default['generate']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentTasks.sources': {
    methods: ["PUT"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/sources'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_task').sourceSelectionValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_task').sourceSelectionValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_tasks_controller').default['sources']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_tasks_controller').default['sources']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'documentTasks.show': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/tasks/:taskId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; taskId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_tasks_controller').default['show']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_tasks_controller').default['show']>>>
    }
  }
  'assets.download': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/files/:id/download'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/assets_controller').default['download']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/assets_controller').default['download']>>>
    }
  }
  'files.retry': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/files/:id/retry'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/document_task').generateValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/document_task').generateValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/document_tasks_controller').default['retry']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/document_tasks_controller').default['retry']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'assets.evidence': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/evidence/:chunkId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; chunkId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/assets_controller').default['evidence']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/assets_controller').default['evidence']>>>
    }
  }
  'assets.evidenceAsset': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/documents/:documentId/evidence/:chunkId/asset'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; documentId: ParamValue; chunkId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/assets_controller').default['asset']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/assets_controller').default['asset']>>>
    }
  }
  'uploads': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/files/uploads'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/upload').fileValidator)>>
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/upload').fileValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/uploads_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/uploads_controller').default['handle']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'fileProjects.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/files/:id/projects'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/file').fileProjectValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/file').fileProjectValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/file_projects_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/file_projects_controller').default['store']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'fileProjects.destroy': {
    methods: ["DELETE"]
    pattern: '/workspaces/:workspaceId/files/:id/projects/:projectId'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue; projectId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/file_projects_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/file_projects_controller').default['destroy']>>>
    }
  }
  'files.index': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/files'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/files_controller').default['index']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/files_controller').default['index']>>>
    }
  }
  'files.create': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/files/create'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/files_controller').default['create']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/files_controller').default['create']>>>
    }
  }
  'files.store': {
    methods: ["POST"]
    pattern: '/workspaces/:workspaceId/files'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { workspaceId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/files_controller').default['store']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/files_controller').default['store']>>>
    }
  }
  'files.edit': {
    methods: ["GET","HEAD"]
    pattern: '/workspaces/:workspaceId/files/:id/edit'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/files_controller').default['edit']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/files_controller').default['edit']>>>
    }
  }
  'files.update': {
    methods: ["PUT","PATCH"]
    pattern: '/workspaces/:workspaceId/files/:id'
    types: {
      body: ExtractBody<InferInput<(typeof import('#validators/file').fileValidator)>>
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: ExtractQuery<InferInput<(typeof import('#validators/file').fileValidator)>>
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/files_controller').default['update']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/files_controller').default['update']>>> | { status: 422; response: { errors: SimpleError[] } }
    }
  }
  'files.destroy': {
    methods: ["DELETE"]
    pattern: '/workspaces/:workspaceId/files/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { workspaceId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/files_controller').default['destroy']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/files_controller').default['destroy']>>>
    }
  }
  'legacy.document': {
    methods: ["GET","HEAD"]
    pattern: '/documents/:id/edit'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['document']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['document']>>>
    }
  }
  'legacy.export': {
    methods: ["GET","HEAD"]
    pattern: '/documents/:documentId/export/pdf'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['document']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['document']>>>
    }
  }
  'legacy.file': {
    methods: ["GET","HEAD"]
    pattern: '/files/:id/edit'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['file']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['file']>>>
    }
  }
  'legacy.entry0': {
    methods: ["GET","HEAD"]
    pattern: '/documents'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
    }
  }
  'legacy.entry1': {
    methods: ["GET","HEAD"]
    pattern: '/documents/create'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
    }
  }
  'legacy.entry2': {
    methods: ["GET","HEAD"]
    pattern: '/documents/shares'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
    }
  }
  'legacy.entry3': {
    methods: ["GET","HEAD"]
    pattern: '/files'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
    }
  }
  'legacy.entry4': {
    methods: ["GET","HEAD"]
    pattern: '/files/create'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/entry_controller').default['handle']>>>
    }
  }
  'shares.store': {
    methods: ["POST"]
    pattern: '/documents/:documentId/shares'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { documentId: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
    }
  }
  'shares.update': {
    methods: ["PUT"]
    pattern: '/documents/:documentId/shares/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { documentId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
    }
  }
  'shares.destroy': {
    methods: ["DELETE"]
    pattern: '/documents/:documentId/shares/:id'
    types: {
      body: {}
      paramsTuple: [ParamValue, ParamValue]
      params: { documentId: ParamValue; id: ParamValue }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
    }
  }
  'legacy.documents.collection': {
    methods: ["POST","PUT","PATCH","DELETE"]
    pattern: '/documents'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
    }
  }
  'legacy.documents.mutation': {
    methods: ["POST","PUT","PATCH","DELETE"]
    pattern: '/documents/*'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { '*': ParamValue[] }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
    }
  }
  'legacy.files.collection': {
    methods: ["POST","PUT","PATCH","DELETE"]
    pattern: '/files'
    types: {
      body: {}
      paramsTuple: []
      params: {}
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
    }
  }
  'legacy.files.mutation': {
    methods: ["POST","PUT","PATCH","DELETE"]
    pattern: '/files/*'
    types: {
      body: {}
      paramsTuple: [ParamValue]
      params: { '*': ParamValue[] }
      query: {}
      response: ExtractResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
      errorResponse: ExtractErrorResponse<Awaited<ReturnType<import('#controllers/legacy_resources_controller').default['retired']>>>
    }
  }
}
