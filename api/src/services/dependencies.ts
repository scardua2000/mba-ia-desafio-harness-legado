import { prisma } from '../repositories/prisma'
import { userRepository } from '../repositories/user-repository'
import { ticketRepository } from '../repositories/ticket-repository'
import { replyRepository } from '../repositories/reply-repository'
import { attachmentRepository } from '../repositories/attachment-repository'
import { AuthService, serializeUser } from './auth-service'
import { TicketService } from './ticket-service'
import { AttachmentService } from './attachment-service'

export const authService = new AuthService(userRepository)
export const ticketService = new TicketService(ticketRepository, replyRepository)
export const attachmentService = new AttachmentService(attachmentRepository, ticketService)
export async function currentUser(id: string) {
  const user = await userRepository.findById(id)
  return user ? serializeUser(user) : null
}
export async function customerName(id: string) {
  const user = await userRepository.findById(id)
  return user ? user.name : 'cliente'
}
export async function checkDatabase() {
  await prisma.$queryRaw`SELECT 1`
}
export async function stats() {
  const [statusRows, categoryRows, priorityRows] = await Promise.all([
    prisma.ticket.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.ticket.groupBy({ by: ['category'], _count: { _all: true } }),
    prisma.ticket.groupBy({ by: ['priority'], _count: { _all: true } }),
  ])
  const byStatus: Record<string, number> = { open: 0, in_progress: 0, resolved: 0 }
  const byCategory: Record<string, number> = { billing: 0, technical: 0, account: 0, other: 0, untriaged: 0 }
  const byPriority: Record<string, number> = { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 }
  statusRows.forEach(row => { byStatus[row.status] = row._count._all })
  categoryRows.forEach(row => { byCategory[row.category || 'untriaged'] = row._count._all })
  priorityRows.forEach(row => { byPriority[row.priority || 'untriaged'] = row._count._all })
  return { byStatus, byCategory, byPriority }
}
