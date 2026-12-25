import {
  isPasscodeConfigured,
  parseJsonBody,
  passesCsrfGuard,
  ServerlessRequest,
  ServerlessResponse,
  setAdminCookie,
  setNoCacheHeaders,
  signSessionToken,
  verifyPasscode,
} from './_auth';

export default function handler(req: ServerlessRequest, res: ServerlessResponse) {
  setNoCacheHeaders(res);
  if ((req.method || '').toUpperCase() !== 'POST') {
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }
  if (!passesCsrfGuard(req)) {
    res.status(403).json({ error: 'Cross-origin request rejected.' });
    return;
  }
  if (!isPasscodeConfigured()) {
    res.status(503).json({
      error:
        'ADMIN_PASSCODE is not set on this deployment yet. Add ADMIN_PASSCODE in your hosting Environment Variables and redeploy, or use Sign in with Owner Google Account below.',
    });
    return;
  }

  const body = parseJsonBody(req);
  const passcode = typeof body.passcode === 'string' ? body.passcode : '';
  if (!verifyPasscode(passcode)) {
    res.status(401).json({ error: 'Incorrect admin password.' });
    return;
  }

  const token = signSessionToken();
  setAdminCookie(req, res, token);
  res.status(200).json({ authenticated: true });
}
