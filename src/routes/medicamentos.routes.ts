import { Router } from 'express'
import {
  pendientesHoy, prescribir, administrar,
  desactivar, actualizar, historialAdministracion,
} from '../controllers/medicamentos.controller'
import { verificarToken } from '../middleware/auth.middleware'
import { requiereRol } from '../middleware/roles.middleware'

const router = Router()

router.use(verificarToken)

router.get('/',                        pendientesHoy)
router.post('/', requiereRol('admin', 'medico'), prescribir)
router.put('/:id',   requiereRol('admin', 'medico'), actualizar)
router.delete('/:id', requiereRol('admin', 'medico'), desactivar)
router.put('/:id/administrar',         administrar)
router.get('/:id/historial',           historialAdministracion)

export default router
