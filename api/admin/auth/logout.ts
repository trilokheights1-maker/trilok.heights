import {
  clearAdminCookie,
  passesCsrfGuard,
  ServerlessRequest,
  ServerlessResponse,
  setNoCacheHeaders,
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
  clearAdminCookie(req, res);
  res.status(200).json({ authenticated: false });
}
