import express from 'express';
import {
  customerLogin,
  getMe,
  updateProfile,
  changePasswordController,
  forgotPassword,
  logout,
} from '../../controllers/customer/authController.js';
import {
  loginValidation,
  updateProfileValidation,
  changePasswordValidation,
  forgotPasswordValidation,
} from '../../validators/authValidators.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate } from '../../middlewares/auth.js';
import { authLimiter, passwordResetLimiter } from '../../middlewares/rateLimit.js';

const router = express.Router();

// Public routes
// New accounts are made only with an email OTP, see routes/authRoutes.js
router.post('/login', authLimiter, loginValidation, validate, customerLogin);
router.post('/forgot-password', passwordResetLimiter, forgotPasswordValidation, validate, forgotPassword);

// Protected routes (require authentication)
router.use(authenticate); // All routes below require authentication

router.get('/me', getMe);
router.put('/profile', updateProfileValidation, validate, updateProfile);
router.post('/change-password', changePasswordValidation, validate, changePasswordController);
router.post('/logout', logout);

export default router;
