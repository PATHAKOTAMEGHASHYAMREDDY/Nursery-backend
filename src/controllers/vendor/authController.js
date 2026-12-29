import { asyncHandler } from '../../middlewares/errorHandler.js';
import { login, getUserProfile, changePassword } from '../../services/authService.js';
import { successResponse } from '../../utils/responses.js';
import { UnauthorizedError, ValidationError } from '../../utils/errors.js';

/**
 * Vendor login
 * POST /api/v1/vendor/auth/login
 */
export const vendorLogin = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const result = await login({ email, password });

  // Only allow vendors to login through this endpoint
  if (result.user.role !== 'vendor') {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Vendor credentials required.',
    });
  }

  successResponse(res, result, 'Login successful');
});

/**
 * Change the password from the login page
 * POST /api/v1/vendor/auth/change-password
 */
export const vendorChangePassword = asyncHandler(async (req, res) => {
  const { email, currentPassword, newPassword } = req.body;

  // Same reply for a wrong email, a wrong password and a customer account
  const wrongDetails = new UnauthorizedError('Email or current password is incorrect');
  const { user } = await login({ email, password: currentPassword }).catch((error) => {
    throw error.statusCode === 401 ? wrongDetails : error;
  });
  if (user.role !== 'vendor') throw wrongDetails;

  if (newPassword === currentPassword) {
    throw new ValidationError('New password must be different from the current password');
  }

  // Logins on other devices stop working. The vendor logs in with the new password.
  await changePassword(user.id, { currentPassword, newPassword });
  successResponse(res, null, 'Password changed successfully');
});

/**
 * Get vendor profile
 * GET /api/v1/vendor/auth/me
 */
export const getVendorProfile = asyncHandler(async (req, res) => {
  const user = await getUserProfile(req.user.id);
  successResponse(res, { user }, 'Profile retrieved');
});

/**
 * Logout (client-side token removal)
 * POST /api/v1/vendor/auth/logout
 */
export const vendorLogout = asyncHandler(async (req, res) => {
  // JWT tokens are stateless, so logout is handled client-side
  successResponse(res, null, 'Logged out successfully');
});
