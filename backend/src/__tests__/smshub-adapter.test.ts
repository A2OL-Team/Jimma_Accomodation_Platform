/**
 * SmsHubAdapter Unit Tests
 *
 * All HTTP calls are intercepted via vi.stubGlobal('fetch', ...).
 * No real network traffic is generated.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockSmsAdapter, SmsHubAdapter, SmsService } from '../services/sms.service';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal Response-like object that satisfies the fetch contract. */
function mockResponse(
  status: number,
  body: unknown = {},
  ok?: boolean
): Response {
  const bodyText = JSON.stringify(body);
  return {
    ok: ok ?? (status >= 200 && status < 300),
    status,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(bodyText),
    headers: new Headers({ 'content-type': 'application/json' }),
  } as unknown as Response;
}

/** Stub global.fetch for a single call that returns the given response. */
function stubFetchOnce(response: Response) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response));
}

/** Stub global.fetch to reject (network/timeout simulation). */
function stubFetchReject(err: Error) {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(err));
}

// ---------------------------------------------------------------------------
// Environment manipulation helpers
// (env is a singleton; we patch its properties directly for each test)
// ---------------------------------------------------------------------------
import { env } from '../config/env';

function setEnvSmshub(overrides: {
  SMSHUB_API_KEY?: string;
  SMSHUB_BASE_URL?: string;
  SMSHUB_TEST_MODE?: boolean;
  SMS_PROVIDER?: 'mock' | 'custom_http' | 'smshub';
  NODE_ENV?: 'development' | 'test' | 'production';
}) {
  Object.assign(env, {
    SMSHUB_API_KEY: 'test-api-key-placeholder',
    SMSHUB_BASE_URL: 'https://smshub.et',
    SMSHUB_TEST_MODE: true,
    SMS_PROVIDER: 'smshub',
    NODE_ENV: 'test',
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('SmsHubAdapter', () => {
  let originalEnv: typeof env;

  beforeEach(() => {
    // Snapshot env so we can fully restore it
    originalEnv = { ...env };
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  // ---- 1. Successful acceptance (HTTP 200) ---------------------------------
  it('returns success=true and messageId on HTTP 200 with messageId in body', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(200, { messageId: 'smshub-abc123' }));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(true);
    expect(result.provider).toBe('smshub');
    expect(result.messageId).toBe('smshub-abc123');
  });

  it('falls back to id field when messageId is absent', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(200, { id: 'alt-id-99' }));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(true);
    expect(result.messageId).toBe('alt-id-99');
  });

  it('stores requestId separately and leaves messageId undefined when only requestId is returned', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(200, { requestId: 'req-456' }));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(true);
    expect(result.messageId).toBeUndefined();
    expect(result.requestId).toBe('req-456');
  });

  // ---- 2. Test mode uses /api/test endpoint, not /api/sms -----------------
  it('POSTs to /api/test when SMSHUB_TEST_MODE=true', async () => {
    setEnvSmshub({ SMSHUB_TEST_MODE: true });
    const mockFetch = vi.fn().mockResolvedValueOnce(mockResponse(200, { messageId: 'tid-1' }));
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    await adapter.sendSms('+251911223344', 'Test message');

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url] = mockFetch.mock.calls[0] as [string, ...unknown[]];
    expect(url).toContain('/api/test');
    expect(url).not.toContain('/api/sms');
  });

  it('POSTs to /api/sms when SMSHUB_TEST_MODE=false and NODE_ENV=production', async () => {
    setEnvSmshub({ SMSHUB_TEST_MODE: false, NODE_ENV: 'production' });
    const mockFetch = vi.fn().mockResolvedValueOnce(mockResponse(200, { messageId: 'prod-id' }));
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    await adapter.sendSms('+251911223344', 'Prod message');

    const [url] = mockFetch.mock.calls[0] as [string, ...unknown[]];
    expect(url).toContain('/api/sms');
    expect(url).not.toContain('/api/test');
  });

  // ---- 3. Missing SMSHUB_API_KEY → no HTTP call ---------------------------
  it('returns success=false without calling fetch when SMSHUB_API_KEY is missing', async () => {
    setEnvSmshub({ SMSHUB_API_KEY: undefined });
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/SMSHUB_API_KEY is not configured/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ---- 4. Invalid Ethiopian phone → no HTTP call --------------------------
  it('returns success=false without calling fetch for non-Ethiopian number', async () => {
    setEnvSmshub({});
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('invalid-number', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/invalid ethiopian phone number/i);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('returns success=false without calling fetch for empty phone string', async () => {
    setEnvSmshub({});
    const mockFetch = vi.fn();
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('', 'Hello');

    expect(result.success).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // ---- 5. HTTP 401 Unauthorized --------------------------------------------
  it('returns success=false with auth error on HTTP 401', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(401, { message: 'Unauthorized' }, false));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/unauthorized|api key/i);
  });

  // ---- 6. HTTP 402 Insufficient balance ------------------------------------
  it('returns success=false with balance error on HTTP 402', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(402, { message: 'Insufficient balance' }, false));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/insufficient balance/i);
  });

  // ---- 7. HTTP 422 Invalid request -----------------------------------------
  it('returns success=false with validation error on HTTP 422', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(422, { message: 'Invalid msisdn' }, false));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/invalid request/i);
  });

  // ---- 8. HTTP 429 Rate limit ----------------------------------------------
  it('returns success=false with rate limit error on HTTP 429', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(429, { message: 'Too Many Requests' }, false));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/rate limit/i);
  });

  // ---- 9. HTTP 5xx Server error -------------------------------------------
  it('returns success=false with provider error on HTTP 500', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(500, { message: 'Internal Server Error' }, false));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/provider error.*500/i);
  });

  // ---- 10. Network timeout (AbortError) ------------------------------------
  it('returns success=false with timeout message on AbortError', async () => {
    setEnvSmshub({});
    const abortError = Object.assign(new Error('The operation was aborted'), {
      name: 'AbortError',
    });
    stubFetchReject(abortError);

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/timed out/i);
  });

  // ---- 11. Generic network failure ----------------------------------------
  it('returns success=false with error message on generic network error', async () => {
    setEnvSmshub({});
    stubFetchReject(new Error('ECONNREFUSED'));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Hello');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/ECONNREFUSED/);
  });

  // ---- 12. NODE_ENV=test blocks production endpoint even with SMSHUB_TEST_MODE=false
  it('blocks real production endpoint calls when NODE_ENV=test', async () => {
    setEnvSmshub({ SMSHUB_TEST_MODE: false, NODE_ENV: 'test' });
    // NODE_ENV=test forces isTestMode=true → endpoint is /api/test, not /api/sms
    const mockFetch = vi.fn().mockResolvedValueOnce(mockResponse(200, { messageId: 'safe-id' }));
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    await adapter.sendSms('+251911223344', 'Test');

    const [url] = mockFetch.mock.calls[0] as [string, ...unknown[]];
    // Must have used /api/test endpoint (safe), never /api/sms
    expect(url).toContain('/api/test');
  });

  // ---- 13. sends correct Authorization header and body --------------------
  it('sends Bearer token and correct JSON body', async () => {
    setEnvSmshub({ SMSHUB_API_KEY: 'secret-key-xyz' });
    const mockFetch = vi.fn().mockResolvedValueOnce(mockResponse(200, { messageId: 'h1' }));
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    await adapter.sendSms('+251911223344', 'Hello World');

    const [, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = options.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer secret-key-xyz');
    expect(headers['Content-Type']).toBe('application/json');

    const body = JSON.parse(options.body as string) as { msisdn: string; text: string };
    expect(body.msisdn).toBe('+251911223344');
    expect(body.text).toBe('Hello World');
  });

  // ---- 14. Local phone formats are normalized before sending ---------------
  it('normalizes Ethiopian local format (09xxxxxxxx) to E.164 before sending', async () => {
    setEnvSmshub({});
    const mockFetch = vi.fn().mockResolvedValueOnce(mockResponse(200, { messageId: 'norm-1' }));
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('0911223344', 'Hello');

    expect(result.success).toBe(true);
    const [, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    const body = JSON.parse(options.body as string) as { msisdn: string };
    expect(body.msisdn).toBe('+251911223344');
  });
});

// ---------------------------------------------------------------------------
// MockSmsAdapter regression tests
// ---------------------------------------------------------------------------

describe('MockSmsAdapter (regression)', () => {
  afterEach(() => {
    MockSmsAdapter.clearDispatchedMessages();
    MockSmsAdapter.setForcedFailure(null);
  });

  it('returns success=true and records the message', async () => {
    const adapter = new MockSmsAdapter();
    const result = await adapter.sendSms('+251911223344', 'Test');
    expect(result.success).toBe(true);
    expect(result.provider).toBe('mock');
    expect(result.messageId).toMatch(/^mock-sms-/);
    expect(MockSmsAdapter.getDispatchedMessages()).toHaveLength(1);
  });

  it('returns failure when forced failure is set', async () => {
    MockSmsAdapter.setForcedFailure('Simulated failure');
    const adapter = new MockSmsAdapter();
    const result = await adapter.sendSms('+251911223344', 'Test');
    expect(result.success).toBe(false);
    expect(result.error).toBe('Simulated failure');
  });
});

// ---------------------------------------------------------------------------
// SmsService.getAdapter() routing
// ---------------------------------------------------------------------------

describe('SmsService.getAdapter()', () => {
  let originalEnv: typeof env;

  beforeEach(() => {
    originalEnv = { ...env };
    SmsService.setAdapterForTesting(null);
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    SmsService.setAdapterForTesting(null);
  });

  it('returns MockSmsAdapter when NODE_ENV=test', () => {
    Object.assign(env, { NODE_ENV: 'test', SMS_PROVIDER: 'mock' });
    expect(SmsService.getAdapter()).toBeInstanceOf(MockSmsAdapter);
  });

  it('returns MockSmsAdapter when SMS_PROVIDER=mock', () => {
    Object.assign(env, { NODE_ENV: 'development', SMS_PROVIDER: 'mock' });
    expect(SmsService.getAdapter()).toBeInstanceOf(MockSmsAdapter);
  });

  it('returns SmsHubAdapter when SMS_PROVIDER=smshub and NODE_ENV=development', () => {
    Object.assign(env, { NODE_ENV: 'development', SMS_PROVIDER: 'smshub' });
    expect(SmsService.getAdapter()).toBeInstanceOf(SmsHubAdapter);
  });

  it('honours custom adapter set via setAdapterForTesting()', () => {
    const custom = new MockSmsAdapter();
    SmsService.setAdapterForTesting(custom);
    expect(SmsService.getAdapter()).toBe(custom);
  });
});

// ---------------------------------------------------------------------------
// Stage 27.1: SMSHub Response Parsing, Status Lookup & Webhooks
// ---------------------------------------------------------------------------

import crypto from 'crypto';
import request from 'supertest';
import { NotificationChannel, NotificationStatus } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { NotificationService } from '../services/notification.service';
import app, { createApp } from '../app';

describe('Stage 27.1: SmsHubAdapter response parsing & status lookup', () => {
  let originalEnv: typeof env;

  beforeEach(() => {
    originalEnv = { ...env };
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('prioritizes data.message_id, request_id, credits, and queued status', async () => {
    setEnvSmshub({});
    stubFetchOnce(
      mockResponse(200, {
        data: {
          message_id: 'msg_live_98765',
          message_status: 'queued',
          credits_used: 1,
          credits_remaining: 49,
        },
        request_id: 'req_abc_111',
      })
    );

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Booking confirmed');

    expect(result.success).toBe(true);
    expect(result.messageId).toBe('msg_live_98765');
    expect(result.requestId).toBe('req_abc_111');
    expect(result.providerStatus).toBe('queued');
    expect(result.creditsUsed).toBe(1);
    expect(result.creditsRemaining).toBe(49);
  });

  it('parses carrier-accepted sent status from data.message_status', async () => {
    setEnvSmshub({});
    stubFetchOnce(
      mockResponse(200, {
        data: {
          message_id: 'msg_sent_222',
          message_status: 'sent',
        },
        request_id: 'req_222',
      })
    );

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Carrier accepted');

    expect(result.success).toBe(true);
    expect(result.messageId).toBe('msg_sent_222');
    expect(result.providerStatus).toBe('sent');
  });

  it('treats data.message_status="failed" as failure even on HTTP 200', async () => {
    setEnvSmshub({});
    stubFetchOnce(
      mockResponse(200, {
        data: {
          message_id: 'msg_fail_333',
          message_status: 'failed',
        },
        request_id: 'req_333',
      })
    );

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Failed');

    expect(result.success).toBe(false);
    expect(result.messageId).toBe('msg_fail_333');
    expect(result.requestId).toBe('req_333');
    expect(result.providerStatus).toBe('failed');
    expect(result.error).toMatch(/failed/i);
  });

  it('does not fabricate a fake smshub-<timestamp> ID or mark delivered when response fields are missing/malformed', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(200, { ok: true }));

    const adapter = new SmsHubAdapter();
    const result = await adapter.sendSms('+251911223344', 'Malformed');

    expect(result.success).toBe(true);
    expect(result.messageId).toBeUndefined();
    expect(result.providerStatus).toBe('queued');
    expect(result.providerStatus).not.toBe('delivered');
  });

  it('getMessageStatus queries GET /api/messages/{message_id} with Bearer auth', async () => {
    setEnvSmshub({ SMSHUB_API_KEY: 'lookup-key-123' });
    const mockFetch = vi.fn().mockResolvedValueOnce(
      mockResponse(200, {
        data: {
          message_id: 'msg_lookup_1',
          message_status: 'delivered',
        },
        request_id: 'req_lookup_1',
      })
    );
    vi.stubGlobal('fetch', mockFetch);

    const adapter = new SmsHubAdapter();
    const lookup = await adapter.getMessageStatus('msg_lookup_1');

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://smshub.et/api/messages/msg_lookup_1');
    expect(options.method).toBe('GET');
    expect((options.headers as Record<string, string>)['Authorization']).toBe(
      'Bearer lookup-key-123'
    );
    expect(lookup.success).toBe(true);
    expect(lookup.messageId).toBe('msg_lookup_1');
    expect(lookup.providerStatus).toBe('delivered');
    expect(lookup.requestId).toBe('req_lookup_1');
  });

  it('getMessageStatus returns error on HTTP 404', async () => {
    setEnvSmshub({});
    stubFetchOnce(mockResponse(404, { message: 'Message not found' }, false));

    const adapter = new SmsHubAdapter();
    const lookup = await adapter.getMessageStatus('missing-id');

    expect(lookup.success).toBe(false);
    expect(lookup.error).toMatch(/not found/i);
  });
});

describe('Stage 27.1: NotificationService status mapping, lookup & no-resend guarantees', () => {
  let originalEnv: typeof env;

  beforeEach(() => {
    originalEnv = { ...env };
    SmsService.setAdapterForTesting(null);
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    SmsService.setAdapterForTesting(null);
    vi.restoreAllMocks();
  });

  it('stores QUEUED (not DELIVERED) when provider returns queued, and stores providerMessageId + providerRequestId', async () => {
    SmsService.setAdapterForTesting({
      name: 'smshub',
      sendSms: vi.fn().mockResolvedValue({
        success: true,
        provider: 'smshub',
        messageId: 'msg_q_1',
        requestId: 'req_q_1',
        providerStatus: 'queued',
      }),
    });

    vi.spyOn(prisma.notification, 'findUnique').mockResolvedValue({
      id: 901,
      userId: 15,
      channel: NotificationChannel.SMS,
      status: NotificationStatus.PENDING,
      recipient: '+251911223344',
      body: 'Hello',
      providerMessageId: null,
    } as any);
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 15,
      smsNotificationsEnabled: true,
      smsConsentAt: new Date(),
      isActive: true,
      deletedAt: null,
    } as any);

    const updateSpy = vi.spyOn(prisma.notification, 'update').mockResolvedValue({} as any);

    await NotificationService.dispatchSmsById(901);

    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 901 },
      data: expect.objectContaining({
        status: NotificationStatus.QUEUED,
        sentAt: null,
        deliveredAt: null,
        providerMessageId: 'msg_q_1',
        providerRequestId: 'req_q_1',
        providerStatus: 'queued',
      }),
    });
  });

  it('never resends an already QUEUED or providerMessageId-assigned SMS in dispatchSmsById', async () => {
    const sendSpy = vi.fn();
    SmsService.setAdapterForTesting({ name: 'smshub', sendSms: sendSpy });

    vi.spyOn(prisma.notification, 'findUnique').mockResolvedValue({
      id: 902,
      channel: NotificationChannel.SMS,
      status: NotificationStatus.QUEUED,
      recipient: '+251911223344',
      body: 'Hello',
      providerMessageId: 'msg_already_accepted',
    } as any);

    await NotificationService.dispatchSmsById(902);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('refreshSmsStatus updates notification from provider lookup without resending', async () => {
    const sendSpy = vi.fn();
    const lookupSpy = vi.fn().mockResolvedValue({
      success: true,
      provider: 'smshub',
      messageId: 'msg_ref_1',
      requestId: 'req_ref_1',
      providerStatus: 'delivered',
    });
    SmsService.setAdapterForTesting({
      name: 'smshub',
      sendSms: sendSpy,
      getMessageStatus: lookupSpy,
    });

    vi.spyOn(prisma.notification, 'findFirst').mockResolvedValue({
      id: 903,
      userId: 15,
      channel: NotificationChannel.SMS,
      status: NotificationStatus.QUEUED,
      providerMessageId: 'msg_ref_1',
      providerRequestId: null,
      providerStatus: 'queued',
      sentAt: null,
      deliveredAt: null,
      errorMessage: null,
    } as any);

    const updateSpy = vi.spyOn(prisma.notification, 'update').mockResolvedValue({
      id: 903,
      status: NotificationStatus.DELIVERED,
      providerMessageId: 'msg_ref_1',
      providerRequestId: 'req_ref_1',
      providerStatus: 'delivered',
    } as any);

    const updated = await NotificationService.refreshSmsStatus(15, 903);

    expect(sendSpy).not.toHaveBeenCalled();
    expect(lookupSpy).toHaveBeenCalledWith('msg_ref_1');
    expect(updateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 903 },
        data: expect.objectContaining({
          status: NotificationStatus.DELIVERED,
          providerStatus: 'delivered',
        }),
      })
    );
    expect(updated.status).toBe(NotificationStatus.DELIVERED);
  });
});

describe('Stage 27.1: SMSHub Webhook Signature & Idempotent Processing', () => {
  let originalEnv: typeof env;

  beforeEach(() => {
    originalEnv = { ...env };
    Object.assign(env, { SMSHUB_WEBHOOK_SECRET: 'whsec_test_secret_123' });
  });

  afterEach(() => {
    Object.assign(env, originalEnv);
    vi.restoreAllMocks();
  });

  function signPayload(payloadStr: string, secret = 'whsec_test_secret_123'): string {
    return crypto.createHmac('sha256', secret).update(payloadStr).digest('hex');
  }

  it('verifies valid HMAC-SHA256 signatures (raw hex and sha256= prefixed) and rejects invalid ones', () => {
    const raw = Buffer.from('{"event_id":"evt_1","event":"message.sent"}');
    const hex = signPayload(raw.toString('utf8'));

    expect(SmsHubAdapter.verifyWebhookSignature(raw, hex, 'whsec_test_secret_123')).toBe(true);
    expect(
      SmsHubAdapter.verifyWebhookSignature(raw, `sha256=${hex}`, 'whsec_test_secret_123')
    ).toBe(true);
    expect(
      SmsHubAdapter.verifyWebhookSignature(raw, 'deadbeef'.repeat(8), 'whsec_test_secret_123')
    ).toBe(false);
    expect(SmsHubAdapter.verifyWebhookSignature(raw, undefined, 'whsec_test_secret_123')).toBe(
      false
    );
    expect(SmsHubAdapter.verifyWebhookSignature(raw, hex, '')).toBe(false);
    Object.assign(env, { SMSHUB_WEBHOOK_SECRET: undefined });
    expect(SmsHubAdapter.verifyWebhookSignature(raw, hex)).toBe(false);
  });

  it('processes message.delivered webhook and ignores duplicate event_id', async () => {
    const payload = {
      event_id: 'evt_deliv_100',
      event: 'message.delivered',
      request_id: 'req_wh_100',
      data: {
        message_id: 'msg_wh_100',
        message_status: 'delivered',
      },
    };
    const raw = Buffer.from(JSON.stringify(payload));
    const sig = signPayload(raw.toString('utf8'));

    const findEventSpy = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 1 });
    const createEventSpy = vi.fn().mockResolvedValue({ id: 1 });
    const findNotifSpy = vi.fn().mockResolvedValue({
      id: 500,
      status: NotificationStatus.SENT,
      providerMessageId: 'msg_wh_100',
      providerRequestId: null,
      providerStatus: 'sent',
      sentAt: new Date(),
      deliveredAt: null,
      errorMessage: null,
    });
    const updateNotifSpy = vi.fn().mockResolvedValue({});

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) =>
      cb({
        smsWebhookEvent: { findUnique: findEventSpy, create: createEventSpy },
        notification: { findFirst: findNotifSpy, update: updateNotifSpy },
      })
    );

    // First delivery -> processed
    const first = await NotificationService.handleSmsHubWebhook({
      rawBody: raw,
      signatureHeader: sig,
      payload,
    });
    expect(first).toEqual(
      expect.objectContaining({
        processed: true,
        duplicate: false,
        status: NotificationStatus.DELIVERED,
      })
    );
    expect(updateNotifSpy).toHaveBeenCalledOnce();

    // Duplicate event_id -> idempotent no-op
    const second = await NotificationService.handleSmsHubWebhook({
      rawBody: raw,
      signatureHeader: sig,
      payload,
    });
    expect(second).toEqual(
      expect.objectContaining({
        processed: true,
        duplicate: true,
        eventId: 'evt_deliv_100',
      })
    );
    expect(updateNotifSpy).toHaveBeenCalledOnce();
  });

  it('POST /api/notifications/webhooks/smshub rejects invalid signature with 401 and accepts valid HMAC', async () => {
    const payload = {
      event_id: 'evt_http_1',
      event: 'message.undelivered',
      data: {
        message_id: 'msg_http_1',
        error: 'Carrier unreachable',
      },
    };
    const rawStr = JSON.stringify(payload);
    const validSig = `sha256=${signPayload(rawStr)}`;

    // 1. Invalid signature -> 401
    const badRes = await request(app)
      .post('/api/notifications/webhooks/smshub')
      .set('Content-Type', 'application/json')
      .set('x-smshub-signature', '0'.repeat(64))
      .send(rawStr);
    expect(badRes.status).toBe(401);

    // 2. Valid signature -> 200 and updates notification to FAILED (undelivered)
    const updateNotifSpy = vi.fn().mockResolvedValue({});
    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) =>
      cb({
        smsWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 2 }),
        },
        notification: {
          findFirst: vi.fn().mockResolvedValue({
            id: 501,
            status: NotificationStatus.QUEUED,
            providerMessageId: 'msg_http_1',
            providerRequestId: null,
            providerStatus: 'queued',
            sentAt: null,
            deliveredAt: null,
            errorMessage: null,
          }),
          update: updateNotifSpy,
        },
      })
    );

    const goodRes = await request(app)
      .post('/api/notifications/webhooks/smshub')
      .set('Content-Type', 'application/json')
      .set('x-smshub-signature', validSig)
      .send(rawStr);
    expect(goodRes.status).toBe(200);
    expect(updateNotifSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 501 },
        data: expect.objectContaining({
          status: NotificationStatus.FAILED,
          providerStatus: 'undelivered',
          errorMessage: 'Carrier unreachable',
        }),
      })
    );
  });

  it('uses dedicated webhook rate limit (1000/15m) in production while preserving rawBody HMAC rejection', async () => {
    Object.assign(env, {
      NODE_ENV: 'production',
      SMSHUB_WEBHOOK_SECRET: 'whsec_prod_rl_test',
    });
    const prodApp = createApp();

    const payload = {
      event_id: 'evt_rl_1',
      event: 'message.sent',
      data: { message_id: 'msg_rl_1' },
    };
    const rawStr = JSON.stringify(payload);
    const validSig = `sha256=${signPayload(rawStr, 'whsec_prod_rl_test')}`;

    vi.spyOn(prisma, '$transaction').mockImplementation(async (cb: any) =>
      cb({
        smsWebhookEvent: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 9 }),
        },
        notification: {
          findFirst: vi.fn().mockResolvedValue(null),
          update: vi.fn(),
        },
      })
    );

    const validRes = await request(prodApp)
      .post('/api/notifications/webhooks/smshub')
      .set('Content-Type', 'application/json')
      .set('x-smshub-signature', validSig)
      .send(rawStr);

    expect(validRes.status).toBe(200);
    // Dedicated webhook limiter sets draft-8 RateLimit header for 1000-in-15min (r=999, not global 200)
    expect(validRes.headers['ratelimit']).toContain('1000-in-15min');
    expect(validRes.headers['ratelimit']).toContain('r=999');

    const invalidRes = await request(prodApp)
      .post('/api/notifications/webhooks/smshub')
      .set('Content-Type', 'application/json')
      .set('x-smshub-signature', 'bad_sig')
      .send(rawStr);
    expect(invalidRes.status).toBe(401);
  });
});
