import crypto from 'crypto';
import { env } from '../config/env';
import { normalizeEthiopianPhone, maskPhoneNumber } from '../utils/phone.util';

export type SmsProviderStatus =
  | 'queued'
  | 'sent'
  | 'delivered'
  | 'undelivered'
  | 'failed';

export interface SmsDispatchResult {
  success: boolean;
  provider: string;
  messageId?: string;
  requestId?: string;
  providerStatus?: SmsProviderStatus | string;
  creditsUsed?: number;
  creditsRemaining?: number;
  error?: string;
}

export interface SmsMessageStatusResult {
  success: boolean;
  provider: string;
  messageId: string;
  requestId?: string;
  providerStatus?: SmsProviderStatus | string;
  error?: string;
}

export interface SmsProviderAdapter {
  readonly name: string;
  sendSms(to: string, message: string): Promise<SmsDispatchResult>;
  getMessageStatus?(messageId: string): Promise<SmsMessageStatusResult>;
}

/**
 * Mock SMS Adapter for development and automated tests.
 * Never sends real SMS or incurs charges.
 */
export class MockSmsAdapter implements SmsProviderAdapter {
  readonly name = 'mock';

  private static forcedFailureMessage: string | null = null;
  private static dispatchedMessages: Array<{
    to: string;
    message: string;
    messageId: string;
    timestamp: string;
  }> = [];

  static setForcedFailure(errorMessage: string | null): void {
    this.forcedFailureMessage = errorMessage;
  }

  static getDispatchedMessages() {
    return [...this.dispatchedMessages];
  }

  static clearDispatchedMessages(): void {
    this.dispatchedMessages = [];
  }

  async sendSms(to: string, message: string): Promise<SmsDispatchResult> {
    if (MockSmsAdapter.forcedFailureMessage) {
      return {
        success: false,
        provider: this.name,
        error: MockSmsAdapter.forcedFailureMessage,
      };
    }

    const messageId = `mock-sms-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    MockSmsAdapter.dispatchedMessages.push({
      to,
      message,
      messageId,
      timestamp: new Date().toISOString(),
    });

    if (env.NODE_ENV !== 'test') {
      console.info(
        `[MockSMS] Dispatched to ${maskPhoneNumber(to)} (messageId=${messageId}, length=${message.length})`
      );
    }

    return {
      success: true,
      provider: this.name,
      messageId,
    };
  }
}

/**
 * Placeholder HTTP SMS Adapter for real provider integration.
 * Requires SMS_API_URL, SMS_API_KEY, and SMS_SENDER_ID in backend environment variables.
 */
export class ConfiguredHttpSmsAdapter implements SmsProviderAdapter {
  readonly name = 'custom_http';

  async sendSms(to: string, message: string): Promise<SmsDispatchResult> {
    if (!env.SMS_API_URL || !env.SMS_API_KEY || !env.SMS_SENDER_ID) {
      return {
        success: false,
        provider: this.name,
        error:
          'Real SMS provider is not configured (missing SMS_API_URL, SMS_API_KEY, or SMS_SENDER_ID)',
      };
    }

    try {
      const response = await fetch(env.SMS_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.SMS_API_KEY}`,
        },
        body: JSON.stringify({
          to,
          from: env.SMS_SENDER_ID,
          message,
        }),
      });

      if (!response.ok) {
        return {
          success: false,
          provider: this.name,
          error: `SMS provider returned HTTP ${response.status}`,
        };
      }

      const data = (await response.json().catch(() => ({}))) as { messageId?: string; id?: string };
      return {
        success: true,
        provider: this.name,
        messageId: data.messageId || data.id || `http-sms-${Date.now()}`,
      };
    } catch (err) {
      return {
        success: false,
        provider: this.name,
        error: err instanceof Error ? err.message : 'Unknown SMS transport error',
      };
    }
  }
}

/**
 * SMSHub SMS Adapter — integrates with the SMSHub Ethiopian SMS gateway (https://smshub.et).
 *
 * Configuration via environment variables:
 *   SMS_PROVIDER=smshub
 *   SMSHUB_API_KEY=<your_api_key>
 *   SMSHUB_BASE_URL=https://smshub.et        (default)
 *   SMSHUB_TEST_MODE=true                     (true=use /api/test, false=use /api/sms)
 *
 * In NODE_ENV=test this adapter always refuses to call the real production endpoint.
 * In SMSHUB_TEST_MODE=true (default) it uses the /api/test endpoint.
 */
export class SmsHubAdapter implements SmsProviderAdapter {
  readonly name = 'smshub';

  private get isTestMode(): boolean {
    // Always test mode in automated tests; also respect explicit SMSHUB_TEST_MODE flag
    return env.NODE_ENV === 'test' || env.SMSHUB_TEST_MODE;
  }

  private get endpoint(): string {
    return `${env.SMSHUB_BASE_URL}${this.isTestMode ? '/api/test' : '/api/sms'}`;
  }

  async sendSms(to: string, message: string): Promise<SmsDispatchResult> {
    // Guard: API key must be configured
    if (!env.SMSHUB_API_KEY) {
      return {
        success: false,
        provider: this.name,
        error: 'SMSHUB_API_KEY is not configured',
      };
    }

    // Guard: refuse real production endpoint call from test runner
    if (env.NODE_ENV === 'test' && !this.isTestMode) {
      return {
        success: false,
        provider: this.name,
        error: 'SmsHubAdapter: real production endpoint is blocked in test environment',
      };
    }

    // Normalize to Ethiopian E.164
    const normalized = normalizeEthiopianPhone(to);
    if (!normalized) {
      return {
        success: false,
        provider: this.name,
        error: `Invalid Ethiopian phone number: ${maskPhoneNumber(to) ?? to}`,
      };
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);

      let response: Response;
      try {
        response = await fetch(this.endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${env.SMSHUB_API_KEY}`,
          },
          body: JSON.stringify({ msisdn: normalized, text: message }),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      // Parse response body (best effort)
      let body: Record<string, unknown> = {};
      try {
        const parsed = await response.json();
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch {
        // Ignore JSON parse errors — treat as empty body
      }

      if (!response.ok) {
        return {
          success: false,
          provider: this.name,
          requestId: this.extractRequestId(body),
          error: this.extractErrorMessage(response.status, body),
        };
      }

      const parsedPayload = this.parseSendSuccessPayload(body);

      if (
        parsedPayload.providerStatus === 'failed' ||
        parsedPayload.providerStatus === 'undelivered'
      ) {
        return {
          success: false,
          provider: this.name,
          messageId: parsedPayload.messageId,
          requestId: parsedPayload.requestId,
          providerStatus: parsedPayload.providerStatus,
          creditsUsed: parsedPayload.creditsUsed,
          creditsRemaining: parsedPayload.creditsRemaining,
          error: `SMSHub reported status "${parsedPayload.providerStatus}"`,
        };
      }

      if (env.NODE_ENV !== 'test') {
        const mode = this.isTestMode ? 'test' : 'live';
        console.info(
          `[SmsHub] Accepted to ${maskPhoneNumber(normalized)} (mode=${mode}, status=${parsedPayload.providerStatus ?? 'queued'}, id=${parsedPayload.messageId ?? 'none'})`
        );
      }

      return {
        success: true,
        provider: this.name,
        messageId: parsedPayload.messageId,
        requestId: parsedPayload.requestId,
        providerStatus: parsedPayload.providerStatus,
        creditsUsed: parsedPayload.creditsUsed,
        creditsRemaining: parsedPayload.creditsRemaining,
      };
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return {
          success: false,
          provider: this.name,
          error: 'SMSHub request timed out after 10 s',
        };
      }
      return {
        success: false,
        provider: this.name,
        error: err instanceof Error ? err.message : 'SMSHub network error',
      };
    }
  }

  /**
   * Queries SMSHub for the current delivery status of a previously accepted message:
   * GET /api/messages/{message_id}
   */
  async getMessageStatus(messageId: string): Promise<SmsMessageStatusResult> {
    const trimmedId = messageId.trim();
    if (!trimmedId) {
      return {
        success: false,
        provider: this.name,
        messageId,
        error: 'messageId is required for status lookup',
      };
    }

    if (!env.SMSHUB_API_KEY) {
      return {
        success: false,
        provider: this.name,
        messageId: trimmedId,
        error: 'SMSHUB_API_KEY is not configured',
      };
    }

    const url = `${env.SMSHUB_BASE_URL}/api/messages/${encodeURIComponent(trimmedId)}`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10_000);

      let response: Response;
      try {
        response = await fetch(url, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${env.SMSHUB_API_KEY}`,
          },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      let body: Record<string, unknown> = {};
      try {
        const parsed = await response.json();
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          body = parsed as Record<string, unknown>;
        }
      } catch {
        // Ignore JSON parse errors
      }

      if (!response.ok) {
        return {
          success: false,
          provider: this.name,
          messageId: trimmedId,
          requestId: this.extractRequestId(body),
          error: this.extractErrorMessage(response.status, body),
        };
      }

      const dataObj = this.getDataObject(body);
      const resolvedId = this.asNonEmptyString(dataObj?.message_id) ?? trimmedId;
      const rawStatus =
        this.asNonEmptyString(dataObj?.message_status) ??
        this.asNonEmptyString(dataObj?.status) ??
        this.asNonEmptyString(body.message_status);

      return {
        success: true,
        provider: this.name,
        messageId: resolvedId,
        requestId: this.extractRequestId(body),
        providerStatus: rawStatus ? rawStatus.toLowerCase() : undefined,
      };
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return {
          success: false,
          provider: this.name,
          messageId: trimmedId,
          error: 'SMSHub status lookup timed out after 10 s',
        };
      }
      return {
        success: false,
        provider: this.name,
        messageId: trimmedId,
        error: err instanceof Error ? err.message : 'SMSHub status lookup network error',
      };
    }
  }

  /**
   * Verifies an SMSHub webhook HMAC-SHA256 signature against the raw request body.
   * Supports both `sha256=<hex>` and raw `<hex>` header formats.
   */
  static verifyWebhookSignature(
    rawBody: Buffer | string | undefined,
    signatureHeader: string | undefined,
    secret: string | undefined = env.SMSHUB_WEBHOOK_SECRET
  ): boolean {
    if (!secret || !rawBody || !signatureHeader) {
      return false;
    }

    const cleanedSig = signatureHeader.trim().replace(/^sha256=/i, '').toLowerCase();
    if (!/^[0-9a-f]+$/.test(cleanedSig) || cleanedSig.length % 2 !== 0) {
      return false;
    }

    const expectedHex = crypto
      .createHmac('sha256', secret)
      .update(rawBody)
      .digest('hex');

    const providedBuf = Buffer.from(cleanedSig, 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');

    if (providedBuf.length !== expectedBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }

  private getDataObject(body: Record<string, unknown>): Record<string, unknown> | undefined {
    const nested = body.data;
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      return nested as Record<string, unknown>;
    }
    return undefined;
  }

  private asNonEmptyString(val: unknown): string | undefined {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
    return undefined;
  }

  private asFiniteNumber(val: unknown): number | undefined {
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
    return undefined;
  }

  private extractRequestId(body: Record<string, unknown>): string | undefined {
    const dataObj = this.getDataObject(body);
    return (
      this.asNonEmptyString(body.request_id) ??
      this.asNonEmptyString(dataObj?.request_id) ??
      this.asNonEmptyString(body.requestId)
    );
  }

  private parseSendSuccessPayload(body: Record<string, unknown>): {
    messageId?: string;
    requestId?: string;
    providerStatus: string;
    creditsUsed?: number;
    creditsRemaining?: number;
  } {
    const dataObj = this.getDataObject(body);

    // Prioritize documented data.message_id, then safe fallbacks (never fabricate a fake timestamp ID)
    const messageId =
      this.asNonEmptyString(dataObj?.message_id) ??
      this.asNonEmptyString(body.message_id) ??
      this.asNonEmptyString(dataObj?.id) ??
      this.asNonEmptyString(body.messageId) ??
      this.asNonEmptyString(body.id);

    const requestId = this.extractRequestId(body);

    const rawStatus =
      this.asNonEmptyString(dataObj?.message_status) ??
      this.asNonEmptyString(body.message_status) ??
      this.asNonEmptyString(dataObj?.status);

    // Default to 'queued' on HTTP 200 when status is omitted — never assume 'delivered'
    const providerStatus = rawStatus ? rawStatus.toLowerCase() : 'queued';

    return {
      messageId,
      requestId,
      providerStatus,
      creditsUsed: this.asFiniteNumber(dataObj?.credits_used ?? body.credits_used),
      creditsRemaining: this.asFiniteNumber(dataObj?.credits_remaining ?? body.credits_remaining),
    };
  }

  private extractErrorMessage(status: number, body: Record<string, unknown>): string {
    const dataObj = this.getDataObject(body);
    const bodyMsg =
      this.asNonEmptyString(body.message) ??
      this.asNonEmptyString(body.error) ??
      this.asNonEmptyString(body.detail) ??
      this.asNonEmptyString(dataObj?.message) ??
      this.asNonEmptyString(dataObj?.error) ??
      '';

    if (status === 401) return 'SMSHub: Unauthorized — invalid or missing API key';
    if (status === 402) return 'SMSHub: Insufficient balance';
    if (status === 404) return `SMSHub: Message not found${bodyMsg ? ` — ${bodyMsg}` : ''}`;
    if (status === 400 || status === 422)
      return `SMSHub: Invalid request — ${bodyMsg || 'check phone number format'}`;
    if (status === 429) return 'SMSHub: Rate limit exceeded';
    return `SMSHub: Provider error (HTTP ${status})${bodyMsg ? ` — ${bodyMsg}` : ''}`;
  }
}

export class SmsService {
  private static customAdapter: SmsProviderAdapter | null = null;

  /**
   * Allows tests to inject a custom/mock adapter if needed.
   */
  static setAdapterForTesting(adapter: SmsProviderAdapter | null): void {
    this.customAdapter = adapter;
  }

  static getAdapter(): SmsProviderAdapter {
    if (this.customAdapter) {
      return this.customAdapter;
    }
    if (env.NODE_ENV === 'test' || env.SMS_PROVIDER === 'mock') {
      return new MockSmsAdapter();
    }
    if (env.SMS_PROVIDER === 'smshub') {
      return new SmsHubAdapter();
    }
    return new ConfiguredHttpSmsAdapter();
  }

  static isRealProviderConfigured(): boolean {
    if (env.SMS_PROVIDER === 'smshub') {
      return Boolean(env.SMSHUB_API_KEY && env.SMSHUB_TEST_MODE === false);
    }
    return Boolean(
      env.SMS_PROVIDER === 'custom_http' &&
        env.SMS_API_URL &&
        env.SMS_API_KEY &&
        env.SMS_SENDER_ID
    );
  }

  static async sendSms(to: string, message: string): Promise<SmsDispatchResult> {
    return this.getAdapter().sendSms(to, message);
  }

  static async getMessageStatus(messageId: string): Promise<SmsMessageStatusResult> {
    const adapter = this.getAdapter();
    if (adapter.getMessageStatus) {
      return adapter.getMessageStatus(messageId);
    }
    if (env.SMS_PROVIDER === 'smshub') {
      return new SmsHubAdapter().getMessageStatus(messageId);
    }
    return {
      success: false,
      provider: adapter.name,
      messageId,
      error: `Status lookup is not supported by provider "${adapter.name}"`,
    };
  }
}
