import { CircleAlert, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

export default function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Card><CardContent className="grid place-items-center gap-3 py-14 text-center">
      <CircleAlert className="size-8 text-destructive" />
      <div><p className="font-medium">Something went wrong</p><p className="text-sm text-muted-foreground">{message}</p></div>
      {onRetry && <Button variant="outline" onClick={onRetry}><RotateCw />Try again</Button>}
    </CardContent></Card>
  )
}
