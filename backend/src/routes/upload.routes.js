import { Router } from 'express';
import {
  createUpload,
  listUploads,
  getUpload,
  deleteUpload,
  serveUploadAsset
} from '../controllers/upload.controller.js';

const router = Router();

router.get('/uploads', listUploads);
router.post('/uploads', createUpload);
router.get('/uploads/assets/*', serveUploadAsset);
router.get('/uploads/:filename', getUpload);
router.delete('/uploads/:filename', deleteUpload);

export default router;
