
import 'dotenv/config';
import nodemailer from 'nodemailer';

let transporter;

function parseSenderAddress(rawFrom) {
  const trimmed = String(rawFrom || '').trim();
  const match = trimmed.match(/^(.*?)<([^>]+)>$/);
  if (match) {
    const name = match[1].trim().replace(/^["']|["']$/g, '') || 'FlimHall';
    return { name, email: match[2].trim() };
  }
  return { name: 'FlimHall', email: trimmed };
}

function getTransporter() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_FROM) {
    throw new Error('Email is not configured.');
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      requireTLS: true,
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD
      }
    });
  }

  return transporter;
}

async function deliverEmail({ to, subject, text }) {
  const recipient = String(to || '').trim();
  if (!recipient) {
    throw new Error('Recipient email address is required.');
  }

  const brevoApiKey = String(process.env.BREVO_API_KEY || '').trim();
  const fromAddress = String(process.env.SMTP_FROM || process.env.SMTP_USER || '').trim();

  if (brevoApiKey) {
    if (!fromAddress) {
      throw new Error('SMTP_FROM is required when sending via Brevo API.');
    }
    const sender = parseSenderAddress(fromAddress);
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': brevoApiKey
      },
      body: JSON.stringify({
        sender,
        to: [{ email: recipient }],
        subject,
        textContent: text
      })
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`Brevo API error (${response.status}): ${errorBody}`);
    }
    return;
  }

  await getTransporter().sendMail({
    from: process.env.SMTP_FROM,
    to: recipient,
    subject,
    text
  });
}

// Customer confirmation email
export async function sendBookingConfirmation(booking) {
  await deliverEmail({
    to: booking.customer_email,
    subject: `FlimHall booking confirmed: ${booking.booking_ref}`,
    text: [
      `Hello ${booking.customer_name},`,
      '',
      `Your booking ${booking.booking_ref} is confirmed.`,
      `Movie: ${booking.movie_title}`,
      `Screening: ${new Date(booking.starts_at).toLocaleString('en-FI', {
        timeZone: 'Europe/Helsinki'
      })}`,
      `Seats: ${booking.seats.join(', ')}`,
      `Total: €${Number(booking.total_price).toFixed(2)}`,
      '',
      'Keep your booking reference and email address to retrieve your booking.',
      '',
      'FlimHall Booking System'
    ].join('\n')
  });
}

// Administrator notification email
export async function sendBookingNotification(booking) {
  const alertEmail = String(
    process.env.BOOKING_ALERT_EMAIL || process.env.SMTP_FROM || ''
  ).trim();
  if (!alertEmail) {
    console.warn('BOOKING_ALERT_EMAIL is not configured.');
    return;
  }

  await deliverEmail({
    to: alertEmail,
    subject: `New Ticket Booking - ${booking.booking_ref}`,
    text: [
      'A new movie ticket booking has been confirmed.',
      '',
      `Booking reference: ${booking.booking_ref}`,
      `Customer: ${booking.customer_name}`,
      `Customer email: ${booking.customer_email}`,
      `Movie: ${booking.movie_title}`,
      `Screening: ${new Date(booking.starts_at).toLocaleString('en-FI', {
        timeZone: 'Europe/Helsinki'
      })}`,
      `Seats: ${booking.seats.join(', ')}`,
      `Total: €${Number(booking.total_price).toFixed(2)}`,
      '',
      'FlimHall Booking System'
    ].join('\n')
  });
}
