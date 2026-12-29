import express from 'express';
import { pool } from '../config/database.js';
import { contactLimiter } from '../middlewares/rateLimit.js';
import { notifyVendors } from '../utils/notifications.js';

const router = express.Router();

/**
 * Contact form
 * POST /api/v1/contact
 */
router.post('/', contactLimiter, async (req, res) => {
  const text = (value, max) => String(value ?? '').trim().slice(0, max);
  const name = text(req.body.name, 255);
  const email = text(req.body.email, 255);
  const phone = text(req.body.phone, 20);
  const subject = text(req.body.subject, 255);
  const message = text(req.body.message, 5000);

  if (!name || !email || !subject || !message) {
    return res.status(400).json({ success: false, message: 'Name, email, subject and message are required' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ success: false, message: 'Please enter a valid email address' });
  }

  // The message counts as received if it is saved or if a vendor is notified
  let received = false;

  try {
    await pool.query(
      `INSERT INTO contact_messages (name, email, phone, subject, message)
       VALUES ($1, $2, $3, $4, $5)`,
      [name, email, phone || null, subject, message]
    );
    received = true;
  } catch (error) {
    console.error('Save contact message error:', error.message);
  }

  try {
    const contact = [name, email, phone].filter(Boolean).join(', ');
    const notified = await notifyVendors(
      'contact_message',
      'New Contact Message',
      `${subject}\n${message}\n\nFrom: ${contact}`,
      '/vendor/messages'
    );
    received = received || notified > 0;
  } catch (error) {
    console.error('Contact notification error:', error.message);
  }

  if (!received) {
    return res.status(500).json({
      success: false,
      message: 'Your message could not be sent. Please try again or call us.',
    });
  }
  res.status(201).json({ success: true, message: "Thank you for contacting us! We'll get back to you soon." });
});

export default router;
