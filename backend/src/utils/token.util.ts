import jwt from 'jsonwebtoken';
import { Response } from 'express';
import { UserRole } from '@prisma/client';
import crypto from 'crypto';
import { env } from '../config/env';

export interface TokenPayload {
  userId: number;
  uuid: string;
  role: UserRole;
}

export class TokenUtil {
  /**
   * Generates a short-lived access token (15m).
   */
  static generateAccessToken(payload: { userId: number; uuid: string; role: UserRole }): string {
    return jwt.sign(
      {
        userId: payload.userId,
        uuid: payload.uuid,
        role: payload.role,
      },
      env.JWT_SECRET,
      { expiresIn: '15m' }
    );
  }

  /**
   * Generates a cryptographically random opaque refresh token (raw) and returns it.
   * The raw token is meant to be stored in an HttpOnly cookie and its hash persisted.
   */
  static generateOpaqueRefreshToken(): string {
    return crypto.randomBytes(48).toString('hex'); // 96 chars hex
  }

  /**
   * Returns a SHA-256 hash of the given token. Used for storing refresh token digests.
   */
  static hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Generates both access and opaque refresh tokens.
   */
  static generateTokens(payload: { userId: number; uuid: string; role: UserRole }): {
    accessToken: string;
    refreshToken: string;
  } {
    const accessToken = this.generateAccessToken(payload);
    const refreshToken = this.generateOpaqueRefreshToken();
    return { accessToken, refreshToken };
  }

  static verifyAccessToken(token: string): TokenPayload {
    return jwt.verify(token, env.JWT_SECRET) as TokenPayload;
  }

  static setAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string
  ): void {
    const isProduction = env.NODE_ENV === 'production';

    // Access token cookie (15 minutes)
    res.cookie('accessToken', accessToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 15 * 60 * 1000,
      path: '/',
    });

    // Refresh token cookie (7 days)
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }

  static clearAuthCookies(res: Response): void {
    const isProduction = env.NODE_ENV === 'production';
    const options = {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax' as const,
      path: '/',
    };

    res.clearCookie('accessToken', options);
    res.clearCookie('refreshToken', options);
  }
}


