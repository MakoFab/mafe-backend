import { Request, Response } from 'express'
import { pool } from '../models/db'

/* Obtiene el familiar y el residente asociado al usuario autenticado */
async function obtenerFamiliarResidente(usuarioId: string) {
  const { rows } = await pool.query(
    `SELECT f.id AS familiar_id, f.residente_id, f.parentesco,
            r.nombre || ' ' || r.apellido AS residente_nombre,
            r.habitacion, r.estado, r.foto_url,
            r.diagnosticos, r.alergias, r.nivel_dependencia,
            r.fecha_nacimiento,
            DATE_PART('year', AGE(r.fecha_nacimiento))::INT AS edad
     FROM familiares f
     JOIN residentes r ON r.id = f.residente_id
     WHERE f.usuario_id = $1 AND f.portal_activo = TRUE
     LIMIT 1`,
    [usuarioId],
  )
  return rows[0] ?? null
}

export async function resumenDia(req: Request, res: Response) {
  const familiar = await obtenerFamiliarResidente(req.usuario!.id)
  if (!familiar) return res.status(404).json({ error: 'Sin acceso a portal familiar' })

  const hoy = new Date().toISOString().slice(0, 10)

  // Último registro del día
  const { rows: registros } = await pool.query(
    `SELECT rd.turno, rd.fecha_hora, rd.estado_emocional,
            rd.desayuno_pct, rd.almuerzo_pct, rd.cena_pct, rd.hidratacion,
            rd.bano_realizado, rd.higiene_oral, rd.cambio_ropa,
            rd.movilidad, rd.actividad_fisica, rd.observaciones,
            u.nombre || ' ' || u.apellido AS cuidador
     FROM registros_diarios rd
     JOIN cuidadores c ON c.id = rd.cuidador_id
     JOIN usuarios u ON u.id = c.usuario_id
     WHERE rd.residente_id = $1 AND DATE(rd.fecha_hora) = $2
     ORDER BY rd.fecha_hora DESC`,
    [familiar.residente_id, hoy],
  )

  // Medicamentos activos (solo nombre y dosis, sin info clínica sensible)
  const { rows: medicamentos } = await pool.query(
    `SELECT nombre, dosis, unidad, frecuencia, horarios, con_comida
     FROM medicamentos
     WHERE residente_id = $1 AND activo = TRUE
     ORDER BY nombre`,
    [familiar.residente_id],
  )

  // Últimos signos vitales
  const { rows: vitales } = await pool.query(
    `SELECT presion_sistolica, presion_diastolica, frecuencia_cardiaca,
            temperatura, saturacion_o2, peso, fecha_hora
     FROM signos_vitales
     WHERE residente_id = $1
     ORDER BY fecha_hora DESC LIMIT 1`,
    [familiar.residente_id],
  )

  // Próxima visita
  const { rows: visitas } = await pool.query(
    `SELECT fecha_hora, estado, notas
     FROM visitas
     WHERE residente_id = $1 AND familiar_id = (
       SELECT id FROM familiares WHERE usuario_id = $2 LIMIT 1
     ) AND fecha_hora >= NOW()
     ORDER BY fecha_hora ASC LIMIT 1`,
    [familiar.residente_id, req.usuario!.id],
  )

  // Fotos recientes
  const { rows: fotos } = await pool.query(
    `SELECT url_archivo, thumbnail_url, descripcion, actividad, subido_en
     FROM fotos
     WHERE residente_id = $1 AND visible_familia = TRUE
     ORDER BY subido_en DESC LIMIT 4`,
    [familiar.residente_id],
  )

  return res.json({
    residente: familiar,
    registros_hoy: registros,
    medicamentos,
    ultimo_vital: vitales[0] ?? null,
    proxima_visita: visitas[0] ?? null,
    fotos_recientes: fotos,
  })
}

export async function actividades(req: Request, res: Response) {
  const familiar = await obtenerFamiliarResidente(req.usuario!.id)
  if (!familiar) return res.status(404).json({ error: 'Sin acceso a portal familiar' })

  const dias = Math.min(30, Math.max(1, Number(req.query.dias) || 7))
  const { rows } = await pool.query(
    `SELECT rd.turno, rd.fecha_hora, rd.estado_emocional,
            rd.desayuno_pct, rd.almuerzo_pct, rd.cena_pct, rd.hidratacion,
            rd.bano_realizado, rd.higiene_oral, rd.cambio_ropa,
            rd.movilidad, rd.actividad_fisica, rd.observaciones, rd.novedades,
            u.nombre || ' ' || u.apellido AS cuidador
     FROM registros_diarios rd
     JOIN cuidadores c ON c.id = rd.cuidador_id
     JOIN usuarios u ON u.id = c.usuario_id
     WHERE rd.residente_id = $1
       AND rd.fecha_hora >= NOW() - MAKE_INTERVAL(days => $2)
     ORDER BY rd.fecha_hora DESC`,
    [familiar.residente_id, dias],
  )
  return res.json(rows)
}

export async function dashboardFamilia(req: Request, res: Response) {
  const familiar = await obtenerFamiliarResidente(req.usuario!.id)
  if (!familiar) return res.status(404).json({ error: 'Sin acceso a portal familiar' })

  const rId = familiar.residente_id
  const uId = req.usuario!.id

  const [
    registrosHoy, medicamentos, vitalesSemana,
    estadoSemana, visitas, fotos, noLeidos,
  ] = await Promise.all([
    // Registros del día de hoy
    pool.query(`
      SELECT rd.turno, rd.fecha_hora, rd.estado_emocional,
             rd.desayuno_pct, rd.almuerzo_pct, rd.cena_pct, rd.hidratacion,
             rd.bano_realizado, rd.higiene_oral, rd.cambio_ropa,
             rd.movilidad, rd.actividad_fisica, rd.observaciones, rd.novedades,
             u.nombre || ' ' || u.apellido AS cuidador
      FROM registros_diarios rd
      JOIN cuidadores c ON c.id = rd.cuidador_id
      JOIN usuarios u ON u.id = c.usuario_id
      WHERE rd.residente_id = $1 AND DATE(rd.fecha_hora) = CURRENT_DATE
      ORDER BY rd.fecha_hora DESC
    `, [rId]),

    // Medicamentos activos con estado de administración de hoy
    pool.query(`
      SELECT m.nombre, m.dosis, m.unidad, m.frecuencia, m.horarios, m.via, m.con_comida,
             CASE
               WHEN am.id IS NULL        THEN 'pendiente'
               WHEN am.administrado      THEN 'administrado'
               ELSE 'omitido'
             END AS estado,
             am.fecha_hora AS administrado_en
      FROM medicamentos m
      LEFT JOIN administracion_medicamentos am
        ON am.medicamento_id = m.id AND DATE(am.fecha_hora) = CURRENT_DATE
      WHERE m.residente_id = $1 AND m.activo = TRUE
      ORDER BY m.nombre
    `, [rId]),

    // Vitales últimos 7 días (un registro por día, el más reciente)
    pool.query(`
      SELECT DISTINCT ON (DATE(fecha_hora))
        DATE(fecha_hora)::text AS dia,
        presion_sistolica, presion_diastolica,
        frecuencia_cardiaca, saturacion_o2, temperatura, glucosa, peso, fecha_hora
      FROM signos_vitales
      WHERE residente_id = $1 AND fecha_hora >= NOW() - INTERVAL '7 days'
      ORDER BY DATE(fecha_hora) DESC, fecha_hora DESC
    `, [rId]),

    // Estado emocional últimos 7 días
    pool.query(`
      SELECT DISTINCT ON (DATE(fecha_hora))
        DATE(fecha_hora)::text AS dia,
        estado_emocional
      FROM registros_diarios
      WHERE residente_id = $1
        AND fecha_hora >= NOW() - INTERVAL '7 days'
        AND estado_emocional IS NOT NULL
      ORDER BY DATE(fecha_hora) DESC, fecha_hora DESC
    `, [rId]),

    // Próximas 3 visitas del residente
    pool.query(`
      SELECT fecha_hora, duracion_min, estado, notas, tipo
      FROM visitas
      WHERE residente_id = $1 AND fecha_hora >= NOW()
      ORDER BY fecha_hora ASC LIMIT 3
    `, [rId]),

    // Fotos recientes (últimas 6)
    pool.query(`
      SELECT f.url_archivo, f.thumbnail_url, f.descripcion, f.actividad, f.subido_en,
             u.nombre || ' ' || u.apellido AS subido_por
      FROM fotos f
      JOIN usuarios u ON u.id = f.subido_por
      WHERE f.residente_id = $1 AND f.visible_familia = TRUE
      ORDER BY f.subido_en DESC LIMIT 6
    `, [rId]),

    // Mensajes no leídos
    pool.query(`
      SELECT COUNT(*) AS no_leidos
      FROM mensajes
      WHERE residente_id = $1 AND remitente_id != $2 AND leido = FALSE
    `, [rId, uId]),
  ])

  return res.json({
    residente:          familiar,
    registros_hoy:      registrosHoy.rows,
    medicamentos:       medicamentos.rows,
    vitales_semana:     vitalesSemana.rows,
    estado_semana:      estadoSemana.rows,
    proximas_visitas:   visitas.rows,
    fotos_recientes:    fotos.rows,
    mensajes_no_leidos: Number(noLeidos.rows[0]?.no_leidos ?? 0),
  })
}

export async function fotos(req: Request, res: Response) {
  const familiar = await obtenerFamiliarResidente(req.usuario!.id)
  if (!familiar) return res.status(404).json({ error: 'Sin acceso a portal familiar' })

  const { rows } = await pool.query(
    `SELECT f.url_archivo, f.thumbnail_url, f.descripcion,
            f.actividad, f.subido_en,
            u.nombre || ' ' || u.apellido AS subido_por
     FROM fotos f
     JOIN usuarios u ON u.id = f.subido_por
     WHERE f.residente_id = $1 AND f.visible_familia = TRUE
     ORDER BY f.subido_en DESC`,
    [familiar.residente_id],
  )
  return res.json(rows)
}

export async function listarMensajes(req: Request, res: Response) {
  const familiar = await obtenerFamiliarResidente(req.usuario!.id)
  if (!familiar) return res.status(404).json({ error: 'Sin acceso a portal familiar' })

  const { rows } = await pool.query(
    `SELECT m.id, m.contenido, m.enviado_en, m.leido,
            u.nombre || ' ' || u.apellido AS remitente,
            u.rol AS rol_remitente,
            u.id = $2 AS es_mio
     FROM mensajes m
     JOIN usuarios u ON u.id = m.remitente_id
     WHERE m.residente_id = $1
     ORDER BY m.enviado_en ASC`,
    [familiar.residente_id, req.usuario!.id],
  )

  // Marcar como leídos los mensajes que no son del familiar
  await pool.query(
    `UPDATE mensajes SET leido = TRUE, leido_en = NOW()
     WHERE residente_id = $1
       AND remitente_id != $2
       AND leido = FALSE`,
    [familiar.residente_id, req.usuario!.id],
  )

  return res.json(rows)
}

export async function enviarMensaje(req: Request, res: Response) {
  const familiar = await obtenerFamiliarResidente(req.usuario!.id)
  if (!familiar) return res.status(404).json({ error: 'Sin acceso a portal familiar' })

  const { contenido } = req.body
  if (!contenido?.trim()) return res.status(400).json({ error: 'El mensaje no puede estar vacío' })

  const { rows } = await pool.query(
    `INSERT INTO mensajes (remitente_id, residente_id, contenido)
     VALUES ($1, $2, $3)
     RETURNING id, contenido, enviado_en`,
    [req.usuario!.id, familiar.residente_id, contenido.trim()],
  )
  return res.status(201).json(rows[0])
}

export async function listarVisitas(req: Request, res: Response) {
  const familiar = await obtenerFamiliarResidente(req.usuario!.id)
  if (!familiar) return res.status(404).json({ error: 'Sin acceso a portal familiar' })

  const { rows: famRows } = await pool.query(
    'SELECT id FROM familiares WHERE usuario_id = $1 LIMIT 1',
    [req.usuario!.id],
  )
  const familiar_id = famRows[0]?.id

  const { rows } = await pool.query(
    `SELECT id, fecha_hora, duracion_min, estado, notas
     FROM visitas
     WHERE residente_id = $1 AND familiar_id = $2
     ORDER BY fecha_hora DESC LIMIT 20`,
    [familiar.residente_id, familiar_id],
  )
  return res.json(rows)
}

export async function agendarVisita(req: Request, res: Response) {
  const familiar = await obtenerFamiliarResidente(req.usuario!.id)
  if (!familiar) return res.status(404).json({ error: 'Sin acceso a portal familiar' })

  const { fecha_hora, notas } = req.body
  if (!fecha_hora) return res.status(400).json({ error: 'La fecha y hora son requeridas' })

  const { rows: famRows } = await pool.query(
    'SELECT id FROM familiares WHERE usuario_id = $1 LIMIT 1',
    [req.usuario!.id],
  )
  const familiar_id = famRows[0]?.id

  const { rows } = await pool.query(
    `INSERT INTO visitas (residente_id, familiar_id, fecha_hora, notas, tipo, estado)
     VALUES ($1, $2, $3, $4, 'familiar', 'pendiente')
     RETURNING *`,
    [familiar.residente_id, familiar_id, fecha_hora, notas ?? null],
  )
  return res.status(201).json(rows[0])
}
