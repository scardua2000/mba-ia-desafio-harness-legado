import { Router } from 'express'
import { checkDatabase } from '../../services/dependencies'
import { log } from '../../logger'

const router = Router()

router.get('/', async (_req, res) => {
  try {
    await checkDatabase()
    res.json({ status: 'ok', db: 'ok' })
  } catch (err) {
    log('health: banco fora', err)
    res.status(503).json({ error: 'db_unavailable', message: 'Banco de dados não responde' })
  }
})

export default router
