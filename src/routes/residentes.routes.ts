import { Router } from 'express'
import {
  listar, obtener, crear, actualizar,
  obtenerRegistros, obtenerMedicamentos, obtenerVitales,
  obtenerFotos, subirFoto, eliminarFoto,
  obtenerFamiliares,
} from '../controllers/residentes.controller'
import { verificarToken } from '../middleware/auth.middleware'
import { requiereRol } from '../middleware/roles.middleware'

const router = Router()

router.use(verificarToken)

router.get('/',    listar)
router.post('/',   requiereRol('admin', 'medico', 'supervisor'), crear)
router.get('/:id', obtener)
router.put('/:id', requiereRol('admin', 'medico', 'supervisor'), actualizar)

router.get('/:id/registros',   obtenerRegistros)
router.get('/:id/medicamentos',obtenerMedicamentos)
router.get('/:id/vitales',     obtenerVitales)
router.get('/:id/familiares',  obtenerFamiliares)

router.get( '/:id/fotos',           obtenerFotos)
router.post('/:id/fotos',           requiereRol('admin','medico','enfermera','cuidador','supervisor'), subirFoto)
router.delete('/:id/fotos/:fotoId', requiereRol('admin','medico','supervisor'), eliminarFoto)

export default router
