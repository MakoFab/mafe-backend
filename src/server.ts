import app from './app'
import { pool } from './models/db'

const PORT = process.env.PORT || 4000

async function iniciar() {
  try {
    await pool.query('SELECT 1')
    console.log('✅ Conectado a PostgreSQL (mafe_db)')
    app.listen(PORT, () => {
      console.log(`🚀 Servidor Mafe corriendo en http://localhost:${PORT}`)
      console.log(`   Health: http://localhost:${PORT}/api/health`)
    })
  } catch (err) {
    console.error('❌ Error al conectar a la base de datos:', err)
    process.exit(1)
  }
}

iniciar()
