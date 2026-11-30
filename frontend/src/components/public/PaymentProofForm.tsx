'use client';

import React, { useState } from 'react';
import { useLocale } from '@/i18n/LocaleContext';
import { ApiClientError } from '@/lib/api-client';
import { publicApi } from '@/services/public-api';
import { formatCurrency } from '@/lib/hotel-utils';
import type { PaymentMethod, SubmitPaymentProofResponse } from '@/types/payment';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_FILE_SIZE = 5 * 1024 * 1024;

export interface PaymentProofFormProps {
  initialBookingRef?: string;
  initialContact?: string;
  hotelName?: string;
  hotelContactPhone?: string | null;
  hotelContactEmail?: string | null;
  totalAmount?: string | number;
  accommodationSubtotal?: string | number;
  platformFeeAmount?: string | number;
  currency?: string;
  onSubmitted?: (result: SubmitPaymentProofResponse) => void;
}

export function PaymentProofForm({
  initialBookingRef = '',
  initialContact = '',
  hotelName,
  hotelContactPhone,
  hotelContactEmail,
  totalAmount,
  accommodationSubtotal,
  platformFeeAmount,
  currency = 'ETB',
  onSubmitted,
}: PaymentProofFormProps) {
  const { t } = useLocale();
  const [bookingRef, setBookingRef] = useState(initialBookingRef);
  const [contact, setContact] = useState(initialContact);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('TELEBIRR');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<SubmitPaymentProofResponse | null>(null);

  const methodOptions = [
    { value: 'TELEBIRR', label: t('payment.methodTelebirr') },
    { value: 'CBE_BIRR', label: t('payment.methodCbeBirr') },
    { value: 'BANK_TRANSFER', label: t('payment.methodBankTransfer') },
    { value: 'CASH', label: t('payment.methodCash') },
    { value: 'OTHER', label: t('payment.methodOther') },
  ];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFieldErrors((prev) => ({ ...prev, receipt: '' }));
    if (!file) {
      setReceipt(null);
      return;
    }
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setFieldErrors((prev) => ({ ...prev, receipt: t('payment.errFileType') }));
      setReceipt(null);
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setFieldErrors((prev) => ({ ...prev, receipt: t('payment.errFileSize') }));
      setReceipt(null);
      return;
    }
    setReceipt(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting || submittedResult) return;

    const errors: Record<string, string> = {};
    if (!bookingRef.trim() || bookingRef.trim().length < 5) {
      errors.bookingRef = t('payment.errBookingRef');
    }
    if (!contact.trim() || contact.trim().length < 3) {
      errors.contact = t('payment.errContact');
    }
    if (!referenceNumber.trim() || referenceNumber.trim().length < 3) {
      errors.referenceNumber = t('payment.errReference');
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setIsSubmitting(true);

    try {
      const res = await publicApi.submitPaymentProof({
        bookingRef,
        contact,
        paymentMethod,
        referenceNumber,
        receipt,
      });
      setSubmittedResult(res);
      onSubmitted?.(res);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setSubmitError(err.message);
      } else {
        setSubmitError(t('states.genericError'));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submittedResult) {
    return (
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
        <h3 className="text-lg font-semibold text-emerald-900">{t('payment.successTitle')}</h3>
        <p className="mt-1 text-sm text-emerald-800">{t('payment.successMessage')}</p>
        <dl className="mt-4 grid gap-2 text-sm text-emerald-950 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-emerald-700">{t('payment.referenceNumber')}</dt>
            <dd className="font-mono font-semibold">{submittedResult.referenceNumber || '-'}</dd>
          </div>
          <div>
            <dt className="text-xs text-emerald-700">{t('booking.statusLabel')}</dt>
            <dd className="font-semibold">{submittedResult.reservationStatus}</dd>
          </div>
        </dl>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
        <h3 className="text-base font-semibold text-zinc-900">{t('payment.instructionsTitle')}</h3>
        {accommodationSubtotal !== undefined && platformFeeAmount !== undefined ? (
          <div className="mt-2 space-y-2 text-sm text-emerald-800">
            <div className="flex justify-between">
              <span>{t('booking.accommodationAmount')}</span>
              <span>{formatCurrency(Number(accommodationSubtotal), currency)}</span>
            </div>
            <div className="flex justify-between">
              <span>{t('booking.platformFee')}</span>
              <span>{formatCurrency(Number(platformFeeAmount), currency)}</span>
            </div>
            <div className="flex justify-between border-t pt-2 font-bold">
              <span>{t('booking.totalLabel')}</span>
              <span>{formatCurrency(Number(accommodationSubtotal) + Number(platformFeeAmount), currency)}</span>
            </div>
            <p className="text-xs text-emerald-700">
              {t('booking.amountGuestPays')}: {formatCurrency(Number(accommodationSubtotal), currency)}
            </p>
          </div>
        ) : (
          <p className="mt-2 text-sm font-semibold text-emerald-800">
            {t('booking.totalLabel')}: {formatCurrency(totalAmount ?? 0, currency)}
          </p>
        )}
        <ul className="mt-3 space-y-2 text-sm text-zinc-700">
          <li>{t('payment.instruction1')}</li>
          <li>
            {t('payment.instruction2')}{' '}
            <span className="font-medium text-zinc-900">
              {hotelName ? `${hotelName} ` : ''}
              {hotelContactPhone ? `(${hotelContactPhone})` : ''}
              {hotelContactEmail ? ` • ${hotelContactEmail}` : ''}
            </span>
          </li>
          <li>{t('payment.instruction3')}</li>
          <li>{t('payment.instruction4')}</li>
        </ul>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6">
        <div>
          <h3 className="text-lg font-semibold text-zinc-900">{t('payment.title')}</h3>
          <p className="mt-1 text-sm text-zinc-600">{t('payment.subtitle')}</p>
        </div>

        {submitError && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {submitError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            name="bookingRef"
            label={t('payment.bookingRef')}
            value={bookingRef}
            onChange={(e) => setBookingRef(e.target.value)}
            error={fieldErrors.bookingRef}
            placeholder="JIMM-XXXXXXXX"
            required
          />
          <Input
            name="contact"
            label={t('payment.contact')}
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            error={fieldErrors.contact}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            name="paymentMethod"
            label={t('payment.method')}
            options={methodOptions}
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
          />
          <Input
            name="referenceNumber"
            label={t('payment.referenceNumber')}
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
            error={fieldErrors.referenceNumber}
            placeholder={t('payment.referencePlaceholder')}
            required
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="receipt-upload" className="text-sm font-medium text-zinc-800">
            {t('payment.receiptFile')}
          </label>
          <input
            id="receipt-upload"
            name="receipt"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
            onChange={handleFileChange}
            className="block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-700 file:mr-4 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-emerald-800 hover:file:bg-emerald-100"
          />
          {fieldErrors.receipt ? (
            <p className="text-xs text-red-600">{fieldErrors.receipt}</p>
          ) : (
            <p className="text-xs text-zinc-500">{t('payment.receiptHint')}</p>
          )}
        </div>

        <Button type="submit" isLoading={isSubmitting} disabled={isSubmitting} className="w-full sm:w-auto">
          {isSubmitting ? t('payment.submittingProof') : t('payment.submitProof')}
        </Button>
      </form>
    </div>
  );
}
