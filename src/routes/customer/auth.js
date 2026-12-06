import express from 'express';
import {
  register,
  customerLogin,
  getMe,
  updateProfile,
  changePasswordController,
  forgotPassword,
  logout,
} from '../../controllers/customer/authController.js';
import {
  registerValidation,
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
router.post('/register', authLimiter, registerValidation, validate, register);
router.post('/login', authLimiter, loginValidation, validate, customerLogin);
router.post('/forgot-password', passwordResetLimiter, forgotPasswordValidation, validate, forgotPassword);

// Protected routes (require authentication)
router.use(authenticate); // All routes below require authentication

router.get('/me', getMe);
router.put('/profile', updateProfileValidation, validate, updateProfile);
router.post('/change-password', changePasswordValidation, validate, changePasswordController);
router.post('/logout', logout);

export default router;
