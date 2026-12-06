import { asyncHandler } from '../../middlewares/errorHandler.js';
import { login, getUserProfile } from '../../services/authService.js';
import { successResponse } from '../../utils/responses.js';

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
