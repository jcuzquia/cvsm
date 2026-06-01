import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { lookupRepresentativeByAddress } from '#/server/civic/civic-api'
import { findOrSyncRepresentativeByDistrict } from '#/server/congress/member-lookup'

const LookupInput = z.object({
  address: z.string().min(5),
})

export const lookupRepresentative = createServerFn({ method: 'POST' })
  .inputValidator(LookupInput)
  .handler(async ({ data }) => {
    const civic = await lookupRepresentativeByAddress(data.address)

    if (!civic) {
      return { type: 'not_found' as const }
    }

    // Civic returns multiple reps when zip spans districts
    if (civic.district === 'multi') {
      return { type: 'multi_district' as const }
    }

    const rep = await findOrSyncRepresentativeByDistrict(
      civic.name,
      civic.district,
    )

    if (!rep) {
      return { type: 'not_found' as const }
    }

    return { type: 'found' as const, bioguideId: rep.bioguideId }
  })
