import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';

/**
 * General API rate limiter - Configured for 50-100 concurrent users
 * Each user can make ~50-100 requests per session without issues
 */
export const apiLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs, // 15 minutes (from config)
  max: config.rateLimit.maxRequests, // From config (now set to 5000 for high traffic)
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again later',
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Skip rate limiting for static assets and health checks
  skip: (req) => {
    return req.path === '/health' || req.path === '/' || req.path.startsWith('/static');
  },
});

/**
 * Strict rate limiter for auth routes
 * Prevents brute force attacks on login
 */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 20, // Increased to 20 for multiple users per IP
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: 'Too many login attempts, please try again after 15 minutes',
  },
});

/**
 * Rate limiter for order tracking (prevent abuse)
 */
export const trackingLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 20, // Increased for multiple users checking orders
  message: {
    success: false,
    message: 'Too many tracking requests, please try again in a minute',
  },
});

/**
 * Rate limiter for password reset
 */
export const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 10, // Increased for shared IPs
  message: {
    success: false,
    message: 'Too many password reset attempts, please try again later',
  },
});

/**
 * Rate limiter for contact form
 */
export const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 20, // Increased for multiple users
  message: {
    success: false,
    message: 'Too many messages sent, please try again later',
  },
});
