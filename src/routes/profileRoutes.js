import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/database.js';
import { authenticate } from '../middlewares/auth.js';
import { createLoginToken } from '../utils/loginToken.js';
import { findAccountById, savePassword, saveDetails } from '../utils/accounts.js';

const router = express.Router();

// Get user profile
router.get('/', authenticate, async (req, res) => {
  try {
    const account = await findAccountById(req.user.id);

    if (!account) {
      return res.status(404).json({
        success: false,
        message: 'Profile not found'
      });
    }

    const { password_hash, ...profile } = account;
    res.json({
      success: true,
      profile
    });
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch profile'
    });
  }
});

// Update user profile
router.put('/', authenticate, async (req, res) => {
  try {
    const { full_name, phone } = req.body;

    // Validate input
    if (!full_name || full_name.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Full name is required'
      });
    }

    const profile = await saveDetails(req.user, { fullName: full_name.trim(), phone: phone || null });

    if (!profile) {
      return res.status(404).json({
        success: false,
        message: 'Profile not found'
      });
    }

    res.json({
      success: true,
      message: 'Profile updated successfully',
      profile
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update profile'
    });
  }
});

// Change password
router.post('/change-password', authenticate, async (req, res) => {
  try {
    const { current_password, new_password } = req.body;

    // Validate input
    if (!current_password || !new_password) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required'
      });
    }

    if (new_password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long'
      });
    }

    // Get current password hash
    const account = await findAccountById(req.user.id);

    if (!account) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Verify current password
    const isValidPassword = await bcrypt.compare(
      current_password,
      account.password_hash
    );

    if (!isValidPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password is incorrect'
      });
    }

    // Hash new password
    const saltRounds = 10;
    const newPasswordHash = await bcrypt.hash(new_password, saltRounds);

    // Update password
    await savePassword(req.user, newPasswordHash);

    res.json({
      success: true,
      message: 'Password changed successfully',
      // Older logins stop working, so this device gets a new one
      token: createLoginToken(req.user, newPasswordHash)
    });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to change password'
    });
  }
});

// Get user statistics (for dashboard)
router.get('/stats', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;
    
    // Get order statistics
    const statsQuery = `
      SELECT 
        COUNT(*) FILTER (WHERE status IN ('pending', 'confirmed', 'paid'))::integer as pending_orders,
        COUNT(*) FILTER (WHERE status = 'shipped')::integer as shipped_orders,
        COUNT(*) FILTER (WHERE status = 'delivered')::integer as delivered_orders,
        COUNT(*)::integer as total_orders,
        COALESCE(SUM(total_amount::numeric) FILTER (WHERE payment_status = 'completed' AND status != 'cancelled'), 0)::numeric as total_spent
      FROM orders
      WHERE user_id = $1
    `;
    const statsResult = await query(statsQuery, [userId]);
    
    // Get address count
    const addressQuery = 'SELECT COUNT(*)::integer as address_count FROM addresses WHERE user_id = $1';
    const addressResult = await query(addressQuery, [userId]);

    // Get wishlist count
    const wishlistQuery = `
      SELECT COUNT(*)::integer as wishlist_count
      FROM wishlist_items wi
      JOIN wishlists w ON wi.wishlist_id = w.id
      WHERE w.user_id = $1
    `;
    const wishlistResult = await query(wishlistQuery, [userId]);

    const stats = statsResult.rows[0];
    
    const responseData = {
      success: true,
      stats: {
        total_orders: parseInt(stats.total_orders) || 0,
        pending_orders: parseInt(stats.pending_orders) || 0,
        shipped_orders: parseInt(stats.shipped_orders) || 0,
        delivered_orders: parseInt(stats.delivered_orders) || 0,
        total_spent: parseFloat(stats.total_spent) || 0,
        address_count: parseInt(addressResult.rows[0].address_count) || 0,
        wishlist_count: wishlistResult.rows[0].wishlist_count || 0
      }
    };
    
    res.json(responseData);
  } catch (error) {
    console.error('Get stats error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch statistics'
    });
  }
});

export default router;
