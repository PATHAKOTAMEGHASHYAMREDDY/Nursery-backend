import { config } from '../config/env.js';
import { errorResponse } from '../utils/responses.js';

/**
 * Global error handling middleware
 */
export const errorHandler = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  // Only messages written for people go to the browser. Database and other
  // technical errors stay in the server log.
  let message = 'Something went wrong. Please try again.';
  if (err.isOperational) {
    message = err.message;
  } else if (err.type === 'entity.too.large') {
    message = 'The request is too large';
  } else if (statusCode < 500) {
    message = 'Invalid request';
  }

  // Log every server error, and all errors in development
  if (statusCode >= 500 || config.isDevelopment) {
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

  // Multer errors (file upload)
  if (err.name === 'MulterError') {
    statusCode = 400;
    if (err.code === 'LIMIT_FILE_SIZE') {
      message = `File too large. Maximum size is ${config.upload.maxFileSizeMB}MB`;
    } else {
      message = 'File upload error';
    }
  }

  return errorResponse(res, message, statusCode, err.isOperational ? err.errors : null);
};

/**
 * Handle 404 routes
 */
export const notFoundHandler = (req, res) => {
  // Don't log headers (may contain sensitive tokens)
  console.log(`❌ 404 Not Found: ${req.method} ${req.originalUrl}`);
  return errorResponse(res, 'Not found', 404);
};

/**
 * Async handler wrapper to catch errors
 */
export const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};
