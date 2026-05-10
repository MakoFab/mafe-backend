import { Request, Response } from 'express'
import { pool } from '../models/db'

// ── helpers ──────────────────────────────────────────────────────────────────

function getTurno(hora: number): 'mañana' | 'tarde' | 'noche' {
  if (hora >= 6 && hora < 14) return 'mañana'
  if (hora >= 14 && hora < 22) return 'tarde'
  return 'noche'
}

function defaultDesde(): string {
  const d = new Date()
  d.setDate(d.getDate() - 30)
  return d.toISOString().split('T')[0]
}

function defaultHasta(): string {
  return new Date().toISOString().split('T')[0]
}

// ── GET /api/reportes/residente/:id?desde=&hasta= ─────────────────────────

export async function reporteResidente(req: Request, res: Response) {
  const { id } = req.params
  const desde = (req.query.desde as string) || defaultDesde()
  const hasta = (req.query.hasta as string) || defaultHasta()

  try {
    const [
      residenteResult,
      vitalesResult,
      vitalesResumenResult,
      alertasResult,
      medicamentosResult,
      actividadesResult,
      incidentesResult,
    ] = await Promise.all([
      // Residente completo con edad calculada
      pool.query(
        `SELECT r.*,
                DATE_PART('year', AGE(r.fecha_nacimiento)) AS edad
         FROM residentes r
         WHERE r.id = $1`,
        [id],
      ),

      // Signos vitales en período con nombre del registrador
      pool.query(
        `SELECT sv.*,
                u.nombre || ' ' || u.apellido AS registrado_por_nombre
         FROM signos_vitales sv
         LEFT JOIN usuarios u ON u.id = sv.registrado_por
         WHERE sv.residente_id = $1
           AND sv.fecha_hora::date BETWEEN $2::date AND $3::date
         ORDER BY sv.fecha_hora DESC
         LIMIT 200`,
        [id, desde, hasta],
      ),

      // Resumen estadístico de vitales
      pool.query(
        `SELECT
           ROUND(AVG(presion_sistolica)::numeric, 1)  AS avg_sistolica,
           ROUND(AVG(presion_diastolica)::numeric, 1) AS avg_diastolica,
           ROUND(AVG(glucosa)::numeric, 1)            AS avg_glucosa,
           ROUND(AVG(temperatura)::numeric, 2)        AS avg_temperatura,
           ROUND(AVG(peso)::numeric, 1)               AS avg_peso,
           MIN(saturacion_o2)                         AS min_spo2,
           MAX(presion_sistolica)                     AS max_sistolica
         FROM signos_vitales
         WHERE residente_id = $1
           AND fecha_hora::date BETWEEN $2::date AND $3::date`,
        [id, desde, hasta],
      ),

      // Alertas clínicas (signos vitales con alerta_generada = true)
      pool.query(
        `SELECT sv.*,
                sv.alerta_descripcion,
                u.nombre || ' ' || u.apellido AS registrado_por_nombre
         FROM signos_vitales sv
         LEFT JOIN usuarios u ON u.id = sv.registrado_por
         WHERE sv.residente_id = $1
           AND sv.fecha_hora::date BETWEEN $2::date AND $3::date
           AND sv.alerta_generada = TRUE
         ORDER BY sv.fecha_hora DESC`,
        [id, desde, hasta],
      ),

      // Medicamentos con adherencia calculada en el período
      pool.query(
        `SELECT
           m.nombre,
           m.dosis,
           m.unidad,
           m.via,
           m.frecuencia,
           COUNT(am.id)                                                          AS total_administradas,
           COUNT(DISTINCT am.fecha_hora::date)                                   AS dias_administrados,
           ($3::date - $2::date + 1)                                             AS dias_periodo,
           ROUND(
             COUNT(am.id) * 100.0 /
             NULLIF(($3::date - $2::date + 1), 0)
           , 1)                                                                   AS adherencia_pct,
           COUNT(am.id)                                                           AS total_programadas
         FROM medicamentos m
         LEFT JOIN administracion_medicamentos am
           ON am.medicamento_id = m.id
           AND am.fecha_hora::date BETWEEN $2::date AND $3::date
           AND am.administrado = TRUE
         WHERE m.residente_id = $1
           AND m.activo = TRUE
         GROUP BY m.id, m.nombre, m.dosis, m.unidad, m.via, m.frecuencia
         ORDER BY m.nombre`,
        [id, desde, hasta],
      ),

      // Actividades / registros diarios en período con nombre del cuidador
      pool.query(
        `SELECT rd.*,
                u.nombre || ' ' || u.apellido AS cuidador_nombre
         FROM registros_diarios rd
         JOIN cuidadores c ON c.id = rd.cuidador_id
         JOIN usuarios u   ON u.id = c.usuario_id
         WHERE rd.residente_id = $1
           AND rd.fecha_hora::date BETWEEN $2::date AND $3::date
         ORDER BY rd.fecha_hora DESC
         LIMIT 100`,
        [id, desde, hasta],
      ),

      // Incidentes en período
      pool.query(
        `SELECT
           i.id, i.tipo, i.severidad, i.descripcion, i.accion_tomada,
           i.fecha_hora, i.resuelto,
           i.resuelto_en,
           u.nombre || ' ' || u.apellido AS reportado_por_nombre,
           ur.nombre || ' ' || ur.apellido AS resuelto_por_nombre
         FROM incidentes i
         JOIN usuarios u ON u.id = i.reportado_por
         LEFT JOIN usuarios ur ON ur.id = i.resuelto_por
         WHERE i.residente_id = $1
           AND i.fecha_hora::date BETWEEN $2::date AND $3::date
         ORDER BY i.fecha_hora DESC`,
        [id, desde, hasta],
      ),
    ])

    if (!residenteResult.rows[0]) {
      return res.status(404).json({ error: 'Residente no encontrado' })
    }

    return res.json({
      residente:        residenteResult.rows[0],
      vitales:          vitalesResult.rows,
      vitales_resumen:  vitalesResumenResult.rows[0] ?? {},
      alertas_clinicas: alertasResult.rows,
      medicamentos:     medicamentosResult.rows,
      actividades:      actividadesResult.rows,
      incidentes:       incidentesResult.rows,
      periodo:          { desde, hasta },
    })
  } catch (err) {
    console.error('Error en reporteResidente:', err)
    return res.status(500).json({ error: 'Error generando datos del reporte' })
  }
}

// ── GET /api/reportes/turno ───────────────────────────────────────────────

export async function reporteTurno(req: Request, res: Response) {
  const ahora = new Date()
  const hora  = ahora.getHours()
  const turno = getTurno(hora)
  const fecha = ahora.toISOString().split('T')[0]

  try {
    // Todos los residentes activos
    const { rows: residentes } = await pool.query(`
      SELECT id, nombre || ' ' || apellido AS nombre, habitacion, nivel_dependencia
      FROM residentes
      WHERE estado = 'activo'
      ORDER BY habitacion NULLS LAST, apellido
    `)

    if (residentes.length === 0) {
      return res.json({
        fecha,
        turno,
        generado_en: ahora.toISOString(),
        residentes: [],
        resumen: {
          total_residentes: 0, con_registro: 0, sin_registro: 0,
          total_incidentes_hoy: 0, total_meds_pendientes: 0,
        },
      })
    }

    const ids = residentes.map((r: { id: string }) => r.id)
    const placeholders = ids.map((_: string, i: number) => `$${i + 1}`).join(',')

    // Registros de hoy por residente
    const { rows: registrosHoy } = await pool.query(
      `SELECT rd.residente_id,
              rd.turno, rd.estado_emocional,
              rd.desayuno_pct, rd.almuerzo_pct, rd.cena_pct,
              rd.observaciones,
              u.nombre || ' ' || u.apellido AS cuidador_nombre
       FROM registros_diarios rd
       JOIN cuidadores c ON c.id = rd.cuidador_id
       JOIN usuarios u   ON u.id = c.usuario_id
       WHERE rd.residente_id IN (${placeholders})
         AND DATE(rd.fecha_hora) = CURRENT_DATE
       ORDER BY rd.fecha_hora DESC`,
      ids,
    )

    // Medicamentos de hoy por residente
    const { rows: medsHoy } = await pool.query(
      `SELECT m.residente_id,
              COUNT(m.id)                                              AS total,
              COUNT(am.id) FILTER (WHERE am.administrado = TRUE)      AS administrados,
              COUNT(am.id) FILTER (WHERE am.administrado = FALSE OR am.id IS NULL) AS pendientes
       FROM medicamentos m
       LEFT JOIN administracion_medicamentos am
         ON am.medicamento_id = m.id AND DATE(am.fecha_hora) = CURRENT_DATE
       WHERE m.residente_id IN (${placeholders})
         AND m.activo = TRUE
       GROUP BY m.residente_id`,
      ids,
    )

    // Incidentes de hoy por residente
    const { rows: incidentesHoy } = await pool.query(
      `SELECT residente_id, COUNT(*) AS total
       FROM incidentes
       WHERE residente_id IN (${placeholders})
         AND DATE(fecha_hora) = CURRENT_DATE
       GROUP BY residente_id`,
      ids,
    )

    // Indexar por residente_id
    const regMap: Record<string, (typeof registrosHoy)[0]>    = {}
    const medsMap: Record<string, (typeof medsHoy)[0]>        = {}
    const incMap: Record<string, { total: string }>           = {}

    for (const r of registrosHoy) {
      if (!regMap[r.residente_id]) regMap[r.residente_id] = r
    }
    for (const m of medsHoy)       medsMap[m.residente_id] = m
    for (const i of incidentesHoy) incMap[i.residente_id]  = i

    let conRegistro = 0
    let totalIncidentes = 0
    let totalPendientes = 0

    const residentesConDatos = residentes.map((r: { id: string; nombre: string; habitacion: string; nivel_dependencia: string }) => {
      const reg  = regMap[r.id] ?? null
      const meds = medsMap[r.id]
      const inc  = incMap[r.id]

      if (reg) conRegistro++
      const incHoy = inc ? Number(inc.total) : 0
      totalIncidentes += incHoy
      const medsPend = meds ? Number(meds.pendientes) : 0
      totalPendientes += medsPend

      return {
        nombre:            r.nombre,
        habitacion:        r.habitacion,
        nivel_dependencia: r.nivel_dependencia,
        registro_hoy: reg ? {
          turno:           reg.turno,
          estado_emocional: reg.estado_emocional,
          desayuno_pct:    reg.desayuno_pct,
          almuerzo_pct:    reg.almuerzo_pct,
          cena_pct:        reg.cena_pct,
          observaciones:   reg.observaciones,
          cuidador_nombre: reg.cuidador_nombre,
        } : null,
        meds_total:        meds ? Number(meds.total) : 0,
        meds_administrados: meds ? Number(meds.administrados) : 0,
        meds_pendientes:   medsPend,
        incidentes_hoy:    incHoy,
      }
    })

    return res.json({
      fecha,
      turno,
      generado_en: ahora.toISOString(),
      residentes: residentesConDatos,
      resumen: {
        total_residentes:      residentes.length,
        con_registro:          conRegistro,
        sin_registro:          residentes.length - conRegistro,
        total_incidentes_hoy:  totalIncidentes,
        total_meds_pendientes: totalPendientes,
      },
    })
  } catch (err) {
    console.error('Error en reporteTurno:', err)
    return res.status(500).json({ error: 'Error generando reporte de turno' })
  }
}
