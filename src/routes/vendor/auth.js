import express from 'express';
import {
  vendorLogin,
  vendorChangePassword,
  getVendorProfile,
  vendorLogout,
} from '../../controllers/vendor/authController.js';
import { loginValidation, vendorChangePasswordValidation } from '../../validators/authValidators.js';
import { validate } from '../../middlewares/validate.js';
import { authenticate } from '../../middlewares/auth.js';
import { requireVendor } from '../../middlewares/requireRole.js';
import { authLimiter } from '../../middlewares/rateLimit.js';

const router = express.Router();

// Public routes
router.post('/login', authLimiter, loginValidation, validate, vendorLogin);
router.post('/change-password', authLimiter, vendorChangePasswordValidation, validate, vendorChangePassword);

// Protected routes (require authentication + vendor role)
router.use(authenticate, requireVendor); // All routes below require vendor authentication

router.get('/me', getVendorProfile);
router.post('/logout', vendorLogout);

export default router;
