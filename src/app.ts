import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import path from 'path'
import dotenv from 'dotenv'
import routes from './routes'
import { manejadorErrores } from './middleware/errores.middleware'

dotenv.config()

const app = express()

app.use(helmet())
app.use(cors({ origin: process.env.FRONTEND_URL, credentials: true }))
app.use(morgan('dev'))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')))

app.use('/api', routes)

app.get('/api/health', (_req, res) => {
  res.json({ estado: 'ok', version: '1.0.0', timestamp: new Date().toISOString() })
})

app.use(manejadorErrores)

export default app
