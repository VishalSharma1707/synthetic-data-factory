import { Job } from '../generate/jobs.api';
import { Dataset } from '../release/datasets.api';
import { Source } from '../sources/sources.api';
import { greeting, roleWords } from './greeting';
import { nextSteps, Person, Records } from './next-steps';

const person = (change: Partial<Person>): Person => ({
  username: 'me',
  requester: false,
  owner: false,
  officer: false,
  ...change,
});
const source = (id: string, status: string, createdBy: string) =>
  ({ id, name: `s${id}`, status, createdBy }) as Source;
const job = (id: string, sourceId: string, change: Partial<Job>) =>
  ({
    id,
    sourceId,
    sourceName: `s${sourceId}`,
    requestedBy: 'me',
    datasetId: null,
    ...change,
  }) as Job;
const dataset = (id: string, createdBy: string) =>
  ({ id, jobId: `j${id}`, name: `d${id}`, createdBy }) as Dataset;

const records: Records = {
  sources: [
    source('1', 'PENDING', 'me'),
    source('2', 'PENDING', 'riya'),
    source('3', 'APPROVED', 'me'),
    source('4', 'APPROVED', 'me'),
  ],
  jobs: [
    job('a', '3', { status: 'SUCCEEDED', datasetId: '7' }),
    job('b', '3', { status: 'FAILED' }),
    job('c', '5', { status: 'SUCCEEDED', datasetId: '8' }),
    job('d', '6', { status: 'FAILED' }),
    job('e', '9', { status: 'FAILED', requestedBy: 'riya' }),
  ],
  submitted: [dataset('8', 'me'), dataset('9', 'riya')],
  published: [],
};
const texts = (p: Partial<Person>, r = records) => nextSteps(person(p), r).map((s) => s.text);

describe('greeting', () => {
  it('fits the time of day and names every role', () => {
    expect([3, 9, 12, 16, 17, 23].map(greeting)).toEqual([
      'Hello',
      'Good morning',
      'Good afternoon',
      'Good afternoon',
      'Good evening',
      'Good evening',
    ]);
    expect(roleWords(person({ owner: true }))).toBe('As a Data Owner, you approve sources.');
    expect(roleWords(person({ requester: true, owner: true }))).toBe(
      'As a Data Requester and a Data Owner, you register sources and generate data and approve sources.',
    );
    expect(roleWords(person({}))).toContain('no role yet');
  });
});

describe('next steps', () => {
  it('asks people to decide on the work of others only', () => {
    expect(texts({ officer: true })).toEqual(['Decide on d9']);
    expect(texts({ owner: true })).toEqual(['Decide on s2']);
    expect(nextSteps(person({ officer: true }), records)[0].link).toEqual(['/approvals', 'j9']);
  });

  it('follows the latest job of each source for a requester', () => {
    expect(texts({ requester: true })).toEqual([
      'Check the release of s3',
      'See why s6 failed',
      'Generate data from s4',
    ]);
  });

  it('starts a requester off, and leaves others with nothing to do', () => {
    const none: Records = { sources: [], jobs: [], submitted: [], published: [] };
    expect(texts({ requester: true }, none)).toEqual(['Register the first source']);
    expect(texts({ owner: true, officer: true }, none)).toEqual([]);
  });
});
