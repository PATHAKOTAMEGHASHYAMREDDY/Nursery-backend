import { asyncHandler } from '../../middlewares/errorHandler.js';
import {
  registerCustomer,
  login,
  getUserProfile,
  updateUserProfile,
  changePassword,
  requestPasswordReset,
} from '../../services/authService.js';
import { successResponse } from '../../utils/responses.js';

/**
 * Register new customer
 * POST /api/v1/customer/auth/register
 */
export const register = asyncHandler(async (req, res) => {
  const { email, password, fullName, phone } = req.body;

  const result = await registerCustomer({ email, password, fullName, phone });

  successResponse(res, result, 'Registration successful', 201);
});

/**
 * Customer login
 * POST /api/v1/customer/auth/login
 */
export const customerLogin = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const result = await login({ email, password });

  // Only allow customers to login through this endpoint
  if (result.user.role !== 'customer') {
    return res.status(403).json({
      success: false,
      message: 'Access denied. Please use the correct login page.',
    });
  }

  successResponse(res, result, 'Login successful');
});

/**
 * Get current user profile
 * GET /api/v1/customer/auth/me
 */
export const getMe = asyncHandler(async (req, res) => {
  const user = await getUserProfile(req.user.id);
  successResponse(res, { user }, 'Profile retrieved');
});

/**
 * Update profile
 * PUT /api/v1/customer/auth/profile
 */
export const updateProfile = asyncHandler(async (req, res) => {
  const { fullName, phone } = req.body;

  const user = await updateUserProfile(req.user.id, { fullName, phone });

  successResponse(res, { user }, 'Profile updated successfully');
});

/**
 * Change password
 * POST /api/v1/customer/auth/change-password
 */
export const changePasswordController = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  const result = await changePassword(req.user.id, { currentPassword, newPassword });

  successResponse(res, result, 'Password changed successfully');
});

/**
 * Request password reset
 * POST /api/v1/customer/auth/forgot-password
 */
export const forgotPassword = asyncHandler(async (req, res) => {
  const { email } = req.body;

  const result = await requestPasswordReset(email);

  successResponse(res, result);
});

/**
 * Logout (client-side token removal)
 * POST /api/v1/customer/auth/logout
 */
export const logout = asyncHandler(async (req, res) => {
  // JWT tokens are stateless, so logout is handled client-side
  // This endpoint is just for consistency
  successResponse(res, null, 'Logged out successfully');
});
