import express from 'express';
import { query } from '../config/database.js';
import { withRetry } from '../middlewares/rateLimitHandler.js';

const router = express.Router();

// Simple in-memory cache for states (they rarely change)
let statesCache = null;
let cacheTimestamp = null;
const CACHE_DURATION = 1000 * 60 * 60; // 1 hour

/**
 * Get all states (public)
 * GET /api/v1/states
 */
router.get('/', async (req, res) => {
  try {
    // Check cache first
    const now = Date.now();
    if (statesCache && cacheTimestamp && (now - cacheTimestamp < CACHE_DURATION)) {
      return res.json({
        success: true,
        states: statesCache,
        cached: true
      });
    }

    const stateQuery = `
      SELECT 
        id,
        name,
        code,
        is_active
      FROM states
      WHERE is_active = true
      ORDER BY name ASC
    `;

    // Use retry logic for database query
    const result = await withRetry(() => query(stateQuery));

    // Update cache
    statesCache = result.rows;
    cacheTimestamp = now;

    res.json({
      success: true,
      states: result.rows
    });
  } catch (error) {
    console.error('Get states error:', error);
    
    // If we have cached data, return it even if expired
    if (statesCache) {
      console.log('⚠️ Returning stale cache due to error');
      return res.json({
        success: true,
        states: statesCache,
        cached: true,
        stale: true
      });
    }
    
    // Handle rate limit errors specifically
    if (error.code === '53300' || error.code === '53400') {
      return res.status(429).json({
        success: false,
        message: 'Service temporarily busy. Please try again in a moment.',
        retryAfter: 2
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Failed to fetch states'
    });
  }
});

export default router;
