import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service';
import { UserManagementService } from '../services/user-management.service';
import { TokenUtil } from '../utils/token.util';
import { ApiResponse } from '../utils/api-response';
import {
  loginSchema,
  registerGuestSchema,
  googleAuthSchema,
  updateProfileSchema,
  changePasswordSchema,
} from '../validations/auth.validation';

export class AuthController {
  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = loginSchema.parse(req.body);
      const { user, tokens } = await AuthService.login(validated);

      TokenUtil.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

      ApiResponse.success(
        res,
        { user, accessToken: tokens.accessToken },
        'Login successful'
      );
    } catch (error) {
      next(error);
    }
  }

  static async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken =
        req.cookies?.refreshToken || req.body?.refreshToken;

      if (!refreshToken) {
        ApiResponse.error(res, 'Refresh token is required', 400);
        return;
      }

      const { user, tokens } = await AuthService.refresh(refreshToken);

      TokenUtil.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

      ApiResponse.success(
        res,
        { user, accessToken: tokens.accessToken },
        'Token refreshed successfully'
      );
    } catch (error) {
      next(error);
    }
  }

  static async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken =
        req.cookies?.refreshToken || req.body?.refreshToken;

      if (refreshToken && typeof refreshToken === 'string') {
        await AuthService.logout(refreshToken);
      }

      TokenUtil.clearAuthCookies(res);
      ApiResponse.success(res, null, 'Logged out successfully');
    } catch (error) {
      next(error);
    }
  }

  static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = registerGuestSchema.parse(req.body);
      const { user, tokens } = await AuthService.registerGuest(validated);

      TokenUtil.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

      ApiResponse.success(
        res,
        { user, accessToken: tokens.accessToken },
        'Guest registration successful',
        201
      );
    } catch (error) {
      next(error);
    }
  }

  static async googleAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = googleAuthSchema.parse(req.body);
      const { user, tokens } = await AuthService.googleAuth(validated.idToken);

      TokenUtil.setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

      ApiResponse.success(
        res,
        { user, accessToken: tokens.accessToken },
        'Google authentication successful'
      );
    } catch (error) {
      next(error);
    }
  }

  static async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const profile = await AuthService.getSafeProfile(req.user!.id);
      ApiResponse.success(res, profile ?? req.user, 'Current user profile');
    } catch (error) {
      next(error);
    }
  }

  static async updateMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = updateProfileSchema.parse(req.body);
      const updated = await UserManagementService.updateMyProfile(
        req.user!.id,
        validated,
        req.ip,
        req.get('user-agent')
      );
      ApiResponse.success(res, updated, 'Profile updated successfully');
    } catch (error) {
      next(error);
    }
  }

  static async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = changePasswordSchema.parse(req.body);
      await UserManagementService.changePassword(
        req.user!.id,
        validated,
        req.ip,
        req.get('user-agent')
      );
      TokenUtil.clearAuthCookies(res);
      ApiResponse.success(
        res,
        null,
        'Password changed successfully. Please log in again.'
      );
    } catch (error) {
      next(error);
    }
  }
}
