'use client'

import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { lookupRepresentative } from './lookup-fn'

export default function LookupForm() {
  const navigate = useNavigate()
  const [address, setAddress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const result = await lookupRepresentative({ data: { address } })

      if (result.type === 'found') {
        await navigate({
          to: '/representative/$bioguideId',
          params: { bioguideId: result.bioguideId },
        })
      } else if (result.type === 'multi_district') {
        setError(
          'Your zip code spans multiple congressional districts. Please enter your full street address.',
        )
      } else {
        setError(
          'No US House representative found for that address. Please check your address and try again.',
        )
      }
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="123 Main St, Springfield, IL 62701"
          required
          disabled={loading}
          className="flex-1 rounded-xl border border-[var(--line)] bg-[var(--input-bg,white)] px-4 py-3 text-sm text-[var(--sea-ink)] placeholder:text-[var(--sea-ink-soft)] outline-none focus:border-[var(--lagoon-deep)] focus:ring-2 focus:ring-[rgba(79,184,178,0.2)] disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={loading || !address.trim()}
          className="rounded-xl bg-[var(--lagoon-deep)] px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? 'Looking up…' : 'Find My Rep'}
        </button>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      <p className="text-xs text-[var(--sea-ink-soft)]">
        Enter a full street address for the most accurate result. Zip code alone
        works when it falls within a single congressional district.
      </p>
    </form>
  )
}
