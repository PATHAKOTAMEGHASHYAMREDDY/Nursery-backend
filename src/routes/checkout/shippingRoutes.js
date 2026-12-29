import express from 'express';
import pool from '../../config/database.js';

const router = express.Router();

// Get shipping rate based on state only
router.post('/shipping-rate', async (req, res) => {
  try {
    const { state_name } = req.body;

    if (!state_name) {
      return res.status(400).json({ 
        success: false, 
        message: 'State is required' 
      });
    }

    // State-only lookup
    const stateResult = await pool.query(
      `SELECT shipping_rate, zone_name 
       FROM shipping_zones 
       WHERE LOWER(zone_name) = LOWER($1) AND zone_type = 'state' 
       LIMIT 1`,
      [state_name]
    );

    if (stateResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Shipping not available for this state'
      });
    }

    const shippingRate = parseFloat(stateResult.rows[0].shipping_rate);

    res.json({
      success: true,
      data: {
        shipping_rate: shippingRate,
        state: stateResult.rows[0].zone_name
      }
    });

  } catch (error) {
    console.error('Error fetching shipping rate:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to fetch shipping rate',
    });
  }
});

// Get available shipping states
router.get('/available-states', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT DISTINCT zone_name as state_name 
       FROM shipping_zones 
       WHERE zone_type = 'state'
       ORDER BY zone_name`
    );

    res.json({
      success: true,
      data: result.rows.map(row => row.state_name)
    });

  } catch (error) {
    console.error('Error fetching available states:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Failed to fetch available states',
    });
  }
});

export default router;
