import {
  AllocationMode,
  BedType,
  BookingType,
  FeeSettlementStatus,
  HotelPaymentProvider,
  IdDocumentType,
  Locale,
  PaymentMethod,
  PaymentStatus,
  ReservationStatus,
  RoomType,
  StaffPermission,
  UserRole,
} from '@prisma/client';

const authSecurity = [{ bearerAuth: [] }, { cookieAuth: [] }];

const hotelIdParam = {
  name: 'hotelId',
  in: 'path',
  required: true,
  schema: { type: 'integer', minimum: 1 },
  description: 'Positive integer hotel ID (must match authenticated tenant for hotel staff/managers)',
};

const positiveIntParam = (name: string, description: string) => ({
  name,
  in: 'path',
  required: true,
  schema: { type: 'integer', minimum: 1 },
  description,
});

const paginationParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
];

const standardErrors = {
  '400': { $ref: '#/components/responses/BadRequest' },
  '401': { $ref: '#/components/responses/Unauthorized' },
  '403': { $ref: '#/components/responses/Forbidden' },
  '404': { $ref: '#/components/responses/NotFound' },
};

const jsonOk = (description: string, dataSchema: Record<string, unknown> = { type: 'object' }) => ({
  description,
  content: {
    'application/json': {
      schema: {
        allOf: [
          { $ref: '#/components/schemas/ApiSuccess' },
          { type: 'object', properties: { data: dataSchema } },
        ],
      },
    },
  },
});

const jsonCreated = (description: string, dataSchema: Record<string, unknown> = { type: 'object' }) =>
  jsonOk(description, dataSchema);

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Jimma Accommodation Reservation Platform API',
    version: '1.0.0',
    description:
      'Backend REST API for multi-hotel room/bed reservations, direct hotel payment verification, platform commissions, tenant-isolated staff management, and reporting.',
  },
  servers: [{ url: '/api', description: 'API base path' }],
  tags: [
    { name: 'System', description: 'Health and documentation endpoints' },
    { name: 'Auth & Profile', description: 'Authentication, refresh token rotation, and user profile management' },
    { name: 'Hotels', description: 'Public hotel discovery and hotel profile/payment-account/image management' },
    { name: 'Inventory', description: 'Hotel rooms, beds, translations, images, and maintenance blocks' },
    { name: 'Reservations', description: 'Availability search, online/manual bookings, guest history, lookup, and cancellation' },
    { name: 'Payments', description: 'Direct hotel payment proof submission, verification, rejection, and receipt download' },
    { name: 'Staff & Admin Users', description: 'Hotel staff provisioning/permissions and Super Admin user management' },
    { name: 'Commissions', description: '100 ETB online platform fee tracking, settlements, and waivers' },
    { name: 'Reporting & Audit', description: 'Admin/hotel dashboards, reservation/payment reports, and immutable audit logs' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'JWT access token passed in the Authorization header.',
      },
      cookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'accessToken',
        description: 'HTTP-only accessToken cookie issued on login, register, and refresh.',
      },
      refreshCookieAuth: {
        type: 'apiKey',
        in: 'cookie',
        name: 'refreshToken',
        description: 'HTTP-only opaque refreshToken cookie used by /auth/refresh and /auth/logout.',
      },
    },
    schemas: {
      ApiSuccess: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          message: { type: 'string' },
          data: { nullable: true },
          timestamp: { type: 'string', format: 'date-time' },
        },
        required: ['success', 'timestamp'],
      },
      ApiError: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
          timestamp: { type: 'string', format: 'date-time' },
        },
        required: ['success', 'message', 'timestamp'],
      },
      UserRole: { type: 'string', enum: Object.values(UserRole) },
      StaffPermission: { type: 'string', enum: Object.values(StaffPermission) },
      Locale: { type: 'string', enum: Object.values(Locale) },
      RoomType: { type: 'string', enum: Object.values(RoomType) },
      BedType: { type: 'string', enum: Object.values(BedType) },
      AllocationMode: { type: 'string', enum: Object.values(AllocationMode) },
      BookingType: { type: 'string', enum: Object.values(BookingType) },
      ReservationStatus: { type: 'string', enum: Object.values(ReservationStatus) },
      PaymentMethod: { type: 'string', enum: Object.values(PaymentMethod) },
      PaymentStatus: { type: 'string', enum: Object.values(PaymentStatus) },
      HotelPaymentProvider: { type: 'string', enum: Object.values(HotelPaymentProvider) },
      FeeSettlementStatus: { type: 'string', enum: Object.values(FeeSettlementStatus) },
      IdDocumentType: { type: 'string', enum: Object.values(IdDocumentType) },
      AllocationInput: {
        type: 'object',
        required: ['roomId', 'allocationMode'],
        properties: {
          roomId: { type: 'integer', minimum: 1 },
          allocationMode: { $ref: '#/components/schemas/AllocationMode' },
          bedId: { type: 'integer', minimum: 1, description: 'Required when allocationMode is BED' },
        },
      },
      GuestInput: {
        type: 'object',
        required: ['firstName', 'lastName'],
        properties: {
          firstName: { type: 'string', maxLength: 100 },
          lastName: { type: 'string', maxLength: 100 },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string', minLength: 5, maxLength: 32 },
          idType: { $ref: '#/components/schemas/IdDocumentType' },
          idNumber: { type: 'string', maxLength: 100 },
          isPrimary: { type: 'boolean', default: false },
        },
      },
    },
    responses: {
      BadRequest: {
        description: 'Validation or business-rule error',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
      },
      Unauthorized: {
        description: 'Missing, invalid, or expired authentication token',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
      },
      Forbidden: {
        description: 'Insufficient role, missing StaffPermission, or cross-hotel tenant violation',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
      },
      NotFound: {
        description: 'Resource not found',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
      },
      Conflict: {
        description: 'Inventory, duplicate reference, or settlement conflict',
        content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Health check',
        description: 'Public health check verifying API status and MySQL connectivity.',
        responses: {
          '200': jsonOk('API is healthy'),
          '503': { description: 'Database connectivity degraded' },
        },
      },
    },

    // =========================================================================
    // AUTH & USER PROFILE
    // =========================================================================
    '/auth/login': {
      post: {
        tags: ['Auth & Profile'],
        summary: 'Authenticate user and issue JWT + refresh cookie',
        description: 'Public endpoint (rate-limited to 10 requests / 15 min outside test). Sets HTTP-only accessToken and refreshToken cookies and returns accessToken.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', minLength: 1 },
                },
              },
            },
          },
        },
        responses: {
          '200': jsonOk('Login successful'),
          '400': standardErrors['400'],
          '401': standardErrors['401'],
        },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth & Profile'],
        summary: 'Rotate refresh token and issue new access token',
        security: [{ refreshCookieAuth: [] }],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { refreshToken: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          '200': jsonOk('Token refreshed'),
          '400': standardErrors['400'],
          '401': standardErrors['401'],
        },
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth & Profile'],
        summary: 'Revoke refresh token and clear auth cookies',
        responses: { '200': jsonOk('Logged out successfully') },
      },
    },
    '/auth/register': {
      post: {
        tags: ['Auth & Profile'],
        summary: 'Register a public GUEST account',
        description: 'Creates a GUEST user (never assigns staff/manager roles).',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['email', 'password'],
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string', minLength: 8 },
                  firstName: { type: 'string', maxLength: 100 },
                  lastName: { type: 'string', maxLength: 100 },
                  phone: { type: 'string', maxLength: 32 },
                },
              },
            },
          },
        },
        responses: {
          '201': jsonCreated('Guest registered'),
          '400': standardErrors['400'],
          '409': { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth & Profile'],
        summary: 'Get current authenticated user profile',
        security: authSecurity,
        responses: { '200': jsonOk('Current user profile'), '401': standardErrors['401'] },
      },
      patch: {
        tags: ['Auth & Profile'],
        summary: 'Update current authenticated user profile',
        security: authSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  firstName: { type: 'string', minLength: 1, maxLength: 100 },
                  lastName: { type: 'string', minLength: 1, maxLength: 100 },
                  phone: { type: 'string', minLength: 5, maxLength: 32, nullable: true },
                  locale: { $ref: '#/components/schemas/Locale' },
                },
              },
            },
          },
        },
        responses: {
          '200': jsonOk('Profile updated'),
          '400': standardErrors['400'],
          '401': standardErrors['401'],
        },
      },
    },
    '/auth/password': {
      patch: {
        tags: ['Auth & Profile'],
        summary: 'Change current user password and revoke active refresh tokens',
        security: authSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                additionalProperties: false,
                required: ['currentPassword', 'newPassword'],
                properties: {
                  currentPassword: { type: 'string', minLength: 1 },
                  newPassword: { type: 'string', minLength: 8, maxLength: 128 },
                },
              },
            },
          },
        },
        responses: {
          '200': jsonOk('Password changed'),
          '400': standardErrors['400'],
          '401': standardErrors['401'],
        },
      },
    },

    // =========================================================================
    // HOTELS
    // =========================================================================
    '/hotels': {
      get: {
        tags: ['Hotels'],
        summary: 'List hotels (optional authentication)',
        description: 'Anonymous/non-admin callers receive only approved & active hotels. SUPER_ADMIN receives all non-deleted hotels.',
        security: [{}, ...authSecurity],
        responses: { '200': jsonOk('Hotels list', { type: 'array', items: { type: 'object' } }) },
      },
      post: {
        tags: ['Hotels'],
        summary: 'Register a new hotel (SUPER_ADMIN only)',
        security: authSecurity,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'slug', 'city'],
                properties: {
                  name: { type: 'string', minLength: 2 },
                  slug: { type: 'string', pattern: '^[a-z0-9-]+$' },
                  city: { type: 'string', minLength: 2 },
                  subCity: { type: 'string' },
                  woreda: { type: 'string' },
                  latitude: { type: 'number', minimum: -90, maximum: 90 },
                  longitude: { type: 'number', minimum: -180, maximum: 180 },
                  starRating: { type: 'integer', minimum: 1, maximum: 5 },
                  contactPhone: { type: 'string' },
                  contactEmail: { type: 'string', format: 'email' },
                },
              },
            },
          },
        },
        responses: {
          '201': jsonCreated('Hotel registered'),
          '400': standardErrors['400'],
          '401': standardErrors['401'],
          '403': standardErrors['403'],
          '409': { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/hotels/{hotelId}': {
      get: {
        tags: ['Hotels'],
        summary: 'Get hotel details (optional authentication)',
        description: 'Public callers see only approved & active hotels without paymentAccounts. SUPER_ADMIN and own HOTEL_MANAGER can view unapproved/inactive state and active paymentAccounts.',
        security: [{}, ...authSecurity],
        parameters: [hotelIdParam],
        responses: { '200': jsonOk('Hotel details'), '400': standardErrors['400'], '404': standardErrors['404'] },
      },
      put: {
        tags: ['Hotels'],
        summary: 'Update hotel profile (HOTEL_MANAGER own hotel or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam],
        responses: { '200': jsonOk('Hotel updated'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/approval': {
      patch: {
        tags: ['Hotels'],
        summary: 'Approve or reject hotel registration (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [hotelIdParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['isApproved'],
                properties: { isApproved: { type: 'boolean' } },
              },
            },
          },
        },
        responses: { '200': jsonOk('Approval updated'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/status': {
      patch: {
        tags: ['Hotels'],
        summary: 'Activate or deactivate hotel (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [hotelIdParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['isActive'],
                properties: { isActive: { type: 'boolean' } },
              },
            },
          },
        },
        responses: { '200': jsonOk('Hotel status updated'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/translations': {
      get: {
        tags: ['Hotels'],
        summary: 'Get hotel multilingual translations',
        security: [{}, ...authSecurity],
        parameters: [hotelIdParam],
        responses: { '200': jsonOk('Translations list') },
      },
      put: {
        tags: ['Hotels'],
        summary: 'Upsert hotel translation (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam],
        responses: { '200': jsonOk('Translation saved'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/images': {
      post: {
        tags: ['Hotels'],
        summary: 'Upload hotel image (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['image'],
                properties: {
                  image: { type: 'string', format: 'binary', description: 'JPEG, PNG, or WebP (max 5 MB)' },
                  altText: { type: 'string' },
                  isCover: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: { '201': jsonCreated('Image uploaded'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/images/{imageId}': {
      put: {
        tags: ['Hotels'],
        summary: 'Replace hotel image (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('imageId', 'Image ID')],
        responses: { '200': jsonOk('Image replaced'), ...standardErrors },
      },
      delete: {
        tags: ['Hotels'],
        summary: 'Delete hotel image (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('imageId', 'Image ID')],
        responses: { '200': jsonOk('Image deleted'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/images/{imageId}/cover': {
      patch: {
        tags: ['Hotels'],
        summary: 'Set hotel cover image (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('imageId', 'Image ID')],
        responses: { '200': jsonOk('Cover updated'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/payment-accounts': {
      post: {
        tags: ['Hotels'],
        summary: 'Create hotel payment account (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['provider', 'accountName', 'accountNumber'],
                properties: {
                  provider: { $ref: '#/components/schemas/HotelPaymentProvider' },
                  accountName: { type: 'string' },
                  accountNumber: { type: 'string' },
                  bankName: { type: 'string', description: 'Required when provider is BANK_TRANSFER' },
                  isActive: { type: 'boolean', default: true },
                },
              },
            },
          },
        },
        responses: { '201': jsonCreated('Payment account created'), ...standardErrors },
      },
      get: {
        tags: ['Hotels'],
        summary: 'List hotel payment accounts (VIEW_PAYMENTS / Manager / Admin)',
        security: authSecurity,
        parameters: [hotelIdParam],
        responses: { '200': jsonOk('Payment accounts'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/payment-accounts/{accountId}': {
      patch: {
        tags: ['Hotels'],
        summary: 'Update hotel payment account (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('accountId', 'Payment account ID')],
        responses: { '200': jsonOk('Payment account updated'), ...standardErrors },
      },
    },

    // =========================================================================
    // INVENTORY (ROOMS, BEDS, MAINTENANCE)
    // =========================================================================
    '/hotels/{hotelId}/rooms': {
      post: {
        tags: ['Inventory'],
        summary: 'Create room (UPDATE_AVAILABILITY)',
        security: authSecurity,
        parameters: [hotelIdParam],
        responses: { '201': jsonCreated('Room created'), ...standardErrors },
      },
      get: {
        tags: ['Inventory'],
        summary: 'List hotel rooms (tenant-scoped)',
        security: authSecurity,
        parameters: [
          hotelIdParam,
          { name: 'includeInactive', in: 'query', schema: { type: 'boolean' } },
        ],
        responses: { '200': jsonOk('Rooms list'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/rooms/{roomId}': {
      get: {
        tags: ['Inventory'],
        summary: 'Get room details (tenant-scoped)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID')],
        responses: { '200': jsonOk('Room details'), ...standardErrors },
      },
      put: {
        tags: ['Inventory'],
        summary: 'Update room (UPDATE_AVAILABILITY; checks active reservations on deactivation)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID')],
        responses: { '200': jsonOk('Room updated'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
    },
    '/hotels/{hotelId}/rooms/{roomId}/status': {
      patch: {
        tags: ['Inventory'],
        summary: 'Activate or deactivate room (UPDATE_AVAILABILITY; FOR UPDATE locked)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['isActive'],
                properties: { isActive: { type: 'boolean' } },
              },
            },
          },
        },
        responses: { '200': jsonOk('Room status updated'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
    },
    '/hotels/{hotelId}/rooms/{roomId}/translations': {
      put: {
        tags: ['Inventory'],
        summary: 'Upsert room translation (UPDATE_AVAILABILITY)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID')],
        responses: { '200': jsonOk('Translation saved'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/rooms/{roomId}/images': {
      post: {
        tags: ['Inventory'],
        summary: 'Upload room image (UPDATE_AVAILABILITY)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID')],
        responses: { '201': jsonCreated('Room image uploaded'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/rooms/{roomId}/images/{imageId}': {
      put: {
        tags: ['Inventory'],
        summary: 'Replace room image (UPDATE_AVAILABILITY)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID'), positiveIntParam('imageId', 'Image ID')],
        responses: { '200': jsonOk('Room image replaced'), ...standardErrors },
      },
      delete: {
        tags: ['Inventory'],
        summary: 'Delete room image (UPDATE_AVAILABILITY)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID'), positiveIntParam('imageId', 'Image ID')],
        responses: { '200': jsonOk('Room image deleted'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/rooms/{roomId}/beds': {
      post: {
        tags: ['Inventory'],
        summary: 'Create bed in room (UPDATE_AVAILABILITY)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID')],
        responses: { '201': jsonCreated('Bed created'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
      get: {
        tags: ['Inventory'],
        summary: 'List beds in room (tenant-scoped)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID')],
        responses: { '200': jsonOk('Beds list'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/rooms/{roomId}/beds/{bedId}': {
      put: {
        tags: ['Inventory'],
        summary: 'Update or deactivate bed (UPDATE_AVAILABILITY; checks BED & ENTIRE_ROOM reservations)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('roomId', 'Room ID'), positiveIntParam('bedId', 'Bed ID')],
        responses: { '200': jsonOk('Bed updated'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
    },
    '/hotels/{hotelId}/maintenance': {
      post: {
        tags: ['Inventory'],
        summary: 'Create room maintenance block (UPDATE_AVAILABILITY)',
        security: authSecurity,
        parameters: [hotelIdParam],
        responses: { '201': jsonCreated('Maintenance block created'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
      get: {
        tags: ['Inventory'],
        summary: 'List maintenance blocks (tenant-scoped)',
        security: authSecurity,
        parameters: [hotelIdParam, { name: 'roomId', in: 'query', schema: { type: 'integer', minimum: 1 } }],
        responses: { '200': jsonOk('Maintenance blocks'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/maintenance/{blockId}': {
      delete: {
        tags: ['Inventory'],
        summary: 'Delete maintenance block (UPDATE_AVAILABILITY)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('blockId', 'Maintenance block ID')],
        responses: { '200': jsonOk('Maintenance block deleted'), ...standardErrors },
      },
    },

    // =========================================================================
    // RESERVATIONS & AVAILABILITY
    // =========================================================================
    '/availability': {
      get: {
        tags: ['Reservations'],
        summary: 'Public availability search',
        parameters: [
          { name: 'checkIn', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'checkOut', in: 'query', required: true, schema: { type: 'string', format: 'date' } },
          { name: 'hotelId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'city', in: 'query', schema: { type: 'string' } },
          { name: 'adultCount', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'childCount', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
          { name: 'roomType', in: 'query', schema: { $ref: '#/components/schemas/RoomType' } },
          { name: 'allocationMode', in: 'query', schema: { $ref: '#/components/schemas/AllocationMode' } },
        ],
        responses: { '200': jsonOk('Available inventory'), '400': standardErrors['400'] },
      },
    },
    '/reservations': {
      post: {
        tags: ['Reservations'],
        summary: 'Create online reservation (optional authentication)',
        description: 'Creates a PENDING_PAYMENT reservation with 30-minute hold and 100 ETB platform fee snapshot.',
        security: [{}, ...authSecurity],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['hotelId', 'checkInDate', 'checkOutDate', 'primaryGuest', 'allocations'],
                properties: {
                  hotelId: { type: 'integer', minimum: 1 },
                  checkInDate: { type: 'string', format: 'date' },
                  checkOutDate: { type: 'string', format: 'date' },
                  adultCount: { type: 'integer', minimum: 1, default: 1 },
                  childCount: { type: 'integer', minimum: 0, default: 0 },
                  specialRequests: { type: 'string', maxLength: 2000 },
                  primaryGuest: { $ref: '#/components/schemas/GuestInput' },
                  additionalGuests: { type: 'array', items: { $ref: '#/components/schemas/GuestInput' } },
                  allocations: { type: 'array', minItems: 1, items: { $ref: '#/components/schemas/AllocationInput' } },
                },
              },
            },
          },
        },
        responses: {
          '201': jsonCreated('Online reservation created'),
          '400': standardErrors['400'],
          '409': { $ref: '#/components/responses/Conflict' },
        },
      },
    },
    '/reservations/lookup': {
      get: {
        tags: ['Reservations'],
        summary: 'Public booking lookup (bookingRef + contact required)',
        parameters: [
          { name: 'bookingRef', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'contact', in: 'query', required: true, schema: { type: 'string' } },
        ],
        responses: { '200': jsonOk('Reservation details'), '400': standardErrors['400'], '404': standardErrors['404'] },
      },
    },
    '/reservations/my': {
      get: {
        tags: ['Reservations'],
        summary: 'List authenticated guest reservations',
        security: authSecurity,
        parameters: [
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/ReservationStatus' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Guest reservation history'), '401': standardErrors['401'] },
      },
    },
    '/reservations/my/{id}': {
      get: {
        tags: ['Reservations'],
        summary: 'Get authenticated guest reservation by ID',
        security: authSecurity,
        parameters: [positiveIntParam('id', 'Reservation ID')],
        responses: { '200': jsonOk('Reservation details'), '401': standardErrors['401'], '404': standardErrors['404'] },
      },
    },
    '/reservations/{bookingRef}/cancel': {
      post: {
        tags: ['Reservations'],
        summary: 'Cancel eligible reservation (authenticated owner or matching contact)',
        security: [{}, ...authSecurity],
        parameters: [{ name: 'bookingRef', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['cancellationReason'],
                properties: {
                  contact: { type: 'string', description: 'Required when caller is not the authenticated booking owner' },
                  cancellationReason: { type: 'string', minLength: 3, maxLength: 500 },
                },
              },
            },
          },
        },
        responses: { '200': jsonOk('Reservation cancelled'), '400': standardErrors['400'], '404': standardErrors['404'] },
      },
    },
    '/hotels/{hotelId}/reservations/manual': {
      post: {
        tags: ['Reservations'],
        summary: 'Create WALK_IN or PHONE manual reservation (RECORD_RESERVATION)',
        security: authSecurity,
        parameters: [hotelIdParam],
        responses: { '201': jsonCreated('Manual reservation created'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
    },
    '/hotels/{hotelId}/reservations': {
      get: {
        tags: ['Reservations'],
        summary: 'List hotel reservations (VIEW_RESERVATIONS)',
        security: authSecurity,
        parameters: [
          hotelIdParam,
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/ReservationStatus' } },
          { name: 'bookingType', in: 'query', schema: { $ref: '#/components/schemas/BookingType' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Hotel reservations'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/reservations/{id}': {
      get: {
        tags: ['Reservations'],
        summary: 'Get hotel reservation by ID (VIEW_RESERVATIONS)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('id', 'Reservation ID')],
        responses: { '200': jsonOk('Reservation details'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/reservations/{id}/status': {
      patch: {
        tags: ['Reservations'],
        summary: 'Transition reservation status (ONLINE bookings cannot bypass PaymentService)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('id', 'Reservation ID')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: {
                  status: { $ref: '#/components/schemas/ReservationStatus' },
                  rejectionReason: { type: 'string', maxLength: 500 },
                  cancellationReason: { type: 'string', maxLength: 500 },
                },
              },
            },
          },
        },
        responses: { '200': jsonOk('Status updated'), ...standardErrors },
      },
    },
    '/admin/reservations': {
      get: {
        tags: ['Reservations'],
        summary: 'List all platform reservations (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [
          { name: 'hotelId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/ReservationStatus' } },
          { name: 'bookingType', in: 'query', schema: { $ref: '#/components/schemas/BookingType' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Platform reservations'), ...standardErrors },
      },
    },
    '/admin/reservations/sweep-expired': {
      post: {
        tags: ['Reservations'],
        summary: 'Sweep expired PENDING_PAYMENT holds (SUPER_ADMIN only)',
        security: authSecurity,
        responses: { '200': jsonOk('Expired holds swept'), '401': standardErrors['401'], '403': standardErrors['403'] },
      },
    },

    // =========================================================================
    // PAYMENTS
    // =========================================================================
    '/reservations/payment-proof': {
      post: {
        tags: ['Payments'],
        summary: 'Submit direct hotel payment reference and optional receipt',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['bookingRef', 'contact', 'paymentMethod', 'referenceNumber'],
                properties: {
                  bookingRef: { type: 'string' },
                  contact: { type: 'string' },
                  paymentMethod: { $ref: '#/components/schemas/PaymentMethod' },
                  paymentAccountId: { type: 'integer', minimum: 1 },
                  referenceNumber: { type: 'string' },
                  paidAt: { type: 'string', format: 'date-time' },
                  receipt: { type: 'string', format: 'binary', description: 'JPEG, PNG, WebP, or PDF (max 5 MB)' },
                },
              },
            },
          },
        },
        responses: { '201': jsonCreated('Payment proof submitted'), '400': standardErrors['400'], '404': standardErrors['404'], '409': { $ref: '#/components/responses/Conflict' } },
      },
    },
    '/hotels/{hotelId}/payments': {
      get: {
        tags: ['Payments'],
        summary: 'List hotel payments (VIEW_PAYMENTS)',
        security: authSecurity,
        parameters: [
          hotelIdParam,
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/PaymentStatus' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Hotel payments'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/payments/awaiting': {
      get: {
        tags: ['Payments'],
        summary: 'List payments awaiting verification (VIEW_PAYMENTS)',
        security: authSecurity,
        parameters: [hotelIdParam, ...paginationParams],
        responses: { '200': jsonOk('Awaiting payments'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/payments/{id}': {
      get: {
        tags: ['Payments'],
        summary: 'Get payment details (VIEW_PAYMENTS)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('id', 'Payment ID')],
        responses: { '200': jsonOk('Payment details'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/payments/{id}/receipt': {
      get: {
        tags: ['Payments'],
        summary: 'Download/stream payment receipt file (VIEW_PAYMENTS)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('id', 'Payment ID')],
        responses: { '200': { description: 'Receipt binary stream' }, ...standardErrors },
      },
    },
    '/hotels/{hotelId}/payments/{id}/verify': {
      patch: {
        tags: ['Payments'],
        summary: 'Verify payment, confirm reservation, and create 100 ETB fee for ONLINE bookings (MANAGE_PAYMENTS)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('id', 'Payment ID')],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: { type: 'object', properties: { notes: { type: 'string', maxLength: 500 } } },
            },
          },
        },
        responses: { '200': jsonOk('Payment verified'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/payments/{id}/reject': {
      patch: {
        tags: ['Payments'],
        summary: 'Reject payment and release inventory (MANAGE_PAYMENTS)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('id', 'Payment ID')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['rejectionReason'],
                properties: { rejectionReason: { type: 'string', minLength: 3, maxLength: 500 } },
              },
            },
          },
        },
        responses: { '200': jsonOk('Payment rejected'), ...standardErrors },
      },
    },

    // =========================================================================
    // STAFF & ADMIN USER MANAGEMENT
    // =========================================================================
    '/hotels/{hotelId}/users/staff': {
      post: {
        tags: ['Staff & Admin Users'],
        summary: 'Create hotel staff user (HOTEL_MANAGER own hotel)',
        security: authSecurity,
        parameters: [hotelIdParam],
        responses: { '201': jsonCreated('Staff created'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
      get: {
        tags: ['Staff & Admin Users'],
        summary: 'List hotel staff (HOTEL_MANAGER own hotel or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam],
        responses: { '200': jsonOk('Staff list'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/users/staff/{userId}': {
      get: {
        tags: ['Staff & Admin Users'],
        summary: 'Get hotel staff user (HOTEL_MANAGER own hotel or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('userId', 'Staff user ID')],
        responses: { '200': jsonOk('Staff details'), ...standardErrors },
      },
      patch: {
        tags: ['Staff & Admin Users'],
        summary: 'Update hotel staff profile (HOTEL_MANAGER own hotel or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('userId', 'Staff user ID')],
        responses: { '200': jsonOk('Staff updated'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/users/staff/{userId}/status': {
      patch: {
        tags: ['Staff & Admin Users'],
        summary: 'Activate or deactivate staff account (HOTEL_MANAGER own hotel or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('userId', 'Staff user ID')],
        responses: { '200': jsonOk('Staff status updated'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/users/staff/{userId}/permissions': {
      patch: {
        tags: ['Staff & Admin Users'],
        summary: 'Assign staff permissions (HOTEL_MANAGER own hotel or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('userId', 'Staff user ID')],
        responses: { '200': jsonOk('Permissions updated'), ...standardErrors },
      },
    },
    '/admin/users/manager': {
      post: {
        tags: ['Staff & Admin Users'],
        summary: 'Provision HOTEL_MANAGER account (SUPER_ADMIN only)',
        security: authSecurity,
        responses: { '201': jsonCreated('Manager created'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
    },
    '/admin/users': {
      get: {
        tags: ['Staff & Admin Users'],
        summary: 'List platform users (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [
          { name: 'role', in: 'query', schema: { $ref: '#/components/schemas/UserRole' } },
          { name: 'hotelId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'isActive', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Users list'), ...standardErrors },
      },
    },
    '/admin/users/{userId}': {
      get: {
        tags: ['Staff & Admin Users'],
        summary: 'Get platform user details (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [positiveIntParam('userId', 'User ID')],
        responses: { '200': jsonOk('User details'), ...standardErrors },
      },
    },
    '/admin/users/manager/{userId}': {
      patch: {
        tags: ['Staff & Admin Users'],
        summary: 'Update HOTEL_MANAGER profile or hotel assignment (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [positiveIntParam('userId', 'Manager user ID')],
        responses: { '200': jsonOk('Manager updated'), ...standardErrors },
      },
    },
    '/admin/users/{userId}/status': {
      patch: {
        tags: ['Staff & Admin Users'],
        summary: 'Activate or deactivate user account (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [positiveIntParam('userId', 'User ID')],
        responses: { '200': jsonOk('User status updated'), ...standardErrors },
      },
    },

    // =========================================================================
    // COMMISSIONS & SETTLEMENTS
    // =========================================================================
    '/hotels/{hotelId}/commissions': {
      get: {
        tags: ['Commissions'],
        summary: 'List hotel commission records and balances (HOTEL_MANAGER own hotel or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [
          hotelIdParam,
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/FeeSettlementStatus' } },
          { name: 'fromDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'toDate', in: 'query', schema: { type: 'string', format: 'date' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Hotel commissions'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/commissions/{feeId}': {
      get: {
        tags: ['Commissions'],
        summary: 'Get single hotel commission record (HOTEL_MANAGER own hotel or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('feeId', 'PlatformFeeRecord ID')],
        responses: { '200': jsonOk('Commission record'), ...standardErrors },
      },
    },
    '/admin/commissions': {
      get: {
        tags: ['Commissions'],
        summary: 'List platform-wide commission records (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [
          { name: 'hotelId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/FeeSettlementStatus' } },
          { name: 'fromDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'toDate', in: 'query', schema: { type: 'string', format: 'date' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Platform commissions'), ...standardErrors },
      },
    },
    '/admin/commissions/balances': {
      get: {
        tags: ['Commissions'],
        summary: 'Get outstanding commission balances per hotel (SUPER_ADMIN only)',
        security: authSecurity,
        responses: { '200': jsonOk('Hotel balances'), ...standardErrors },
      },
    },
    '/admin/commissions/settlements': {
      get: {
        tags: ['Commissions'],
        summary: 'List commission settlement history (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [
          { name: 'hotelId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/FeeSettlementStatus' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Settlement history'), ...standardErrors },
      },
    },
    '/admin/commissions/hotels/{hotelId}/settle': {
      post: {
        tags: ['Commissions'],
        summary: 'Record hotel commission settlement (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [hotelIdParam],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['amount', 'settlementRef'],
                properties: {
                  amount: { type: 'number', exclusiveMinimum: 0 },
                  settlementRef: { type: 'string', minLength: 2, maxLength: 255 },
                  feeRecordIds: { type: 'array', items: { type: 'integer', minimum: 1 } },
                  settledAt: { type: 'string', format: 'date-time' },
                  notes: { type: 'string', maxLength: 500 },
                },
              },
            },
          },
        },
        responses: { '200': jsonOk('Commissions settled'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
    },
    '/admin/commissions/{feeId}/waive': {
      patch: {
        tags: ['Commissions'],
        summary: 'Waive a pending commission record with audit reason (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [positiveIntParam('feeId', 'PlatformFeeRecord ID')],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['reason'],
                properties: { reason: { type: 'string', minLength: 3, maxLength: 500 } },
              },
            },
          },
        },
        responses: { '200': jsonOk('Commission waived'), ...standardErrors, '409': { $ref: '#/components/responses/Conflict' } },
      },
    },

    // =========================================================================
    // REPORTING & AUDIT LOGS
    // =========================================================================
    '/admin/dashboard': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Platform-wide dashboard statistics (SUPER_ADMIN only)',
        security: authSecurity,
        responses: { '200': jsonOk('Admin dashboard stats'), '401': standardErrors['401'], '403': standardErrors['403'] },
      },
    },
    '/admin/reports/reservations': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Platform reservation report (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [
          { name: 'hotelId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/ReservationStatus' } },
          { name: 'bookingType', in: 'query', schema: { $ref: '#/components/schemas/BookingType' } },
          { name: 'fromDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'toDate', in: 'query', schema: { type: 'string', format: 'date' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Reservation report'), ...standardErrors },
      },
    },
    '/admin/reports/payments': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Platform payment report (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [
          { name: 'hotelId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/PaymentStatus' } },
          { name: 'method', in: 'query', schema: { $ref: '#/components/schemas/PaymentMethod' } },
          { name: 'fromDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'toDate', in: 'query', schema: { type: 'string', format: 'date' } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Payment report'), ...standardErrors },
      },
    },
    '/admin/audit-logs': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'List platform-wide audit logs with sensitive-data redaction (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [
          { name: 'actorUserId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'action', in: 'query', schema: { type: 'string' } },
          { name: 'entityType', in: 'query', schema: { type: 'string' } },
          { name: 'entityId', in: 'query', schema: { type: 'integer', minimum: 1 } },
          ...paginationParams,
        ],
        responses: { '200': jsonOk('Audit logs'), ...standardErrors },
      },
    },
    '/admin/audit-logs/{id}': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Get audit log entry by ID (SUPER_ADMIN only)',
        security: authSecurity,
        parameters: [positiveIntParam('id', 'AuditLog ID')],
        responses: { '200': jsonOk('Audit log entry'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/dashboard': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Tenant-scoped hotel dashboard statistics and occupancy (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [
          hotelIdParam,
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { '200': jsonOk('Hotel dashboard stats'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/reports/reservations': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Tenant-scoped hotel reservation report (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, ...paginationParams],
        responses: { '200': jsonOk('Hotel reservation report'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/reports/payments': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Tenant-scoped hotel payment report (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, ...paginationParams],
        responses: { '200': jsonOk('Hotel payment report'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/audit-logs': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Tenant-scoped hotel audit logs (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, ...paginationParams],
        responses: { '200': jsonOk('Hotel audit logs'), ...standardErrors },
      },
    },
    '/hotels/{hotelId}/audit-logs/{id}': {
      get: {
        tags: ['Reporting & Audit'],
        summary: 'Get tenant-scoped hotel audit log entry by ID (HOTEL_MANAGER or SUPER_ADMIN)',
        security: authSecurity,
        parameters: [hotelIdParam, positiveIntParam('id', 'AuditLog ID')],
        responses: { '200': jsonOk('Hotel audit log entry'), ...standardErrors },
      },
    },
  },
} as const;
