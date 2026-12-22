import type { SVGProps } from 'react'

// One family of line icons: 24px grid, 1.75 stroke, round ends.
function Icon({ children, ...rest }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const ShuffleIcon = () => (
  <Icon>
    <path d="M3 7h3.5c2.2 0 3.6 1 4.8 3l1.4 2.4c1.2 2 2.6 3 4.8 3H21" />
    <path d="M3 17h3.5c1.6 0 2.8-.5 3.8-1.6" />
    <path d="M14.2 8.6c.9-1 2-1.6 3.3-1.6H21" />
    <path d="M18.5 4.5 21 7l-2.5 2.5M18.5 13 21 15.5 18.5 18" />
  </Icon>
)

export const PrevIcon = () => (
  <Icon>
    <path d="M6 5v14" />
    <path d="M18 5.5v13a.6.6 0 0 1-.9.5L8.6 12.5a.6.6 0 0 1 0-1L17.1 5a.6.6 0 0 1 .9.5Z" fill="currentColor" />
  </Icon>
)

export const NextIcon = () => (
  <Icon>
    <path d="M18 5v14" />
    <path d="M6 5.5v13a.6.6 0 0 0 .9.5l8.5-6.5a.6.6 0 0 0 0-1L6.9 5a.6.6 0 0 0-.9.5Z" fill="currentColor" />
  </Icon>
)

export const PlayIcon = () => (
  <Icon>
    <path d="M8 5.6v12.8a.7.7 0 0 0 1.05.6l10.1-6.4a.7.7 0 0 0 0-1.2L9.05 5A.7.7 0 0 0 8 5.6Z" fill="currentColor" />
  </Icon>
)

export const PauseIcon = () => (
  <Icon>
    <rect x="6.5" y="5" width="3.6" height="14" rx="1" fill="currentColor" />
    <rect x="13.9" y="5" width="3.6" height="14" rx="1" fill="currentColor" />
  </Icon>
)

export const BookmarkIcon = () => (
  <Icon>
    <path d="M6.5 4h11a.5.5 0 0 1 .5.5V20l-6-4-6 4V4.5a.5.5 0 0 1 .5-.5Z" />
  </Icon>
)

export const CheckIcon = () => (
  <Icon>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
)

export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
)

export const SearchIcon = () => (
  <Icon>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Icon>
)

export const EyeIcon = () => (
  <Icon>
    <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.8" />
  </Icon>
)

export const ArrowOutIcon = () => (
  <Icon>
    <path d="M14 5h5v5M19 5l-8.5 8.5" />
    <path d="M18 14v4.5a.5.5 0 0 1-.5.5h-12a.5.5 0 0 1-.5-.5v-12a.5.5 0 0 1 .5-.5H10" />
  </Icon>
)

export const SparkIcon = () => (
  <Icon>
    <path d="M12 3.5c.6 3.9 2.6 5.9 6.5 6.5-3.9.6-5.9 2.6-6.5 6.5-.6-3.9-2.6-5.9-6.5-6.5 3.9-.6 5.9-2.6 6.5-6.5Z" />
    <path d="M18.5 15.5c.3 1.6 1 2.3 2.5 2.5-1.5.2-2.2.9-2.5 2.5-.3-1.6-1-2.3-2.5-2.5 1.5-.2 2.2-.9 2.5-2.5Z" />
  </Icon>
)
