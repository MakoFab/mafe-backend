import { Request, Response } from 'express'
import { pool } from '../models/db'

export async function listar(req: Request, res: Response) {
  const { estado, habitacion, buscar } = req.query
  let query = `
    SELECT r.*, u.nombre || ' ' || u.apellido AS medico_tratante,
           DATE_PART('year', AGE(r.fecha_nacimiento))::INT AS edad
    FROM residentes r
    LEFT JOIN usuarios u ON r.medico_id = u.id
    WHERE 1=1`
  const params: unknown[] = []
  if (estado)    { params.push(estado);    query += ` AND r.estado = $${params.length}` }
  if (habitacion){ params.push(habitacion);query += ` AND r.habitacion = $${params.length}` }
  if (buscar) {
    params.push(`%${buscar}%`)
    query += ` AND (r.nombre ILIKE $${params.length} OR r.apellido ILIKE $${params.length} OR r.documento_numero ILIKE $${params.length})`
  }
  query += ' ORDER BY r.apellido, r.nombre'
  const { rows } = await pool.query(query, params)
  return res.json(rows)
}

export async function obtener(req: Request, res: Response) {
  const { rows } = await pool.query(
    `SELECT r.*, u.nombre || ' ' || u.apellido AS medico_tratante,
            DATE_PART('year', AGE(r.fecha_nacimiento))::INT AS edad
     FROM residentes r
     LEFT JOIN usuarios u ON r.medico_id = u.id
     WHERE r.id = $1`,
    [req.params.id],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Residente no encontrado' })
  return res.json(rows[0])
}

export async function crear(req: Request, res: Response) {
  const {
    nombre, apellido, fecha_nacimiento, genero, documento_tipo, documento_numero,
    habitacion, diagnosticos, alergias, tipo_sangre, eps, numero_afiliacion,
    nivel_dependencia, dieta_especial, observaciones, medico_id,
  } = req.body
  const { rows } = await pool.query(
    `INSERT INTO residentes
      (nombre, apellido, fecha_nacimiento, genero, documento_tipo, documento_numero,
       habitacion, diagnosticos, alergias, tipo_sangre, eps, numero_afiliacion,
       nivel_dependencia, dieta_especial, observaciones, medico_id, creado_por)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
     RETURNING *`,
    [nombre, apellido, fecha_nacimiento, genero, documento_tipo, documento_numero,
     habitacion, diagnosticos, alergias, tipo_sangre, eps, numero_afiliacion,
     nivel_dependencia, dieta_especial, observaciones, medico_id || null, req.usuario!.id],
  )
  return res.status(201).json(rows[0])
}

export async function actualizar(req: Request, res: Response) {
  const permitidos = [
    'nombre','apellido','fecha_nacimiento','genero','documento_tipo','documento_numero',
    'habitacion','diagnosticos','alergias','tipo_sangre','eps','numero_afiliacion',
    'nivel_dependencia','dieta_especial','observaciones','medico_id','estado','fecha_egreso',
    'foto_url',
  ]
  const campos = Object.fromEntries(
    Object.entries(req.body).filter(([k]) => permitidos.includes(k))
  )
  if (Object.keys(campos).length === 0)
    return res.status(400).json({ error: 'Sin campos para actualizar' })

  const sets   = Object.keys(campos).map((k, i) => `${k} = $${i + 2}`).join(', ')
  const valores = Object.values(campos)
  const { rows } = await pool.query(
    `UPDATE residentes SET ${sets}, actualizado_en = NOW() WHERE id = $1 RETURNING *`,
    [req.params.id, ...valores],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Residente no encontrado' })
  return res.json(rows[0])
}

export async function obtenerRegistros(req: Request, res: Response) {
  const { fecha, turno, limit = '20' } = req.query
  let query = `
    SELECT rd.*, u.nombre || ' ' || u.apellido AS cuidador_nombre
    FROM registros_diarios rd
    JOIN cuidadores c ON rd.cuidador_id = c.id
    JOIN usuarios u ON c.usuario_id = u.id
    WHERE rd.residente_id = $1`
  const params: unknown[] = [req.params.id]
  if (fecha) { params.push(fecha); query += ` AND DATE(rd.fecha_hora) = $${params.length}` }
  if (turno) { params.push(turno); query += ` AND rd.turno = $${params.length}` }
  query += ` ORDER BY rd.fecha_hora DESC LIMIT $${params.length + 1}`
  params.push(limit)
  const { rows } = await pool.query(query, params)
  return res.json(rows)
}

export async function obtenerMedicamentos(req: Request, res: Response) {
  const { activo } = req.query
  let query = `
    SELECT m.*, u.nombre || ' ' || u.apellido AS prescrito_por_nombre
    FROM medicamentos m
    LEFT JOIN usuarios u ON m.prescrito_por = u.id
    WHERE m.residente_id = $1`
  const params: unknown[] = [req.params.id]
  if (activo !== undefined) { params.push(activo === 'true'); query += ` AND m.activo = $${params.length}` }
  query += ' ORDER BY m.activo DESC, m.nombre'
  const { rows } = await pool.query(query, params)
  return res.json(rows)
}

export async function obtenerVitales(req: Request, res: Response) {
  const { limit = '30' } = req.query
  const { rows } = await pool.query(
    `SELECT sv.*, u.nombre || ' ' || u.apellido AS registrado_por_nombre
     FROM signos_vitales sv
     JOIN usuarios u ON sv.registrado_por = u.id
     WHERE sv.residente_id = $1
     ORDER BY sv.fecha_hora DESC
     LIMIT $2`,
    [req.params.id, limit],
  )
  return res.json(rows)
}

// GET /residentes/:id/fotos?actividad=&desde=&hasta=&visible_familia=
export async function obtenerFotos(req: Request, res: Response) {
  const { actividad, desde, hasta, visible_familia } = req.query
  let query = `
    SELECT f.*, u.nombre || ' ' || u.apellido AS subido_por_nombre
    FROM fotos f
    JOIN usuarios u ON f.subido_por = u.id
    WHERE f.residente_id = $1`
  const params: unknown[] = [req.params.id]
  if (actividad) {
    params.push(`%${actividad}%`)
    query += ` AND f.actividad ILIKE $${params.length}`
  }
  if (desde) { params.push(desde); query += ` AND DATE(f.subido_en) >= $${params.length}` }
  if (hasta) { params.push(hasta); query += ` AND DATE(f.subido_en) <= $${params.length}` }
  if (visible_familia !== undefined) {
    params.push(visible_familia === 'true')
    query += ` AND f.visible_familia = $${params.length}`
  }
  query += ' ORDER BY f.subido_en DESC'
  const { rows } = await pool.query(query, params)
  return res.json(rows)
}

// POST /residentes/:id/fotos
export async function subirFoto(req: Request, res: Response) {
  const { url_archivo, thumbnail_url, descripcion, actividad, visible_familia } = req.body
  if (!url_archivo) return res.status(400).json({ error: 'url_archivo es requerido' })

  const { rows } = await pool.query(
    `INSERT INTO fotos (residente_id, subido_por, url_archivo, thumbnail_url, descripcion, actividad, visible_familia)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING *`,
    [
      req.params.id,
      req.usuario!.id,
      url_archivo,
      thumbnail_url || null,
      descripcion  || null,
      actividad    || null,
      visible_familia !== false,
    ],
  )
  return res.status(201).json(rows[0])
}

// DELETE /residentes/:id/fotos/:fotoId  (solo admin/supervisor/medico)
export async function eliminarFoto(req: Request, res: Response) {
  const { rows } = await pool.query(
    `DELETE FROM fotos WHERE id = $1 AND residente_id = $2 RETURNING id`,
    [req.params.fotoId, req.params.id],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Foto no encontrada' })
  return res.json({ ok: true })
}

// GET /residentes/:id/familiares  — familiares + datos de usuario
export async function obtenerFamiliares(req: Request, res: Response) {
  const { rows } = await pool.query(
    `SELECT f.id, f.parentesco, f.es_contacto_ppal, f.portal_activo,
            u.nombre, u.apellido, u.email, u.telefono
     FROM familiares f
     JOIN usuarios u ON u.id = f.usuario_id
     WHERE f.residente_id = $1
     ORDER BY f.es_contacto_ppal DESC, u.apellido`,
    [req.params.id],
  )
  return res.json(rows)
}
