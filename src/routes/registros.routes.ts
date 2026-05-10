import { Router } from 'express'
import { listar, obtener, crear, residentesDelTurno } from '../controllers/registros.controller'
import { verificarToken } from '../middleware/auth.middleware'

const router = Router()

router.use(verificarToken)
router.get('/',           listar)
router.get('/turno',      residentesDelTurno)
router.get('/:id',        obtener)
router.post('/',          crear)

export default router
