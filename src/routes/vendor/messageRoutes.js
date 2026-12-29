import express from 'express';
import { query } from '../../config/database.js';
import { parsePaging } from '../../utils/listParams.js';

const router = express.Router();

const COLUMNS = 'id, name, email, phone, subject, message, is_resolved, resolved_at, created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.param('id', (req, res, next, id) =>
  UUID.test(id) ? next() : res.status(404).json({ success: false, message: 'Message not found' })
);

/**
 * Contact form messages, newest first
 * GET /api/v1/vendor/messages?status=open|done&search=&page=&limit=
 */
router.get('/', async (req, res) => {
  try {
    const { status, search } = req.query;
    const { page, limit, offset } = parsePaging(req.query);

    let where = 'WHERE 1=1';
    const params = [];
    if (status === 'open') where += ' AND is_resolved IS NOT TRUE';
    if (status === 'done') where += ' AND is_resolved = true';
    if (search) {
      params.push(`%${search}%`);
      where += ` AND (name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1 OR subject ILIKE $1 OR message ILIKE $1)`;
    }

    const [messages, count, stats] = await Promise.all([
      query(
        `SELECT ${COLUMNS} FROM contact_messages ${where}
         ORDER BY created_at DESC, id
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      query(`SELECT COUNT(*)::int AS total FROM contact_messages ${where}`, params),
      query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE is_resolved IS NOT TRUE)::int AS open
         FROM contact_messages`
      ),
    ]);

    const { total } = count.rows[0];
    res.json({
      success: true,
      messages: messages.rows,
      stats: stats.rows[0],
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch messages' });
  }
});

/**
 * Mark a message as done, or open it again
 * PUT /api/v1/vendor/messages/:id  { is_resolved: true | false }
 */
router.put('/:id', async (req, res) => {
  try {
    const { is_resolved } = req.body;
    if (typeof is_resolved !== 'boolean') {
      return res.status(400).json({ success: false, message: 'is_resolved must be true or false' });
    }

    const result = await query(
      `UPDATE contact_messages
       SET is_resolved = $1, resolved_at = CASE WHEN $1 THEN NOW() END
       WHERE id = $2
       RETURNING ${COLUMNS}`,
      [is_resolved, req.params.id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }
    res.json({ success: true, contact_message: result.rows[0] });
  } catch (error) {
    console.error('Update message error:', error);
    res.status(500).json({ success: false, message: 'Failed to update message' });
  }
});

/**
 * Delete a message
 * DELETE /api/v1/vendor/messages/:id
 */
router.delete('/:id', async (req, res) => {
  try {
    const result = await query('DELETE FROM contact_messages WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Message not found' });
    }
    res.json({ success: true, message: 'Message deleted successfully' });
  } catch (error) {
    console.error('Delete message error:', error);
    res.status(500).json({ success: false, message: 'Failed to delete message' });
  }
});

export default router;
