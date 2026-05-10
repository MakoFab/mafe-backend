import { Router } from 'express'
import authRoutes from './auth.routes'
import residentesRoutes from './residentes.routes'
import registrosRoutes from './registros.routes'
import medicamentosRoutes from './medicamentos.routes'
import vitalesRoutes from './vitales.routes'
import familiaRoutes from './familiares.routes'
import incidentesRoutes from './incidentes.routes'
import dashboardRoutes from './dashboard.routes'
import cuidadoresRoutes from './cuidadores.routes'
import usuariosRoutes from './usuarios.routes'
import reportesRoutes from './reportes.routes'

const router = Router()

router.use('/auth', authRoutes)
router.use('/residentes', residentesRoutes)
router.use('/registros', registrosRoutes)
router.use('/medicamentos', medicamentosRoutes)
router.use('/vitales', vitalesRoutes)
router.use('/familia', familiaRoutes)
router.use('/incidentes', incidentesRoutes)
router.use('/dashboard', dashboardRoutes)
router.use('/cuidadores', cuidadoresRoutes)
router.use('/usuarios', usuariosRoutes)
router.use('/reportes', reportesRoutes)

export default router
