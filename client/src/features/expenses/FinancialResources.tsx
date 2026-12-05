import { ExternalLink } from 'lucide-react'
import catalog from '../../../../nurture-api/src/data/assistance-resources.json'
export function FinancialResources({ medication = false }: { medication?: boolean }) {
  const resources = medication
    ? catalog
    : [
        {
          id: 'usa-hardship',
          title: 'USAGov Financial Assistance',
          url: 'https://www.usa.gov/financial-hardship',
          description: 'Find information about assistance with food, housing, and utility bills.',
        },
      ]
  return (
    <div className="mt-4">
      <h4 className="font-semibold">Assistance Resources</h4>
      <ul className="mt-3 space-y-3">
        {resources.map((resource) => (
          <li key={resource.id}>
            <a
              className="link inline-flex items-center gap-2"
              href={resource.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {resource.title}
              <ExternalLink className="size-4 shrink-0" aria-hidden />
            </a>
            <p className="mt-1 text-small text-muted">{resource.description}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-small text-muted">
        U.S. resources to explore. Each program determines eligibility and availability. Applications stay with the
        external program. If a site is unavailable, try another resource.
      </p>
    </div>
  )
}
