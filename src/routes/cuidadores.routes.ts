import { Router } from 'express'
import { verificarToken } from '../middleware/auth.middleware'
import { requiereRol } from '../middleware/roles.middleware'
import {
  listar, obtener, crear, actualizar,
  asignarResidente, desasignarResidente,
} from '../controllers/cuidadores.controller'

const router = Router()

router.use(verificarToken)
router.use(requiereRol('admin', 'supervisor'))

router.get('/',    listar)
router.get('/:id', obtener)
router.post('/',   crear)
router.patch('/:id', actualizar)
router.post('/:id/residentes',                     asignarResidente)
router.delete('/:id/residentes/:residente_id',     desasignarResidente)

export default router
