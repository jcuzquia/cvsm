import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { lookupDistrictByAddress } from '#/server/civic/civic-api'
import { findOrSyncRepresentativeByDistrict, findOrSyncSenatorsByState } from '#/server/congress/member-lookup'
import type { MemberCard } from '#/server/congress/member-lookup'
import { prisma } from '#/db'

const LookupInput = z.object({
  address: z.string().min(5),
})

export type { MemberCard }

export const lookupMembers = createServerFn({ method: 'POST' })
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

    const repCard = await prisma.representative.findUnique({
      where: { bioguideId: rep.bioguideId },
      select: { bioguideId: true, name: true, party: true, chamber: true, state: true, district: true, imageUrl: true },
    })

    const senators = await findOrSyncSenatorsByState(district.stateCode)

    const members: MemberCard[] = [
      ...(repCard ? [repCard] : []),
      ...senators,
    ]

    return { type: 'found' as const, members }
  })
