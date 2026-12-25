import {
  parseJsonBody,
  passesCsrfGuard,
  ServerlessRequest,
  ServerlessResponse,
} from '../admin/auth/_auth';

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if ((req.method || '').toUpperCase() !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  if (!passesCsrfGuard(req)) {
    res.status(403).json({ error: 'Cross-origin request rejected.' });
    return;
  }
  const body = parseJsonBody(req);
  const bookingCode = typeof body.bookingCode === 'string' ? body.bookingCode.slice(0, 32) : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.slice(0, 100) : '';
  const checkIn = typeof body.checkIn === 'string' ? body.checkIn.slice(0, 10) : '';
  const checkOut = typeof body.checkOut === 'string' ? body.checkOut.slice(0, 10) : '';

  if (!bookingCode || !fullName || !checkIn || !checkOut) {
    res.status(400).json({ error: 'Missing required notification fields.' });
    return;
  }

  const serverKey = (process.env.FCM_SERVER_KEY || '').trim();
  if (!serverKey) {
    res.status(200).json({ dispatched: false, reason: 'FCM server key not configured yet.' });
    return;
  }

  try {
    const fcmRes = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `key=${serverKey}`,
      },
      body: JSON.stringify({
        to: '/topics/trilok-admin',
        notification: {
          title: 'Trilok Heights — New Booking Request',
          body: `${fullName} · ${checkIn} to ${checkOut} (${bookingCode})`,
          click_action: '/admin?tab=bookings',
        },
        data: { bookingCode, checkIn, checkOut },
      }),
    });
    res.status(200).json({ dispatched: fcmRes.ok });
  } catch {
    res.status(200).json({ dispatched: false, reason: 'FCM dispatch failed.' });
  }
}
