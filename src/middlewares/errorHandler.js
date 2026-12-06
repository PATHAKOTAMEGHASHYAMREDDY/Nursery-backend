import { config } from '../config/env.js';
import { errorResponse } from '../utils/responses.js';

/**
 * Global error handling middleware
 */
export const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal server error';

  // Log error in development
  if (config.isDevelopment) {
    console.error('Error:', {
      name: err.name,
      message: err.message,
      stack: err.stack,
      statusCode,
    });
  }

  // Handle specific error types
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = 'Validation failed';
  }

  if (err.name === 'UnauthorizedError' || err.name === 'JsonWebTokenError') {
    statusCode = 401;
    message = 'Invalid or expired token';
  }

  if (err.code === 'EBADCSRFTOKEN') {
    statusCode = 403;
    message = 'Invalid CSRF token';
  }

  // Supabase errors
  if (err.code === 'PGRST') {
    statusCode = 400;
    message = 'Database query error';
  }

  // Multer errors (file upload)
  if (err.name === 'MulterError') {
    statusCode = 400;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = `File too large. Maximum size is ${config.upload.maxFileSizeMB}MB`;
    } else {
      message = 'File upload error';
    }
  }

  // Don't leak error details in production
  const response = {
    message,
  };

  if (err.errors) {
    response.errors = err.errors;
  }

  if (config.isDevelopment && err.stack) {
    response.stack = err.stack;
  }

  return errorResponse(res, response.message, statusCode, response.errors);
};

/**
 * Handle 404 routes
 */
export const notFoundHandler = (req, res) => {
  // Don't log headers (may contain sensitive tokens)
  console.log(`❌ 404 Not Found: ${req.method} ${req.originalUrl}`);
  return errorResponse(res, `Route ${req.originalUrl} not found`, 404);
};

/**
 * Async handler wrapper to catch errors
 */
export const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
