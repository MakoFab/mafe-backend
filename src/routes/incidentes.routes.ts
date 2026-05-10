import { Router } from 'express'
import { verificarToken } from '../middleware/auth.middleware'
import { requiereRol } from '../middleware/roles.middleware'
import { listar, obtener, crear, resolver, actualizar } from '../controllers/incidentes.controller'

const router = Router()

router.use(verificarToken)

router.get('/',     listar)
router.get('/:id',  obtener)
router.post('/',    crear)
router.patch('/:id/resolver', requiereRol('admin','supervisor','medico','enfermera'), resolver)
router.patch('/:id', actualizar)

export default router
