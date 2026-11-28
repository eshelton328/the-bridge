// A repository card's CI jobs panel (R6, d-135): the library's
// `HorizontalBarChart`, a bar for each of the slowest jobs (its name, its bar
// and its median minutes, "6.7 min"), the slowest first, then the line of the
// jobs not drawn and of the green runs the medians come from. Where the card
// has no CI run time tile (a tablet or the phone) the line ends with a run's
// minutes, as T02 and M02 have it; the desktop and a wide tablet (D02, T02b)
// end it with the runs. The heading counts every job. "Reading CI"
// while the first CI read runs, and a line for jobs not read or no green
// run. Props only.
import { HorizontalBarChart } from '@eshelton328/component-library-1701'
import { css } from '../../../../styled-system/css/index.js'
import type { Viewport } from '../../../lib/screenState.ts'
import type { ProjectPageWords, RepositoryJobs, RepositoryRow } from '../types.ts'
import { RepositoryPanel } from './RepositoryPanel.tsx'
import { fill, minutesOf } from './repositoryStats.ts'

// The line starts where the bars' labels do.
const line = css({ textStyle: 'small', color: 'fg.muted' })

type JobsWords = Pick<ProjectPageWords, 'repoPanels' | 'ci'>

export type RepositoryJobsPanelProps = {
  jobs: RepositoryRow['jobs']
  /** The median minutes of a green CI run, for the line where no CI run time tile shows. */
  runMinutes: number | null
  words: JobsWords
  layout: Viewport
  /** The card shows the CI run time tile (the desktop, and a tablet in landscape). */
  wide: boolean
}

/** The line under the bars: the jobs not drawn, then the runs the medians come from, and a run's minutes. */
function footOf(jobs: RepositoryJobs, runMinutes: number | null, words: JobsWords['repoPanels'], wide: boolean) {
  const max = minutesOf(jobs.moreMinutes ?? 0)
  const more =
    jobs.more === 0
      ? []
      : [jobs.more === 1 ? fill(words.moreOne, { max }) : fill(words.more, { n: String(jobs.more), max })]
  const medians = jobs.runs === 1 ? words.mediansOne : fill(words.medians, { n: String(jobs.runs) })
  const run = wide || runMinutes === null ? '' : fill(words.runTakes, { n: minutesOf(runMinutes) })
  return [...more, `${medians}${run}.`].join(' ')
}

export function RepositoryJobsPanel({ jobs, runMinutes, words, layout, wide }: RepositoryJobsPanelProps) {
  const { repoPanels } = words
  const read = jobs !== null && jobs !== undefined && jobs !== 'reading' ? jobs : undefined
  const count = read === undefined ? undefined : read.rows.length + read.more
  const minutes = (n: number) => fill(repoPanels.minutes, { n: minutesOf(n) })
  return (
    <RepositoryPanel
      title={repoPanels.jobs}
      count={count}
      layout={layout}
      gap={layout === 'phone' ? '4' : '10'}
      figma="repository panel · CI jobs"
    >
      {read === undefined ? (
        <p className={line}>{jobs === 'reading' ? words.ci.reading : repoPanels.jobsNotRead}</p>
      ) : read.rows.length === 0 ? (
        <p className={line}>{repoPanels.noJobs}</p>
      ) : (
        <>
          <HorizontalBarChart
            label={repoPanels.chart}
            rows={read.rows.map((job) => ({ label: job.name, value: job.minutes }))}
            formatValue={minutes}
          />
          <p className={line}>{footOf(read, runMinutes, repoPanels, wide)}</p>
        </>
      )}
    </RepositoryPanel>
  )
}
