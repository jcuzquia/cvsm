'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { lookupRepresentative } from './lookup-fn'
import { getAddressSuggestions } from './suggestions-fn'

interface Suggestion {
  description: string
  placeId: string
}

export default function LookupForm() {
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [showDropdown, setShowDropdown] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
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

  // Close dropdown on outside click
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
    setShowDropdown(false)
    setLoading(true)

    try {
      const result = await lookupRepresentative({ data: { address: input } })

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
          {loading ? 'Looking up…' : 'Find My Rep'}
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
  )
}
