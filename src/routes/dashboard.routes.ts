import { Router } from 'express'
import { verificarToken } from '../middleware/auth.middleware'
import { requiereRol } from '../middleware/roles.middleware'
import { metricas } from '../controllers/dashboard.controller'

const router = Router()

router.use(verificarToken)
router.use(requiereRol('admin','supervisor','medico','enfermera','cuidador'))

router.get('/metricas', metricas)

export default router
