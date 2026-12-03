// docs/DATA_MODEL.md §6
import mongoose from 'mongoose';

const { Schema } = mongoose;

const notificationSchema = new Schema(
  {
    userId: { type: String, required: true },
    eventId: { type: String, required: true },
    eventType: { type: String, required: true },
    templateCode: { type: String, required: true },
    channel: { type: String, enum: ['EMAIL', 'SMS', 'IN_APP'], required: true },
    to: String,
    subject: String,
    body: String,
    link: String,
    status: { type: String, enum: ['SENT', 'FAILED', 'SKIPPED'], required: true },
    error: String,
    read: { type: Boolean, default: false },
    sentAt: Date,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
notificationSchema.index({ eventId: 1, channel: 1 }, { unique: true });
notificationSchema.index({ userId: 1, channel: 1, createdAt: -1 });

const processedEventSchema = new Schema(
  { _id: String, eventType: String, processedAt: { type: Date, default: Date.now } },
  { versionKey: false },
);

export const Notification = mongoose.model('Notification', notificationSchema);
export const ProcessedEvent = mongoose.model('ProcessedEvent', processedEventSchema, 'processed_events');
