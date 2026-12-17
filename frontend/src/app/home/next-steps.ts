import { Job, MAX_JOBS } from '../generate/jobs.api';
import { Dataset } from '../release/datasets.api';
import { Source } from '../sources/sources.api';
import { Stage } from '../studio/stages';

export interface Person {
  username: string;
  requester: boolean;
  owner: boolean;
  officer: boolean;
}
export interface Records {
  sources: Source[];
  jobs: Job[];
  submitted: Dataset[];
  published: Dataset[];
}
export interface Step {
  stage: Stage;
  text: string;
  detail: string;
  action: string;
  link: string[];
}

/** What the signed-in person can do now, most urgent first. Nobody decides on their own work. */
export function nextSteps(person: Person, records: Records): Step[] {
  const { sources, jobs, submitted, published } = records;
  const steps: Step[] = [];
  if (person.officer)
    for (const d of submitted.filter((d) => d.createdBy !== person.username))
      steps.push({
        stage: 'privacy',
        text: `Decide on ${d.name}`,
        detail: `${d.createdBy} asked to publish this dataset.`,
        action: 'Review the dataset',
        link: ['/approvals', d.jobId],
      });
  if (person.owner)
    for (const s of sources)
      if (s.status === 'PENDING' && s.createdBy !== person.username)
        steps.push({
          stage: 'register',
          text: `Decide on ${s.name}`,
          detail: `${s.createdBy} registered this source.`,
          action: 'Review the source',
          link: ['/sources', s.id],
        });
  if (!person.requester) return steps;

  const released = new Set([...submitted, ...published].map((d) => d.id));
  const open = new Set<string>();
  for (const job of jobs) {
    // Jobs come newest first, so this looks at the latest one for each source.
    if (job.requestedBy !== person.username || open.has(job.sourceId)) continue;
    open.add(job.sourceId);
    if (job.status === 'FAILED')
      steps.push({
        stage: 'generate',
        text: `See why ${job.sourceName} failed`,
        detail: 'The last attempt to generate data did not finish.',
        action: 'See the error',
        link: ['/generate', job.id],
      });
    else if (job.datasetId && !released.has(job.datasetId))
      steps.push({
        stage: 'publish',
        text: `Check the release of ${job.sourceName}`,
        detail: 'Data is generated, but it is not waiting for approval or published.',
        action: 'Open the release',
        link: ['/generate', job.id],
      });
  }
  const used = new Set(jobs.map((job) => job.sourceId));
  // In a full list older jobs are missing, so an unused source cannot be told apart.
  for (const s of jobs.length < MAX_JOBS ? sources : [])
    if (s.status === 'APPROVED' && s.createdBy === person.username && !used.has(s.id))
      steps.push({
        stage: 'generate',
        text: `Generate data from ${s.name}`,
        detail: 'The source is approved and nothing has been generated from it yet.',
        action: 'Generate data',
        link: ['/generate'],
      });
  if (!sources.length)
    steps.push({
      stage: 'register',
      text: 'Register the first source',
      detail: 'Bring sample CSV files, or describe the tables and their rules.',
      action: 'Register a source',
      link: ['/sources'],
    });
  return steps;
}
