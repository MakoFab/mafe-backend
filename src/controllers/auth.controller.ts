import { Request, Response } from 'express'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { pool } from '../models/db'

export async function login(req: Request, res: Response) {
  const { email, password } = req.body
  if (!email || !password) {
    return res.status(400).json({ error: 'Email y contraseña son requeridos' })
  }
  try {
    const { rows } = await pool.query(
      'SELECT * FROM usuarios WHERE email = $1 AND activo = TRUE',
      [email.toLowerCase()],
    )
    const usuario = rows[0]
    if (!usuario) {
      return res.status(401).json({ error: 'Credenciales incorrectas' })
    }
    const valida = await bcrypt.compare(password, usuario.password_hash)
    if (!valida) {
      return res.status(401).json({ error: 'Credenciales incorrectas' })
    }
    await pool.query(
      'UPDATE usuarios SET ultimo_acceso = NOW() WHERE id = $1',
      [usuario.id],
    )
    const token = jwt.sign(
      { id: usuario.id, email: usuario.email, rol: usuario.rol, nombre: usuario.nombre, apellido: usuario.apellido },
      process.env.JWT_SECRET!,
      { expiresIn: process.env.JWT_EXPIRES_IN as any || '7d' },
    )
    return res.json({
      token,
      usuario: {
        id: usuario.id,
        nombre: usuario.nombre,
        apellido: usuario.apellido,
        email: usuario.email,
        rol: usuario.rol,
        foto_url: usuario.foto_url,
      },
    })
  } catch (err) {
    console.error(err)
    return res.status(500).json({ error: 'Error interno' })
  }
}

export async function me(req: Request, res: Response) {
  try {
    const { rows } = await pool.query(
      'SELECT id, nombre, apellido, email, rol, foto_url, telefono, ultimo_acceso FROM usuarios WHERE id = $1',
      [req.usuario!.id],
    )
    return res.json(rows[0] ?? null)
  } catch {
    return res.status(500).json({ error: 'Error interno' })
  }
}

export function logout(_req: Request, res: Response) {
  return res.json({ mensaje: 'Sesión cerrada' })
}
