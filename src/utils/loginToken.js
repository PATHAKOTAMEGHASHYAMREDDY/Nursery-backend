import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';

/** A short mark of the current password. It changes when the password changes. */
const passwordMark = (passwordHash) =>
  crypto.createHmac('sha256', config.jwt.secret).update(`login:${passwordHash}`).digest('hex').slice(0, 24);

/** Login token, valid for 7 days or until the password changes */
export const createLoginToken = (user, passwordHash) =>
  jwt.sign(
    { userId: user.id, email: user.email, role: user.role, pwd: passwordMark(passwordHash) },
    config.jwt.secret,
    { expiresIn: '7d' }
  );

/**
 * False when the password was changed after this login.
 * Tokens made before this check existed have no mark. They stay valid until
 * they expire (7 days), so nobody is logged out in the middle of a payment.
 */
export const isLoginCurrent = (decoded, passwordHash) =>
  !decoded.pwd || decoded.pwd === passwordMark(passwordHash);
