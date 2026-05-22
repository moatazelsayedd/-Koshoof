import { useState, useRef, useEffect, CSSProperties, useLayoutEffect } from 'react'
import { useLang } from '../../context/LangContext'

export interface SelectOption {
  value: string
  label: string
}

export interface SelectProps {
  options: SelectOption[]
  value?: string
  onChange?: (val: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  style?: CSSProperties
  required?: boolean
  searchable?: boolean
}

export default function Select({
  options,
  value = '',
  onChange,
  placeholder,
  disabled = false,
  className = '',
  style,
  searchable = false,
}: SelectProps) {
  const { isRTL } = useLang()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 })
  const wrapperRef = useRef<HTMLDivElement>(null)

  const selected = options.find((o) => o.value === value)
  const displayLabel = selected?.label ?? placeholder ?? ''

  const filteredOptions = searchable
    ? options.filter((o) => o.label.toLowerCase().includes(search.toLowerCase()))
    : options

  // Update coordinates when opening
  useLayoutEffect(() => {
    if (open && wrapperRef.current) {
      const rect = wrapperRef.current.getBoundingClientRect()
      setCoords({
        top: rect.bottom,
        left: rect.left,
        width: rect.width
      })
    }
  }, [open])

  // Close on scroll or resize to prevent floating menu
  useEffect(() => {
    if (!open) return
    const handleEvents = () => setOpen(false)
    window.addEventListener('scroll', handleEvents, true)
    window.addEventListener('resize', handleEvents)
    return () => {
      window.removeEventListener('scroll', handleEvents, true)
      window.removeEventListener('resize', handleEvents)
    }
  }, [open])

  /* close on outside click */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        // Also check if the click was inside the menu (which is now fixed and might be outside wrapper)
        const menu = document.querySelector('.ag-select-menu-fixed')
        if (menu && menu.contains(e.target as Node)) return
        
        setOpen(false)
        setSearch('')
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const select = (val: string) => {
    onChange?.(val)
    setOpen(false)
    setSearch('')
  }

  return (
    <>
      {/* ── global styles (injected once) ─────────────────────────── */}
      <style>{`
        .ag-select-trigger {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          width: 100%;
          padding: 0.45rem 0.85rem;
          background: #ffffff;
          border: 1.5px solid #d1d5db;
          border-radius: var(--radius-md, 8px);
          color: #111827;
          font-size: 0.875rem;
          cursor: pointer;
          outline: none;
          transition: border-color 0.18s, box-shadow 0.18s;
          white-space: nowrap;
          text-align: ${isRTL ? 'right' : 'left'};
          direction: ${isRTL ? 'rtl' : 'ltr'};
        }
        .ag-select-trigger:hover:not(:disabled) {
          border-color: #9ca3af;
        }
        .ag-select-trigger:focus,
        .ag-select-trigger[aria-expanded="true"] {
          border-color: var(--accent-500, #00a600);
          box-shadow: 0 0 0 3px rgba(0, 166, 0, 0.15);
        }
        .ag-select-trigger:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }
        .ag-select-chevron {
          flex-shrink: 0;
          opacity: 0.45;
          color: #374151;
          transition: transform 0.2s ease;
        }
        .ag-select-chevron.open {
          transform: rotate(180deg);
        }
        .ag-select-menu-fixed {
          position: fixed;
          margin-top: 6px;
          background: #ffffff;
          border: 1px solid #e5e7eb;
          border-radius: var(--radius-md, 8px);
          box-shadow: 0 12px 32px rgba(0,0,0,0.15);
          padding: 4px;
          z-index: 99999;
          animation: ag-dropdown-in 0.15s ease;
          direction: ${isRTL ? 'rtl' : 'ltr'};
        }
        @keyframes ag-dropdown-in {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0);    }
        }
        .ag-select-option {
          display: block;
          width: 100%;
          padding: 8px 12px;
          font-size: 0.875rem;
          border-radius: calc(var(--radius-md, 8px) - 3px);
          cursor: pointer;
          border: none;
          background: transparent;
          color: #111827;
          text-align: ${isRTL ? 'right' : 'left'};
          transition: background 0.13s ease;
          white-space: nowrap;
        }
        .ag-select-option:hover {
          background: #f3f4f6;
        }
        .ag-select-option.selected {
          background: #f0fdf4;
          color: #15803d;
          font-weight: 600;
        }
        .ag-select-search-box {
          padding: 8px;
          border-bottom: 1px solid #e5e7eb;
          margin-bottom: 4px;
        }
        .ag-select-search-input {
          width: 100%;
          padding: 6px 10px;
          font-size: 0.8125rem;
          border: 1px solid #e5e7eb;
          border-radius: 6px;
          outline: none;
          direction: ${isRTL ? 'rtl' : 'ltr'};
        }
        .ag-select-search-input:focus {
          border-color: var(--accent-500, #00a600);
        }
      `}</style>

      {/* ── wrapper ──────────────────────────────────────────────── */}
      <div
        ref={wrapperRef}
        className={`ag-select-wrapper ${className}`}
        style={{ position: 'relative', display: 'inline-block', width: '100%', ...style }}
      >
        {/* trigger button */}
        <button
          type="button"
          className="ag-select-trigger"
          aria-haspopup="listbox"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => !disabled && setOpen((o) => !o)}
        >
          <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'inherit' }}>
            {displayLabel}
          </span>

          {/* single chevron arrow */}
          <svg
            className={`ag-select-chevron${open ? ' open' : ''}`}
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {/* dropdown menu */}
        {open && (
          <div 
            className="ag-select-menu-fixed" 
            role="listbox"
            style={{
              top: coords.top,
              left: coords.left,
              width: coords.width,
            }}
          >
            {searchable && (
              <div className="ag-select-search-box">
                <input
                  type="text"
                  className="ag-select-search-input"
                  placeholder={isRTL ? 'بحث...' : 'Search...'}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onMouseDown={(e) => e.stopPropagation()}
                  autoFocus
                />
              </div>
            )}
            <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
              {filteredOptions.length > 0 ? (
                filteredOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={opt.value === value}
                    className={`ag-select-option${opt.value === value ? ' selected' : ''}`}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      select(opt.value)
                    }}
                  >
                    {opt.label}
                  </button>
                ))
              ) : (
                <div style={{ padding: '10px', textAlign: 'center', fontSize: '0.75rem', color: '#9ca3af' }}>
                  {isRTL ? 'لا توجد نتائج' : 'No results found'}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
