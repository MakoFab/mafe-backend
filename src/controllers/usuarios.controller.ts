import { Request, Response } from 'express'
import { pool } from '../models/db'

export async function listar(req: Request, res: Response) {
  const { rol, activo } = req.query
  let query = `
    SELECT id, nombre, apellido, email, rol, telefono, foto_url,
           activo, ultimo_acceso, creado_en
    FROM usuarios WHERE 1=1`
  const params: unknown[] = []

  if (rol)    { params.push(rol);    query += ` AND rol = $${params.length}` }
  if (activo !== undefined) {
    params.push(activo === 'true')
    query += ` AND activo = $${params.length}`
  }
  query += ' ORDER BY apellido, nombre'

  const { rows } = await pool.query(query, params)
  return res.json(rows)
}

export async function obtener(req: Request, res: Response) {
  const { rows } = await pool.query(
    `SELECT id, nombre, apellido, email, rol, telefono, foto_url,
            activo, ultimo_acceso, creado_en
     FROM usuarios WHERE id = $1`,
    [req.params.id]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Usuario no encontrado' })
  return res.json(rows[0])
}

export async function crear(req: Request, res: Response) {
  const { nombre, apellido, email, password, rol, telefono } = req.body
  if (!nombre || !apellido || !email || !password || !rol) {
    return res.status(400).json({ error: 'nombre, apellido, email, password y rol son requeridos' })
  }

  try {
    const { rows } = await pool.query(`
      INSERT INTO usuarios (nombre, apellido, email, password_hash, rol, telefono)
      VALUES ($1,$2,$3, crypt($4, gen_salt('bf')), $5,$6)
      RETURNING id, nombre, apellido, email, rol, telefono, activo, creado_en
    `, [nombre, apellido, email.toLowerCase(), password, rol, telefono ?? null])
    return res.status(201).json(rows[0])
  } catch (err: any) {
    if (err.code === '23505') return res.status(409).json({ error: 'El correo ya está registrado' })
    throw err
  }
}

export async function actualizar(req: Request, res: Response) {
  const permitidos = ['nombre', 'apellido', 'telefono', 'rol', 'activo']
  const campos = Object.fromEntries(
    Object.entries(req.body).filter(([k]) => permitidos.includes(k))
  )
  if (!Object.keys(campos).length) {
    return res.status(400).json({ error: 'Sin campos para actualizar' })
  }
  const sets = Object.keys(campos).map((k, i) => `${k} = $${i + 2}`).join(', ')
  const { rows } = await pool.query(
    `UPDATE usuarios SET ${sets} WHERE id = $1
     RETURNING id, nombre, apellido, email, rol, telefono, activo`,
    [req.params.id, ...Object.values(campos)]
  )
  if (!rows[0]) return res.status(404).json({ error: 'Usuario no encontrado' })
  return res.json(rows[0])
}

export async function cambiarPassword(req: Request, res: Response) {
  const { password } = req.body
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' })
  }
  const { rowCount } = await pool.query(
    `UPDATE usuarios SET password_hash = crypt($1, gen_salt('bf')) WHERE id = $2`,
    [password, req.params.id]
  )
  if (!rowCount) return res.status(404).json({ error: 'Usuario no encontrado' })
  return res.json({ ok: true })
}
