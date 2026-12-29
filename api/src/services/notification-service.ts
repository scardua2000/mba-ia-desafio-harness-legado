import { formatTicketRef } from '../domain/ticket-ref'
import { log } from '../logger'

export function notifyAssignee(ticket: { id: string; title: string }, assigneeId: string) {
  log(`[notificacao] chamado ${formatTicketRef(ticket)} atribuido para ${assigneeId}`)
}
