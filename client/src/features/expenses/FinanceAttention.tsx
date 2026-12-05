import type { CircleSummary } from '../../api/types.ts'
import { AttentionNeeded } from '../../components/ui/AttentionNeeded.tsx'
import { useFinanceAttention } from './useFinanceAttention.tsx'

export function FinanceAttention({ circle, recipientId }: { circle: CircleSummary; recipientId: string }) {
  const items = useFinanceAttention(circle, recipientId)
  return <AttentionNeeded scope={JSON.stringify([circle.id, recipientId])} className="mb-5" items={items} />
}
