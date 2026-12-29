import express from 'express';
import { authenticate } from '../middlewares/auth.js';
import { customersOnly } from '../middlewares/requireRole.js';
import pool from '../config/database.js';

const router = express.Router();

/**
 * @route   GET /api/v1/addresses
 * @desc    Get all addresses for user
 * @access  Private
 */
router.get('/', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC',
      [req.user.id]
    );

    // Map pin_code to postal_code for frontend compatibility
    const addresses = result.rows.map(addr => ({
      ...addr,
      postal_code: addr.pin_code
    }));

    res.json({
      success: true,
      data: addresses,
    });
  } catch (error) {
    console.error('Error fetching addresses:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch addresses',
    });
  }
});

/**
 * @route   GET /api/v1/addresses/:id
 * @desc    Get single address
 * @access  Private
 */
router.get('/:id', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM addresses WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Address not found',
      });
    }

    // Map pin_code to postal_code for frontend compatibility
    const address = {
      ...result.rows[0],
      postal_code: result.rows[0].pin_code
    };

    res.json({
      success: true,
      data: address,
    });
  } catch (error) {
    console.error('Error fetching address:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch address',
    });
  }
});

/**
 * @route   POST /api/v1/addresses
 * @desc    Create new address
 * @access  Private
 */
router.post('/', authenticate, customersOnly, async (req, res) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const {
      full_name,
      phone,
      address_line1,
      address_line2,
      city,
      state,
      postal_code,
      is_default,
    } = req.body;

    // Map postal_code to pin_code for database
    const pin_code = postal_code;

    // If setting as default, unset other defaults
    if (is_default) {
      await client.query(
        'UPDATE addresses SET is_default = false WHERE user_id = $1',
        [req.user.id]
      );
    }

    const result = await client.query(
      `INSERT INTO addresses (
        user_id, full_name, phone, address_line1, address_line2,
        city, state, pin_code, is_default
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        req.user.id,
        full_name,
        phone,
        address_line1,
        address_line2 || null,
        city,
        state,
        pin_code,
        is_default || false,
      ]
    );

    await client.query('COMMIT');

    // Map pin_code to postal_code for frontend compatibility
    const address = {
      ...result.rows[0],
      postal_code: result.rows[0].pin_code
    };

    res.status(201).json({
      success: true,
      message: 'Address created successfully',
      data: address,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error creating address:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create address',
    });
  } finally {
    client.release();
  }
});

/**
 * @route   PUT /api/v1/addresses/:id
 * @desc    Update address
 * @access  Private
 */
router.put('/:id', authenticate, async (req, res) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const {
      full_name,
      phone,
      address_line1,
      address_line2,
      city,
      state,
      postal_code,
      is_default,
    } = req.body;

    // Map postal_code to pin_code for database
    const pin_code = postal_code;

    // Check if address exists
    const checkResult = await client.query(
      'SELECT * FROM addresses WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );

    if (checkResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Address not found',
      });
    }

    // If setting as default, unset other defaults
    if (is_default) {
      await client.query(
        'UPDATE addresses SET is_default = false WHERE user_id = $1',
        [req.user.id]
      );
    }

    const result = await client.query(
      `UPDATE addresses SET
        full_name = $1,
        phone = $2,
        address_line1 = $3,
        address_line2 = $4,
        city = $5,
        state = $6,
        pin_code = $7,
        is_default = $8,
        updated_at = NOW()
      WHERE id = $9 AND user_id = $10
      RETURNING *`,
      [
        full_name,
        phone,
        address_line1,
        address_line2 || null,
        city,
        state,
        pin_code,
        is_default || false,
        req.params.id,
        req.user.id,
      ]
    );

    await client.query('COMMIT');

    // Map pin_code to postal_code for frontend compatibility
    const address = {
      ...result.rows[0],
      postal_code: result.rows[0].pin_code
    };

    res.json({
      success: true,
      message: 'Address updated successfully',
      data: address,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error updating address:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update address',
    });
  } finally {
    client.release();
  }
});

/**
 * @route   DELETE /api/v1/addresses/:id
 * @desc    Delete address
 * @access  Private
 */
router.delete('/:id', authenticate, async (req, res) => {
  try {
    const result = await pool.query(
      'DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING *',
      [req.params.id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Address not found',
      });
    }

    res.json({
      success: true,
      message: 'Address deleted successfully',
    });
  } catch (error) {
    console.error('Error deleting address:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete address',
    });
  }
});

/**
 * @route   PATCH /api/v1/addresses/:id/default
 * @desc    Set address as default
 * @access  Private
 */
router.patch('/:id/default', authenticate, async (req, res) => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Check if address exists
    const checkResult = await client.query(
      'SELECT * FROM addresses WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );

    if (checkResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Address not found',
      });
    }

    // Unset other defaults
    await client.query(
      'UPDATE addresses SET is_default = false WHERE user_id = $1',
      [req.user.id]
    );

    // Set this as default
    const result = await client.query(
      'UPDATE addresses SET is_default = true WHERE id = $1 AND user_id = $2 RETURNING *',
      [req.params.id, req.user.id]
    );

    await client.query('COMMIT');

    // Map pin_code to postal_code for frontend compatibility
    const address = {
      ...result.rows[0],
      postal_code: result.rows[0].pin_code
    };

    res.json({
      success: true,
      message: 'Default address updated',
      data: address,
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error setting default address:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to set default address',
    });
  } finally {
    client.release();
  }
});

export default router;
