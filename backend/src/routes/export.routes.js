import { Router } from 'express';
import {
  getHealth,
  startExport,
  getExportStatus,
  downloadExport,
  cancelExport,
  exportImage,
  downloadImageExport
} from '../controllers/export.controller.js';

const router = Router();

router.get('/health', getHealth);
router.post('/export', startExport);
router.post('/export/image', exportImage);
router.get('/export/image/:imageId/download', downloadImageExport);
router.get('/export/:jobId/status', getExportStatus);
router.get('/export/:jobId/download', downloadExport);
router.delete('/export/:jobId', cancelExport);

export default router;
