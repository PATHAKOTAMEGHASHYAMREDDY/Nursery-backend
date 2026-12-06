import express from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../config/database.js';
import { authenticate } from '../middlewares/auth.js';

const router = express.Router();

// Get user profile
router.get('/', authenticate, async (req, res) => {
  try {
    const userId = req.user.id;

    const profileQuery = `
      SELECT 
        id,
        email,
        full_name,
        phone,
        role,
        created_at,
        updated_at
      FROM profiles
      WHERE id = $1
    `;
    const result = await query(profileQuery, [userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Profile not found'
      });
    }

    res.json({
      success: true,
      profile: result.rows[0]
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
    const userId = req.user.id;
    const { full_name, phone } = req.body;

    // Validate input
    if (!full_name || full_name.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Full name is required'
      });
    }

    const updateQuery = `
      UPDATE profiles
      SET 
        full_name = $1,
        phone = $2,
        updated_at = NOW()
      WHERE id = $3
      RETURNING 
        id,
        email,
        full_name,
        phone,
        role,
        created_at,
        updated_at
    `;
    const result = await query(updateQuery, [full_name.trim(), phone || null, userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Profile not found'
      });
    }

    res.json({
      success: true,
      message: 'Profile updated successfully',
      profile: result.rows[0]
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
    const userId = req.user.id;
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
    const userQuery = 'SELECT password_hash FROM profiles WHERE id = $1';
    const userResult = await query(userQuery, [userId]);

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    // Verify current password
    const isValidPassword = await bcrypt.compare(
      current_password,
      userResult.rows[0].password_hash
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
    const updateQuery = `
      UPDATE profiles
      SET 
        password_hash = $1,
        updated_at = NOW()
      WHERE id = $2
    `;
    await query(updateQuery, [newPasswordHash, userId]);

    res.json({
      success: true,
      message: 'Password changed successfully'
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
    
    console.log('Getting stats for user:', userId);

    // Get order statistics
    const statsQuery = `
      SELECT 
        COUNT(*) FILTER (WHERE status IN ('pending', 'confirmed', 'paid'))::integer as pending_orders,
        COUNT(*) FILTER (WHERE status = 'shipped')::integer as shipped_orders,
        COUNT(*) FILTER (WHERE status = 'delivered')::integer as delivered_orders,
        COUNT(*)::integer as total_orders,
        COALESCE(SUM(total_amount::numeric) FILTER (WHERE status IN ('paid', 'shipped', 'delivered')), 0)::numeric as total_spent
      FROM orders
      WHERE user_id = $1
    `;
    const statsResult = await query(statsQuery, [userId]);
    
    // Get address count
    const addressQuery = 'SELECT COUNT(*)::integer as address_count FROM addresses WHERE user_id = $1';
    const addressResult = await query(addressQuery, [userId]);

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
        wishlist_count: 0 // Wishlist feature not implemented yet
      }
    };
    
    console.log('Sending response:', responseData);
    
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
