import { Router } from 'express'
import { login, logout, me } from '../controllers/auth.controller'
import { verificarToken } from '../middleware/auth.middleware'

const router = Router()

router.post('/login', login)
router.post('/logout', verificarToken, logout)
router.get('/me', verificarToken, me)

export default router
