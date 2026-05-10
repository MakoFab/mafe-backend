import { Request, Response, NextFunction } from 'express'
import { Rol } from '../types'

export function requiereRol(...roles: Rol[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.usuario) {
      return res.status(401).json({ error: 'No autenticado' })
    }
    if (!roles.includes(req.usuario.rol)) {
      return res.status(403).json({ error: 'Sin permisos para esta acción' })
    }
    next()
  }
}
