export type Rol =
  | 'admin'
  | 'medico'
  | 'enfermera'
  | 'cuidador'
  | 'supervisor'
  | 'familiar'
  | 'proveedor'

export interface UsuarioJWT {
  id: string
  email: string
  rol: Rol
  nombre: string
  apellido: string
}

declare global {
  namespace Express {
    interface Request {
      usuario?: UsuarioJWT
    }
  }
}
