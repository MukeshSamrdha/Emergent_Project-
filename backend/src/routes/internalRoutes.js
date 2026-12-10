import { Router } from 'express';
import { verifyInternalServiceAuth } from '../middleware/internalAuth.js';

const router = Router();

router.use(verifyInternalServiceAuth);

router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      service: 'stockpilot-backend-internal',
      authenticated: true,
      context: req.internalContext,
    },
    requestId: req.requestId,
  });
});

export default router;
