import { UserRole, StaffPermission } from '@prisma/client';

export interface RequestUser {
  id: number;
  uuid: string;
  email: string | null;
  role: UserRole;
  hotelId?: number;
  permissions?: StaffPermission[];
}

declare global {
  namespace Express {
    interface Request {
      user?: RequestUser;
      hotelId?: number;
    }
  }
}

export { };
