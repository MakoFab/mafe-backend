import { Router } from 'express'
import {
  resumenDia, actividades, fotos, dashboardFamilia,
  listarMensajes, enviarMensaje,
  listarVisitas, agendarVisita,
} from '../controllers/familiares.controller'
import { verificarToken } from '../middleware/auth.middleware'
import { requiereRol } from '../middleware/roles.middleware'

const router = Router()

router.use(verificarToken)
router.use(requiereRol('familiar'))

router.get('/dashboard',  dashboardFamilia)
router.get('/resumen',    resumenDia)
router.get('/actividades', actividades)
router.get('/fotos',      fotos)
router.get('/mensajes',   listarMensajes)
router.post('/mensajes',  enviarMensaje)
router.get('/visitas',    listarVisitas)
router.post('/visitas',   agendarVisita)

export default router
