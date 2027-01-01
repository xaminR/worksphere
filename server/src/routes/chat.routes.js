const express = require('express');
const db = require('../db');
const { authenticate, canAccessProject } = require('../middleware/auth');
const { upload } = require('../middleware/upload');
const { createNotification } = require('../utils/helpers');

const router = express.Router();
router.use(authenticate);

// List all accessible channels for the current user
router.get('/channels', async (req, res, next) => {
  try {
    const isClient = req.user.role_slug === 'client';
    const isAdminOrMgr = ['super_admin', 'manager'].includes(req.user.role_slug);

    let channels = [];
    if (isClient) {
      channels = await db.query(
        `SELECT cc.*, p.name AS project_name, p.project_code
         FROM chat_channels cc
         JOIN projects p ON p.id = cc.project_id
         WHERE p.client_id = ? AND p.client_visible = 1 AND p.deleted_at IS NULL AND cc.channel_type = 'client'
         ORDER BY p.created_at DESC`,
        [req.user.id]
      );
    } else if (isAdminOrMgr) {
      channels = await db.query(
        `SELECT cc.*, p.name AS project_name, p.project_code
         FROM chat_channels cc
         JOIN projects p ON p.id = cc.project_id
         WHERE p.deleted_at IS NULL
         ORDER BY p.created_at DESC, cc.channel_type ASC`
      );
    } else {
      channels = await db.query(
        `SELECT cc.*, p.name AS project_name, p.project_code
         FROM chat_channels cc
         JOIN projects p ON p.id = cc.project_id
         WHERE p.deleted_at IS NULL
           AND (p.manager_id = ? OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))
         ORDER BY p.created_at DESC, cc.channel_type ASC`,
        [req.user.id, req.user.id]
      );
    }

    // Calculate unread count per channel
    const enriched = await Promise.all(
      channels.map(async (ch) => {
        const msgs = await db.query('SELECT id, sender_id, read_by_json FROM chat_messages WHERE channel_id = ?', [ch.id]);
        let unread = 0;
        for (const m of msgs) {
          if (m.sender_id === req.user.id) continue;
          const readBy = m.read_by_json ? JSON.parse(m.read_by_json) : [];
          if (!readBy.includes(req.user.id)) unread++;
        }
        return { ...ch, unread_count: unread };
      })
    );

    res.json({ channels: enriched });
  } catch (err) {
    next(err);
  }
});

// Get channels for a specific project (BR-006: client never sees internal channel)
router.get('/projects/:projectId/channels', async (req, res, next) => {
  try {
    const projectId = Number(req.params.projectId);
    if (!(await canAccessProject(req.user, projectId))) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const isClient = req.user.role_slug === 'client';
    const channels = await db.query(
      `SELECT * FROM chat_channels WHERE project_id = ? ${isClient ? "AND channel_type = 'client'" : ''} ORDER BY channel_type ASC`,
      [projectId]
    );
    res.json({ channels });
  } catch (err) {
    next(err);
  }
});

// Get messages for a channel
router.get('/channels/:channelId/messages', async (req, res, next) => {
  try {
    const channelId = Number(req.params.channelId);
    const channel = await db.queryOne('SELECT * FROM chat_channels WHERE id = ?', [channelId]);
    if (!channel) return res.status(404).json({ error: 'Channel not found' });

    if (req.user.role_slug === 'client' && channel.channel_type === 'internal') {
      return res.status(403).json({ error: 'Clients cannot access internal team channels (BR-006)' });
    }
    if (!(await canAccessProject(req.user, channel.project_id))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const messages = await db.query(
      `SELECT cm.*, u.name AS sender_name, u.avatar_url AS sender_avatar, r.slug AS sender_role,
              rm.content AS reply_content, ru.name AS reply_sender_name
       FROM chat_messages cm
       JOIN users u ON u.id = cm.sender_id
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN chat_messages rm ON rm.id = cm.reply_to_id
       LEFT JOIN users ru ON ru.id = rm.sender_id
       WHERE cm.channel_id = ?
       ORDER BY cm.created_at ASC`,
      [channelId]
    );

    const attachments = await db.query(
      `SELECT ma.* FROM message_attachments ma
       JOIN chat_messages cm ON cm.id = ma.message_id
       WHERE cm.channel_id = ?`,
      [channelId]
    );

    const enriched = messages.map((m) => ({
      ...m,
      read_by: m.read_by_json ? JSON.parse(m.read_by_json) : [],
      attachments: attachments.filter((a) => a.message_id === m.id),
    }));

    res.json({ messages: enriched, channel });
  } catch (err) {
    next(err);
  }
});

// Send message (with optional file attachment) & broadcast via Socket.io
router.post('/channels/:channelId/messages', upload.single('attachment'), async (req, res, next) => {
  try {
    const channelId = Number(req.params.channelId);
    const channel = await db.queryOne('SELECT * FROM chat_channels WHERE id = ?', [channelId]);
    if (!channel) return res.status(404).json({ error: 'Channel not found' });

    if (req.user.role_slug === 'client' && channel.channel_type === 'internal') {
      return res.status(403).json({ error: 'Clients cannot post to internal channels (BR-006)' });
    }
    if (!(await canAccessProject(req.user, channel.project_id))) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const { content, reply_to_id } = req.body;
    if (!content && !req.file) {
      return res.status(400).json({ error: 'Message content or attachment required' });
    }

    const msgId = await db.transaction(async (tx) => {
      const mRes = await tx.execute(
        'INSERT INTO chat_messages (channel_id, sender_id, reply_to_id, content, read_by_json) VALUES (?, ?, ?, ?, ?)',
        [channelId, req.user.id, reply_to_id || null, content || (req.file ? `Sent file: ${req.file.originalname}` : ''), JSON.stringify([req.user.id])]
      );
      if (req.file) {
        await tx.execute(
          'INSERT INTO message_attachments (message_id, file_name, file_url, mime_type, file_size) VALUES (?, ?, ?, ?, ?)',
          [mRes.insertId, req.file.originalname, `/uploads/${req.file.filename}`, req.file.mimetype, req.file.size]
        );
      }
      return mRes.insertId;
    });

    const created = await db.queryOne(
      `SELECT cm.*, u.name AS sender_name, u.avatar_url AS sender_avatar, r.slug AS sender_role
       FROM chat_messages cm
       JOIN users u ON u.id = cm.sender_id
       JOIN roles r ON r.id = u.role_id
       WHERE cm.id = ?`,
      [msgId]
    );
    const attachments = await db.query('SELECT * FROM message_attachments WHERE message_id = ?', [msgId]);
    const payload = { ...created, read_by: [req.user.id], attachments };

    // Emit real-time Socket.io event
    const io = req.app.get('io');
    if (io) {
      io.to(`channel:${channelId}`).emit('chat:message', payload);
    }

    // Notify project members
    const members = await db.query('SELECT user_id FROM project_members WHERE project_id = ? AND user_id != ?', [channel.project_id, req.user.id]);
    for (const m of members) {
      await createNotification({
        userId: m.user_id,
        type: 'chat_message',
        title: `New message in ${channel.name}`,
        message: `${req.user.name}: ${(content || 'Attachment').slice(0, 80)}`,
        link: `/chat`,
      });
    }

    res.status(201).json({ message: payload });
  } catch (err) {
    next(err);
  }
});

// Mark message as read
router.patch('/messages/:id/read', async (req, res, next) => {
  try {
    const msgId = Number(req.params.id);
    const msg = await db.queryOne('SELECT id, read_by_json FROM chat_messages WHERE id = ?', [msgId]);
    if (!msg) return res.status(404).json({ error: 'Message not found' });

    const readBy = msg.read_by_json ? JSON.parse(msg.read_by_json) : [];
    if (!readBy.includes(req.user.id)) {
      readBy.push(req.user.id);
      await db.execute('UPDATE chat_messages SET read_by_json = ? WHERE id = ?', [JSON.stringify(readBy), msgId]);
    }
    res.json({ read_by: readBy });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
