import amqp from 'amqplib';
import { randomUUID } from 'node:crypto';

const EXCHANGE = 'lifesure.events';
const DLX = 'lifesure.dlx';
const MAX_ATTEMPTS = 3;

/** Builds the standard event envelope (docs/EVENTS.md §1). */
export function buildEvent(source, eventType, data, { recipient, correlationId, version = 1 } = {}) {
  return {
    eventId: randomUUID(),
    eventType,
    version,
    occurredAt: new Date().toISOString(),
    source,
    correlationId,
    ...(recipient && { recipient }),
    data,
  };
}

/**
 * Connects to RabbitMQ (retrying while the broker starts) and returns { publish, subscribe, check, close }.
 * If the connection drops later the process exits, and Docker / the developer restarts it.
 */
export async function createBroker({ url, serviceName, logger, connectRetries = 30 }) {
  let connection;
  for (let attempt = 1; ; attempt++) {
    try {
      connection = await amqp.connect(url);
      break;
    } catch (err) {
      if (attempt >= connectRetries) throw err;
      logger.warn({ attempt, err: err.message }, 'RabbitMQ not reachable yet, retrying in 2s');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }

  let closing = false;
  connection.on('close', () => {
    if (closing) return;
    logger.fatal('RabbitMQ connection closed unexpectedly, exiting');
    process.exit(1);
  });
  connection.on('error', (err) => logger.error({ err }, 'RabbitMQ connection error'));

  const pubChannel = await connection.createConfirmChannel();
  await pubChannel.assertExchange(EXCHANGE, 'topic', { durable: true });
  await pubChannel.assertExchange(DLX, 'direct', { durable: true });

  /** Publishes an event. Resolves once the broker has confirmed it. Returns the envelope. */
  async function publish(eventType, data, opts = {}) {
    const event = buildEvent(serviceName, eventType, data, opts);
    await new Promise((resolve, reject) => {
      pubChannel.publish(
        EXCHANGE,
        eventType,
        Buffer.from(JSON.stringify(event)),
        { persistent: true, contentType: 'application/json', messageId: event.eventId, type: eventType },
        (err) => (err ? reject(err) : resolve()),
      );
    });
    logger.info({ eventType, eventId: event.eventId, correlationId: opts.correlationId }, 'event published');
    return event;
  }

  /**
   * Consumes the given event types from queue `<service>.events`.
   * handler(event) must be idempotent; pass `idempotency: { has(eventId), add(event) }` to skip duplicates.
   * Failures are retried up to 3 attempts, then dead-lettered to `<service>.events.dlq`.
   */
  async function subscribe(eventTypes, handler, { idempotency } = {}) {
    const queue = `${serviceName}.events`;
    const dlq = `${queue}.dlq`;
    const channel = await connection.createChannel();
    await channel.prefetch(10);
    await channel.assertQueue(dlq, { durable: true });
    await channel.bindQueue(dlq, DLX, serviceName);
    await channel.assertQueue(queue, {
      durable: true,
      arguments: { 'x-dead-letter-exchange': DLX, 'x-dead-letter-routing-key': serviceName },
    });
    for (const type of eventTypes) await channel.bindQueue(queue, EXCHANGE, type);

    await channel.consume(queue, async (msg) => {
      if (!msg) return;
      let event;
      try {
        event = JSON.parse(msg.content.toString());
      } catch {
        logger.error('dropping malformed message');
        return channel.nack(msg, false, false);
      }
      const attempt = Number(msg.properties.headers?.['x-attempt'] || 1);
      const log = logger.child({ eventType: event.eventType, eventId: event.eventId, correlationId: event.correlationId });

      try {
        if (idempotency && (await idempotency.has(event.eventId))) {
          log.info('duplicate event skipped');
          return channel.ack(msg);
        }
        await handler(event);
        if (idempotency) await idempotency.add(event);
        log.info('event handled');
        channel.ack(msg);
      } catch (err) {
        if (attempt < MAX_ATTEMPTS) {
          log.warn({ err, attempt }, 'event handler failed, retrying');
          channel.sendToQueue(queue, msg.content, { ...msg.properties, headers: { ...msg.properties.headers, 'x-attempt': attempt + 1 } });
          channel.ack(msg);
        } else {
          log.error({ err, attempt }, 'event handler failed, sending to DLQ');
          channel.nack(msg, false, false);
        }
      }
    });
    logger.info({ queue, eventTypes }, 'subscribed');
  }

  /** Readiness check. */
  function check() {
    if (closing) throw new Error('broker closed');
  }

  async function close() {
    closing = true;
    await connection.close();
  }

  return { publish, subscribe, check, close };
}
