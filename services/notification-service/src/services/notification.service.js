import { NotFoundError } from '@lifesure/common';
import { Notification } from '../models/index.js';
import { renderNotification } from '../templates/index.js';
import { emailHtml } from '../lib/mailer.js';

export function serializeNotification(n) {
  return {
    id: String(n._id),
    userId: n.userId,
    eventType: n.eventType,
    templateCode: n.templateCode,
    channel: n.channel,
    to: n.to,
    subject: n.subject,
    body: n.body,
    link: n.link,
    status: n.status,
    error: n.error,
    read: n.read,
    createdAt: n.createdAt,
  };
}

/** Inserts a record; a duplicate {eventId, channel} means it was already handled (idempotent). */
async function record(doc) {
  try {
    return await Notification.create(doc);
  } catch (err) {
    if (err.code === 11000) return null;
    throw err;
  }
}

export function createNotificationService({ mailer, config, logger }) {
  /**
   * Event -> IN_APP (always), EMAIL (if the recipient has an email), SMS (mock, selected events).
   * Email/SMS failures are recorded as FAILED and never block the in-app notification.
   */
  async function handleEvent(event) {
    const recipient = event.recipient;
    const rendered = renderNotification(event);
    if (!rendered || !recipient?.userId) {
      logger.debug({ eventType: event.eventType }, 'no template or recipient, skipping');
      return [];
    }
    const base = {
      userId: recipient.userId,
      eventId: event.eventId,
      eventType: event.eventType,
      templateCode: rendered.templateCode,
      subject: rendered.subject,
      body: rendered.body,
      link: rendered.link,
    };
    const results = [];

    results.push(await record({ ...base, channel: 'IN_APP', to: recipient.userId, status: 'SENT', sentAt: new Date() }));

    // A redelivered event must not e-mail the customer twice
    if (recipient.email && !(await Notification.exists({ eventId: event.eventId, channel: 'EMAIL' }))) {
      const url = `${config.FRONTEND_URL.replace(/\/$/, '')}${rendered.link}`;
      let status = 'SENT';
      let error;
      try {
        await mailer.send({
          to: recipient.name ? `"${recipient.name.replaceAll('"', '')}" <${recipient.email}>` : recipient.email,
          subject: rendered.subject,
          text: `${recipient.name ? `Hi ${recipient.name},\n\n` : ''}${rendered.body}\n\n${url}`,
          html: emailHtml({ name: recipient.name, subject: rendered.subject, body: rendered.body, url }),
        });
      } catch (err) {
        status = 'FAILED';
        error = err.message;
        logger.error({ err: err.message, eventType: event.eventType }, 'email failed');
      }
      results.push(
        await record({ ...base, channel: 'EMAIL', to: recipient.email, status, error, sentAt: status === 'SENT' ? new Date() : undefined }),
      );
    }

    if (rendered.sms) {
      // Mock SMS: logged, not sent
      const status = recipient.phone ? 'SENT' : 'SKIPPED';
      if (status === 'SENT') logger.info({ to: recipient.phone, eventType: event.eventType }, `[mock SMS] ${rendered.subject}`);
      results.push(
        await record({
          ...base,
          channel: 'SMS',
          to: recipient.phone,
          status,
          error: status === 'SKIPPED' ? 'No phone number' : undefined,
          sentAt: status === 'SENT' ? new Date() : undefined,
        }),
      );
    }
    return results.filter(Boolean);
  }

  async function listMine(userId, { unread, page, limit }) {
    const filter = { userId, channel: 'IN_APP', ...(unread && { read: false }) };
    const [rows, total] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Notification.countDocuments(filter),
    ]);
    return { data: rows.map(serializeNotification), meta: { page, limit, total } };
  }

  const unreadCount = (userId) => Notification.countDocuments({ userId, channel: 'IN_APP', read: false });

  async function markRead(id, userId) {
    const n = await Notification.findOneAndUpdate(
      { _id: id, userId, channel: 'IN_APP' },
      { $set: { read: true } },
      { new: true },
    ).lean();
    if (!n) throw new NotFoundError('Notification not found');
    return serializeNotification(n);
  }

  async function markAllRead(userId) {
    const res = await Notification.updateMany({ userId, channel: 'IN_APP', read: false }, { $set: { read: true } });
    return { updated: res.modifiedCount };
  }

  async function listAll({ channel, status, eventType, userId, page, limit }) {
    const filter = {
      ...(channel && { channel }),
      ...(status && { status }),
      ...(eventType && { eventType }),
      ...(userId && { userId }),
    };
    const [rows, total] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Notification.countDocuments(filter),
    ]);
    return { data: rows.map(serializeNotification), meta: { page, limit, total } };
  }

  return { handleEvent, listMine, unreadCount, markRead, markAllRead, listAll };
}
