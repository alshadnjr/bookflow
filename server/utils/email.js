import nodemailer from 'nodemailer';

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

export async function sendConfirmationToCustomer(booking, service, owner) {
  const { customerName, customerEmail, date, startTime, endTime } = booking;
  const html = `
    <h2>Booking Confirmed</h2>
    <p>Hi ${customerName},</p>
    <p>Your booking with <strong>${owner.businessName}</strong> is confirmed.</p>
    <p><strong>Service:</strong> ${service.name}</p>
    <p><strong>Date:</strong> ${date}</p>
    <p><strong>Time:</strong> ${startTime} - ${endTime}</p>
    <p>If you need to cancel, please contact the business directly.</p>
  `;
  try {
    await getTransporter().sendMail({
      from: process.env.FROM_EMAIL,
      to: customerEmail,
      subject: `Booking Confirmed - ${service.name} at ${owner.businessName}`,
      html,
    });
  } catch (err) {
    console.error('Email send failed (customer):', err.message);
  }
}

export async function sendNotificationToOwner(booking, service, owner) {
  const html = `
    <h2>New Booking</h2>
    <p>You have a new booking at <strong>${owner.businessName}</strong>.</p>
    <p><strong>Customer:</strong> ${booking.customerName}</p>
    <p><strong>Email:</strong> ${booking.customerEmail}</p>
    <p><strong>Phone:</strong> ${booking.customerPhone}</p>
    <p><strong>Service:</strong> ${service.name}</p>
    <p><strong>Date:</strong> ${booking.date}</p>
    <p><strong>Time:</strong> ${booking.startTime} - ${booking.endTime}</p>
  `;
  try {
    await getTransporter().sendMail({
      from: process.env.FROM_EMAIL,
      to: owner.email,
      subject: `New Booking - ${service.name} on ${booking.date}`,
      html,
    });
  } catch (err) {
    console.error('Email send failed (owner):', err.message);
  }
}
