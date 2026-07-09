'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { lookupMembers } from './lookup-fn'
import type { MemberCard } from './lookup-fn'
import { getAddressSuggestions } from './suggestions-fn'
import { useLookupSelection } from './LookupContext'

interface Suggestion {
  description: string
  placeId: string
}

function MemberSelectionCard({ member, onClick }: { member: MemberCard; onClick: () => void }) {
  const isHouse = member.chamber === 'house'
  const subtitle = isHouse
    ? `${member.state}-${member.district} · ${member.party}`
    : `${member.state} · ${member.party}`
  const chamberLabel = isHouse ? 'Representative' : 'Senator'

  return (
    <button
      type="button"
      onClick={onClick}
      className="island-shell flex w-full items-center gap-4 rounded-2xl p-4 text-left transition hover:ring-2 hover:ring-(--lagoon-deep)"
    >
      {member.imageUrl ? (
        <img
          src={member.imageUrl}
          alt={member.name}
          className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-(--line)"
        />
      ) : (
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-(--chip-bg) text-xl text-(--sea-ink-soft)">
          {member.name[0]}
        </div>
      )}
      <div className="min-w-0">
        <p className="island-kicker mb-0.5 text-xs">{chamberLabel}</p>
        <p className="truncate text-sm font-semibold text-(--sea-ink)">{member.name}</p>
        <p className="text-xs text-(--sea-ink-soft)">{subtitle}</p>
      </div>
      <span className="ml-auto shrink-0 text-(--lagoon-deep)">→</span>
    </button>
  )
}

export default function LookupForm() {
  const navigate = useNavigate()
  const { selection, setSelection } = useLookupSelection()
  const [input, setInput] = useState(selection?.address ?? '')
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [showDropdown, setShowDropdown] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [members, setMembers] = useState<MemberCard[] | null>(
    selection?.members ?? null,
  )
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)

  const fetchSuggestions = useCallback(async (value: string) => {
    if (value.length < 3) { setSuggestions([]); return }
    try {
      const results = await getAddressSuggestions({ data: { input: value } })
      setSuggestions(results ?? [])
      setShowDropdown((results ?? []).length > 0)
      setActiveIndex(-1)
    } catch {
      setSuggestions([])
    }
  }, [])

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.value
    setInput(value)
    setError(null)
    setMembers(null)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => fetchSuggestions(value), 300)
  }

  function selectSuggestion(description: string) {
    setInput(description)
    setSuggestions([])
    setShowDropdown(false)
    setActiveIndex(-1)
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!showDropdown || suggestions.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => Math.min(i + 1, suggestions.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => Math.max(i - 1, -1))
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault()
      selectSuggestion(suggestions[activeIndex].description)
    } else if (e.key === 'Escape') {
      setShowDropdown(false)
    }
  }

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!input.trim()) return
    setError(null)
    setMembers(null)
    setShowDropdown(false)
    setLoading(true)

    try {
      const result = await lookupMembers({ data: { address: input } })

      if (result.type === 'found') {
        setMembers(result.members)
        setSelection({ address: input, members: result.members })
      } else {
        setError(
          'No representatives found for that address. Please try a full street address.',
        )
      }
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div ref={containerRef} className="relative flex-1">
            <input
              type="text"
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              onFocus={() => suggestions.length > 0 && setShowDropdown(true)}
              placeholder="123 Main St, Springfield, IL 62701"
              required
              disabled={loading}
              autoComplete="off"
              className="w-full rounded-xl border border-(--line) bg-white px-4 py-3 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:border-(--lagoon-deep) focus:ring-2 focus:ring-[rgba(79,184,178,0.2)] disabled:opacity-50 dark:bg-gray-900 dark:text-gray-100 dark:placeholder:text-gray-500"
            />

            {showDropdown && suggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-(--line) bg-(--header-bg) shadow-lg">
                {suggestions.map((s, i) => (
                  <li key={s.placeId}>
                    <button
                      type="button"
                      onMouseDown={(e) => { e.preventDefault(); selectSuggestion(s.description) }}
                      className={`w-full px-4 py-2.5 text-left text-sm transition ${
                        i === activeIndex
                          ? 'bg-(--chip-bg) text-(--sea-ink)'
                          : 'text-(--sea-ink-soft) hover:bg-(--chip-bg) hover:text-(--sea-ink)'
                      }`}
                    >
                      {s.description}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="rounded-xl bg-(--lagoon-deep) px-6 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? 'Looking up…' : 'Find My Reps'}
          </button>
        </div>

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
            {error}
          </p>
        )}

        <p className="text-xs text-(--sea-ink-soft)">
          Start typing your street address and select from the suggestions.
        </p>
      </form>

      {members && members.length > 0 && (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium text-(--sea-ink)">
            Your representatives in Congress
          </p>
          {members.map((member) => (
            <MemberSelectionCard
              key={member.bioguideId}
              member={member}
              onClick={() =>
                navigate({
                  to: '/member/$bioguideId',
                  params: { bioguideId: member.bioguideId },
                })
              }
            />
          ))}
        </div>
      )}
    </div>
  )
}
