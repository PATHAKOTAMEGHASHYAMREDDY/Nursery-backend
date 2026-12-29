import { body } from 'express-validator';

// Only lowercase the email. By default the library also removes dots and +tags
// from Gmail addresses, and then the saved account cannot be found.
const EMAIL_OPTIONS = {
  gmail_remove_dots: false,
  gmail_remove_subaddress: false,
  gmail_convert_googlemaildotcom: false,
  outlookdotcom_remove_subaddress: false,
  yahoo_remove_subaddress: false,
  icloud_remove_subaddress: false,
};

/**
 * Login validation
 */
export const loginValidation = [
  body('email')
    .isEmail()
    .normalizeEmail(EMAIL_OPTIONS)
    .withMessage('Valid email is required'),
  
  body('password')
    .notEmpty()
    .withMessage('Password is required'),
];

/**
 * Update profile validation
 */
export const updateProfileValidation = [
  body('fullName')
    .optional()
    .trim()
    .isLength({ min: 2 })
    .withMessage('Full name must be at least 2 characters'),
  
  body('phone')
    .optional()
    .matches(/^[6-9]\d{9}$/)
    .withMessage('Invalid Indian phone number'),
];

/**
 * Change password validation
 */
export const changePasswordValidation = [
  body('currentPassword')
    .notEmpty()
    .withMessage('Current password is required'),
  
  body('newPassword')
    .isLength({ min: 6 })
    .withMessage('New password must be at least 6 characters'),
];

/**
 * Vendor change password from the login page (email + current password)
 */
export const vendorChangePasswordValidation = [
  body('email')
    .isEmail()
    .normalizeEmail(EMAIL_OPTIONS)
    .withMessage('Valid email is required'),

  body('currentPassword')
    .isString()
    .notEmpty()
    .withMessage('Current password is required'),

  body('newPassword')
    .isString()
    .isLength({ min: 6 })
    .withMessage('New password must be at least 6 characters'),
];

/**
 * Forgot password validation
 */
export const forgotPasswordValidation = [
  body('email')
    .isEmail()
    .normalizeEmail(EMAIL_OPTIONS)
    .withMessage('Valid email is required'),
];
