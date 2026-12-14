import { Router } from 'express';
import {
  getBlockchainStatus,
  handleAttachWitness,
  handleGetOperation,
  handleInitializeRegistry,
  handleListOperations,
  handlePrepareAcceptTransfer,
  handlePrepareInitiateTransfer,
  handlePrepareRegisterEvidence,
  handleReconcileOperation,
  handleSubmitOperation,
  handleUpdateSupervisor,
} from '../controllers/blockchainController.js';

const router = Router();

router.get('/status', getBlockchainStatus);
router.get('/operations', handleListOperations);
router.post('/registry/initialize', handleInitializeRegistry);
router.post('/registry/update', handleUpdateSupervisor);
router.post('/evidence/:id/register', handlePrepareRegisterEvidence);
router.post('/evidence/:id/transfer/initiate', handlePrepareInitiateTransfer);
router.post('/evidence/:id/transfer/accept', handlePrepareAcceptTransfer);
router.get('/transactions/:operationId', handleGetOperation);
router.post('/transactions/:operationId/witnesses', handleAttachWitness);
router.post('/transactions/:operationId/submit', handleSubmitOperation);
router.post('/transactions/:operationId/reconcile', handleReconcileOperation);

export default router;
