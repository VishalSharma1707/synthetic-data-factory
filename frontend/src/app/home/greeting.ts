import { Person } from './next-steps';

export function greeting(hour: number): string {
  if (hour < 5) return 'Hello';
  if (hour < 12) return 'Good morning';
  return hour < 17 ? 'Good afternoon' : 'Good evening';
}

/** What somebody's roles are for, in one sentence. */
export function roleWords(person: Person): string {
  const roles = [
    person.requester && ['Data Requester', 'register sources and generate data'],
    person.owner && ['Data Owner', 'approve sources'],
    person.officer && ['Privacy Officer', 'decide which datasets are published'],
  ].filter((role): role is [string, string] => !!role);
  if (!roles.length) return 'You have no role yet, so you can look but not change anything.';
  const join = (words: string[]) => words.join(' and ');
  return `As ${join(roles.map(([name]) => `a ${name}`))}, you ${join(roles.map(([, what]) => what))}.`;
}
