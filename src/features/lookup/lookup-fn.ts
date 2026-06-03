import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { lookupDistrictByAddress } from '#/server/civic/civic-api'
import { findOrSyncRepresentativeByDistrict } from '#/server/congress/member-lookup'

const LookupInput = z.object({
  address: z.string().min(5),
})

export const lookupRepresentative = createServerFn({ method: 'POST' })
  .inputValidator(LookupInput)
  .handler(async ({ data }) => {
    const district = await lookupDistrictByAddress(data.address)

    if (!district) {
      return { type: 'not_found' as const }
    }

    const districtKey = `${district.stateCode}-${district.district}`
    const rep = await findOrSyncRepresentativeByDistrict('', districtKey)

    if (!rep) {
      return { type: 'not_found' as const }
    }

    return { type: 'found' as const, bioguideId: rep.bioguideId }
  })
