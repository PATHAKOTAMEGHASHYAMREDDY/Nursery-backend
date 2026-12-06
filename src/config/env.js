import dotenv from 'dotenv';
import { resolve } from 'path';

// Load single .env file (all variables in one place)
dotenv.config({ path: resolve(process.cwd(), '.env') });

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '5000', 10),
  apiVersion: process.env.API_VERSION || 'v1',
  
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  
  // Neon PostgreSQL
  database: {
    url: process.env.DATABASE_URL,
    urlUnpooled: process.env.DATABASE_URL_UNPOOLED,
  },
  
  // Neon Auth
  neonAuth: {
    baseUrl: process.env.NEON_AUTH_BASE_URL,
    jwksUrl: process.env.NEON_AUTH_JWKS_URL,
  },
  
  // Neon Object Storage (S3-compatible)
  storage: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    region: process.env.AWS_REGION || 'ap-southeast-1',
    bucket: process.env.STORAGE_BUCKET || 'nursery-images',
    forcePathStyle: true, // Required for S3-compatible services
  },
  
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID,
    keySecret: process.env.RAZORPAY_KEY_SECRET,
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET,
  },
  
  jwt: {
    secret: process.env.JWT_SECRET || 'fallback-secret-change-in-production',
  },
  
  rateLimit: {
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
    maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100', 10),
  },
  
  upload: {
    maxFileSizeMB: parseInt(process.env.MAX_FILE_SIZE_MB || '5', 10),
    allowedImageTypes: (process.env.ALLOWED_IMAGE_TYPES || 'image/jpeg,image/png,image/webp').split(','),
  },
  
  isDevelopment: process.env.NODE_ENV === 'development',
  isProduction: process.env.NODE_ENV === 'production',
};

// Validate required environment variables
const requiredEnvVars = [
  'DATABASE_URL',
  'NEON_AUTH_BASE_URL',
  'AWS_ACCESS_KEY_ID',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_ENDPOINT_URL_S3',
  'RAZORPAY_KEY_ID',
  'RAZORPAY_KEY_SECRET',
];

if (config.isProduction) {
  requiredEnvVars.push('JWT_SECRET'); // Require JWT_SECRET in production
  
  const missing = requiredEnvVars.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }
}
