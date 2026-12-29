import { Router } from 'express'
import { stats } from '../../services/dependencies'
import { requireAuth, requireRole } from '../middlewares/auth'

const router = Router()

router.get('/', requireAuth, requireRole('admin'), async (_req, res, next) => {
  try {
    res.json(await stats())
  } catch (err) {
    next(err)
  }
})

export default router
