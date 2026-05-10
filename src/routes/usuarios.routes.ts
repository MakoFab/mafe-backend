import { Router } from 'express'
import { verificarToken } from '../middleware/auth.middleware'
import { requiereRol } from '../middleware/roles.middleware'
import { listar, obtener, crear, actualizar, cambiarPassword } from '../controllers/usuarios.controller'

const router = Router()

router.use(verificarToken)
router.use(requiereRol('admin'))

router.get('/',                    listar)
router.get('/:id',                 obtener)
router.post('/',                   crear)
router.patch('/:id',               actualizar)
router.patch('/:id/password',      cambiarPassword)

export default router
