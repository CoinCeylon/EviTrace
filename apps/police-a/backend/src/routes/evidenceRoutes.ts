import { Router } from 'express';
import {
    getEvidenceById,
    listEvidence,
    registerEvidence,
} from '../controllers/evidenceController.js';
import {
    initiateTransfer,
    recieveTransfer,
} from '../controllers/transferController.js';

import { uploadEvidenceFile } from '../middleware/upload.js';

const router = Router();

router.post('/', uploadEvidenceFile.single('file'), registerEvidence);
router.get('/', listEvidence);
router.get('/:id', getEvidenceById);
router.post('/:id/transfer/initiate', initiateTransfer);
router.post('/:id/transfer/recieve', recieveTransfer);

export default router;