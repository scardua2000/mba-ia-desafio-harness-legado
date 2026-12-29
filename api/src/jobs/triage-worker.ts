import { PrismaClient } from '@prisma/client'
import { classifyTicket } from '../integrations/ai-client'
import { runtime } from '../config/runtime'
import { log } from '../logger'

const prisma = new PrismaClient({
  datasources: { db: { url: runtime.databaseUrl } },
})

const interval = runtime.triageInterval

async function runOnce() {
  const tickets = await prisma.ticket.findMany({
    where: { triageStatus: 'pending' },
    orderBy: { createdAt: 'asc' },
    take: 10,
  })

  for (const ticket of tickets) {
    try {
      const result = await classifyTicket(ticket)
      await prisma.ticket.update({
        where: { id: ticket.id },
        data: { category: result.category, priority: result.priority, triageStatus: 'done' },
      })
      log(`chamado ${ticket.id} triado: ${result.category}/${result.priority}`)
    } catch (err) {
      log(`falha na triagem do chamado ${ticket.id}: ${err instanceof Error ? err.message : String(err)}`)
      await prisma.ticket.update({ where: { id: ticket.id }, data: { triageStatus: 'failed' } })
    }
  }
}

async function loop() {
  try {
    await runOnce()
  } catch (err) {
    log('erro no worker', err)
  }
  setTimeout(loop, interval)
}

log(`worker de triagem rodando a cada ${interval}ms`)
loop()
