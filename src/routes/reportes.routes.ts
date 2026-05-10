import { Router } from 'express'
import { reporteResidente, reporteTurno } from '../controllers/reportes.controller'
import { verificarToken } from '../middleware/auth.middleware'

const router = Router()
router.use(verificarToken)
router.get('/residente/:id', reporteResidente)
router.get('/turno', reporteTurno)
export default router
