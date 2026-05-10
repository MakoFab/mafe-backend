import { Request, Response } from 'express'
import { pool } from '../models/db'

// ── rangos normales ──────────────────────────────────────────
const RANGOS = {
  presion_sistolica:   { min: 90,   max: 139,  atMin: 80,  atMax: 159 },
  presion_diastolica:  { min: 60,   max: 89,   atMin: 50,  atMax: 99  },
  frecuencia_cardiaca: { min: 60,   max: 100,  atMin: 50,  atMax: 110 },
  temperatura:         { min: 36.0, max: 37.5, atMin: 35.5,atMax: 38.0},
  saturacion_o2:       { min: 95,   max: 100,  atMin: 92,  atMax: 100 },
  glucosa:             { min: 70,   max: 140,  atMin: 60,  atMax: 180 },
}

type Campo = keyof typeof RANGOS

function evaluarAlertas(data: Record<string, number | null>): string[] {
  const alertas: string[] = []
  const campos: { campo: Campo; label: string; unidad: string }[] = [
    { campo: 'presion_sistolica',   label: 'Presión sistólica',   unidad: 'mmHg' },
    { campo: 'presion_diastolica',  label: 'Presión diastólica',  unidad: 'mmHg' },
    { campo: 'frecuencia_cardiaca', label: 'Frecuencia cardíaca', unidad: 'bpm'  },
    { campo: 'temperatura',         label: 'Temperatura',         unidad: '°C'   },
    { campo: 'saturacion_o2',       label: 'Saturación O₂',      unidad: '%'    },
    { campo: 'glucosa',             label: 'Glucosa',             unidad: 'mg/dL'},
  ]
  for (const { campo, label, unidad } of campos) {
    const val = data[campo]
    if (val == null) continue
    const r = RANGOS[campo]
    if (val < r.min || val > r.max) {
      alertas.push(`${label}: ${val} ${unidad} (rango normal ${r.min}–${r.max})`)
    }
  }
  return alertas
}

// GET /vitales/resumen — último registro de cada residente activo
export async function resumenTodos(req: Request, res: Response) {
  const { rows } = await pool.query(`
    SELECT DISTINCT ON (r.id)
      r.id AS residente_id,
      r.nombre || ' ' || r.apellido AS residente,
      r.habitacion,
      sv.id,
      sv.fecha_hora,
      sv.presion_sistolica,
      sv.presion_diastolica,
      sv.frecuencia_cardiaca,
      sv.saturacion_o2,
      sv.temperatura,
      sv.glucosa,
      sv.peso,
      sv.alerta_generada,
      u.nombre || ' ' || u.apellido AS registrado_por
    FROM residentes r
    LEFT JOIN signos_vitales sv ON sv.residente_id = r.id
    LEFT JOIN usuarios u ON u.id = sv.registrado_por
    WHERE r.estado = 'activo'
    ORDER BY r.id, sv.fecha_hora DESC NULLS LAST
  `)
  return res.json(rows)
}

// GET /vitales/residente/:id?dias=30
export async function historial(req: Request, res: Response) {
  const dias = Math.min(90, Math.max(1, Number(req.query.dias) || 30))
  const { rows } = await pool.query(
    `SELECT sv.*, u.nombre || ' ' || u.apellido AS registrado_por
     FROM signos_vitales sv
     JOIN usuarios u ON u.id = sv.registrado_por
     WHERE sv.residente_id = $1
       AND sv.fecha_hora >= NOW() - MAKE_INTERVAL(days => $2)
     ORDER BY sv.fecha_hora ASC`,
    [req.params.id, dias],
  )
  return res.json(rows)
}

// POST /vitales
export async function registrar(req: Request, res: Response) {
  const {
    residente_id, presion_sistolica, presion_diastolica,
    frecuencia_cardiaca, frecuencia_resp, saturacion_o2,
    temperatura, glucosa, peso, talla, observaciones,
  } = req.body

  if (!residente_id) return res.status(400).json({ error: 'residente_id es requerido' })

  const alertas = evaluarAlertas({
    presion_sistolica, presion_diastolica,
    frecuencia_cardiaca, saturacion_o2, temperatura, glucosa,
  })
  const alerta_generada    = alertas.length > 0
  const alerta_descripcion = alertas.length > 0 ? alertas.join(' | ') : null

  const { rows } = await pool.query(
    `INSERT INTO signos_vitales
      (residente_id, registrado_por, presion_sistolica, presion_diastolica,
       frecuencia_cardiaca, frecuencia_resp, saturacion_o2, temperatura,
       glucosa, peso, talla, observaciones, alerta_generada, alerta_descripcion)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     RETURNING *`,
    [
      residente_id, req.usuario!.id,
      presion_sistolica ?? null, presion_diastolica ?? null,
      frecuencia_cardiaca ?? null, frecuencia_resp ?? null,
      saturacion_o2 ?? null, temperatura ?? null,
      glucosa ?? null, peso ?? null, talla ?? null,
      observaciones ?? null,
      alerta_generada, alerta_descripcion,
    ],
  )
  return res.status(201).json({ ...rows[0], alertas })
}
