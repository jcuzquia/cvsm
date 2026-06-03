import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'

export const getAddressSuggestions = createServerFn({ method: 'POST' })
  .inputValidator(z.object({ input: z.string().min(3) }))
  .handler(async ({ data }) => {
    const key = process.env.GOOGLE_CIVIC_API_KEY
    if (!key) return []

    const res = await fetch(
      'https://places.googleapis.com/v1/places:autocomplete',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
        },
        body: JSON.stringify({
          input: data.input,
          includedRegionCodes: ['us'],
        }),
      },
    )

    if (!res.ok) return []

    const json = await res.json()
    return (json.suggestions ?? []).map((s: any) => ({
      description: s.placePrediction?.text?.text as string,
      placeId: s.placePrediction?.placeId as string,
    })).filter((s: any) => s.description)
  })
