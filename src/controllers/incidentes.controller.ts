import { Request, Response } from 'express'
import { pool } from '../models/db'

export async function listar(req: Request, res: Response) {
  const { residente_id, tipo, severidad, resuelto, limit = '50' } = req.query

  let query = `
    SELECT i.*,
           r.nombre || ' ' || r.apellido AS residente_nombre,
           r.habitacion,
           u.nombre || ' ' || u.apellido AS reportado_por_nombre,
           ur.nombre || ' ' || ur.apellido AS resuelto_por_nombre
    FROM incidentes i
    JOIN residentes r ON r.id = i.residente_id
    JOIN usuarios u   ON u.id = i.reportado_por
    LEFT JOIN usuarios ur ON ur.id = i.resuelto_por
    WHERE 1=1`
  const params: unknown[] = []

  if (residente_id) { params.push(residente_id); query += ` AND i.residente_id = $${params.length}` }
  if (tipo)         { params.push(tipo);         query += ` AND i.tipo = $${params.length}` }
  if (severidad)    { params.push(severidad);    query += ` AND i.severidad = $${params.length}` }
  if (resuelto !== undefined) {
    params.push(resuelto === 'true')
    query += ` AND i.resuelto = $${params.length}`
  }

  query += ` ORDER BY i.fecha_hora DESC LIMIT $${params.length + 1}`
  params.push(limit)

  const { rows } = await pool.query(query, params)
  return res.json(rows)
}

export async function obtener(req: Request, res: Response) {
  const { rows } = await pool.query(
    `SELECT i.*,
            r.nombre || ' ' || r.apellido AS residente_nombre,
            r.habitacion,
            u.nombre  || ' ' || u.apellido  AS reportado_por_nombre,
            ur.nombre || ' ' || ur.apellido AS resuelto_por_nombre
     FROM incidentes i
     JOIN residentes r ON r.id = i.residente_id
     JOIN usuarios u   ON u.id = i.reportado_por
     LEFT JOIN usuarios ur ON ur.id = i.resuelto_por
     WHERE i.id = $1`,
    [req.params.id],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Incidente no encontrado' })
  return res.json(rows[0])
}

export async function crear(req: Request, res: Response) {
  const {
    residente_id, tipo, severidad, descripcion,
    accion_tomada, notificado_familia, notificado_medico,
  } = req.body

  if (!residente_id || !descripcion) {
    return res.status(400).json({ error: 'residente_id y descripcion son requeridos' })
  }

  const { rows } = await pool.query(
    `INSERT INTO incidentes
      (residente_id, reportado_por, tipo, severidad, descripcion,
       accion_tomada, notificado_familia, notificado_medico)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     RETURNING *`,
    [
      residente_id, req.usuario!.id,
      tipo ?? 'otro', severidad ?? 'leve', descripcion,
      accion_tomada ?? null,
      notificado_familia ?? false,
      notificado_medico ?? false,
    ],
  )
  return res.status(201).json(rows[0])
}

export async function resolver(req: Request, res: Response) {
  const { accion_tomada } = req.body
  const { rows } = await pool.query(
    `UPDATE incidentes
     SET resuelto = TRUE, resuelto_en = NOW(), resuelto_por = $1,
         accion_tomada = COALESCE($2, accion_tomada)
     WHERE id = $3
     RETURNING *`,
    [req.usuario!.id, accion_tomada ?? null, req.params.id],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Incidente no encontrado' })
  return res.json(rows[0])
}

export async function actualizar(req: Request, res: Response) {
  const permitidos = [
    'tipo','severidad','descripcion','accion_tomada',
    'notificado_familia','notificado_medico',
  ]
  const campos = Object.fromEntries(
    Object.entries(req.body).filter(([k]) => permitidos.includes(k))
  )
  if (!Object.keys(campos).length) {
    return res.status(400).json({ error: 'Sin campos para actualizar' })
  }
  const sets = Object.keys(campos).map((k, i) => `${k} = $${i + 2}`).join(', ')
  const { rows } = await pool.query(
    `UPDATE incidentes SET ${sets} WHERE id = $1 RETURNING *`,
    [req.params.id, ...Object.values(campos)],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Incidente no encontrado' })
  return res.json(rows[0])
}
