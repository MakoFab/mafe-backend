import { Request, Response } from 'express'
import { pool } from '../models/db'

export async function metricas(_req: Request, res: Response) {
  const [
    residentes,
    medicamentos,
    incidentes,
    visitas,
    registrosHoy,
    alertasVitales,
  ] = await Promise.all([
    // Residentes activos totales y por dependencia
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE estado = 'activo')        AS activos,
        COUNT(*) FILTER (WHERE estado = 'hospitalizado') AS hospitalizados,
        COUNT(*) FILTER (WHERE nivel_dependencia = 'total' AND estado = 'activo') AS dependencia_total
      FROM residentes
    `),
    // Medicamentos pendientes hoy
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE am.id IS NULL OR NOT am.administrado) AS pendientes,
        COUNT(*) FILTER (WHERE am.administrado = TRUE)               AS administrados
      FROM medicamentos m
      JOIN residentes r ON r.id = m.residente_id
      LEFT JOIN administracion_medicamentos am
        ON am.medicamento_id = m.id AND DATE(am.fecha_hora) = CURRENT_DATE
      WHERE m.activo = TRUE AND r.estado = 'activo'
    `),
    // Incidentes abiertos y de hoy
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE NOT resuelto)                                      AS abiertos,
        COUNT(*) FILTER (WHERE DATE(fecha_hora) = CURRENT_DATE)                  AS hoy,
        COUNT(*) FILTER (WHERE severidad IN ('grave','critico') AND NOT resuelto) AS graves
      FROM incidentes
    `),
    // Visitas de hoy
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE DATE(fecha_hora) = CURRENT_DATE AND estado != 'cancelada') AS hoy,
        COUNT(*) FILTER (WHERE DATE(fecha_hora) = CURRENT_DATE AND estado = 'confirmada') AS confirmadas
      FROM visitas
    `),
    // Registros de turno de hoy
    pool.query(`
      SELECT COUNT(DISTINCT residente_id) AS residentes_registrados
      FROM registros_diarios
      WHERE DATE(fecha_hora) = CURRENT_DATE
    `),
    // Alertas de signos vitales recientes (valores fuera de rango)
    pool.query(`
      SELECT sv.residente_id,
             r.nombre || ' ' || r.apellido AS residente,
             r.habitacion,
             sv.presion_sistolica, sv.presion_diastolica,
             sv.frecuencia_cardiaca, sv.temperatura, sv.saturacion_o2, sv.glucosa,
             sv.fecha_hora
      FROM signos_vitales sv
      JOIN residentes r ON r.id = sv.residente_id
      WHERE r.estado = 'activo'
        AND sv.fecha_hora >= NOW() - INTERVAL '24 hours'
        AND (
          sv.presion_sistolica  > 160 OR sv.presion_sistolica  < 90  OR
          sv.frecuencia_cardiaca > 100 OR sv.frecuencia_cardiaca < 50 OR
          sv.temperatura        > 38  OR sv.temperatura        < 35.5 OR
          sv.saturacion_o2      < 92  OR
          sv.glucosa            > 250 OR sv.glucosa            < 70
        )
      ORDER BY sv.fecha_hora DESC
      LIMIT 5
    `),
  ])

  // Feed de actividad reciente (últimos 10 eventos entre registros e incidentes)
  const { rows: actividadReciente } = await pool.query(`
    SELECT 'registro' AS tipo, rd.fecha_hora,
           r.nombre || ' ' || r.apellido AS residente,
           r.habitacion,
           u.nombre || ' ' || u.apellido AS usuario,
           rd.turno AS detalle, NULL AS severidad
    FROM registros_diarios rd
    JOIN residentes r ON r.id = rd.residente_id
    JOIN cuidadores c ON c.id = rd.cuidador_id
    JOIN usuarios u   ON u.id = c.usuario_id
    WHERE rd.fecha_hora >= NOW() - INTERVAL '12 hours'

    UNION ALL

    SELECT 'incidente' AS tipo, i.fecha_hora,
           r.nombre || ' ' || r.apellido AS residente,
           r.habitacion,
           u.nombre || ' ' || u.apellido AS usuario,
           i.tipo AS detalle, i.severidad
    FROM incidentes i
    JOIN residentes r ON r.id = i.residente_id
    JOIN usuarios u   ON u.id = i.reportado_por
    WHERE i.fecha_hora >= NOW() - INTERVAL '12 hours'

    ORDER BY fecha_hora DESC
    LIMIT 10
  `)

  return res.json({
    residentes:  residentes.rows[0],
    medicamentos: medicamentos.rows[0],
    incidentes:  incidentes.rows[0],
    visitas:     visitas.rows[0],
    registros:   registrosHoy.rows[0],
    alertas_vitales: alertasVitales.rows,
    actividad_reciente: actividadReciente,
  })
}
