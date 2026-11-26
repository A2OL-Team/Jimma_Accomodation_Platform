'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/i18n/LocaleContext';
import { hasPermission, isHotelManager } from '@/lib/permissions';
import { formatCurrency, getBedTypeTranslationKey, getRoomTypeTranslationKey } from '@/lib/hotel-utils';
import { hotelApi } from '@/services/hotel-api';
import type { BedType, MaintenanceBlock, Room, RoomType } from '@/types/inventory';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { Select } from '@/components/ui/Select';

export default function HotelInventoryPage() {
  const { user, hotelId } = useAuth();
  const { t } = useLocale();
  const canEdit = isHotelManager(user) || hasPermission(user, 'UPDATE_AVAILABILITY');

  const [rooms, setRooms] = useState<Room[]>([]);
  const [blocks, setBlocks] = useState<MaintenanceBlock[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create room form
  const [roomNumber, setRoomNumber] = useState('');
  const [roomType, setRoomType] = useState<RoomType>('DOUBLE');
  const [floor, setFloor] = useState('1');
  const [maxOccupancy, setMaxOccupancy] = useState('2');
  const [basePrice, setBasePrice] = useState('');
  const [allowBedBooking, setAllowBedBooking] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);

  // Add bed inline state
  const [bedRoomId, setBedRoomId] = useState<number | null>(null);
  const [bedLabel, setBedLabel] = useState('');
  const [bedType, setBedType] = useState<BedType>('SINGLE');
  const [bedPrice, setBedPrice] = useState('');

  // Maintenance block form
  const [blockRoomId, setBlockRoomId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');

  const loadInventory = useCallback(async () => {
    if (!hotelId) return;
    setLoading(true);
    setError(null);
    try {
      const [roomsData, blocksData] = await Promise.all([
        hotelApi.listRooms(hotelId, true),
        hotelApi.listMaintenanceBlocks(hotelId),
      ]);
      setRooms(roomsData);
      setBlocks(blocksData);
      if (roomsData.length > 0 && !blockRoomId) {
        setBlockRoomId(String(roomsData[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setLoading(false);
    }
  }, [blockRoomId, hotelId, t]);

  useEffect(() => {
    if (!hotelId) return;
    const id = setTimeout(() => {
      void loadInventory();
    }, 0);
    return () => clearTimeout(id);
  }, [hotelId, loadInventory]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotelId || !basePrice) return;
    setCreatingRoom(true);
    setActionError(null);
    try {
      await hotelApi.createRoom(hotelId, {
        roomNumber: roomNumber.trim() || undefined,
        roomType,
        floor: floor ? Number(floor) : undefined,
        maxOccupancy: Math.max(1, Number(maxOccupancy) || 2),
        basePricePerNight: Number(basePrice),
        allowBedBooking,
      });
      setRoomNumber('');
      setBasePrice('');
      await loadInventory();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleToggleRoom = async (room: Room) => {
    if (!hotelId) return;
    setActionError(null);
    try {
      await hotelApi.setRoomActive(hotelId, room.id, !room.isActive);
      await loadInventory();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  const handleCreateBed = async (e: React.FormEvent, targetRoomId: number) => {
    e.preventDefault();
    if (!hotelId || !bedLabel.trim() || !bedPrice) return;
    setActionError(null);
    try {
      await hotelApi.createBed(hotelId, targetRoomId, {
        label: bedLabel.trim(),
        bedType,
        pricePerNight: Number(bedPrice),
      });
      setBedRoomId(null);
      setBedLabel('');
      setBedPrice('');
      await loadInventory();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  const handleToggleBed = async (targetRoomId: number, bedId: number, currentActive: boolean) => {
    if (!hotelId) return;
    setActionError(null);
    try {
      await hotelApi.updateBed(hotelId, targetRoomId, bedId, { isActive: !currentActive });
      await loadInventory();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  const handleCreateMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hotelId || !blockRoomId || !startDate || !endDate) return;
    if (new Date(startDate) >= new Date(endDate)) {
      setActionError(t('hotels.dateErrorOrder'));
      return;
    }
    setActionError(null);
    try {
      await hotelApi.createMaintenanceBlock(hotelId, {
        roomId: Number(blockRoomId),
        startDate,
        endDate,
        reason: reason.trim() || undefined,
      });
      setReason('');
      await loadInventory();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  const handleDeleteBlock = async (blockId: number) => {
    if (!hotelId) return;
    setActionError(null);
    try {
      await hotelApi.deleteMaintenanceBlock(hotelId, blockId);
      await loadInventory();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : t('states.genericError'));
    }
  };

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold tracking-tight text-zinc-900">
        {t('hotelPortal.roomsTitle')}
      </h1>

      {actionError && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {actionError}
        </div>
      )}

      {canEdit && (
        <form
          onSubmit={handleCreateRoom}
          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="text-base font-semibold text-zinc-900">{t('hotelPortal.addRoomBtn')}</h2>
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Input
              name="roomNumber"
              label={t('hotelPortal.roomNumber')}
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
            />
            <Select
              name="roomType"
              label={t('hotelPortal.roomType')}
              value={roomType}
              onChange={(e) => setRoomType(e.target.value as RoomType)}
              options={[
                { value: 'SINGLE', label: t('status.ROOM_SINGLE') },
                { value: 'DOUBLE', label: t('status.ROOM_DOUBLE') },
                { value: 'TWIN', label: t('status.ROOM_TWIN') },
                { value: 'TRIPLE', label: t('status.ROOM_TRIPLE') },
                { value: 'SUITE', label: t('status.ROOM_SUITE') },
                { value: 'DORMITORY', label: t('status.ROOM_DORMITORY') },
              ]}
            />
            <Input
              type="number"
              name="floor"
              label={t('hotelPortal.floor')}
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
            />
            <Input
              type="number"
              name="maxOccupancy"
              label={t('hotelPortal.maxOccupancy')}
              min={1}
              value={maxOccupancy}
              onChange={(e) => setMaxOccupancy(e.target.value)}
              required
            />
            <Input
              type="number"
              name="basePrice"
              label={t('hotelPortal.basePrice')}
              min={1}
              value={basePrice}
              onChange={(e) => setBasePrice(e.target.value)}
              required
            />
            <div className="flex items-end">
              <Button type="submit" isLoading={creatingRoom} className="w-full">
                {t('hotelPortal.addRoomBtn')}
              </Button>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-zinc-700">
            <input
              type="checkbox"
              checked={allowBedBooking}
              onChange={(e) => setAllowBedBooking(e.target.checked)}
              className="rounded border-zinc-300"
            />
            {t('hotelPortal.allowBedBooking')}
          </label>
        </form>
      )}

      {loading ? (
        <LoadingSpinner label={t('states.loading')} />
      ) : error ? (
        <ErrorState
          title={t('states.errorTitle')}
          message={error}
          retryLabel={t('actions.retry')}
          onRetry={() => void loadInventory()}
        />
      ) : rooms.length === 0 ? (
        <EmptyState title={t('states.empty')} />
      ) : (
        <div className="space-y-4">
          {rooms.map((room) => (
            <div
              key={room.id}
              className={`rounded-2xl border p-5 shadow-sm ${
                room.isActive ? 'border-zinc-200 bg-white' : 'border-zinc-200 bg-zinc-100 opacity-80'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold text-zinc-900">
                      {t(getRoomTypeTranslationKey(room.roomType))}
                      {room.roomNumber ? ` #${room.roomNumber}` : ''}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        room.isActive
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-zinc-200 text-zinc-700 border border-zinc-300'
                      }`}
                    >
                      {room.isActive ? t('hotelPortal.statusActive') : t('hotelPortal.statusInactive')}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600">
                    {formatCurrency(room.basePricePerNight)} {t('hotels.perNight')} •{' '}
                    {t('hotels.maxOccupancy')}: {room.maxOccupancy}
                  </p>
                </div>

                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    {room.allowBedBooking && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setBedRoomId(bedRoomId === room.id ? null : room.id)}
                      >
                        {t('hotelPortal.addBedBtn')}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={room.isActive ? 'danger' : 'primary'}
                      onClick={() => void handleToggleRoom(room)}
                    >
                      {room.isActive ? t('hotelPortal.deactivate') : t('hotelPortal.activate')}
                    </Button>
                  </div>
                )}
              </div>

              {bedRoomId === room.id && canEdit && (
                <form
                  onSubmit={(e) => void handleCreateBed(e, room.id)}
                  className="mt-4 grid gap-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4 sm:grid-cols-4"
                >
                  <Input
                    name="bedLabel"
                    label={t('hotelPortal.bedLabel')}
                    value={bedLabel}
                    onChange={(e) => setBedLabel(e.target.value)}
                    required
                  />
                  <Select
                    name="bedType"
                    label={t('hotelPortal.bedType')}
                    value={bedType}
                    onChange={(e) => setBedType(e.target.value as BedType)}
                    options={[
                      { value: 'SINGLE', label: t('status.BED_SINGLE') },
                      { value: 'DOUBLE', label: t('status.BED_DOUBLE') },
                      { value: 'BUNK_TOP', label: t('status.BED_BUNK_TOP') },
                      { value: 'BUNK_BOTTOM', label: t('status.BED_BUNK_BOTTOM') },
                      { value: 'SOFA_BED', label: t('status.BED_SOFA_BED') },
                    ]}
                  />
                  <Input
                    type="number"
                    name="bedPrice"
                    label={t('hotelPortal.bedPrice')}
                    min={1}
                    value={bedPrice}
                    onChange={(e) => setBedPrice(e.target.value)}
                    required
                  />
                  <div className="flex items-end">
                    <Button type="submit" size="sm" className="w-full">
                      {t('actions.save')}
                    </Button>
                  </div>
                </form>
              )}

              {room.beds && room.beds.length > 0 && (
                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                  {room.beds.map((bed) => (
                    <div
                      key={bed.id}
                      className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-zinc-900">{bed.label}</p>
                        <p className="text-zinc-600">
                          {t(getBedTypeTranslationKey(bed.bedType))} •{' '}
                          {formatCurrency(bed.pricePerNight)}
                        </p>
                      </div>
                      {canEdit && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => void handleToggleBed(room.id, bed.id, bed.isActive)}
                        >
                          {bed.isActive ? t('hotelPortal.deactivate') : t('hotelPortal.activate')}
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Maintenance Blocks */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold text-zinc-900">{t('hotelPortal.maintenanceTitle')}</h2>

        {canEdit && rooms.length > 0 && (
          <form
            onSubmit={handleCreateMaintenance}
            className="grid gap-4 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm sm:grid-cols-5"
          >
            <Select
              name="blockRoomId"
              label={t('hotelPortal.roomNumber')}
              value={blockRoomId}
              onChange={(e) => setBlockRoomId(e.target.value)}
              options={rooms.map((r) => ({
                value: String(r.id),
                label: `${t(getRoomTypeTranslationKey(r.roomType))}${r.roomNumber ? ` #${r.roomNumber}` : ''}`,
              }))}
            />
            <Input
              type="date"
              name="startDate"
              label={t('hotelPortal.startDate')}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              required
            />
            <Input
              type="date"
              name="endDate"
              label={t('hotelPortal.endDate')}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              required
            />
            <Input
              name="reason"
              label={t('hotelPortal.reason')}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                {t('hotelPortal.addMaintenanceBtn')}
              </Button>
            </div>
          </form>
        )}

        {blocks.length === 0 ? (
          <EmptyState title={t('states.empty')} />
        ) : (
          <div className="space-y-2">
            {blocks.map((block) => (
              <div
                key={block.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-sm"
              >
                <div>
                  <span className="font-semibold">Room #{block.roomId}</span> •{' '}
                  {block.startDate.slice(0, 10)} → {block.endDate.slice(0, 10)}
                  {block.reason ? ` (${block.reason})` : ''}
                </div>
                {canEdit && (
                  <Button size="sm" variant="danger" onClick={() => void handleDeleteBlock(block.id)}>
                    {t('hotelPortal.removeBlock')}
                  </Button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
