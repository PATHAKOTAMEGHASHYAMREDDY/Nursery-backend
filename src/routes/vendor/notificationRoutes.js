import express from 'express';
import { query } from '../../config/database.js';

const router = express.Router();

/**
 * Get all notifications for vendor
 * GET /api/v1/vendor/notifications
 */
router.get('/', async (req, res) => {
  try {
    const vendorId = req.user.id;

    const notificationsQuery = `
      SELECT *
      FROM vendor_notifications
      WHERE vendor_id = $1
      ORDER BY created_at DESC
      LIMIT 50
    `;

    const result = await query(notificationsQuery, [vendorId]);

    const unreadCount = result.rows.filter(n => !n.is_read).length;

    res.json({
      success: true,
      notifications: result.rows,
      unread_count: unreadCount
    });
  } catch (error) {
    console.error('Get notifications error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch notifications'
    });
  }
});

/**
 * Mark notification as read
 * PUT /api/v1/vendor/notifications/:id/read
 */
router.put('/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    const vendorId = req.user.id;

    const updateQuery = `
      UPDATE vendor_notifications
      SET is_read = true, updated_at = NOW()
      WHERE id = $1 AND vendor_id = $2
      RETURNING *
    `;

    const result = await query(updateQuery, [id, vendorId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found'
      });
    }

    res.json({
      success: true,
      notification: result.rows[0]
    });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to mark notification as read'
    });
  }
});

/**
 * Mark all notifications as read
 * PUT /api/v1/vendor/notifications/read-all
 */
router.put('/read-all', async (req, res) => {
  try {
    const vendorId = req.user.id;

    const updateQuery = `
      UPDATE vendor_notifications
      SET is_read = true, updated_at = NOW()
      WHERE vendor_id = $1 AND is_read = false
      RETURNING id
    `;

    const result = await query(updateQuery, [vendorId]);

    res.json({
      success: true,
      message: `${result.rows.length} notifications marked as read`
    });
  } catch (error) {
    console.error('Mark all read error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to mark all notifications as read'
    });
  }
});

/**
 * Delete notification
 * DELETE /api/v1/vendor/notifications/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const vendorId = req.user.id;

    const deleteQuery = `
      DELETE FROM vendor_notifications
      WHERE id = $1 AND vendor_id = $2
      RETURNING id
    `;

    const result = await query(deleteQuery, [id, vendorId]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found'
      });
    }

    res.json({
      success: true,
      message: 'Notification deleted successfully'
    });
  } catch (error) {
    console.error('Delete notification error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete notification'
    });
  }
});

export default router;
