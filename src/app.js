import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { config } from './config/env.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { apiLimiter } from './middlewares/rateLimit.js';
import routes from './routes/index.js';

const app = express();

// Behind a hosting proxy the real visitor IP is in a header. Needed for rate limits.
app.set('trust proxy', config.trustProxy);

// Security middleware
app.use(helmet());

// CORS configuration - Using environment variables
const allowedOrigins = config.frontendUrl.includes(',') 
  ? config.frontendUrl.split(',').map(url => url.trim())
  : [config.frontendUrl, 'http://localhost:5173'];

const corsOptions = {
  origin: allowedOrigins,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

app.use(cors(corsOptions));

// Handle preflight requests with same origin restrictions (security fix)
app.options('*', cors(corsOptions));

// Body parser middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Apply rate limiting to all API routes
app.use('/api/', apiLimiter);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'Server is running',
    timestamp: new Date().toISOString(),
    environment: config.nodeEnv,
  });
});

// Root endpoint (for Render health checks)
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: '🌿 Nursery Backend API',
    version: config.apiVersion,
    endpoints: {
      health: '/health',
      api: `/api/${config.apiVersion}`,
      docs: 'API documentation not available',
    },
  });
});

// API routes
app.use(`/api/${config.apiVersion}`, routes);

// Log registered routes in development
if (config.nodeEnv === 'development') {
  console.log('\n📋 Registered API Routes:');
  console.log(`   Base: /api/${config.apiVersion}`);
  console.log('   Auth routes should be at: /api/v1/auth/*');
}

// 404 handler
app.use(notFoundHandler);

// Global error handler
app.use(errorHandler);

export default app;
