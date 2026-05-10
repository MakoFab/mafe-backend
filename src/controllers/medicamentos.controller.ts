import { Request, Response } from 'express'
import { pool } from '../models/db'

export async function pendientesHoy(_req: Request, res: Response) {
  const { rows } = await pool.query(`
    SELECT
      m.id AS medicamento_id,
      r.id AS residente_id,
      r.nombre || ' ' || r.apellido AS residente,
      r.habitacion,
      m.nombre AS medicamento,
      m.principio_activo,
      m.dosis,
      m.unidad,
      m.frecuencia,
      m.via,
      m.horarios,
      m.con_comida,
      m.observaciones,
      CASE
        WHEN am.id IS NULL   THEN 'pendiente'
        WHEN am.administrado THEN 'administrado'
        ELSE 'omitido'
      END AS estado,
      am.id AS admin_id,
      am.hora_programada,
      am.nota AS admin_nota,
      am.motivo_omision,
      u.nombre || ' ' || u.apellido AS administrado_por
    FROM medicamentos m
    JOIN residentes r ON m.residente_id = r.id
    LEFT JOIN administracion_medicamentos am
      ON am.medicamento_id = m.id
      AND DATE(am.fecha_hora) = CURRENT_DATE
    LEFT JOIN cuidadores c2 ON c2.id = am.cuidador_id
    LEFT JOIN usuarios u ON u.id = c2.usuario_id
    WHERE m.activo = TRUE
      AND r.estado = 'activo'
      AND (m.fecha_fin IS NULL OR m.fecha_fin >= CURRENT_DATE)
    ORDER BY r.habitacion, r.apellido, m.horarios
  `)
  return res.json(rows)
}

export async function prescribir(req: Request, res: Response) {
  const {
    residente_id, nombre, principio_activo, dosis, unidad,
    frecuencia, via, horarios, con_comida,
    fecha_inicio, fecha_fin, observaciones,
  } = req.body

  if (!residente_id || !nombre || !dosis || !frecuencia) {
    return res.status(400).json({ error: 'residente_id, nombre, dosis y frecuencia son requeridos' })
  }

  const { rows } = await pool.query(
    `INSERT INTO medicamentos
      (residente_id, nombre, principio_activo, dosis, unidad,
       frecuencia, via, horarios, con_comida,
       prescrito_por, fecha_inicio, fecha_fin, observaciones)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     RETURNING *`,
    [
      residente_id, nombre, principio_activo ?? null, dosis, unidad ?? null,
      frecuencia, via ?? null, horarios ?? null, con_comida ?? false,
      req.usuario!.id, fecha_inicio ?? null, fecha_fin ?? null, observaciones ?? null,
    ],
  )
  return res.status(201).json(rows[0])
}

export async function administrar(req: Request, res: Response) {
  const { hora_programada, administrado, motivo_omision, nota } = req.body

  const { rows: cRows } = await pool.query(
    'SELECT id FROM cuidadores WHERE usuario_id = $1 AND activo = TRUE',
    [req.usuario!.id],
  )
  // Permite que cualquier rol clínico registre la administración;
  // si no tiene perfil de cuidador, cuidador_id queda en NULL
  const cuidador_id = cRows[0]?.id ?? null

  // Si ya existe un registro para hoy, actualizarlo
  const { rows: existing } = await pool.query(
    `SELECT id FROM administracion_medicamentos
     WHERE medicamento_id = $1 AND DATE(fecha_hora) = CURRENT_DATE`,
    [req.params.id],
  )

  if (existing[0]) {
    const { rows } = await pool.query(
      `UPDATE administracion_medicamentos
       SET administrado = $1, motivo_omision = $2, nota = $3,
           cuidador_id = $4, fecha_hora = NOW()
       WHERE id = $5
       RETURNING *`,
      [administrado ?? true, motivo_omision ?? null, nota ?? null, cuidador_id, existing[0].id],
    )
    return res.json(rows[0])
  }

  const { rows } = await pool.query(
    `INSERT INTO administracion_medicamentos
      (medicamento_id, cuidador_id, hora_programada, administrado, motivo_omision, nota)
     VALUES ($1,$2,$3,$4,$5,$6)
     RETURNING *`,
    [
      req.params.id, cuidador_id,
      hora_programada ?? new Date().toTimeString().slice(0, 5),
      administrado ?? true,
      motivo_omision ?? null,
      nota ?? null,
    ],
  )
  return res.status(201).json(rows[0])
}

export async function desactivar(req: Request, res: Response) {
  const { rows } = await pool.query(
    `UPDATE medicamentos SET activo = FALSE, fecha_fin = CURRENT_DATE
     WHERE id = $1 RETURNING *`,
    [req.params.id],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Medicamento no encontrado' })
  return res.json(rows[0])
}

export async function actualizar(req: Request, res: Response) {
  const permitidos = [
    'nombre','principio_activo','dosis','unidad','frecuencia',
    'via','horarios','con_comida','fecha_fin','observaciones','activo',
  ]
  const campos = Object.fromEntries(
    Object.entries(req.body).filter(([k]) => permitidos.includes(k))
  )
  if (!Object.keys(campos).length) {
    return res.status(400).json({ error: 'Sin campos para actualizar' })
  }
  const sets = Object.keys(campos).map((k, i) => `${k} = $${i + 2}`).join(', ')
  const { rows } = await pool.query(
    `UPDATE medicamentos SET ${sets} WHERE id = $1 RETURNING *`,
    [req.params.id, ...Object.values(campos)],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Medicamento no encontrado' })
  return res.json(rows[0])
}

export async function historialAdministracion(req: Request, res: Response) {
  const { rows } = await pool.query(
    `SELECT am.*,
            u.nombre || ' ' || u.apellido AS cuidador_nombre
     FROM administracion_medicamentos am
     JOIN cuidadores c ON c.id = am.cuidador_id
     JOIN usuarios u ON u.id = c.usuario_id
     WHERE am.medicamento_id = $1
     ORDER BY am.fecha_hora DESC
     LIMIT 30`,
    [req.params.id],
  )
  return res.json(rows)
}
