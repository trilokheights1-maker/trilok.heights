import {
  isPasscodeConfigured,
  ServerlessRequest,
  ServerlessResponse,
  setNoCacheHeaders,
  verifySessionCookie,
} from './_auth';

export default function handler(req: ServerlessRequest, res: ServerlessResponse) {
  setNoCacheHeaders(res);
  if ((req.method || 'GET').toUpperCase() !== 'GET') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  res.status(200).json({
    authenticated: verifySessionCookie(req),
    needsSetup: false,
    passcodeConfigured: isPasscodeConfigured(),
    fcmConfigured: (process.env.FCM_SERVER_KEY || '').trim().length > 0,
  });
}
