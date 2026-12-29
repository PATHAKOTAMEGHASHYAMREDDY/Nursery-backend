import pkg from 'pg';
const { Pool } = pkg;
import { config } from './env.js';

// Create PostgreSQL connection pool
// Optimized for Neon Free tier limits
export const pool = new Pool({
  connectionString: config.database.url,
  ssl: {
    rejectUnauthorized: false, // Neon uses SSL
  },
  max: 5, // Reduced for Neon Free tier (default limit is 5-10 concurrent connections)
  min: 1, // Keep at least 1 connection alive
  idleTimeoutMillis: 10000, // Close idle connections faster (10 seconds)
  connectionTimeoutMillis: 10000, // 10 seconds timeout
  allowExitOnIdle: true, // Allow pool to close when no connections
});

// Test connection
pool.on('connect', () => {
  console.log('✅ Database connected');
});

pool.on('error', (err) => {
  console.error('❌ Unexpected database error:', err);
  // Don't exit on connection errors, let the app handle retries
  if (err.code !== 'ECONNREFUSED' && err.code !== 'ETIMEDOUT') {
    console.error('Critical database error, may need restart');
  }
});

/**
 * Query helper function
 */
export const query = async (text, params) => {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;
    // Query logging removed for cleaner terminal output
    return result;
  } catch (error) {
    console.error('Database query error:', error);
    throw error;
  }
};

/**
 * Transaction helper
 */
export const transaction = async (callback) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

export default pool;

/**
 * Get pool statistics for monitoring
 */
export const getPoolStats = () => {
  return {
    totalCount: pool.totalCount,
    idleCount: pool.idleCount,
    waitingCount: pool.waitingCount,
  };
};

/**
 * Graceful shutdown
 */
export const closePool = async () => {
  try {
    await pool.end();
    console.log('✅ Database pool closed gracefully');
  } catch (error) {
    console.error('❌ Error closing database pool:', error);
  }
};

// Pool stats logging removed for cleaner terminal output
