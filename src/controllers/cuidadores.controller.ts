import { Request, Response } from 'express'
import { pool } from '../models/db'

export async function listar(_req: Request, res: Response) {
  const { rows } = await pool.query(`
    SELECT
      c.id, c.especialidad, c.turno, c.turno_inicio, c.turno_fin,
      c.fecha_contrato, c.activo, c.creado_en,
      u.id           AS usuario_id,
      u.nombre, u.apellido, u.email, u.telefono, u.foto_url,
      COUNT(cr.residente_id) FILTER (WHERE cr.activo = TRUE) AS total_residentes
    FROM cuidadores c
    JOIN usuarios u ON u.id = c.usuario_id
    LEFT JOIN cuidador_residente cr ON cr.cuidador_id = c.id
    GROUP BY c.id, u.id
    ORDER BY u.apellido, u.nombre
  `)
  return res.json(rows)
}

export async function obtener(req: Request, res: Response) {
  const { rows } = await pool.query(`
    SELECT
      c.id, c.especialidad, c.turno, c.turno_inicio, c.turno_fin,
      c.fecha_contrato, c.activo, c.creado_en,
      u.id AS usuario_id, u.nombre, u.apellido, u.email, u.telefono, u.foto_url
    FROM cuidadores c
    JOIN usuarios u ON u.id = c.usuario_id
    WHERE c.id = $1
  `, [req.params.id])
  if (!rows[0]) return res.status(404).json({ error: 'Cuidador no encontrado' })

  const { rows: residentes } = await pool.query(`
    SELECT r.id, r.nombre, r.apellido, r.habitacion, r.estado, cr.fecha_inicio
    FROM cuidador_residente cr
    JOIN residentes r ON r.id = cr.residente_id
    WHERE cr.cuidador_id = $1 AND cr.activo = TRUE
    ORDER BY r.habitacion
  `, [req.params.id])

  return res.json({ ...rows[0], residentes })
}

export async function crear(req: Request, res: Response) {
  const {
    nombre, apellido, email, telefono, password,
    especialidad, turno, turno_inicio, turno_fin, fecha_contrato,
  } = req.body

  if (!nombre || !apellido || !email || !password) {
    return res.status(400).json({ error: 'nombre, apellido, email y password son requeridos' })
  }

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    const { rows: u } = await client.query(`
      INSERT INTO usuarios (nombre, apellido, email, password_hash, rol, telefono)
      VALUES ($1,$2,$3, crypt($4, gen_salt('bf')), 'cuidador', $5)
      RETURNING id
    `, [nombre, apellido, email.toLowerCase(), password, telefono ?? null])

    const { rows: c } = await client.query(`
      INSERT INTO cuidadores (usuario_id, especialidad, turno, turno_inicio, turno_fin, fecha_contrato)
      VALUES ($1,$2,$3,$4,$5,$6)
      RETURNING id
    `, [u[0].id, especialidad ?? null, turno ?? null, turno_inicio ?? null, turno_fin ?? null, fecha_contrato ?? null])

    await client.query('COMMIT')
    return res.status(201).json({ id: c[0].id, usuario_id: u[0].id })
  } catch (err: any) {
    await client.query('ROLLBACK')
    if (err.code === '23505') return res.status(409).json({ error: 'El correo ya está registrado' })
    throw err
  } finally {
    client.release()
  }
}

export async function actualizar(req: Request, res: Response) {
  const permitidosCuidador = ['especialidad', 'turno', 'turno_inicio', 'turno_fin', 'fecha_contrato', 'activo']
  const permitidosUsuario  = ['nombre', 'apellido', 'telefono']

  const camposCuidador = Object.fromEntries(
    Object.entries(req.body).filter(([k]) => permitidosCuidador.includes(k))
  )
  const camposUsuario = Object.fromEntries(
    Object.entries(req.body).filter(([k]) => permitidosUsuario.includes(k))
  )

  const client = await pool.connect()
  try {
    await client.query('BEGIN')

    if (Object.keys(camposCuidador).length) {
      const sets = Object.keys(camposCuidador).map((k, i) => `${k} = $${i + 2}`).join(', ')
      await client.query(
        `UPDATE cuidadores SET ${sets} WHERE id = $1`,
        [req.params.id, ...Object.values(camposCuidador)]
      )
    }

    if (Object.keys(camposUsuario).length) {
      const sets = Object.keys(camposUsuario).map((k, i) => `${k} = $${i + 2}`).join(', ')
      await client.query(
        `UPDATE usuarios SET ${sets} WHERE id = (SELECT usuario_id FROM cuidadores WHERE id = $1)`,
        [req.params.id, ...Object.values(camposUsuario)]
      )
    }

    await client.query('COMMIT')
    return res.json({ ok: true })
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

export async function asignarResidente(req: Request, res: Response) {
  const { residente_id } = req.body
  if (!residente_id) return res.status(400).json({ error: 'residente_id requerido' })

  await pool.query(`
    INSERT INTO cuidador_residente (cuidador_id, residente_id)
    VALUES ($1, $2)
    ON CONFLICT (cuidador_id, residente_id, fecha_inicio) DO NOTHING
  `, [req.params.id, residente_id])
  return res.json({ ok: true })
}

export async function desasignarResidente(req: Request, res: Response) {
  await pool.query(`
    UPDATE cuidador_residente SET activo = FALSE
    WHERE cuidador_id = $1 AND residente_id = $2
  `, [req.params.id, req.params.residente_id])
  return res.json({ ok: true })
}
