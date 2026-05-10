import { Router } from 'express'
import { registrar, historial, resumenTodos } from '../controllers/vitales.controller'
import { verificarToken } from '../middleware/auth.middleware'
import { requiereRol } from '../middleware/roles.middleware'

const router = Router()

router.use(verificarToken)

// Lectura: cualquier rol del staff
router.get('/resumen',         resumenTodos)
router.get('/residente/:id',   historial)

// Escritura: personal clínico
router.post('/', requiereRol('admin','medico','enfermera','cuidador','supervisor'), registrar)

export default router
