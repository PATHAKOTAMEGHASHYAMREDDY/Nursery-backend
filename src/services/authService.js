import bcrypt from 'bcryptjs';
import { findAccountByEmail, findAccountById, savePassword, saveDetails } from '../utils/accounts.js';
import { AppError, UnauthorizedError, NotFoundError } from '../utils/errors.js';
import { generateOTP, storeOTP, canResendOTP } from '../utils/otp.js';
import { createLoginToken } from '../utils/loginToken.js';
import { sendOTPEmail } from '../config/email.js';

/**
 * Login user (customer or vendor)
 */
export const login = async ({ email, password }) => {
  // Find user
  const user = await findAccountByEmail(email);

  if (!user) {
    throw new UnauthorizedError('Invalid email or password');
  }

  // Compare password with stored hash using bcrypt
  const isValidPassword = await bcrypt.compare(password, user.password_hash);

  if (!isValidPassword) {
    throw new UnauthorizedError('Invalid email or password');
  }

  // Generate JWT token
  const token = createLoginToken(user, user.password_hash);

  return {
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      phone: user.phone,
      role: user.role,
    },
    token,
  };
};

/**
 * Get user profile
 */
export const getUserProfile = async (userId) => {
  const user = await findAccountById(userId);

  if (!user) {
    throw new NotFoundError('User not found');
  }

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone,
    role: user.role,
    createdAt: user.created_at,
  };
};

/**
 * Update user profile
 */
export const updateUserProfile = async (userId, { fullName, phone }) => {
  const account = await findAccountById(userId);
  const user =
    account &&
    (await saveDetails(account, {
      fullName: fullName ?? account.full_name,
      phone: phone ?? account.phone,
    }));

  if (!user) {
    throw new NotFoundError('User not found');
  }

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone,
    role: user.role,
  };
};

/**
 * Change password
 */
export const changePassword = async (userId, { currentPassword, newPassword }) => {
  // Get current password hash
  const user = await findAccountById(userId);

  if (!user) {
    throw new NotFoundError('User not found');
  }

  // Verify current password using bcrypt (SECURITY FIX)
  const isValidPassword = await bcrypt.compare(currentPassword, user.password_hash);

  if (!isValidPassword) {
    throw new UnauthorizedError('Current password is incorrect');
  }

  // Hash new password on server-side
  const newPasswordHash = await bcrypt.hash(newPassword, 10);

  // Update password
  await savePassword(user, newPasswordHash);

  // Older logins stop working, so this device gets a new one
  return { message: 'Password updated successfully', token: createLoginToken(user, newPasswordHash) };
};

/**
 * Request password reset: sends the same OTP as /auth/forgot-password.
 * The reply is the same for unknown emails, so accounts cannot be guessed.
 */
export const requestPasswordReset = async (email) => {
  const message = 'If an account exists with this email, an OTP has been sent';

  const user = await findAccountByEmail(email);

  const resendCheck = await canResendOTP(email, 'reset');
  if (!resendCheck.canResend) throw new AppError(resendCheck.error, 429);

  const otp = generateOTP();
  await storeOTP(email, otp, 'reset');
  if (user) await sendOTPEmail(email, otp, 'reset');

  return { message };
};
