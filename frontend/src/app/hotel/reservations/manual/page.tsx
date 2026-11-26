'use client';

import React, { useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { hasPermission, isHotelManager } from '@/lib/permissions';
import {
  formatCurrency,
  getBedTypeTranslationKey,
  getRoomTypeTranslationKey,
  getTodayIsoDate,
  getTomorrowIsoDate,
} from '@/lib/hotel-utils';
import { hotelApi } from '@/services/hotel-api';
import { publicApi } from '@/services/public-api';
import type { AllocationInput, AvailabilityHotelResult, Reservation } from '@/types/reservation';
import { ReservationStatusBadge } from '@/components/public/StatusBadge';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

interface SelectedAlloc extends AllocationInput {
  label: string;
  price: number;
}

export default function ManualReservationPage() {
  const { user, hotelId } = useAuth();
  const { t } = useLocale();
  const canRecord = isHotelManager(user) || hasPermission(user, 'RECORD_RESERVATION');

  const [bookingType, setBookingType] = useState<'WALK_IN' | 'PHONE'>('WALK_IN');
  const [checkInDate, setCheckInDate] = useState(() => getTodayIsoDate());
  const [checkOutDate, setCheckOutDate] = useState(() => getTomorrowIsoDate());
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [adultCount, setAdultCount] = useState('1');
  const [childCount, setChildCount] = useState('0');
  const [specialRequests, setSpecialRequests] = useState('');

  const [availability, setAvailability] = useState<AvailabilityHotelResult | null>(null);
  const [loadingAvail, setLoadingAvail] = useState(false);
  const [availLoaded, setAvailLoaded] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SelectedAlloc[]>([]);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [created, setCreated] = useState<Reservation | null>(null);

  const handleLoadAvailability = async () => {
    if (!hotelId) return;
    if (!checkInDate || !checkOutDate || new Date(checkInDate) >= new Date(checkOutDate)) {
      setDateError(t('hotels.dateErrorOrder'));
      return;
    }
    setDateError(null);
    setLoadingAvail(true);
    setSelected([]);
    try {
      const results = await publicApi.searchAvailability({
        hotelId,
        checkIn: checkInDate,
        checkOut: checkOutDate,
      });
      setAvailability(results[0] || null);
      setAvailLoaded(true);
    } catch (err) {
      setDateError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoadingAvail(false);
    }
  };

  const toggleEntireRoom = (roomId: number, label: string, price: number) => {
    setSelected((prev) => {
      const exists = prev.some((s) => s.roomId === roomId && s.allocationMode === 'ENTIRE_ROOM');
      if (exists) {
        return prev.filter((s) => !(s.roomId === roomId && s.allocationMode === 'ENTIRE_ROOM'));
      }
      return [...prev.filter((s) => s.roomId !== roomId), { roomId, allocationMode: 'ENTIRE_ROOM', label, price }];
    });
  };

  const toggleBed = (roomId: number, bedId: number, label: string, price: number) => {
    setSelected((prev) => {
      const exists = prev.some((s) => s.bedId === bedId && s.allocationMode === 'BED');
      if (exists) {
        return prev.filter((s) => !(s.bedId === bedId && s.allocationMode === 'BED'));
      }
      return [
        ...prev.filter((s) => !(s.roomId === roomId && s.allocationMode === 'ENTIRE_ROOM')),
        { roomId, allocationMode: 'BED', bedId, label, price },
      ];
    });
  };

  const totalEstimated = useMemo(
    () => selected.reduce((sum, item) => sum + item.price, 0),
    [selected]
  );

  const handleConfirmSubmit = async () => {
    if (!hotelId || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await hotelApi.createManualReservation(hotelId, {
        bookingType,
        checkInDate,
        checkOutDate,
        adultCount: Math.max(1, Number(adultCount) || 1),
        childCount: Math.max(0, Number(childCount) || 0),
        specialRequests: specialRequests.trim() || undefined,
        primaryGuest: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim() || undefined,
          email: email.trim() || undefined,
          isPrimary: true,
        },
        allocations: selected.map(({ roomId, allocationMode, bedId }) => ({
          roomId,
          allocationMode,
          ...(bedId ? { bedId } : {}),
        })),
      });
      setCreated(res);
      setConfirmOpen(false);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t('states.genericError'));
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (!canRecord) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        {t('hotelPortal.accessDeniedHint')}
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
          {t('hotelPortal.manualTitle')}
        </h1>
        <p className="mt-1 text-sm text-zinc-600">{t('hotelPortal.manualSubtitle')}</p>
      </div>

      {created && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-emerald-950">
              {t('hotelPortal.manualSuccess')}:{' '}
              <span className="font-mono">{created.bookingRef}</span>
            </h2>
            <ReservationStatusBadge status={created.status} />
          </div>
          <p className="mt-2 text-sm text-emerald-900">
            {t('booking.totalLabel')}: {formatCurrency(created.totalAmount, created.currency)}
          </p>
        </div>
      )}

      {submitError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {submitError}
        </div>
      )}

      {/* Dates & Channel */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm space-y-4">
        <div className="grid gap-4 sm:grid-cols-4">
          <Select
            name="bookingType"
            label={t('hotelPortal.bookingChannel')}
            value={bookingType}
            onChange={(e) => setBookingType(e.target.value as 'WALK_IN' | 'PHONE')}
            options={[
              { value: 'WALK_IN', label: t('hotelPortal.walkIn') },
              { value: 'PHONE', label: t('hotelPortal.phoneBooking') },
            ]}
          />
          <Input
            type="date"
            name="checkInDate"
            label={t('hotels.filterCheckIn')}
            value={checkInDate}
            onChange={(e) => setCheckInDate(e.target.value)}
          />
          <Input
            type="date"
            name="checkOutDate"
            label={t('hotels.filterCheckOut')}
            value={checkOutDate}
            onChange={(e) => setCheckOutDate(e.target.value)}
          />
          <div className="flex items-end">
            <Button type="button" onClick={() => void handleLoadAvailability()} isLoading={loadingAvail} className="w-full">
              {t('hotelPortal.checkAvailabilityBtn')}
            </Button>
          </div>
        </div>
        {dateError && <p className="text-sm text-red-600">{dateError}</p>}
      </div>

      {/* Available Inventory */}
      {loadingAvail ? (
        <LoadingSpinner label={t('states.loading')} />
      ) : availLoaded ? (
        !availability || availability.rooms.length === 0 ? (
          <EmptyState title={t('states.empty')} description={t('hotels.noAvailability')} />
        ) : (
          <div className="space-y-3">
            {availability.rooms.map((room) => {
              const roomLabel = `${t(getRoomTypeTranslationKey(room.roomType))}${
                room.roomNumber ? ` #${room.roomNumber}` : ''
              }`;
              const roomSelected = selected.some(
                (s) => s.roomId === room.roomId && s.allocationMode === 'ENTIRE_ROOM'
              );
              return (
                <div key={room.roomId} className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-zinc-900">{roomLabel}</p>
                      <p className="text-xs text-zinc-500">
                        {t('hotels.maxOccupancy')}: {room.maxOccupancy}
                      </p>
                    </div>
                    {room.entireRoomAvailable && room.entireRoomStayPrice !== null && (
                      <Button
                        size="sm"
                        variant={roomSelected ? 'secondary' : 'primary'}
                        onClick={() =>
                          toggleEntireRoom(room.roomId, roomLabel, room.entireRoomStayPrice!)
                        }
                      >
                        {t('hotels.entireRoomOption')} ({formatCurrency(room.entireRoomStayPrice)})
                      </Button>
                    )}
                  </div>

                  {room.allowBedBooking && room.availableBeds.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {room.availableBeds.map((bed) => {
                        const bedSelected = selected.some(
                          (s) => s.bedId === bed.bedId && s.allocationMode === 'BED'
                        );
                        return (
                          <Button
                            key={bed.bedId}
                            size="sm"
                            variant={bedSelected ? 'secondary' : 'ghost'}
                            className="border border-zinc-200"
                            onClick={() =>
                              toggleBed(
                                room.roomId,
                                bed.bedId,
                                `${roomLabel} — ${bed.label} (${t(getBedTypeTranslationKey(bed.bedType))})`,
                                bed.stayPrice
                              )
                            }
                          >
                            {bed.label} ({formatCurrency(bed.stayPrice)})
                          </Button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      ) : null}

      {/* Guest Info */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!firstName.trim() || !lastName.trim() || selected.length === 0) return;
          setConfirmOpen(true);
        }}
        className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm"
      >
        <h2 className="text-lg font-semibold text-zinc-900">{t('booking.primaryGuestTitle')}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            name="firstName"
            label={t('booking.firstName')}
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            required
          />
          <Input
            name="lastName"
            label={t('booking.lastName')}
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            required
          />
          <Input
            name="phone"
            label={t('booking.phone')}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Input
            name="email"
            type="email"
            label={t('booking.email')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Input
            name="adultCount"
            type="number"
            min={1}
            label={t('booking.adults')}
            value={adultCount}
            onChange={(e) => setAdultCount(e.target.value)}
          />
          <Input
            name="childCount"
            type="number"
            min={0}
            label={t('booking.children')}
            value={childCount}
            onChange={(e) => setChildCount(e.target.value)}
          />
        </div>
        <Input
          name="specialRequests"
          label={t('booking.specialRequests')}
          value={specialRequests}
          onChange={(e) => setSpecialRequests(e.target.value)}
        />

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-100 pt-4">
          <p className="text-sm font-semibold text-zinc-900">
            {t('hotels.selectedItems')}: {selected.length} ({formatCurrency(totalEstimated)})
          </p>
          <Button
            type="submit"
            disabled={selected.length === 0 || !firstName.trim() || !lastName.trim()}
          >
            {t('hotelPortal.createManualBtn')}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmOpen}
        title={t('hotelPortal.createManualBtn')}
        description={`${bookingType} • ${firstName} ${lastName} • ${formatCurrency(totalEstimated)}`}
        confirmLabel={t('actions.confirm')}
        cancelLabel={t('actions.cancel')}
        isLoading={submitting}
        onConfirm={() => void handleConfirmSubmit()}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
