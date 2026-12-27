import nodemailer from 'nodemailer';
import { buildBookingCalendar } from './calendar.js';
import { getClientBaseUrl } from './clientUrl.js';

let transporter = null;

function getTransporter() {
  if (!transporter) {
    if (process.env.EMAIL_TRANSPORT === 'mock') {
      transporter = {
        sendMail: async () => ({ messageId: 'mock-message-id' }),
      };
    } else {
      transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: false,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
    }
  }
  return transporter;
}

export function setTransporter(customTransporter) {
  transporter = customTransporter;
}

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

const serviceName = (service) => service?.name ?? 'Appointment';
const formatWhen = ({ date, startTime, endTime }, owner) =>
  `${date}, ${startTime}${endTime ? ` - ${endTime}` : ''} (${owner.timezone || 'UTC'})`;

const row = (label, value) => `<p><strong>${label}:</strong> ${escapeHtml(value)}</p>`;

function manageLink(manageToken) {
  if (!manageToken) return '';
  const url = escapeHtml(`${getClientBaseUrl()}/manage/${manageToken}`);
  return `<p><a href="${url}">Reschedule or cancel your booking</a></p>
    <p>Anyone with this link can change the booking, so please do not share it.</p>`;
}

function calendarAttachment(booking, service, owner) {
  return [{
    filename: 'booking.ics',
    content: buildBookingCalendar(booking, service, owner),
    contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
  }];
}

// Email is best effort: a failure is logged and never undoes the booking.
async function send(label, buildMessage) {
  try {
    await getTransporter().sendMail({ from: process.env.FROM_EMAIL, ...buildMessage() });
  } catch (err) {
    console.error(`Email send failed (${label}):`, err.message);
  }
}

const contactRows = (booking) =>
  row('Customer', booking.customerName) + row('Email', booking.customerEmail) + row('Phone', booking.customerPhone);

export function sendConfirmationToCustomer(booking, service, owner, manageToken) {
  return send('customer confirmation', () => ({
    to: booking.customerEmail,
    subject: `Booking Confirmed - ${serviceName(service)} at ${owner.businessName}`,
    html: `<h2>Booking Confirmed</h2>
    <p>Hi ${escapeHtml(booking.customerName)},</p>
    <p>Your booking with <strong>${escapeHtml(owner.businessName)}</strong> is confirmed.</p>
    ${row('Service', serviceName(service))}${row('When', formatWhen(booking, owner))}
    ${manageLink(manageToken)}`,
    attachments: calendarAttachment(booking, service, owner),
  }));
}

export function sendNotificationToOwner(booking, service, owner) {
  return send('owner notification', () => ({
    to: owner.email,
    subject: `New Booking - ${serviceName(service)} on ${booking.date}`,
    html: `<h2>New Booking</h2>
    <p>You have a new booking at <strong>${escapeHtml(owner.businessName)}</strong>.</p>
    ${contactRows(booking)}${row('Service', serviceName(service))}${row('When', formatWhen(booking, owner))}`,
  }));
}

export function sendReschedule(booking, service, owner, { previous, manageToken }) {
  const details = row('Service', serviceName(service)) +
    row('New time', formatWhen(booking, owner)) + row('Previous time', formatWhen(previous, owner));

  return Promise.all([
    send('customer reschedule', () => ({
      to: booking.customerEmail,
      subject: `Booking Rescheduled - ${serviceName(service)} at ${owner.businessName}`,
      html: `<h2>Booking Rescheduled</h2>
      <p>Hi ${escapeHtml(booking.customerName)},</p>
      <p>Your booking with <strong>${escapeHtml(owner.businessName)}</strong> has a new time.</p>
      ${details}${manageLink(manageToken)}`,
      attachments: calendarAttachment(booking, service, owner),
    })),
    send('owner reschedule', () => ({
      to: owner.email,
      subject: `Booking Rescheduled - ${serviceName(service)} on ${booking.date}`,
      html: `<h2>Booking Rescheduled</h2><p>A customer moved their booking.</p>${contactRows(booking)}${details}`,
    })),
  ]);
}

export function sendCancellation(booking, service, owner, { notifyOwner }) {
  const details = row('Service', serviceName(service)) + row('When', formatWhen(booking, owner));
  const messages = [
    send('customer cancellation', () => ({
      to: booking.customerEmail,
      subject: `Booking Cancelled - ${serviceName(service)} at ${owner.businessName}`,
      html: `<h2>Booking Cancelled</h2>
      <p>Hi ${escapeHtml(booking.customerName)},</p>
      <p>Your booking with <strong>${escapeHtml(owner.businessName)}</strong> has been cancelled.</p>${details}`,
      attachments: calendarAttachment(booking, service, owner),
    })),
  ];
  if (notifyOwner) {
    messages.push(send('owner cancellation', () => ({
      to: owner.email,
      subject: `Booking Cancelled - ${serviceName(service)} on ${booking.date}`,
      html: `<h2>Booking Cancelled</h2><p>A customer cancelled their booking.</p>${contactRows(booking)}${details}`,
    })));
  }
  return Promise.all(messages);
}
