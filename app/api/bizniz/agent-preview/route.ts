import { jsonError, requireUserContext } from '@/lib/server/require-user'
import { buildSystemPrompt, chatCompletion, replyTokenBudget } from '@/lib/server/openrouter'
import { normalizeStory } from '@/lib/server/story'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Turn = { role: 'user' | 'assistant'; content: string }

/** Try the WhatsApp agent with an unsaved story, exactly as live replies are generated. */
export async function POST(req: Request) {
  try {
    await requireUserContext()
    const body = (await req.json().catch(() => ({}))) as { story?: unknown; history?: Turn[] }
    const story = normalizeStory(body.story)
    const history = (Array.isArray(body.history) ? body.history : [])
      .filter((t) => (t?.role === 'user' || t?.role === 'assistant') && typeof t.content === 'string')
      .map((t) => ({ role: t.role, content: t.content.slice(0, 2000) }))
      .slice(-12)
    if (!history.length || history[history.length - 1].role !== 'user') {
      return Response.json({ success: false, error: 'Send a customer message first' }, { status: 400 })
    }

    const reply = await chatCompletion({
      messages: [
        {
          role: 'system',
          content: buildSystemPrompt(story, {
            customerName: 'Ahmed',
            firstContact: !history.some((t) => t.role === 'assistant'),
          }),
        },
        ...history,
      ],
      maxTokens: replyTokenBudget(story),
      temperature: 0.3,
    })
    return Response.json({ success: true, reply })
  } catch (err) {
    return jsonError(err)
  }
}
