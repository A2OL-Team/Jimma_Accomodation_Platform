import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { HotelPaymentProvider, UserRole } from '@prisma/client';
import { app } from '../app';
import { prisma } from '../lib/prisma';
import { TokenUtil } from '../utils/token.util';
import { ReservationService } from '../services/reservation.service';

describe('Stage 28 / Hotel Payment Account Settings & Tenant Isolation', () => {
  const managerHotel7 = {
    id: 301,
    uuid: 'mgr-uuid-301',
    email: 'mgr7@example.com',
    role: UserRole.HOTEL_MANAGER,
    isActive: true,
    deletedAt: null,
    hotelUser: { hotelId: 7, permissions: null },
  };

  const managerTokens = TokenUtil.generateTokens({
    userId: managerHotel7.id,
    uuid: managerHotel7.uuid,
    role: managerHotel7.role,
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('allows HOTEL_MANAGER to create TELEBIRR and BANK_TRANSFER payment accounts for own hotel', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(managerHotel7 as any);
    const createSpy = vi
      .spyOn(prisma.hotelPaymentAccount, 'create')
      .mockResolvedValueOnce({
        id: 11,
        hotelId: 7,
        provider: HotelPaymentProvider.TELEBIRR,
        accountName: 'Jimma Grand Hotel',
        accountNumber: '0911223344',
        bankName: null,
        isActive: true,
      } as any)
      .mockResolvedValueOnce({
        id: 12,
        hotelId: 7,
        provider: HotelPaymentProvider.BANK_TRANSFER,
        accountName: 'Jimma Grand Hotel PLC',
        accountNumber: '1000123456789',
        bankName: 'Commercial Bank of Ethiopia',
        isActive: true,
      } as any);

    const telebirrRes = await request(app)
      .post('/api/hotels/7/payment-accounts')
      .set('Authorization', `Bearer ${managerTokens.accessToken}`)
      .send({
        provider: 'TELEBIRR',
        accountName: 'Jimma Grand Hotel',
        accountNumber: '0911223344',
      });

    expect(telebirrRes.status).toBe(201);
    expect(telebirrRes.body.data.provider).toBe('TELEBIRR');
    expect(telebirrRes.body.data.accountNumber).toBe('0911223344');

    const bankRes = await request(app)
      .post('/api/hotels/7/payment-accounts')
      .set('Authorization', `Bearer ${managerTokens.accessToken}`)
      .send({
        provider: 'BANK_TRANSFER',
        accountName: 'Jimma Grand Hotel PLC',
        accountNumber: '1000123456789',
        bankName: 'Commercial Bank of Ethiopia',
      });

    expect(bankRes.status).toBe(201);
    expect(bankRes.body.data.bankName).toBe('Commercial Bank of Ethiopia');
    expect(createSpy).toHaveBeenCalledTimes(2);
  });

  it('rejects BANK_TRANSFER account creation when bankName is missing', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(managerHotel7 as any);

    const res = await request(app)
      .post('/api/hotels/7/payment-accounts')
      .set('Authorization', `Bearer ${managerTokens.accessToken}`)
      .send({
        provider: 'BANK_TRANSFER',
        accountName: 'Jimma Grand Hotel PLC',
        accountNumber: '1000123456789',
      });

    expect(res.status).toBe(400);
  });

  it('prevents HOTEL_MANAGER from reading or modifying another hotel payment accounts (403)', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue(managerHotel7 as any);

    const listOther = await request(app)
      .get('/api/hotels/8/payment-accounts')
      .set('Authorization', `Bearer ${managerTokens.accessToken}`);
    expect(listOther.status).toBe(403);

    const createOther = await request(app)
      .post('/api/hotels/8/payment-accounts')
      .set('Authorization', `Bearer ${managerTokens.accessToken}`)
      .send({
        provider: 'CBE_BIRR',
        accountName: 'Unauthorized',
        accountNumber: '123456',
      });
    expect(createOther.status).toBe(403);

    const updateOther = await request(app)
      .patch('/api/hotels/8/payment-accounts/99')
      .set('Authorization', `Bearer ${managerTokens.accessToken}`)
      .send({ isActive: false });
    expect(updateOther.status).toBe(403);
  });

  it('includes active hotel paymentAccounts scoped to the reservation hotel on lookupReservation', async () => {
    const findUniqueSpy = vi.spyOn(prisma.reservation, 'findUnique').mockResolvedValueOnce({
      id: 42,
      bookingRef: 'JIMM-PAYACC42',
      hotelId: 7,
      hotel: {
        id: 7,
        name: 'Hotel Seven',
        city: 'Jimma',
        contactPhone: '+251471112233',
        contactEmail: 'desk@hotelseven.et',
        paymentAccounts: [
          {
            id: 11,
            provider: HotelPaymentProvider.TELEBIRR,
            accountName: 'Hotel Seven',
            accountNumber: '0911223344',
            bankName: null,
          },
        ],
      },
      guests: [{ email: 'guest@example.com', phone: '+251911000000', isPrimary: true }],
      allocations: [],
      payments: [],
    } as any);

    const res = await ReservationService.lookupReservation('JIMM-PAYACC42', 'guest@example.com');

    expect(res.hotel?.paymentAccounts).toHaveLength(1);
    expect(res.hotel?.paymentAccounts?.[0].accountNumber).toBe('0911223344');
    expect(findUniqueSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          hotel: expect.objectContaining({
            select: expect.objectContaining({
              paymentAccounts: expect.objectContaining({
                where: { isActive: true },
              }),
            }),
          }),
        }),
      })
    );
  });
});
