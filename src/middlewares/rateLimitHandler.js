/**
 * Middleware to handle rate limit errors from Neon database
 * Neon Free tier has limits on concurrent connections and queries per second
 */

export const handleDatabaseRateLimit = (error, req, res, next) => {
  // Check if it's a Neon rate limit error
  if (error.code === '53300' || // too_many_connections
      error.code === '53400' || // configuration_limit_exceeded
      error.message?.includes('rate limit') ||
      error.message?.includes('too many connections')) {
    
    console.warn('⚠️ Database rate limit hit:', {
      path: req.path,
      method: req.method,
      error: error.message,
    });

    return res.status(429).json({
      success: false,
      message: 'Service temporarily busy. Please try again in a moment.',
      error: 'RATE_LIMIT_EXCEEDED',
      retryAfter: 2, // Suggest retry after 2 seconds
    });
  }

  // Pass other errors to next error handler
  next(error);
};

/**
 * Async wrapper with retry logic for database operations
 */
export const withRetry = async (operation, maxRetries = 2, delayMs = 1000) => {
  let lastError;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      
      // Only retry on rate limit or connection errors
      const shouldRetry = 
        error.code === '53300' ||
        error.code === '53400' ||
        error.code === 'ECONNREFUSED' ||
        error.code === 'ETIMEDOUT';
      
      if (shouldRetry && attempt < maxRetries) {
        console.log(`🔄 Retrying database operation (attempt ${attempt + 1}/${maxRetries})...`);
        await new Promise(resolve => setTimeout(resolve, delayMs * (attempt + 1)));
        continue;
      }
      
      throw error;
    }
  }
  
  throw lastError;
};
