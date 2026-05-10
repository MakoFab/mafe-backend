import { Request, Response } from 'express'
import { pool } from '../models/db'

export async function listar(req: Request, res: Response) {
  const { residente_id, fecha, turno, limit = '50' } = req.query

  let query = `
    SELECT rd.*,
           res.nombre || ' ' || res.apellido AS residente_nombre,
           res.habitacion,
           u.nombre || ' ' || u.apellido AS cuidador_nombre
    FROM registros_diarios rd
    JOIN residentes res ON rd.residente_id = res.id
    JOIN cuidadores c ON rd.cuidador_id = c.id
    JOIN usuarios u ON c.usuario_id = u.id
    WHERE 1=1`
  const params: unknown[] = []

  if (residente_id) { params.push(residente_id); query += ` AND rd.residente_id = $${params.length}` }
  if (turno)        { params.push(turno);        query += ` AND rd.turno = $${params.length}` }
  if (fecha) {
    params.push(fecha)
    query += ` AND DATE(rd.fecha_hora) = $${params.length}`
  } else {
    query += ` AND DATE(rd.fecha_hora) = CURRENT_DATE`
  }

  query += ` ORDER BY rd.fecha_hora DESC LIMIT $${params.length + 1}`
  params.push(limit)

  const { rows } = await pool.query(query, params)
  return res.json(rows)
}

export async function obtener(req: Request, res: Response) {
  const { rows } = await pool.query(
    `SELECT rd.*,
            res.nombre || ' ' || res.apellido AS residente_nombre,
            res.habitacion,
            u.nombre || ' ' || u.apellido AS cuidador_nombre
     FROM registros_diarios rd
     JOIN residentes res ON rd.residente_id = res.id
     JOIN cuidadores c ON rd.cuidador_id = c.id
     JOIN usuarios u ON c.usuario_id = u.id
     WHERE rd.id = $1`,
    [req.params.id],
  )
  if (!rows[0]) return res.status(404).json({ error: 'Registro no encontrado' })
  return res.json(rows[0])
}

export async function crear(req: Request, res: Response) {
  const {
    residente_id, turno,
    desayuno_pct, almuerzo_pct, cena_pct, hidratacion,
    bano_realizado, higiene_oral, cambio_ropa,
    movilidad, actividad_fisica,
    estado_emocional,
    horas_sueno, calidad_sueno,
    miccion, deposicion,
    observaciones, novedades, tipo,
  } = req.body

  if (!residente_id || !turno) {
    return res.status(400).json({ error: 'residente_id y turno son requeridos' })
  }

  const { rows: cRows } = await pool.query(
    'SELECT id FROM cuidadores WHERE usuario_id = $1 AND activo = TRUE',
    [req.usuario!.id],
  )
  const cuidador_id = cRows[0]?.id
  if (!cuidador_id) {
    return res.status(400).json({ error: 'El usuario no tiene perfil de cuidador activo' })
  }

  const { rows } = await pool.query(
    `INSERT INTO registros_diarios
      (residente_id, cuidador_id, turno,
       desayuno_pct, almuerzo_pct, cena_pct, hidratacion,
       bano_realizado, higiene_oral, cambio_ropa,
       movilidad, actividad_fisica,
       estado_emocional,
       horas_sueno, calidad_sueno,
       miccion, deposicion,
       observaciones, novedades, tipo)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
     RETURNING *`,
    [
      residente_id, cuidador_id, turno,
      desayuno_pct ?? null, almuerzo_pct ?? null, cena_pct ?? null, hidratacion ?? null,
      bano_realizado ?? false, higiene_oral ?? false, cambio_ropa ?? false,
      movilidad ?? null, actividad_fisica ?? null,
      estado_emocional ?? null,
      horas_sueno ?? null, calidad_sueno ?? null,
      miccion ?? null, deposicion ?? null,
      observaciones ?? null, novedades ?? null, tipo ?? 'general',
    ],
  )
  return res.status(201).json(rows[0])
}

export async function residentesDelTurno(req: Request, res: Response) {
  const { turno } = req.query
  const turnoActual = turno ?? detectarTurnoActual()

  const { rows } = await pool.query(
    `SELECT r.id, r.nombre, r.apellido, r.habitacion, r.nivel_dependencia,
            EXISTS(
              SELECT 1 FROM registros_diarios rd
              WHERE rd.residente_id = r.id
                AND rd.turno = $1
                AND DATE(rd.fecha_hora) = CURRENT_DATE
            ) AS tiene_registro_hoy
     FROM residentes r
     JOIN cuidador_residente cr ON cr.residente_id = r.id
     JOIN cuidadores c ON c.id = cr.cuidador_id
     WHERE c.usuario_id = $2
       AND cr.activo = TRUE
       AND r.estado = 'activo'
     ORDER BY r.apellido`,
    [turnoActual, req.usuario!.id],
  )
  return res.json({ turno: turnoActual, residentes: rows })
}

function detectarTurnoActual(): string {
  const hora = new Date().getHours()
  if (hora >= 6 && hora < 14)  return 'mañana'
  if (hora >= 14 && hora < 22) return 'tarde'
  return 'noche'
}
